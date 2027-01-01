import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

// P44: Home "?" became the notification bell; Guide me moved to Account settings.
// Notifications moved from the profile Inbox to their own screen and bottom tab, and the Home bell was removed (2026-12-30).
const account = readFileSync('src/app/account.tsx', 'utf8');

test('Account settings offer Guide me to everyone, opening the Home starting-point chooser', () => {
  const settings = account.slice(account.indexOf('<SettingsGroup title="Buddy">'), account.indexOf('<SettingsGroup title="About">'));
  assert.match(settings, /\n\s*<SettingsRow icon="compass" label="Guide me"/, 'Guide me sits in the Buddy group, not behind a sign-in check');
  assert.ok(settings.includes("router.navigate({ pathname: '/discover', params: { guide: '1' } })"));
  assert.ok(settings.includes('setSettings(false)'), 'settings close before Home opens');
});

test('Account still consumes a one-time collection link', () => {
  assert.ok(account.includes('router.setParams({ collection: undefined })'));
});

const transpile = file => ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
function loadModule(file, modules, timers = globalThis) {
  const exports = {};
  new Function('require', 'exports', 'setInterval', 'clearInterval', transpile(file))(name => { assert.ok(name in modules, name); return modules[name]; }, exports, timers.setInterval, timers.clearInterval);
  return exports;
}
const settle = () => new Promise(setImmediate);

function unreadHarness() {
  let focus, auth = { loading: false, error: null, session: { user: { id: 'a' }, access_token: 't' } };
  const reads = [], ticks = new Map(), foreground = new Set(), AppState = { currentState: 'active', addEventListener: (_type, fn) => { foreground.add(fn); return { remove: () => foreground.delete(fn) }; } };
  const timers = { setInterval: (fn, ms) => { const key = {}; ticks.set(key, { fn, ms }); return key; }, clearInterval: key => ticks.delete(key) };
  const hook = loadModule('src/hooks/use-inbox-unread.ts', {
    'expo-router': { useFocusEffect: fn => { focus = fn; } },
    react: { useCallback: fn => fn, useSyncExternalStore: (_subscribe, get) => get() },
    '@/lib/connections/queries': { connectionPort: (target, viewer) => ({ unread: () => new Promise((resolve, reject) => { reads.push({ target, viewer, resolve, reject }); }) }) },
    './session-context': { useSessionState: () => auth }, 'react-native': { AppState },
  }, timers);
  return { hook, reads, ticks, foreground, tick: () => ticks.forEach(({ fn }) => fn()), app: state => { AppState.currentState = state; foreground.forEach(fn => fn(state)); }, use: () => hook.useInboxUnread('/x'), focus: () => { hook.useInboxUnread('/x'); return focus(); }, setAuth: value => { auth = value; } };
}

test('unread count: two bars share one read, later screens read again, failures show nothing', async () => {
  const h = unreadHarness();
  h.focus(); h.focus(); assert.equal(h.reads.length, 1, 'one read while one is running');
  assert.deepEqual([h.reads[0].target, h.reads[0].viewer], ['a', 'a']);
  h.reads[0].resolve(2); await settle(); assert.deepEqual(h.use(), { signedIn: true, unread: 2 });
  h.focus(); assert.equal(h.reads.length, 2); h.reads[1].reject(Error('offline')); await settle(); assert.equal(h.use().unread, 2, 'keeps the last known count');
});

test('unread count: updates by itself while the app is open, on return to it, and never in the background', async () => {
  const h = unreadHarness();
  const blur = h.focus(); h.reads[0].resolve(0); await settle();
  assert.deepEqual([...h.ticks.values()].map(job => job.ms), [30000]);
  h.tick(); assert.equal(h.reads.length, 2); h.reads[1].resolve(1); await settle(); assert.equal(h.use().unread, 1, 'a new notification shows without a touch');
  h.app('background'); h.tick(); assert.equal(h.reads.length, 2, 'nothing is read in the background');
  h.app('active'); assert.equal(h.reads.length, 3); h.reads[2].resolve(2); await settle(); assert.equal(h.use().unread, 2);
  blur(); assert.equal(h.ticks.size, 0); assert.equal(h.foreground.size, 0);
  h.setAuth({ loading: false, error: null, session: null }); h.focus(); assert.equal(h.ticks.size, 0, 'signed out never polls');
});

test('unread count: a newer count from the screen beats an older read, and another account never sees it', async () => {
  const h = unreadHarness();
  h.focus(); h.hook.setInboxUnread('a', 0); h.reads[0].resolve(3); await settle(); assert.equal(h.use().unread, 0);
  h.hook.setInboxUnread('a', 4); assert.equal(h.use().unread, 4);
  h.setAuth({ loading: false, error: null, session: { user: { id: 'b' }, access_token: 'u' } }); assert.equal(h.use().unread, 0);
  h.setAuth({ loading: false, error: null, session: null }); assert.deepEqual(h.use(), { signedIn: false, unread: 0 });
  const before = h.reads.length; h.focus(); assert.equal(h.reads.length, before, 'signed out reads nothing');
});

test('all read is reported once when the count becomes 0, also at the first read, and never for a failed read', async () => {
  const h = unreadHarness(); let calls = 0;
  const stop = h.hook.onInboxAllRead(() => { calls++; });
  h.focus(); h.reads[0].reject(Error('offline')); await settle(); assert.equal(calls, 0);
  h.tick(); h.reads[1].resolve(0); await settle(); assert.equal(calls, 1, 'first read after a start');
  h.tick(); h.reads[2].resolve(0); await settle(); assert.equal(calls, 1, 'still 0: nothing new');
  h.hook.setInboxUnread('a', 2); h.hook.setInboxUnread('a', 1); assert.equal(calls, 1, 'some are still unread');
  h.hook.setInboxUnread('a', 0); assert.equal(calls, 2);
  stop(); h.hook.setInboxUnread('a', 1); h.hook.setInboxUnread('a', 0); assert.equal(calls, 2);
});

test('the unread hook is read-only: it only reads the combined unread count', () => {
  const source = readFileSync('src/hooks/use-inbox-unread.ts', 'utf8');
  assert.ok(source.includes('.unread(controller.signal)'));
  assert.ok(!/\.write\(|\.read\(|\.list\(|mutate_|\.rpc\(/.test(source), 'no writes, lists or direct RPCs');
});

function screenHarness(session, summary = { unreadCount: 2 }) {
  const calls = [], routes = [], counts = [], jsx = (type, props) => ({ type, props });
  const controller = { select: value => calls.push(['select', value]), act: (...args) => calls.push(args) };
  const { default: Screen } = loadModule('src/app/notifications.tsx', {
    react: { useEffect: fn => { fn(); } }, 'react/jsx-runtime': { jsx, jsxs: jsx }, 'expo-router': { useRouter: () => ({ push: route => routes.push(route) }) },
    'react-native': { StyleSheet: { create: value => value }, Text: 'Text', View: 'View' }, 'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
    '@/components/branded-loading': { BrandedLoading: 'BrandedLoading' }, '@/components/discovery/ui': { Action: 'Action', colors: {}, ScreenHeader: 'ScreenHeader', ui: {} },
    '@/components/notifications/notification-list': { NotificationList: 'NotificationList' },
    '@/components/notifications/push-cards': { PushCard: 'PushCard' }, '@/hooks/use-push': { useNotificationsInFront() {} }, '@/hooks/session-context': { useSessionState: () => session },
    '@/hooks/use-inbox-unread': { setInboxUnread: (...args) => counts.push(args) }, '@/hooks/use-journey-buddy': { useBuddyScreen() {} },
    '@/hooks/use-profile-connections': { useProfileConnections: () => ({ controller, summary }) }, '@/theme/dark-pilot': { darkPilotStyles: value => value },
  });
  const nodes = tree => !tree || typeof tree !== 'object' ? [] : typeof tree.type === 'function' ? nodes(tree.type(tree.props)) : [tree, ...[tree.props?.children].flat(Infinity).flatMap(nodes)];
  return { all: nodes(jsx(Screen, {})), calls, routes, counts };
}

test('Notifications opens the list and shares its unread count; signed out it offers sign in and reads nothing', () => {
  const signedIn = screenHarness({ loading: false, error: null, session: { user: { id: 'a' } } });
  assert.deepEqual(signedIn.calls, [['select', 'inbox']], 'opening marks nothing as read'); assert.deepEqual(signedIn.counts, [['a', 2]]);
  signedIn.all.find(n => n.type === 'NotificationList').props.act('b', { action: 'accept' }); assert.deepEqual(signedIn.calls.at(-1), ['b', { action: 'accept' }]);
  assert.deepEqual(screenHarness({ loading: false, error: null, session: { user: { id: 'a' } } }, { unreadCount: 0, unreadPartial: true }).counts, [], 'a partial count leaves the badge alone');
  const signedOut = screenHarness({ loading: false, error: null, session: null });
  assert.deepEqual(signedOut.calls, []); signedOut.all.find(n => n.type === 'Action').props.onPress(); assert.deepEqual(signedOut.routes, ['/auth']);
});
