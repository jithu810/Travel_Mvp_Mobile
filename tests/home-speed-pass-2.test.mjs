import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

// P45 speed pass 2: list entries carry no signed photos (cover: null + coverPath), only the visible covers are
// signed (signCovers / useSignedCovers), and Home screens freeze when blurred. Synthetic data only; no network.
// The hook is executed with a minimal React double (no renderer), so native rendering is not covered here.
process.env.EXPO_PUBLIC_STORED_THUMBNAILS_ENABLED = 'true';

function load(file, modules = {}) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  new Function('require', 'exports', code)(name => { assert.ok(name in modules, name); return modules[name]; }, exports);
  return exports;
}
const tick = () => new Promise(setImmediate);
const signal = () => new AbortController().signal;
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const uid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const requestCache = load('src/lib/discovery/request-cache.ts');
const discoveryModel = load('src/lib/discovery/model.ts', { '../../types/journey': { travelerTypes: ['solo', 'couple', 'friends', 'family'] } });
const imageVariants = load('src/lib/media/image-variants.ts');

const coverPath = n => `journey-media/${uid(900)}/${uid(n)}/cover/${uid(5000 + n)}.full-v1.jpg`;
const stopPath = (n, s) => `journey-media/${uid(900)}/${uid(n)}/stops/${uid(7000 + s)}/${uid(8000 + n * 10 + s)}.full-v1.jpg`;
const row = (n, patch = {}) => ({ id: uid(n), title: 'Journey ' + n, is_demo: false, traveler_type: 'solo', cover_image_path: coverPath(n),
  stops: [1, 2].map(s => ({ id: 'stop-' + n + '-' + s, name: 'Stop ' + s, position: s, photo_path: stopPath(n, s) })), ...patch });
function discovery(rows, { wait, failPath } = {}) {
  const signs = [];
  const client = {
    rpc() { return { abortSignal: async () => ({ data: rows, error: null }) }; },
    storage: { from() { return { async createSignedUrls(paths) {
      signs.push(paths); await wait?.();
      return { data: paths.map(path => failPath?.(path) ? { error: 'missing' } : { signedUrl: 'https://test.invalid/' + path + '?t=1' }), error: null };
    } }; } },
  };
  const api = load('src/lib/discovery/queries.ts', {
    '../supabase/public': { publicSupabase: client }, './model': discoveryModel, './journey-detail-cache': { journeyDetailCache: { clear() {} } },
    './request-cache': requestCache, '../media/image-variants': imageVariants,
  });
  return { api, signs, paths: () => signs.flat() };
}

// ---- loadDiscoveryEntries: no signing, raw path kept in coverPath ----
test('loadDiscoveryEntries returns cover null + coverPath for journey-media covers and keeps plain https covers', async () => {
  const h = discovery([row(1), row(2, { cover_image_path: 'https://images.test/plain.jpg' }), row(3, { cover_image_path: null }), row(4)]);
  const entries = await h.api.loadDiscoveryEntries(signal());
  assert.equal(h.signs.length, 0, 'nothing is signed by the list load');
  const [a, plain, none, d] = entries.map(entry => entry.journey);
  assert.equal(a.cover, null); assert.equal(a.coverPath, coverPath(1));
  assert.equal(d.cover, null); assert.equal(d.coverPath, coverPath(4));
  assert.equal(plain.cover, 'https://images.test/plain.jpg'); assert.equal('coverPath' in plain, false);
  assert.equal(none.cover, null); assert.equal('coverPath' in none, false);
  for (const journey of [a, plain, none, d]) {
    assert.ok(!String(journey.cover ?? '').includes('journey-media/'), 'no raw storage path in cover');
    assert.ok(!String(journey.coverThumbnail ?? '').includes('journey-media/'), 'no raw storage path in coverThumbnail');
    for (const stop of journey.stops) assert.equal(stop.photo ?? null, null, 'list stops never carry photo paths');
  }
});

test('loadDiscoveryEntries stays viewer independent, returns fresh stops copies and rejects an aborted request', async () => {
  const h = discovery([row(1)]);
  const [first] = await h.api.loadDiscoveryEntries(signal());
  first.journey.stops.length = 0; first.journey.cover = 'mutated';
  const [second] = await h.api.loadDiscoveryEntries(signal());
  assert.equal(second.journey.stops.length, 2, 'mutating one result never changes the cached collection');
  assert.equal(second.journey.cover, null);
  const controller = new AbortController(); controller.abort();
  await assert.rejects(h.api.loadDiscoveryEntries(controller.signal));
});

// ---- signCovers ----
const listOf = (api, count, start = 1) => api.loadDiscoveryEntries(signal()).then(entries => entries.map(entry => entry.journey).slice(start - 1, start - 1 + count));

test('signCovers signs only the passed journeys: cover and stored thumbnail, never stop photos or the others', async () => {
  const h = discovery([1, 2, 3, 4, 5].map(n => row(n)));
  const all = await listOf(h.api, 5);
  const signed = await h.api.signCovers(all.slice(1, 3), signal());
  assert.equal(h.paths().length, 4, '2 journeys x (cover + thumbnail)');
  assert.ok(h.paths().every(path => path.includes('/cover/') && !path.includes('/stops/')));
  assert.ok(h.paths().every(path => !path.includes(uid(1) + '/') && !path.includes(uid(4) + '/') && !path.includes(uid(5) + '/')));
  assert.equal(signed.length, 2);
  for (const journey of signed) {
    assert.match(journey.cover, /^https:\/\/test\.invalid\//); assert.match(journey.coverThumbnail, /^https:\/\/test\.invalid\//);
    assert.equal(journey.coverPath.startsWith('journey-media/'), true, 'the raw path stays available for re-signing');
  }
  assert.equal(all[1].cover, null, 'inputs are not mutated');
});

test('signCovers skips the thumbnail when stored thumbnails are disabled', async () => {
  const h = discovery([row(1)]);
  const [journey] = await listOf(h.api, 1);
  process.env.EXPO_PUBLIC_STORED_THUMBNAILS_ENABLED = 'false';
  try {
    const [signed] = await h.api.signCovers([journey], signal());
    assert.equal(h.paths().length, 1);
    assert.match(signed.cover, /^https:\/\//); assert.equal('coverThumbnail' in signed, false);
  } finally { process.env.EXPO_PUBLIC_STORED_THUMBNAILS_ENABLED = 'true'; }
});

test('signCovers reuses the signature cache: repeats and resolvePhotos-signed paths are cache hits', async () => {
  const h = discovery([row(1), row(2)]);
  const list = await listOf(h.api, 2);
  const first = await h.api.signCovers(list, signal());
  const count = h.paths().length;
  const again = await h.api.signCovers(list, signal());
  assert.equal(h.paths().length, count, 'second call adds no signing request');
  assert.deepEqual(again.map(j => j.cover), first.map(j => j.cover), 'same URLs, so the image pipeline keeps its cache');
  // A grown slice signs only the new journey.
  const grown = discovery([row(1), row(2), row(3)]);
  const three = await listOf(grown.api, 3);
  await grown.api.signCovers(three.slice(0, 2), signal());
  const before = grown.paths().length;
  await grown.api.signCovers(three, signal());
  assert.equal(grown.paths().length - before, 2, 'only the third journey (cover + thumbnail)');
  // A path signed by resolvePhotos (profile/saved callers) is a hit for signCovers too.
  const shared = discovery([]);
  await shared.api.resolvePhotos([{ id: uid(1), cover: coverPath(1), stops: [] }], signal());
  const base = shared.paths().length;
  await shared.api.signCovers([{ id: uid(1), cover: null, coverPath: coverPath(1), stops: [] }], signal());
  assert.equal(shared.paths().length, base);
});

test('signCovers keeps cover null for a failed signature and leaves journeys without coverPath untouched', async () => {
  const h = discovery([row(1), row(2)], { failPath: path => path.includes(uid(1) + '/') });
  const list = await listOf(h.api, 2);
  const plain = { id: uid(9), cover: 'https://images.test/p.jpg', stops: [] };
  const out = await h.api.signCovers([...list, plain], signal());
  assert.equal(out[0].cover, null); assert.equal(out[0].coverThumbnail, null);
  assert.match(out[1].cover, /^https:\/\//);
  assert.equal(out[2], plain, 'same object when there is nothing to sign');
  assert.deepEqual(await h.api.signCovers([], signal()), []);
});

test('signCovers rejects on an already aborted signal without signing, and when aborted while signing', async () => {
  const h = discovery([row(1)]);
  const [journey] = await listOf(h.api, 1);
  const done = new AbortController(); done.abort();
  await assert.rejects(h.api.signCovers([journey], done.signal), /cancelled/i);
  assert.equal(h.signs.length, 0);
  const gate = deferred();
  const slow = discovery([row(1)], { wait: () => gate.promise });
  const [slowJourney] = await listOf(slow.api, 1);
  const controller = new AbortController();
  const pending = slow.api.signCovers([slowJourney], controller.signal);
  await tick(); controller.abort(); gate.resolve();
  await assert.rejects(pending, /cancelled/i);
});

// ---- useSignedCovers (executed with a small React double) ----
function hookHarness() {
  const slots = []; let cursor = 0, effects = [];
  const differs = (a, b) => !a || !b || a.length !== b.length || a.some((v, i) => !Object.is(v, b[i]));
  const memo = (fn, deps) => { const i = cursor++; if (!slots[i] || differs(slots[i].deps, deps)) slots[i] = { value: fn(), deps }; return slots[i].value; };
  const react = {
    useMemo: memo,
    useRef: v => { const i = cursor++; return slots[i] ??= { current: v }; },
    useState: v => { const i = cursor++; if (!(i in slots)) slots[i] = typeof v === 'function' ? v() : v; return [slots[i], x => { slots[i] = typeof x === 'function' ? x(slots[i]) : x; }]; },
    useEffect: (fn, deps) => { const i = cursor++; if (!slots[i] || !deps || differs(slots[i].deps, deps)) { slots[i]?.cleanup?.(); const slot = { deps, fn }; slots[i] = slot; effects.push(() => { slot.cleanup = fn(); }); } },
  };
  return { react, render(fn) { cursor = 0; effects = []; const out = fn(); effects.forEach(run => run()); return out; }, dispose() { slots.forEach(slot => slot?.cleanup?.()); },
    // StrictMode / Fast Refresh: every effect cleanup first, then every effect again with the same deps.
    remount() { const live = slots.filter(slot => slot?.fn); live.forEach(slot => { slot.cleanup?.(); slot.cleanup = undefined; }); live.forEach(slot => { slot.cleanup = slot.fn(); }); } };
}
const hookModule = (h, signCovers) => load('src/hooks/use-signed-covers.ts', { react: h.react, '@/lib/discovery/queries': { signCovers } });
function hook(h, signCovers) { return hookModule(h, signCovers).useSignedCovers; }
const entry = (n, patch = {}) => ({ id: uid(n), title: 'Journey ' + n, cover: null, coverPath: coverPath(n), stops: [], ...patch });

test('useSignedCovers signs only the passed slice and returns the other fields untouched', async () => {
  const q = discovery([1, 2, 3, 4].map(n => row(n))), h = hookHarness(), useSignedCovers = hook(h, q.api.signCovers);
  try {
    const slice = (await listOf(q.api, 4)).slice(0, 2);
    h.render(() => useSignedCovers(slice, 0)); await tick(); await tick();
    assert.equal(q.paths().length, 4, 'two journeys x (cover + thumbnail); the rest are never signed');
    const out = h.render(() => useSignedCovers(slice, 0));
    assert.equal(out.length, 2);
    for (const [i, journey] of out.entries()) {
      assert.match(journey.cover, /^https:\/\//); assert.match(journey.coverThumbnail, /^https:\/\//);
      assert.equal(journey.id, slice[i].id); assert.equal(journey.coverPath, slice[i].coverPath);
    }
  } finally { h.dispose(); }
});

test('useSignedCovers keeps signed URLs visible while a grown slice signs, and new cards start with cover null', async () => {
  const gate = { current: null }, q = discovery([1, 2, 3, 4].map(n => row(n)), { wait: () => gate.current?.promise }),
    h = hookHarness(), useSignedCovers = hook(h, q.api.signCovers);
  try {
    const all = await listOf(q.api, 4);
    h.render(() => useSignedCovers(all.slice(0, 2), 0)); await tick(); await tick();
    const signedTwo = h.render(() => useSignedCovers(all.slice(0, 2), 0));
    gate.current = deferred();
    const grown = all.slice(0, 4);
    const pending = h.render(() => useSignedCovers(grown, 0)); await tick();
    assert.match(pending[0].cover, /^https:\/\//, 'previously signed card keeps its URL');
    assert.equal(pending[0].cover, signedTwo[0].cover);
    assert.equal(pending[2].cover, null, 'new card shows fallback art until signed');
    gate.current.resolve(); await tick(); await tick();
    const done = h.render(() => useSignedCovers(grown, 0));
    assert.ok(done.every(journey => /^https:\/\//.test(journey.cover)));
    assert.equal(q.paths().length, 8, 'the first two journeys were signed once, not again');
  } finally { h.dispose(); }
});

test('useSignedCovers returns a stable array and stable journey objects while nothing changed', async () => {
  const q = discovery([1, 2].map(n => row(n))), h = hookHarness(), useSignedCovers = hook(h, q.api.signCovers);
  try {
    const slice = await listOf(q.api, 2);
    h.render(() => useSignedCovers(slice, 0)); await tick(); await tick();
    const a = h.render(() => useSignedCovers(slice, 0)), b = h.render(() => useSignedCovers(slice, 0));
    assert.equal(a, b, 'same array reference for the same input');
    // A new slice array with the same journey objects (e.g. after an unrelated re-render) keeps item identity.
    const c = h.render(() => useSignedCovers([...slice], 0)); await tick(); await tick();
    const d = h.render(() => useSignedCovers([...slice], 0));
    assert.deepEqual(d.map(journey => journey.cover), a.map(journey => journey.cover));
    assert.equal(d[0], c[0], 'memoised cards are not re-rendered by an unchanged signature');
    assert.equal(d[1], a[1]);
    // Plain journeys (no coverPath) are passed through as the very same object.
    const plain = { id: uid(8), cover: 'https://images.test/x.jpg', stops: [] };
    const mixed = h.render(() => useSignedCovers([plain], 0));
    assert.equal(mixed[0], plain);
  } finally { h.dispose(); }
});

test('useSignedCovers: a failed signature leaves cover null, never throws, and a retry can recover', async () => {
  let failing = true;
  const q = discovery([row(1), row(2)], { failPath: () => failing }), h = hookHarness(), useSignedCovers = hook(h, q.api.signCovers);
  try {
    const slice = await listOf(q.api, 2);
    h.render(() => useSignedCovers(slice, 0)); await tick(); await tick();
    const failed = h.render(() => useSignedCovers(slice, 0));
    assert.deepEqual(failed.map(journey => journey.cover), [null, null]);
    failing = false;
    h.render(() => useSignedCovers(slice, 1)); await tick(); await tick();
    const recovered = h.render(() => useSignedCovers(slice, 1));
    assert.ok(recovered.every(journey => /^https:\/\//.test(journey.cover)), 'retry token re-signs the slice');
  } finally { h.dispose(); }
  // A rejecting signer (offline / cancelled) is swallowed too.
  const h2 = hookHarness(), offline = hook(h2, async () => { throw new Error('offline'); });
  try {
    const slice = [entry(1)];
    h2.render(() => offline(slice, 0)); await tick();
    assert.equal(h2.render(() => offline(slice, 0))[0].cover, null);
  } finally { h2.dispose(); }
});

const signedOf = (n, extra = {}) => ({ cover: 'https://signed.test/' + n, coverThumbnail: 'https://signed.test/' + n + '-t', ...extra });
// A controllable signer double: every call is recorded and settles when the test resolves it.
function manualSigner() {
  const calls = [];
  const signer = (journeys, abort) => { const gate = deferred(); calls.push({ journeys, abort, gate, ids: journeys.map(journey => journey.id) }); return gate.promise; };
  const settle = (call, outcome) => call.gate.resolve(call.journeys.map((journey, i) => ({ ...journey, ...(typeof outcome === 'function' ? outcome(journey, i) : outcome) })));
  return { calls, signer, settle };
}

test('useSignedCovers: a new slice never aborts earlier runs, late results merge, unmount aborts the shared signal and later results are ignored', async () => {
  const m = manualSigner(), h = hookHarness(), useSignedCovers = hook(h, m.signer);
  try {
    const [e1, e2, e3, e4] = [1, 2, 3, 4].map(n => entry(n));
    h.render(() => useSignedCovers([e1], 0));
    assert.equal(m.calls.length, 1);
    m.settle(m.calls[0], journey => signedOf(1)); await tick();
    assert.equal(h.render(() => useSignedCovers([e1], 0))[0].cover, 'https://signed.test/1');
    // Retry change: signs again through the same signer; a failed re-sign keeps the working URL.
    h.render(() => useSignedCovers([e1], 1));
    assert.equal(m.calls.length, 2, 'retry calls the signer again');
    assert.equal(m.calls[1].abort, m.calls[0].abort, 'one abort signal for the whole mount');
    assert.equal(m.calls[1].abort.aborted, false);
    m.settle(m.calls[1], { cover: null, coverThumbnail: null }); await tick();
    assert.equal(h.render(() => useSignedCovers([e1], 1))[0].cover, 'https://signed.test/1', 'working URL kept after a failed re-sign');
    // A grown slice signs only the new journey; a later slice does not cancel it.
    h.render(() => useSignedCovers([e1, e2], 1));
    assert.deepEqual(m.calls[2].ids, [e2.id]);
    h.render(() => useSignedCovers([e1, e3], 1));
    assert.deepEqual(m.calls[3].ids, [e3.id]);
    assert.equal(m.calls[2].abort.aborted, false, 'a superseded slice does not abort the earlier run');
    m.settle(m.calls[2], signedOf(2)); await tick();
    const merged = h.render(() => useSignedCovers([e1, e2], 1));
    assert.equal(merged[1].cover, 'https://signed.test/2', 'late result of the earlier slice merges by coverPath');
    // Unmount aborts the shared signal; results arriving afterwards are ignored without error.
    const last = m.calls.at(-1); h.dispose();
    assert.equal(last.abort.aborted, true);
    m.settle(last, signedOf(3)); await tick();
  } finally { h.dispose(); }
});

test('useSignedCovers: slice growth signs only the new paths, never re-requesting held or pending ones', async () => {
  const q = discovery([1, 2, 3, 4].map(n => row(n)), { wait: () => gate.current?.promise }), gate = { current: deferred() };
  const requested = [];
  const h = hookHarness(), useSignedCovers = hook(h, (journeys, abort) => { requested.push(journeys.map(journey => journey.id)); return q.api.signCovers(journeys, abort); });
  try {
    const all = await listOf(q.api, 4);
    h.render(() => useSignedCovers(all.slice(0, 2), 0)); await tick();
    h.render(() => useSignedCovers(all.slice(0, 2), 0));
    assert.deepEqual(requested, [[all[0].id, all[1].id]], 'an unchanged slice signs nothing more while pending');
    h.render(() => useSignedCovers(all.slice(0, 4), 0)); await tick();
    assert.deepEqual(requested[1], [all[2].id, all[3].id], 'only the new journeys are requested while the first two are pending');
    gate.current.resolve(); await tick(); await tick(); await tick();
    h.render(() => useSignedCovers(all.slice(0, 4), 0));
    h.render(() => useSignedCovers(all.slice(0, 3), 0));
    assert.equal(requested.length, 2, 'held paths are not requested again');
    const paths = q.paths();
    assert.equal(new Set(paths).size, paths.length, 'no storage path was signed twice');
    assert.equal(paths.length, 8);
    assert.ok(h.render(() => useSignedCovers(all.slice(0, 4), 0)).every(journey => /^https:\/\//.test(journey.cover)));
  } finally { h.dispose(); }
});

test('useSignedCovers: a list refresh (same ids, new objects) forces a full re-sign; the same objects do not', async () => {
  const m = manualSigner(), h = hookHarness(), useSignedCovers = hook(h, m.signer);
  try {
    const slice = [entry(1), entry(2)];
    h.render(() => useSignedCovers(slice, 0));
    m.settle(m.calls[0], journey => signedOf(journey.id.slice(-1))); await tick();
    h.render(() => useSignedCovers([...slice], 0));
    assert.equal(m.calls.length, 1, 'same objects, everything held: nothing to sign');
    const refreshed = slice.map(journey => ({ ...journey, likes: 5 }));
    h.render(() => useSignedCovers(refreshed, 0));
    assert.equal(m.calls.length, 2, 'refreshed data re-signs the whole slice');
    assert.deepEqual(m.calls[1].ids, slice.map(journey => journey.id));
    m.settle(m.calls[1], journey => signedOf('new' + journey.id.slice(-1))); await tick();
    assert.equal(h.render(() => useSignedCovers(refreshed, 0))[0].cover, 'https://signed.test/new1', 'renewed URL replaces the old one');
  } finally { h.dispose(); }
});

test('useSignedCovers: the renewal check runs on one RENEW_CHECK_MS interval per mount, forces a re-sign per tick and is cleared on unmount', async () => {
  const realSet = globalThis.setInterval, realClear = globalThis.clearInterval, timers = new Map(), cleared = []; let next = 0;
  globalThis.setInterval = (callback, delay) => { const id = ++next; timers.set(id, { callback, delay }); return id; };
  globalThis.clearInterval = id => { cleared.push(id); timers.delete(id); };
  const m = manualSigner(), h = hookHarness();
  try {
    const mod = hookModule(h, m.signer), { useSignedCovers } = mod;
    assert.ok(mod.RENEW_CHECK_MS > 0 && mod.RENEW_CHECK_MS < 55 * 60 * 1000, 'checks more often than the 55-minute signature cache');
    const slice = [entry(1)];
    h.render(() => useSignedCovers(slice, 0));
    m.settle(m.calls[0], signedOf(1)); await tick();
    assert.equal(timers.size, 1);
    const [[id, timer]] = [...timers];
    assert.equal(timer.delay, mod.RENEW_CHECK_MS);
    h.render(() => useSignedCovers(slice, 0));
    assert.equal(timers.size, 1, 'one interval per mount, not per render');
    timer.callback();
    assert.equal(m.calls.length, 2, 'each tick force re-signs although the cover is held');
    assert.deepEqual(m.calls[1].ids, [slice[0].id]);
    m.settle(m.calls[1], signedOf('renewed')); await tick();
    assert.equal(h.render(() => useSignedCovers(slice, 0))[0].cover, 'https://signed.test/renewed', 'a different URL from the cache replaces the held one');
    timer.callback(); assert.equal(m.calls.length, 3, 'and again on the next tick');
    h.dispose();
    assert.deepEqual(cleared, [id]); assert.equal(timers.size, 0);
  } finally { globalThis.setInterval = realSet; globalThis.clearInterval = realClear; h.dispose(); }
});

test('useSignedCovers failure backoff: ordinary runs skip a path that failed within FAIL_BACKOFF_MS, retry after it, forced runs try at once', async () => {
  const realNow = Date.now; let now = 1_000_000; Date.now = () => now;
  const m = manualSigner(), h = hookHarness();
  try {
    const mod = hookModule(h, m.signer), { useSignedCovers } = mod;
    assert.equal(mod.FAIL_BACKOFF_MS, 60 * 1000);
    const [e1, e2] = [entry(1), entry(2)];
    h.render(() => useSignedCovers([e1], 0));
    m.settle(m.calls[0], { cover: null, coverThumbnail: null }); await tick();
    // A grown slice signs only the new journey; the failed one is inside its backoff.
    h.render(() => useSignedCovers([e1, e2], 0));
    assert.deepEqual(m.calls[1].ids, [e2.id]);
    m.settle(m.calls[1], signedOf(2)); await tick();
    now += mod.FAIL_BACKOFF_MS - 1;
    h.render(() => useSignedCovers([e1, e2, ], 0)); // same objects, new array: an ordinary run
    assert.equal(m.calls.length, 2, 'still backing off 1 ms before the end');
    now += 1;
    h.render(() => useSignedCovers([e2, e1], 0));
    assert.equal(m.calls.length, 3, 'signed again once the backoff has passed');
    assert.deepEqual(m.calls[2].ids, [e1.id]);
    m.settle(m.calls[2], { cover: null, coverThumbnail: null }); await tick();
    // Failed again just now: ordinary runs skip it, a retry change (forced) tries immediately.
    h.render(() => useSignedCovers([e1, e2], 0));
    assert.equal(m.calls.length, 3);
    h.render(() => useSignedCovers([e1, e2], 1));
    assert.equal(m.calls.length, 4, 'forced run ignores the backoff');
    assert.ok(m.calls[3].ids.includes(e1.id));
    m.settle(m.calls[3], journey => signedOf(journey.id.slice(-1))); await tick();
    // Success: the cover is held, nothing further is requested.
    assert.equal(h.render(() => useSignedCovers([e1, e2], 1))[0].cover, 'https://signed.test/1');
    now += 10 * mod.FAIL_BACKOFF_MS;
    h.render(() => useSignedCovers([e2, e1], 1));
    assert.equal(m.calls.length, 4);
    // A list refresh (new objects) is also forced.
    const f1 = { ...entry(5) }; h.render(() => useSignedCovers([f1], 1)); m.settle(m.calls[4], { cover: null, coverThumbnail: null }); await tick();
    h.render(() => useSignedCovers([{ ...f1 }], 1));
    assert.equal(m.calls.length, 6, 'a list refresh is forced too');
  } finally { Date.now = realNow; h.dispose(); }
});

test('useSignedCovers: cleanup clears pending, so a remount re-signs paths that were pending, and the aborted run is ignored', async () => {
  const m = manualSigner(), h = hookHarness(), useSignedCovers = hook(h, m.signer);
  try {
    const slice = [entry(1), entry(2)];
    h.render(() => useSignedCovers(slice, 0));
    assert.equal(m.calls.length, 1);
    h.remount();
    assert.equal(m.calls[0].abort.aborted, true, 'the first mount signal is aborted by cleanup');
    assert.equal(m.calls.length, 2, 'the same paths are signed again after the remount');
    assert.deepEqual(m.calls[1].ids, slice.map(journey => journey.id));
    assert.notEqual(m.calls[1].abort, m.calls[0].abort);
    assert.equal(m.calls[1].abort.aborted, false);
    m.settle(m.calls[0], signedOf('stale')); await tick();
    assert.equal(h.render(() => useSignedCovers(slice, 0))[0].cover, null, 'result of the aborted run is ignored');
    m.settle(m.calls[1], signedOf('fresh')); await tick();
    assert.equal(h.render(() => useSignedCovers(slice, 0))[0].cover, 'https://signed.test/fresh');
  } finally { h.dispose(); }
});

test('useSignedCovers merges per field: a failed thumbnail re-sign keeps the working thumbnail (and the reverse)', async () => {
  const m = manualSigner(), h = hookHarness(), useSignedCovers = hook(h, m.signer);
  try {
    const slice = [entry(1)];
    h.render(() => useSignedCovers(slice, 0));
    m.settle(m.calls[0], signedOf('a')); await tick();
    h.render(() => useSignedCovers(slice, 1));
    m.settle(m.calls[1], { cover: 'https://signed.test/b', coverThumbnail: null }); await tick();
    let out = h.render(() => useSignedCovers(slice, 1))[0];
    assert.equal(out.cover, 'https://signed.test/b', 'new cover');
    assert.equal(out.coverThumbnail, 'https://signed.test/a-t', 'working thumbnail kept');
    h.render(() => useSignedCovers(slice, 2));
    m.settle(m.calls[2], { cover: null, coverThumbnail: 'https://signed.test/c-t' }); await tick();
    out = h.render(() => useSignedCovers(slice, 2))[0];
    assert.equal(out.cover, 'https://signed.test/b', 'working cover kept');
    assert.equal(out.coverThumbnail, 'https://signed.test/c-t');
  } finally { h.dispose(); }
});

test('useSignedCovers does not call the signer when no journey has a coverPath', async () => {
  let calls = 0;
  const h = hookHarness(), useSignedCovers = hook(h, async () => { calls++; return []; });
  try {
    h.render(() => useSignedCovers([{ id: uid(1), cover: 'https://images.test/x.jpg', stops: [] }], 0));
    h.render(() => useSignedCovers([], 0));
    await tick();
    assert.equal(calls, 0);
  } finally { h.dispose(); }
});

// ---- screens freeze when blurred ----
test('the root stack freezes the Home screens (index and discover) when blurred, and only those', () => {
  const layout = readFileSync('src/app/_layout.tsx', 'utf8');
  assert.match(layout, /<Stack\.Screen name="index" options=\{\{ freezeOnBlur: true \}\} \/>/);
  assert.match(layout, /<Stack\.Screen name="discover" options=\{\{ freezeOnBlur: true \}\} \/>/);
  assert.equal((layout.match(/freezeOnBlur/g) ?? []).length, 2, 'no other screen is frozen');
  assert.ok(!/screenOptions=\{\{[^}]*freezeOnBlur/.test(layout), 'not a global default');
});

// ---- globe: country labels stop growing at the world view ----
test('the country-label layer is limited by maxZoomLevel 1', () => {
  const globe = readFileSync('src/components/discovery/globe/native-globe.tsx', 'utf8');
  assert.match(globe, /maxZoomLevel=\{1\}/);
});
