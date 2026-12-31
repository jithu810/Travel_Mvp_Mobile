import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';

// Relative imports load for real unless a test replaces them; packages must be given.
function load(path, mocks = {}) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  new Function('require', 'exports', code)(name => {
    if (name in mocks) return mocks[name];
    assert.ok(name.startsWith('.'), 'Unexpected dependency ' + name);
    return load(join(dirname(path), name) + '.ts', mocks);
  }, exports);
  return exports;
}
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const me = id(1), other = id(2), third = id(3);
const tick = () => new Promise(resolve => setImmediate(resolve));
const person = (userId, extra = {}) => ({ id: userId, username: 'traveler_x', displayName: 'Asha', blockedAt: null, ...extra });
const signal = () => new AbortController().signal;
const noClient = { '../supabase/client': { supabase: null } };
const model = load('src/lib/safety/model.ts');

function memory(initial = {}) {
  const data = new Map(Object.entries(initial));
  return { data, getItem: async key => data.get(key) ?? null, setItem: async (key, value) => { data.set(key, value); }, removeItem: async key => { data.delete(key); } };
}

test('normalizers accept only the contract shapes', () => {
  assert.equal(model.normalizeReportResult({ reported: true }), true);
  for (const bad of [null, {}, { reported: 'true' }, { reported: false }, []]) assert.equal(model.normalizeReportResult(bad), false);
  const row = { id: other.toUpperCase(), username: null, displayName: '  ', blockedAt: '2026-12-25T00:00:00Z' };
  assert.deepEqual(model.normalizeBlockedUser(row), { id: other, username: null, displayName: null, blockedAt: row.blockedAt });
  assert.equal(model.normalizeBlockedUser(person(other, { displayName: '😀'.repeat(80) }))?.displayName, '😀'.repeat(80), 'names are limited by characters, not UTF-16 length');
  for (const displayName of ['😀'.repeat(101), 'a'.repeat(101)]) assert.equal(model.normalizeBlockedUser(person(other, { displayName })), null);
  assert.deepEqual(model.normalizeBlockedList([person(other)]), [person(other)]);
  for (const bad of [null, {}, [person('nope')], [person(other), person(other)], [person(other, { username: 'a b' })], [person(other, { blockedAt: 'soon' })],
    Array.from({ length: 501 }, (_, i) => person(id(i + 10)))]) assert.equal(model.normalizeBlockedList(bad), null);
  assert.deepEqual(model.normalizeTermsStatus({ requiredVersion: '2026-12', accepted: false }), { requiredVersion: '2026-12', accepted: false });
  assert.deepEqual(model.normalizeTermsStatus({ requiredVersion: 2, accepted: true }), { requiredVersion: 2, accepted: true });
  for (const bad of [null, {}, { requiredVersion: '', accepted: true }, { requiredVersion: 1, accepted: 'yes' }]) assert.equal(model.normalizeTermsStatus(bad), null);
});

function portFor(response, session = me) {
  const calls = [];
  const client = {
    auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), getUser: async () => ({ data: { user: { id: session } }, error: null }) },
    rpc: (name, args) => ({ abortSignal: async () => { calls.push([name, args]); return response; } }),
  };
  const queries = load('src/lib/safety/queries.ts', { '../supabase/client': { supabase: client } });
  return { calls, port: queries.safetyPort(me) };
}

test('port sends the contract arguments', async () => {
  const report = portFor({ data: { reported: true }, error: null });
  await report.port.report('journey', other, 'spam', null, signal());
  assert.deepEqual(report.calls, [['report_content', { kind: 'journey', target_id: other, reason: 'spam', details: null }]]);
  const block = portFor({ data: { state: 'blocked', conversationId: null }, error: null });
  await block.port.setBlocked(other, true, signal());
  const unblock = portFor({ data: { state: 'none', conversationId: null }, error: null });
  await unblock.port.setBlocked(other, false, signal());
  assert.deepEqual([...block.calls, ...unblock.calls], [['mutate_chat', { action: 'block', target_id: other }], ['mutate_chat', { action: 'unblock', target_id: other }]]);
  await assert.rejects(block.port.setBlocked(other, false, signal()), { message: 'Couldn’t confirm that. Please retry.' }, 'still blocked is not an unblock');
  await assert.rejects(block.port.setBlocked(me, true, signal()), /Invalid safety action/);
});

test('port errors: only allow-listed server texts, neutral otherwise', async () => {
  const fail = (code, message) => portFor({ data: null, error: { code, message } }).port.report('profile', other, 'other', 'private words', signal());
  for (const [code, message] of [['22023', 'Invalid report'], ['22023', 'Details are too long'], ['22023', 'Cannot report yourself'], ['42501', 'Content unavailable'], ['54000', 'Too many reports. Please try later.']]) {
    await assert.rejects(fail(code, message), { message });
  }
  await assert.rejects(fail('PGRST202', 'missing'), { message: 'This is not available yet.' });
  await assert.rejects(fail('42883', 'missing'), { message: 'This is not available yet.' });
  await assert.rejects(fail('28000', 'Sign in required'), { message: 'Sign in to continue.' });
  await assert.rejects(fail('XX000', 'relation secret_table: private words'), { message: 'Couldn’t confirm that. Please retry.' });
  await assert.rejects(portFor({ data: [{ id: 'bad' }], error: null }).port.blocked(signal()), { message: 'Couldn’t load that. Please retry.' });
  await assert.rejects(portFor({ data: {}, error: null }, other).port.termsStatus(signal()), { message: 'Sign in to continue.' });
});

test('store: restores the last known list when a load fails and never shows it to another account', async () => {
  const { createBlockedStore } = load('src/lib/safety/blocked-store.ts');
  const storage = memory({ ['safety.blocked.v1.' + me]: JSON.stringify([{ id: other, username: null, displayName: 'Asha' }]) });
  const store = createBlockedStore(async () => { throw new Error('offline'); }, storage);
  store.activate(me); await tick();
  assert.deepEqual([...store.get(me).ids], [other]);
  assert.equal(store.get(me).ready, true); assert.equal(store.get(me).error, 'offline');
  assert.equal(store.get(third).ids.size, 0, 'another account sees nothing even before activation');
  store.activate(null);
  assert.equal(store.get(me).ids.size, 0);
  store.activate(third); await tick();
  assert.equal(store.get(third).ids.size, 0);
});

test('store: a late load for the previous account is ignored; block and unblock apply at once and persist ids and names only', async () => {
  const { createBlockedStore } = load('src/lib/safety/blocked-store.ts');
  const storage = memory(), waiting = [];
  const store = createBlockedStore(userId => new Promise(resolve => waiting.push({ userId, resolve })), storage);
  let changes = 0; store.subscribe(() => { changes++; });
  store.activate(me); store.activate(third);
  waiting[0].resolve([person(other)]); await tick();
  assert.equal(store.get(third).ids.size, 0); assert.equal(store.get(me).ids.size, 0);
  const before = changes;
  store.apply(third, person(other, { blockedAt: '2026-12-25T00:00:00Z' }), true);
  assert.deepEqual([...store.get(third).ids], [other]); assert.ok(changes > before);
  await tick();
  assert.deepEqual(JSON.parse(storage.data.get('safety.blocked.v1.' + third)), [{ id: other, username: 'traveler_x', displayName: 'Asha' }]);
  const ids = store.get(third).ids;
  waiting.at(-1).resolve([person(other)]); await tick();
  assert.equal(store.get(third).ids, ids, 'unchanged members keep the same set');
  store.apply(third, person(other), false);
  assert.equal(store.get(third).ids.size, 0);
});

test('lists hide blocked creators when browsing and searching; the shared entries are not changed', () => {
  const discovery = load('src/lib/discovery/model.ts');
  const entries = [{ journey: { id: id(11) }, creatorId: me }, { journey: { id: id(12) }, creatorId: other }, { journey: { id: id(13) }, creatorId: third }];
  const ids = list => list.map(j => j.id);
  const blocked = new Set([other]);
  assert.deepEqual(ids(discovery.discoveryJourneys(entries, me, '', blocked)), [id(13)]);
  assert.deepEqual(ids(discovery.discoveryJourneys(entries, me, 'goa', blocked)), [id(11), id(13)]);
  assert.deepEqual(ids(discovery.hideViewerJourneys(entries, null, blocked)), [id(11), id(13)]);
  assert.equal(entries.length, 3);
});

test('policy links use the public https origin only', async () => {
  const links = load('src/lib/safety/links.ts', noClient);
  const opened = [];
  assert.equal(await links.openPolicy('terms', async url => { opened.push(url); }, 'https://www.example.test'), null);
  assert.equal(await links.openPolicy('privacy', async url => { opened.push(url); }, 'https://www.example.test/'), null);
  assert.deepEqual(opened, ['https://www.example.test/terms', 'https://www.example.test/privacy']);
  assert.match(await links.openPolicy('terms', async () => assert.fail('must not open'), 'http://localhost:3000'), /isn’t available/);
  assert.match(await links.openPolicy('terms', async () => { throw new Error('no browser'); }, 'https://www.example.test'), /https:\/\/www\.example\.test\/terms/);
});

const jsx = (type, props) => ({ type, props });
const nodes = node => Array.isArray(node) ? node.flatMap(nodes) : node && typeof node === 'object' ? [node, ...nodes(node.props?.children)] : [];

test('report form: sends the trimmed choice and stays disabled without a reason or while busy', () => {
  const { ReportForm } = load('src/components/safety/report-form.tsx', {
    'react/jsx-runtime': { jsx, jsxs: jsx }, 'react-native': { Pressable: 'Pressable', Text: 'Text', TextInput: 'TextInput', View: 'View' },
    '@/components/discovery/ui': { colors: {} }, './parts': { Option: 'Option', safetyStyles: {} },
  });
  const sent = [], chosen = [];
  const render = props => nodes(ReportForm({ prompt: 'Why?', reason: null, details: '', busy: false, onReason: value => chosen.push(value), onDetails() {}, onSend: (...args) => sent.push(args), onCancel() {}, ...props }));
  const send = tree => tree.find(n => n.type === 'Option' && /Send/.test(n.props.label));
  let tree = render();
  assert.equal(send(tree).props.disabled, true); send(tree).props.onPress(); assert.equal(sent.length, 0);
  tree.filter(n => n.props?.accessibilityRole === 'radio')[1].props.onPress(); assert.deepEqual(chosen, ['harassment']);
  send(render({ reason: 'spam', details: '  seen twice  ' })).props.onPress();
  send(render({ reason: 'spam', details: '   ' })).props.onPress();
  assert.deepEqual(sent, [['spam', 'seen twice'], ['spam', null]]);
  assert.equal(send(render({ reason: 'spam', busy: true })).props.disabled, true);
  assert.equal(tree.find(n => n.type === 'TextInput').props.maxLength, 500);
});

const termsModule = () => load('src/lib/safety/terms.ts', noClient);
const unavailable = async () => { throw new Error('This is not available yet.'); };

test('terms: unknown status blocks posting unless this user accepted on this phone', async () => {
  const { createTermsCheck } = termsModule(), storage = memory();
  const offline = createTermsCheck(me, { termsStatus: unavailable }, storage);
  assert.deepEqual(await offline.check(signal()), { kind: 'error', message: 'This is not available yet.' });
  await storage.setItem('safety.terms.v1.' + me, '1');
  assert.deepEqual(await offline.check(signal()), { kind: 'accepted' });
  assert.equal((await createTermsCheck(third, { termsStatus: unavailable }, storage).check(signal())).kind, 'error', 'the cache is per user');
  // The server saying "not accepted" (a new version) removes the cached acceptance.
  const changed = createTermsCheck(me, { termsStatus: async () => ({ requiredVersion: 2, accepted: false }) }, storage);
  assert.deepEqual(await changed.check(signal()), { kind: 'required', version: 2, message: null });
  assert.equal(await changed.cached(), false);
});

test('terms: accepting a changed version reloads the status and asks again', async () => {
  const { createTermsCheck } = termsModule(), storage = memory();
  const accepted = [];
  const terms = createTermsCheck(me, {
    termsStatus: async () => ({ requiredVersion: 2, accepted: false }),
    acceptTerms: async version => { accepted.push(version); if (version !== 2) throw new Error('Terms version changed'); return { requiredVersion: 2, accepted: true }; },
  }, storage);
  const again = await terms.accept(1, signal());
  assert.equal(again.kind, 'required'); assert.equal(again.version, 2); assert.match(again.message, /terms have changed/);
  assert.equal(await terms.cached(), false);
  assert.deepEqual(await terms.accept(2, signal()), { kind: 'accepted' });
  assert.equal(await terms.cached(), true);
  assert.deepEqual(accepted, [1, 2]);
});

function gate(port, storage = memory()) {
  const slots = []; let cursor = 0, effects = [];
  const changed = (a, b) => !a || b.some((value, i) => value !== a[i]);
  const react = {
    useState: initial => { const i = cursor++; if (!(i in slots)) slots[i] = initial; return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }]; },
    useRef: initial => { const i = cursor++; return slots[i] ??= { current: initial }; },
    useCallback: fn => { const i = cursor++; return slots[i] ??= fn; },
    useEffect: (fn, deps) => { const i = cursor++; if (!deps || changed(slots[i], deps)) { slots[i] = deps; effects.push(fn); } },
  };
  const { TermsGate } = load('src/components/safety/terms-gate.tsx', {
    react, 'react/jsx-runtime': { jsx, jsxs: jsx }, 'react-native': { ActivityIndicator: 'ActivityIndicator', Text: 'Text', View: 'View' },
    'expo-router': {}, '@react-native-async-storage/async-storage': storage, '@/components/journey/story-sheet': { StorySheet: 'StorySheet' },
    '@/lib/safety/queries': { safetyPort: () => port }, '@/lib/safety/terms': termsModule(), '@/theme/mobile-theme': { theme: {} },
    './parts': { Option: 'Option', safetyStyles: {} }, './policy-links': { PolicyLinks: 'PolicyLinks' },
  });
  const events = [];
  return {
    events,
    async render() {
      let tree;
      for (let pass = 0; pass < 2; pass++) {
        cursor = 0; effects = [];
        tree = TermsGate({ userId: me, active: true, onAccepted: () => events.push('accepted'), onLeave: () => events.push('left') });
        effects.forEach(fn => fn()); await tick(); await tick();
      }
      const all = nodes(tree);
      return { tree, all, option: label => all.find(n => n.type === 'Option' && n.props.label === label) };
    },
  };
}

test('terms gate: shows links, Accept and Not now; accepting closes it', async () => {
  const view = gate({ termsStatus: async () => ({ requiredVersion: 1, accepted: false }), acceptTerms: async () => ({ requiredVersion: 1, accepted: true }) });
  let screen = await view.render();
  assert.ok(screen.all.some(n => n.type === 'PolicyLinks'));
  screen.option('Not now').props.onPress(); assert.deepEqual(view.events, ['left']);
  screen.option('Accept').props.onPress(); await tick(); await tick();
  screen = await view.render();
  assert.equal(screen.tree, null); assert.deepEqual(view.events, ['left', 'accepted']);
});

test('terms gate: a status that cannot load offers retry and never Accept; an accepted user sees nothing', async () => {
  const failed = await gate({ termsStatus: unavailable }).render();
  assert.ok(failed.option('Try again')); assert.ok(failed.option('Not now')); assert.equal(failed.option('Accept'), undefined);
  assert.equal(failed.all.find(n => n.props?.accessibilityRole === 'alert').props.children, 'This is not available yet.');
  const done = gate({ termsStatus: async () => ({ requiredVersion: 1, accepted: true }) });
  assert.equal((await done.render()).tree, null);
  assert.ok(done.events.includes('accepted'));
});

test('connection writes: only a deleted notification has its own text', async () => {
  const client = {
    auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), getUser: async () => ({ data: { user: { id: me } }, error: null }) },
    rpc: () => ({ abortSignal: async () => ({ data: null, error: { code: '42501', message: 'Notification unavailable' } }) }),
  };
  const { connectionPort } = load('src/lib/connections/queries.ts', { '../supabase/client': { supabase: client }, '../supabase/public': { publicSupabase: null } });
  await assert.rejects(connectionPort(me, me).write(me, { action: 'read', notificationIds: [other] }, signal()), { message: 'Notification unavailable' });
});

test('block: a lock failure is retried once, from the safety port and the chat menu; then the retry message', async () => {
  const run = async (file, factory, codes, block) => {
    let calls = 0;
    const client = {
      auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), getUser: async () => ({ data: { user: { id: me } }, error: null }) },
      rpc: () => ({ abortSignal: async () => { const code = codes[calls++]; return code ? { data: null, error: { code, message: 'canceling statement' } } : { data: { state: 'blocked', conversationId: null }, error: null }; } }),
    };
    const port = load(file, { '../supabase/client': { supabase: client } })[factory](me);
    let message = null;
    try { await block(port); } catch (reason) { message = reason.message; }
    return { calls, message };
  };
  const paths = [
    ['src/lib/safety/queries.ts', 'safetyPort', port => port.setBlocked(other, true, signal())],
    ['src/lib/chat/queries.ts', 'chatPort', port => port.mutate({ action: 'block', targetId: other }, signal())],
  ];
  for (const [file, factory, block] of paths) {
    for (const code of ['40P01', '55P03']) {
      assert.deepEqual(await run(file, factory, [code], block), { calls: 2, message: null });
      assert.deepEqual(await run(file, factory, [code, code, code], block), { calls: 2, message: 'Couldn’t confirm that. Please retry.' });
    }
    assert.equal((await run(file, factory, ['XX000'], block)).calls, 1);
  }
});
