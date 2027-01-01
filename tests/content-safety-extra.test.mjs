import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';

// Synthetic data only. Relative imports load for real unless replaced; other imports must be given.
function load(path, mocks = {}) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  new Function('require', 'exports', code)(name => {
    if (name in mocks) return mocks[name];
    assert.ok(name.startsWith('.'), 'Unexpected dependency ' + name + ' from ' + path);
    return load(join(dirname(path), name) + '.ts', mocks);
  }, exports);
  return exports;
}
const id = n => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, '0')}`;
const A = id(1), B = id(2), X = id(3), Y = id(4);
const tick = async (times = 4) => { for (let i = 0; i < times; i++) await new Promise(resolve => setImmediate(resolve)); };
const person = (userId, name = 'Sample Person') => ({ id: userId, username: 'sample_x', displayName: name, blockedAt: null });
const signal = () => new AbortController().signal;
const unconfirmed = 'Couldn’t confirm that. Please retry.';

function memory(initial = {}) {
  const data = new Map(Object.entries(initial));
  return { data, getItem: async key => data.get(key) ?? null, setItem: async (key, value) => { data.set(key, value); }, removeItem: async key => { data.delete(key); } };
}

// A Supabase stand-in whose signed-in account can change while a call is in flight.
function fakeClient(respond) {
  let user = A;
  const listeners = new Set(), calls = [];
  const client = {
    auth: {
      onAuthStateChange: fn => { listeners.add(fn); return { data: { subscription: { unsubscribe: () => listeners.delete(fn) } } }; },
      getUser: async () => ({ data: { user: user ? { id: user } : null }, error: null }),
    },
    rpc: (name, args) => ({ abortSignal: async () => { calls.push([name, args]); return respond(name, args, user); } }),
  };
  return { client, calls, listeners, switchTo: next => { user = next; [...listeners].forEach(fn => fn(next ? 'SIGNED_IN' : 'SIGNED_OUT', next ? { user: { id: next } } : null)); } };
}
const ok = data => ({ data, error: null });
const fail = (code, message = 'x') => ({ data: null, error: { code, message } });

// ---- 1. Account switches and device storage ----

const safetyWith = (fake, storage) => load('src/lib/safety/blocked-list.ts', { '../supabase/client': { supabase: fake.client }, '@react-native-async-storage/async-storage': storage });

for (const next of [B, null]) {
  test(`account ${next ? 'switch' : 'sign-out'} during a block: it rejects and nothing is applied or stored`, async () => {
    let release;
    const fake = fakeClient(name => name === 'list_blocked_users' ? ok([]) : new Promise(resolve => { release = resolve; }));
    const storage = memory(), list = safetyWith(fake, storage);
    list.blockedStore.activate(A); await tick();
    const pending = list.setUserBlocked(A, person(X), true);
    const rejected = assert.rejects(pending, { message: unconfirmed });
    await tick();
    fake.switchTo(next); list.blockedStore.activate(next);
    release(ok({ state: 'blocked' })); await rejected; await tick();
    assert.equal(list.blockedStore.get(A).ids.size, 0);
    if (next) assert.equal(list.blockedStore.get(next).ids.size, 0);
    assert.ok(![...storage.data.values()].some(value => value.includes(X)));
    assert.equal(fake.listeners.size, 0, 'subscriptions removed');
  });
}

test('account switch during a list load: the late answer is neither shown nor stored for either account', async () => {
  const waiting = [];
  const fake = fakeClient(() => new Promise(resolve => waiting.push(resolve)));
  const storage = memory(), list = safetyWith(fake, storage);
  list.blockedStore.activate(A); await tick();
  fake.switchTo(B); list.blockedStore.activate(B); await tick();
  waiting[0](ok([person(X)])); await tick();
  assert.equal(list.blockedStore.get(B).ids.size, 0);
  assert.equal(storage.data.size, 0);
  waiting[1](ok([person(Y)])); await tick();
  assert.deepEqual([...list.blockedStore.get(B).ids], [Y]);
  assert.deepEqual([...storage.data.keys()], ['safety.blocked.v1.' + B]);
});

test('account switch during report and accept: both reject, and no acceptance is cached for anyone', async () => {
  for (const operation of [
    port => port.report('profile', X, 'spam', 'synthetic note', signal()),
    port => port.acceptTerms(1, signal()),
  ]) {
    let release;
    const fake = fakeClient(() => new Promise(resolve => { release = resolve; }));
    const { safetyPort } = load('src/lib/safety/queries.ts', { '../supabase/client': { supabase: fake.client } });
    const rejected = assert.rejects(operation(safetyPort(A)), { message: unconfirmed });
    await tick(); fake.switchTo(B); release(ok({ reported: true, requiredVersion: 1, accepted: true })); await rejected;
  }
  let release;
  const fake = fakeClient(() => new Promise(resolve => { release = resolve; }));
  const queries = load('src/lib/safety/queries.ts', { '../supabase/client': { supabase: fake.client } });
  const { createTermsCheck } = load('src/lib/safety/terms.ts', { '../supabase/client': { supabase: fake.client } });
  const storage = memory();
  const pending = createTermsCheck(A, queries.safetyPort(A), storage).accept(1, signal());
  await tick(); fake.switchTo(B); release(ok({ requiredVersion: 1, accepted: true }));
  assert.equal((await pending).kind, 'required');
  assert.equal(storage.data.size, 0);
});

test('a port bound to A sends nothing once B is signed in', async () => {
  const fake = fakeClient(() => ok({}));
  const { safetyPort } = load('src/lib/safety/queries.ts', { '../supabase/client': { supabase: fake.client } });
  const port = safetyPort(A);
  fake.switchTo(B);
  await assert.rejects(port.report('journey', X, 'spam', null, signal()), { message: 'Sign in to continue.' });
  await assert.rejects(port.setBlocked(X, true, signal()), { message: 'Sign in to continue.' });
  await assert.rejects(port.blocked(signal()), { message: 'Sign in to continue.' });
  assert.equal(fake.calls.length, 0);
});

test('corrupted or unreadable device storage is ignored and does not break a later load', async () => {
  const { createBlockedStore } = load('src/lib/safety/blocked-store.ts');
  for (const saved of ['{', 'null', '{}', '"text"', '[null]', '[1]', '[{"id":"nope"}]',
    JSON.stringify([person(X), person(X)]), JSON.stringify([person(X), { id: Y }])]) {
    let server;
    const store = createBlockedStore(() => new Promise(resolve => { server = resolve; }), memory({ ['safety.blocked.v1.' + A]: saved }));
    store.activate(A); await tick();
    assert.equal(store.get(A).ids.size, 0, saved);
    assert.equal(store.get(A).ready, false, saved);
    server([person(Y)]); await tick();
    assert.deepEqual([...store.get(A).ids], [Y], saved);
  }
  const broken = { getItem: async () => { throw new Error('disk'); }, setItem: async () => { throw new Error('disk'); } };
  const store = createBlockedStore(async () => [person(X)], broken);
  store.activate(A); await tick();
  assert.deepEqual([...store.get(A).ids], [X]);
  store.activate('not-an-id');
  assert.equal(store.get('not-an-id').ids.size, 0);
});

test('a slow storage read cannot overwrite a newer server list, or restore into another account', async () => {
  const { createBlockedStore } = load('src/lib/safety/blocked-store.ts');
  const reads = [];
  const storage = { getItem: () => new Promise(resolve => reads.push(resolve)), setItem: async () => {} };
  const store = createBlockedStore(async userId => userId === A ? [person(Y)] : new Promise(() => {}), storage);
  store.activate(A); await tick();
  reads[0](JSON.stringify([person(X)])); await tick();
  assert.deepEqual([...store.get(A).ids], [Y]);
  store.activate(null); store.activate(B); store.activate(null); store.activate(B);
  reads[1](JSON.stringify([person(X)])); await tick();
  assert.equal(store.get(B).ids.size, 0);
});

// ---- A small hooks runtime for the safety components ----

const jsx = (type, props, key) => ({ type, props: props ?? {}, key });
const runtime = { 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' } };
const host = { ActivityIndicator: 'ActivityIndicator', Pressable: 'Pressable', Text: 'Text', TextInput: 'TextInput', View: 'View', Linking: {}, StyleSheet: { create: value => value } };
function hooks() {
  const slots = [], queue = [], cleanups = new Map();
  let cursor = 0;
  const changed = (a, b) => !a || !b || b.some((value, i) => !Object.is(value, a[i]));
  const react = {
    useState: initial => { const i = cursor++; if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial; return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }]; },
    useRef: initial => { const i = cursor++; return slots[i] ??= { current: initial }; },
    useCallback: (fn, deps) => { const i = cursor++; if (!slots[i] || changed(slots[i].deps, deps)) slots[i] = { fn, deps }; return slots[i].fn; },
    useMemo: (fn, deps) => { const i = cursor++; if (!slots[i] || changed(slots[i].deps, deps)) slots[i] = { value: fn(), deps }; return slots[i].value; },
    useEffect: (fn, deps) => { const i = cursor++; if (!(i in slots) || changed(slots[i], deps)) { slots[i] = deps; queue.push([i, fn]); } },
    useSyncExternalStore: (_subscribe, get) => get(),
  };
  return {
    react,
    render(component) {
      cursor = 0; queue.length = 0;
      const result = component();
      for (const [i, fn] of queue.splice(0)) { cleanups.get(i)?.(); cleanups.set(i, fn()); }
      return result;
    },
    unmount() { cleanups.forEach(fn => fn?.()); cleanups.clear(); },
  };
}
const nodes = node => Array.isArray(node) ? node.flatMap(nodes) : node && typeof node === 'object' ? [node, ...nodes(node.props?.children)] : [];
const expand = node => Array.isArray(node) ? node.map(expand) : !node || typeof node !== 'object' ? node
  : typeof node.type === 'function' ? expand(node.type(node.props)) : { ...node, props: { ...node.props, children: expand(node.props.children) } };
const option = (tree, label) => nodes(tree).find(n => n.props?.accessibilityLabel === label || (n.type === 'Option' && n.props.label === label));
const text = node => Array.isArray(node) ? node.map(text).join('') : node && typeof node === 'object' ? text(node.props?.children) : typeof node === 'string' || typeof node === 'number' ? String(node) : '';

// ---- 2. Terms gate ----

const termsLib = () => load('src/lib/safety/terms.ts', { '../supabase/client': { supabase: null } });
function gateFile(react, port, storage, extra = {}) {
  return load('src/components/safety/terms-gate.tsx', {
    react, ...runtime, 'react-native': { ...host, Alert: { alert: (...call) => extra.alerts?.push(call) } }, 'expo-router': extra.router ?? {}, '@react-native-async-storage/async-storage': storage,
    '@/components/journey/story-sheet': { StorySheet: 'StorySheet' }, '@/components/popup-sheet': { PopupSheet: 'PopupSheet' }, '@/lib/safety/queries': { safetyPort: () => port },
    '@/lib/safety/terms': termsLib(), '@/theme/mobile-theme': { theme: {} }, './parts': { Option: 'Option', safetyStyles: {} }, './policy-links': { PolicyLinks: 'PolicyLinks' },
  });
}
function gate(port, storage = memory()) {
  const h = hooks(), events = [];
  const { TermsGate } = gateFile(h.react, port, storage);
  let active = true;
  return {
    events, storage,
    setActive(value) { active = value; },
    async render() {
      let tree;
      for (let pass = 0; pass < 3; pass++) { tree = h.render(() => TermsGate({ userId: A, active, onAccepted: () => events.push('accepted'), onLeave: () => events.push('left') })); await tick(); }
      return tree;
    },
  };
}
const required = version => ({ requiredVersion: version, accepted: false });

test('terms gate: a cached old version is rechecked; a new required version shows the sheet and drops the cache', async () => {
  const view = gate({ termsStatus: async () => required(2) }, memory({ ['safety.terms.v1.' + A]: '1' }));
  const tree = await view.render();
  assert.ok(option(tree, 'Accept'));
  assert.equal(view.storage.data.size, 0);
  assert.deepEqual(view.events, []);
});

test('terms gate: blur hides it and aborts an accept; the late answer does not run the action', async () => {
  let release, aborted;
  const view = gate({ termsStatus: async () => required(1), acceptTerms: (_version, abort) => { aborted = abort; return new Promise(resolve => { release = resolve; }); } });
  option(await view.render(), 'Accept').props.onPress(); await tick();
  let tree = await view.render();
  assert.equal(option(tree, 'Saving…').props.disabled, true);
  assert.equal(option(tree, 'Not now').props.disabled, true);
  view.setActive(false);
  assert.equal(await view.render(), null);
  assert.equal(aborted.aborted, true);
  release({ requiredVersion: 1, accepted: true }); await tick();
  assert.deepEqual(view.events, []);
  view.setActive(true);
  tree = await view.render();
  assert.equal(option(tree, 'Accept').props.disabled, false, 'not stuck on Saving');
});

test('terms gate: version changed mid-accept asks again with the new version; a failed reload offers only retry', async () => {
  let version = 1, offline = false;
  const sent = [];
  const port = {
    termsStatus: async () => { if (offline) throw new Error('Couldn’t load that. Please retry.'); return required(version); },
    acceptTerms: async value => { sent.push(value); if (value !== version) throw new Error('Terms version changed'); return { requiredVersion: version, accepted: true }; },
  };
  const view = gate(port);
  let tree = await view.render();
  version = 2;
  option(tree, 'Accept').props.onPress(); tree = await view.render();
  assert.match(text(tree), /terms have changed/);
  option(tree, 'Accept').props.onPress(); tree = await view.render();
  assert.equal(tree, null);
  assert.deepEqual(sent, [1, 2]);

  version = 1; offline = false;
  const second = gate(port);
  tree = await second.render();
  version = 2; offline = true;
  option(tree, 'Accept').props.onPress(); tree = await second.render();
  assert.ok(option(tree, 'Try again'));
  assert.equal(option(tree, 'Accept'), undefined);
  assert.deepEqual(second.events, []);
});

test('terms gate: a failed accept keeps the sheet, shows the message and caches nothing', async () => {
  const view = gate({ termsStatus: async () => required(1), acceptTerms: async () => { throw new Error(unconfirmed); } });
  option(await view.render(), 'Accept').props.onPress();
  const tree = await view.render();
  assert.ok(text(tree).includes(unconfirmed));
  assert.equal(option(tree, 'Accept').props.disabled, false);
  assert.equal(view.storage.data.size, 0);
});

test('terms gate: two taps before the next render send one accept', async () => {
  let calls = 0;
  const view = gate({ termsStatus: async () => required(1), acceptTerms: () => { calls++; return new Promise(() => {}); } });
  const accept = option(await view.render(), 'Accept');
  accept.props.onPress(); accept.props.onPress(); await tick();
  assert.equal(calls, 1);
});

test('useTermsGate: Not now never runs the action, Accept runs it once, another account never runs it', async () => {
  const h = hooks();
  const { useTermsGate, TermsGate } = gateFile(h.react, {}, memory());
  let user = A, ran = 0;
  const render = () => h.render(() => useTermsGate(user));
  render().require(() => { ran++; });
  let result = render();
  assert.equal(result.open, true); assert.equal(result.sheet.type, TermsGate);
  result.sheet.props.onLeave();
  result = render();
  assert.equal(result.open, false); assert.equal(ran, 0);
  result.require(() => { ran++; });
  render().sheet.props.onAccepted();
  assert.equal(ran, 1); assert.equal(render().open, false);
  render().require(() => { ran++; });
  user = B;
  assert.equal(render().open, false); assert.equal(render().sheet, null);
  user = undefined; render().require(() => { ran++; });
  assert.equal(render().open, false); assert.equal(ran, 1);
});

test('screen gate: active only while focused; Not now goes back, or to Home without history', async () => {
  for (const [canGoBack, expected] of [[true, ['back']], [false, ['replace /discover']]]) {
    const h = hooks(), moves = [];
    let blur;
    const router = { useRouter: () => ({ canGoBack: () => canGoBack, back: () => moves.push('back'), replace: to => moves.push('replace ' + to) }), useFocusEffect: fn => h.react.useEffect(() => { blur = fn(); }, [fn]) };
    const { ScreenTermsGate } = gateFile(h.react, {}, memory(), { router });
    h.render(() => ScreenTermsGate({ userId: A }));
    let element = h.render(() => ScreenTermsGate({ userId: A }));
    assert.equal(element.props.active, true);
    element.props.onLeave(); assert.deepEqual(moves, expected);
    blur();
    element = h.render(() => ScreenTermsGate({ userId: A }));
    assert.equal(element.props.active, false);
  }
});

test('posting screens mount the gate; every remix entry goes through the gated copy', () => {
  const source = path => readFileSync(path, 'utf8');
  // The gate is a sibling of the editor, which is keyed by the user id: the same key makes React recreate both in a loop.
  assert.match(source('src/app/create.tsx'), /<ScreenTermsGate key=\{'terms-' \+ auth\.session\.user\.id\} userId=\{auth\.session\.user\.id\}/);
  assert.match(source('src/app/profile/edit.tsx'), /<ScreenTermsGate key=\{'terms-' \+ id\}/);
  assert.match(source('src/app/profile/edit.tsx'), /<ScreenTermsGate /);
  const options = source('src/components/journey/journey-options.tsx');
  assert.equal(options.match(/remixJourney\(/g).length, 1);
  assert.match(options, /requireTerms\(\(\) => \{[\s\S]*?remixJourney\(id, userId\)/);
  assert.equal(options.match(/\{terms\.sheet\}/g).length, 2, 'rail and card variants');
});

// ---- 3. Filtering ----

test('creator ids match whatever their case; entries without a creator stay', () => {
  const discovery = load('src/lib/discovery/model.ts');
  const upper = X.toUpperCase();
  const entries = [{ journey: { id: id(11) }, creatorId: null }, { journey: { id: id(12) }, creatorId: X }];
  assert.deepEqual(discovery.discoveryJourneys(entries, A.toUpperCase(), '', new Set([X])).map(j => j.id), [id(11)]);
  assert.equal(discovery.discoveryViewer({ loading: false, error: null, session: { user: { id: upper } } }, false).id, X);
});

test('a mixed-case server list is lowercased, and unblocking with any case removes it', async () => {
  const { createBlockedStore } = load('src/lib/safety/blocked-store.ts');
  const model = load('src/lib/safety/model.ts');
  let server = [person(X.toUpperCase())];
  const store = createBlockedStore(async () => model.normalizeBlockedList(server), memory());
  store.activate(A); await tick();
  assert.deepEqual([...store.get(A).ids], [X]);
  server = [];
  store.apply(A, person(X.toUpperCase()), false);
  assert.equal(store.get(A).ids.size, 0);
  assert.equal(model.normalizeBlockedList([person(X), person(X.toUpperCase())]), null, 'same person twice');
});

test('store: first load failure without a saved list is ready with an error, then recovers on the next activate', async () => {
  const { createBlockedStore } = load('src/lib/safety/blocked-store.ts');
  let offline = true;
  const storage = memory();
  const store = createBlockedStore(async () => { if (offline) throw new Error('offline'); return []; }, storage);
  store.activate(A); await tick();
  assert.equal(store.get(A).ready, true); assert.equal(store.get(A).error, 'offline'); assert.equal(store.get(A).ids.size, 0);
  assert.equal(storage.data.size, 0, 'a failure is not saved as an empty list');
  offline = false; store.activate(A); await tick();
  assert.equal(store.get(A).error, null); assert.equal(storage.data.get('safety.blocked.v1.' + A), '[]');
});

function viewerHarness() {
  const h = hooks();
  const state = { auth: { loading: false, error: null, session: { user: { id: A } } }, list: { ready: false, ids: new Set() } };
  const { useDiscoveryViewer } = load('src/hooks/use-discovery-viewer.ts', {
    react: h.react, './session-context': { useSessionState: () => state.auth }, './use-blocked-creators': { useBlockedCreators: () => state.list },
    '@/lib/discovery/model': load('src/lib/discovery/model.ts'),
  });
  return { state, render: () => h.render(useDiscoveryViewer) };
}

test('viewer: held until the block list is known, then updates on block and unblock without a reload', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const view = viewerHarness();
  assert.equal(view.render().pending, true);
  view.state.list = { ready: true, ids: new Set([X]) };
  assert.deepEqual([view.render().pending, [...view.render().blocked]], [false, [X]]);
  view.state.list = { ready: true, ids: new Set() };
  assert.equal(view.render().blocked, undefined);
});

test('viewer: after a timeout, the next account is still held until its own block list is known', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const view = viewerHarness();
  view.render(); t.mock.timers.tick(4000);
  assert.equal(view.render().pending, false);
  view.state.auth = { loading: false, error: null, session: { user: { id: B } } };
  view.state.list = { ready: false, ids: new Set() };
  assert.equal(view.render().pending, true);
});

test('Saved drops blocked creators before signing photos, matching upper-case server ids', async () => {
  const signed = [];
  const row = (n, creator) => ({ id: id(n), title: 'Sample journey', traveler_type: 'solo', status: 'published', saved: true, is_demo: false, creator_id: creator, stops: [] });
  const rows = [row(11, X.toUpperCase()), row(12, Y.toUpperCase()), row(13, null)];
  const model = load('src/lib/discovery/model.ts', { '../../types/journey': { travelerTypes: ['solo', 'couple', 'friends', 'family'] } });
  const { loadSavedJourneys } = load('src/lib/social/saved-queries.ts', {
    '../supabase/client': { supabase: { auth: fakeClient(() => null).client.auth, rpc: () => ({ range: () => ({ abortSignal: async () => ok(rows) }) }) } },
    '../discovery/model': model, '../safety/blocked-list': { blockedIds: () => new Set([X]) },
    '../discovery/queries': { resolvePhotos: async list => { signed.push(...list.map(j => j.id)); return list; } },
  });
  const result = await loadSavedJourneys(A, signal());
  assert.deepEqual(signed, [id(12), id(13)]);
  assert.equal(result[0].creatorId, Y);
});

// ---- 4. Block ----

test('block retry: only for block (not unblock), never for other writes', async () => {
  for (const [operation, expected] of [
    [port => port.setBlocked(X, false, signal()), 1],
    [port => port.report('profile', X, 'spam', null, signal()), 1],
    [port => port.acceptTerms(1, signal()), 1],
    [port => port.setBlocked(X, true, signal()), 2],
  ]) {
    const fake = fakeClient(() => fail('40P01'));
    const { safetyPort } = load('src/lib/safety/queries.ts', { '../supabase/client': { supabase: fake.client } });
    await assert.rejects(operation(safetyPort(A)), { message: unconfirmed });
    assert.equal(fake.calls.length, expected);
  }
});

test('block timeout: rejects after 15 s and nothing shows as blocked, even if the server answers later', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let release;
  const fake = fakeClient(name => name === 'list_blocked_users' ? ok([]) : new Promise(resolve => { release = resolve; }));
  const storage = memory(), list = safetyWith(fake, storage);
  list.blockedStore.activate(A); await tick();
  const rejected = assert.rejects(list.setUserBlocked(A, person(X), true), { message: unconfirmed });
  await tick(); t.mock.timers.tick(15000); await rejected;
  release(ok({ state: 'blocked' })); await tick();
  assert.equal(list.blockedStore.get(A).ids.size, 0);
  assert.equal(fake.calls.filter(call => call[0] === 'mutate_chat').length, 1);
});

test('block: a missing or unknown state is unconfirmed', async () => {
  for (const data of [null, {}, { state: 'done' }, []]) {
    const fake = fakeClient(() => ok(data));
    const { safetyPort } = load('src/lib/safety/queries.ts', { '../supabase/client': { supabase: fake.client } });
    await assert.rejects(safetyPort(A).setBlocked(X, true, signal()), { message: unconfirmed });
  }
});

test('block: a success answer that is not "blocked" is not shown as blocked', async () => {
  const fake = fakeClient(() => ok({ state: 'active' }));
  const { safetyPort } = load('src/lib/safety/queries.ts', { '../supabase/client': { supabase: fake.client } });
  await assert.rejects(safetyPort(A).setBlocked(X, true, signal()));
});

function sheetHarness({ setUserBlocked = async () => {}, port = {}, initial = 'block' } = {}) {
  const h = hooks(), events = [];
  const parts = { Option: 'Option', safetyStyles: {} };
  const { SafetySheet } = load('src/components/safety/safety-sheet.tsx', {
    react: h.react, ...runtime, 'react-native': host, '@/components/journey/story-sheet': { StorySheet: 'StorySheet' }, '@/components/popup-sheet': { PopupSheet: 'PopupSheet' },
    '@/hooks/use-blocked-creators': {}, '@/lib/safety/blocked-list': { setUserBlocked }, '@/lib/safety/queries': { safetyPort: () => port },
    './parts': parts, './block-confirm': { BlockConfirm: 'BlockConfirm' }, './report-form': { ReportForm: 'ReportForm' },
  });
  const render = () => h.render(() => SafetySheet({ userId: A, initial, kind: 'profile', targetId: X, name: 'Sample', person: person(X),
    onClose: () => events.push('closed'), onBlocked: () => events.push('blocked') }));
  return { h, events, render, find: type => nodes(render()).find(n => n.type === type) };
}

test('sheet: a double tap on Block sends one request and cannot be closed while busy', async () => {
  let calls = 0, release;
  const sheet = sheetHarness({ setUserBlocked: () => { calls++; return new Promise(resolve => { release = resolve; }); } });
  const confirm = sheet.find('BlockConfirm');
  confirm.props.onBlock(); confirm.props.onBlock();
  assert.equal(calls, 1);
  sheet.render().props.onClose();
  assert.deepEqual(sheet.events, []);
  release(); await tick();
  assert.deepEqual(sheet.events, ['closed', 'blocked']);
});

test('sheet: a failed block stays open with the message; retry works', async () => {
  let offline = true;
  const sheet = sheetHarness({ setUserBlocked: async () => { if (offline) throw new Error(unconfirmed); } });
  sheet.find('BlockConfirm').props.onBlock(); await tick();
  assert.ok(text(sheet.render()).includes(unconfirmed));
  assert.deepEqual(sheet.events, []);
  offline = false; sheet.find('BlockConfirm').props.onBlock(); await tick();
  assert.deepEqual(sheet.events, ['closed', 'blocked']);
});

// ---- 5. Report ----

test('report: a double send is one request; the rate limit text is shown and the typed report is kept', async () => {
  let calls = 0;
  const limit = 'Too many reports. Please try later.';
  const sheet = sheetHarness({ initial: 'report', port: { report: async () => { calls++; throw new Error(limit); } } });
  sheet.find('ReportForm').props.onReason('spam');
  sheet.find('ReportForm').props.onDetails('synthetic note');
  const form = sheet.find('ReportForm');
  form.props.onSend('spam', 'synthetic note'); form.props.onSend('spam', 'synthetic note'); await tick();
  assert.equal(calls, 1);
  assert.ok(text(sheet.render()).includes(limit));
  assert.equal(sheet.find('ReportForm').props.details, 'synthetic note');
  const fresh = sheetHarness({ initial: 'report' }).find('ReportForm');
  assert.deepEqual([fresh.props.reason, fresh.props.details], [null, ''], 'a new mount starts empty');
});

test('report: 500 characters pass, 501 are refused; report text never reaches errors or the console', async t => {
  const logged = [];
  for (const method of ['log', 'info', 'warn', 'error', 'debug']) t.mock.method(console, method, (...args) => logged.push(args));
  const secret = 'SYNTHETIC-REPORT-TEXT';
  const run = async (respond, details) => {
    const fake = fakeClient(respond);
    const { safetyPort } = load('src/lib/safety/queries.ts', { '../supabase/client': { supabase: fake.client } });
    let message = null;
    try { await safetyPort(A).report('journey', X, 'other', details, signal()); } catch (reason) { message = reason.message; assert.equal(reason.cause, undefined); }
    return { calls: fake.calls.length, message };
  };
  assert.deepEqual(await run(() => ok({ reported: true }), 'x'.repeat(500)), { calls: 1, message: null });
  assert.deepEqual(await run(() => ok({ reported: true }), 'x'.repeat(501)), { calls: 0, message: 'Invalid safety action.' });
  for (const respond of [() => fail('XX000', secret), () => { throw new Error(secret); }, () => ok({ reported: false, note: secret })]) {
    assert.deepEqual(await run(respond, secret), { calls: 1, message: unconfirmed });
  }
  assert.deepEqual(logged, []);
});

// ---- 6. Legal links ----

test('legal links: a missing or unsafe origin gives no URL and nothing opens', async () => {
  const links = load('src/lib/safety/links.ts', { '../supabase/client': {} });
  for (const origin of ['', '   ', 'www.example.test', 'http://www.example.test', 'https://localhost', 'https://app.localhost', 'https://box.local',
    'https://192.168.1.10', 'https://[::1]', 'https://intranet', 'https://www.example.test:8443', 'https://www.example.test/app',
    'https://www.example.test?x=1', 'https://www.example.test#x', 'https://user:pw@www.example.test', 'javascript:alert(1)']) {
    const message = await links.openPolicy('privacy', async () => assert.fail('opened for ' + origin), origin);
    assert.match(message, /isn’t available in this build/, origin);
  }
  const before = process.env.EXPO_PUBLIC_SITE_URL;
  try {
    delete process.env.EXPO_PUBLIC_SITE_URL;
    assert.match(await links.openPolicy('terms', async () => assert.fail('opened')), /Terms of Service/);
  } finally { if (before !== undefined) process.env.EXPO_PUBLIC_SITE_URL = before; }
});

// ---- 7. Chat menu wording and flow, as on origin/develop ----

test('chat menu: same wording and flow after sharing the safety parts', async () => {
  const h = hooks(), sent = [], closed = [];
  const native = { 'react-native': host, '@/components/discovery/ui': { colors: {} }, '@/theme/dark-pilot': { darkPilotStyles: value => value } };
  const common = { react: h.react, ...runtime, ...native };
  const parts = load('src/components/safety/parts.tsx', common);
  const { ChatMenu } = load('src/components/chat/chat-menu.tsx', {
    ...common, '@/components/journey/story-sheet': { StorySheet: 'StorySheet' }, '@/components/popup-sheet': { PopupSheet: 'PopupSheet' }, '@/components/safety/parts': parts,
    '@/components/safety/block-confirm': load('src/components/safety/block-confirm.tsx', { ...common, './parts': parts }),
    '@/components/safety/report-form': load('src/components/safety/report-form.tsx', { ...common, './parts': parts }),
  });
  let state = 'active', succeed = false;
  const render = () => expand(h.render(() => ChatMenu({ visible: true, peerName: 'Sample', state, busy: false, error: null, onClose: () => closed.push(1),
    onBlock: async () => { sent.push('block'); return succeed; }, onUnblock: async () => { sent.push('unblock'); return succeed; },
    onReport: async (reason, details) => { sent.push([reason, details]); return succeed; } })));
  const press = async label => { option(render(), label).props.onPress(); await tick(); };

  assert.equal(render().props.title, 'Chat options');
  await press('Block Sample');
  assert.equal(render().props.title, 'Chat options');
  assert.match(text(render()), /^Sample won’t be able to message you, and you won’t see new messages from them\. They aren’t told\. You can unblock later from this menu\./);
  await press('Block');
  assert.equal(closed.length, 0, 'a failed block keeps the menu open');
  await press('Cancel');
  await press('Report this chat');
  assert.equal(render().props.title, 'Report chat');
  assert.match(text(render()), /What’s wrong with this chat\? We review reports; Sample isn’t told who reported\./);
  assert.deepEqual(nodes(render()).filter(n => n.props?.accessibilityRole === 'radio').map(text), ['Spam', 'Harassment', 'Inappropriate', 'Something else']);
  assert.equal(option(render(), 'Send report').props.disabled, true);
  nodes(render()).filter(n => n.props?.accessibilityRole === 'radio')[3].props.onPress();
  const input = nodes(render()).find(n => n.type === 'TextInput');
  assert.deepEqual([input.props.maxLength, input.props.placeholder], [500, 'Add details (optional)']);
  input.props.onChangeText('  synthetic note  ');
  await press('Send report');
  assert.ok(option(render(), 'Send report'), 'a failed send stays on the form');
  succeed = true;
  await press('Send report');
  assert.match(text(render()), /Thanks\. Your report was sent\. You can also block Sample from Chat options\./);
  assert.deepEqual(sent, ['block', ['other', 'synthetic note'], ['other', 'synthetic note']]);
  await press('Done');
  assert.equal(closed.length, 1);
  state = 'blocked';
  await press('Unblock Sample');
  assert.equal(sent.at(-1), 'unblock');
  assert.equal(closed.length, 2);
});

// ---- Review fixes: leaving through the gate, late remix, failed changes, sign-out ----

function screenGate(port) {
  const h = hooks(), moves = [], alerts = [], controlRef = { current: {} };
  let blur, props;
  const router = { useRouter: () => ({ canGoBack: () => true, back: () => moves.push('back'), replace: to => moves.push(to) }), useFocusEffect: fn => h.react.useEffect(() => { blur = fn(); }, [fn]) };
  const file = gateFile(h.react, port, memory(), { router });
  const gateHooks = hooks();
  const inner = gateFile(gateHooks.react, port, memory(), { router, alerts });
  const render = async () => {
    let tree;
    for (let pass = 0; pass < 3; pass++) {
      props = h.render(() => file.ScreenTermsGate({ userId: A, controlRef })).props;
      tree = gateHooks.render(() => inner.TermsGate(props)); await tick();
    }
    return tree;
  };
  return { moves, alerts, controlRef, render, blur: () => blur() };
}
const notNow = tree => nodes(tree, 'Option').find(node => node.props.label === 'Not now');

test('screen gate: work that cannot be kept stays on screen; only the sheet closes and writes stay blocked', async () => {
  const gateOn = screenGate({ termsStatus: async () => required('v1') });
  gateOn.controlRef.current.keep = () => false;
  let tree = await gateOn.render();
  notNow(tree).props.onPress();
  assert.equal(await gateOn.render(), null); assert.deepEqual(gateOn.moves, []);
  assert.equal(gateOn.controlRef.current.allowed(), false);
  assert.ok(notNow(await gateOn.render()), 'a blocked save shows the terms again');
});

test('screen gate: kept work leaves once, even on a double tap, and an offline check behaves the same', async () => {
  const gateOn = screenGate({ termsStatus: async () => { throw new Error('offline'); } });
  let keeps = 0;
  gateOn.controlRef.current.keep = async () => { keeps++; return true; };
  const tree = await gateOn.render();
  assert.equal(gateOn.controlRef.current.allowed(), false);
  notNow(tree).props.onPress(); notNow(tree).props.onPress(); await tick();
  assert.deepEqual(gateOn.moves, ['back']); assert.equal(keeps, 1);
});

test('screen gate: writes are blocked during a silent recheck and allowed once accepted', async () => {
  let release, calls = 0;
  const gateOn = screenGate({ termsStatus: () => ++calls === 1 ? Promise.resolve({ requiredVersion: 'v1', accepted: true }) : new Promise(resolve => { release = resolve; }) });
  await gateOn.render();
  assert.equal(gateOn.controlRef.current.allowed(), true);
  gateOn.blur(); await gateOn.render();
  assert.equal(gateOn.controlRef.current.allowed(), false);
  release?.({ requiredVersion: 'v1', accepted: true });
});

test('useTermsGate: cancel drops a pending action so it can never run', () => {
  const h = hooks();
  const { useTermsGate } = gateFile(h.react, {}, memory());
  let ran = 0;
  const render = () => h.render(() => useTermsGate(A));
  render().require(() => { ran++; });
  assert.equal(render().open, true);
  render().cancel();
  assert.deepEqual([render().open, render().sheet, ran], [false, null, 0]);
});

for (const blocked of [true, false]) {
  test(`${blocked ? 'block' : 'unblock'}: an unconfirmed answer rereads the list and still rejects`, async () => {
    let server = [];
    const fake = fakeClient(name => name === 'list_blocked_users' ? ok(server) : (server = blocked ? [{ id: X, username: 'sample_x', displayName: 'Sample', blockedAt: null }] : [], fail('XX000')));
    server = blocked ? [] : [{ id: X, username: 'sample_x', displayName: 'Sample', blockedAt: null }];
    const list = safetyWith(fake, memory());
    list.blockedStore.activate(A); await tick();
    await assert.rejects(list.setUserBlocked(A, person(X), blocked), { message: unconfirmed });
    await tick();
    assert.equal(list.blockedStore.get(A).ids.has(X), blocked);
  });
}

test('chat menu block: applies at once without waiting for the list; a failure rereads it', async () => {
  let loads = 0;
  const fake = fakeClient(() => (++loads === 1 ? ok([]) : new Promise(() => {})));
  const list = safetyWith(fake, memory());
  list.blockedStore.activate(A); await tick();
  await list.changeChatBlock(A, true, async () => person(X), async () => {}); await tick();
  assert.equal(list.blockedStore.get(A).ids.has(X), true);
  const before = loads;
  await assert.rejects(list.changeChatBlock(A, false, async () => { throw new Error('no peer'); }, async () => { throw new Error('lost'); }), /lost/);
  await tick();
  assert.ok(loads > before);
});

test('sign-out: the saved block list is removed and a late write does not bring it back', async () => {
  const { createBlockedStore } = load('src/lib/safety/blocked-store.ts');
  const storage = memory();
  let release, hold = false;
  const slow = { ...storage, setItem: async (key, value) => { if (hold) await new Promise(resolve => { release = resolve; }); await storage.setItem(key, value); } };
  let answer;
  const store = createBlockedStore(() => new Promise(resolve => { answer = resolve; }), slow);
  hold = true; store.activate(A); answer([person(X)]); await tick();
  const cleared = store.clearUser(A);
  release(); await cleared; await tick();
  assert.equal(storage.data.size, 0);
  assert.equal(store.get(A).ids.size, 0);
  hold = false; store.activate(A); answer([person(Y)]); await tick();
  assert.equal(storage.data.size, 1, 'signing in again saves as before');
});

test('Saved hold: waits for the block list, gives up after 4 s, and holds again for another account', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = hooks();
  const { useBlockedHold } = load('src/hooks/use-blocked-creators.ts', { react: h.react, '@/lib/safety/blocked-list': {}, './session-context': {} });
  let user = A, ready = false;
  const render = () => h.render(() => useBlockedHold(user, ready));
  assert.equal(render(), true);
  t.mock.timers.tick(4000); assert.equal(render(), false);
  user = B; assert.equal(render(), true);
  ready = true; assert.equal(render(), false);
  user = null; ready = false; assert.equal(render(), false);
});

test('journey safety: an open report sheet does not carry over to another account', () => {
  const h = hooks();
  let user = A;
  const { JourneySafety } = load('src/components/safety/journey-safety.tsx', {
    react: h.react, ...runtime, 'react-native': host, 'expo-router': { useRouter: () => ({}) },
    '@/hooks/session-context': { useSessionState: () => ({ loading: false, session: { user: { id: user } } }) },
    './parts': { Option: 'Option', safetyStyles: {} }, './safety-sheet': { SafetySheet: 'SafetySheet' },
  });
  const render = () => h.render(() => JourneySafety({ journey: { id: id(9), creatorId: X, creatorName: 'Sample' } }));
  nodes(render()).find(n => n.type === 'Option').props.onPress();
  assert.equal(nodes(render()).filter(n => n.type === 'SafetySheet').length, 1);
  user = B;
  assert.equal(nodes(render()).filter(n => n.type === 'SafetySheet').length, 0);
});

test('screen gate: a save stopped by the gate says it was not saved; Not now stays silent', async () => {
  const accept = tree => nodes(tree, 'Option').find(node => node.props.label === 'Accept').props.onPress();
  const port = { termsStatus: async () => required('v1'), acceptTerms: async () => ({ requiredVersion: 'v1', accepted: true }) };
  const stopped = screenGate(port);
  await stopped.render(); stopped.controlRef.current.allowed();
  accept(await stopped.render()); await tick(); await stopped.render();
  assert.deepEqual(stopped.alerts.map(call => call[0]), ['Not saved yet']);
  assert.equal(stopped.controlRef.current.allowed(), true); assert.equal(stopped.alerts.length, 1);
  const plain = screenGate(port);
  accept(await plain.render()); await tick(); await plain.render();
  assert.equal(plain.alerts.length, 0, 'no save was tried');
  const left = screenGate(port);
  left.controlRef.current.keep = () => false;
  await left.render(); left.controlRef.current.allowed();
  notNow(await left.render()).props.onPress(); await left.render();
  assert.equal(left.alerts.length, 0);
});
