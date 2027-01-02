import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { mock, test } from 'node:test';
import ts from 'typescript';

// P85 independent QA: the real push modules, hooks and screens with fake native parts.
// Synthetic accounts and tokens only.

function load(file, modules) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  new Function('require', 'exports', code)(name => { assert.ok(name in modules, file + ' imports ' + name); return modules[name]; }, exports);
  return exports;
}
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise(setImmediate); };
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const DAY = 24 * 60 * 60 * 1000;

// What stays between app starts: permission, storage and the server's rows.
function makePhone(patch = {}) {
  const phone = {
    modules: true, os: 'android', granted: true, canAskAgain: true, answer: true,
    store: new Map(), storageBroken: false, fail: {}, log: [], rows: new Map(), lastResponse: null, deviceToken: 'device-1', account: null, ...patch,
  };
  phone.count = name => phone.log.filter(entry => entry === name).length;
  return phone;
}

// A minimal hooks runtime: state, effects with cleanups, callbacks and external stores.
function runtime() {
  let current = null;
  const same = (a, b) => !!a && !!b && a.length === b.length && a.every((value, i) => Object.is(value, b[i]));
  const slot = make => { const inst = current, i = inst.index++; inst.slots[i] ??= make(); return inst.slots[i]; };
  const react = {
    useState(initial) {
      const inst = current;
      const state = slot(() => {
        const box = { value: initial };
        box.set = next => { const value = typeof next === 'function' ? next(box.value) : next; if (!Object.is(value, box.value)) { box.value = value; inst.render(); } };
        return box;
      });
      return [state.value, state.set];
    },
    useEffect(fn, deps) {
      const inst = current, box = slot(() => ({}));
      if (deps && same(box.deps, deps)) return;
      box.deps = deps;
      inst.pending.push(() => { box.cleanup?.(); box.cleanup = fn(); });
    },
    useCallback(fn, deps) { const box = slot(() => ({ fn, deps })); if (!same(box.deps, deps)) Object.assign(box, { fn, deps }); return box.fn; },
    useSyncExternalStore(subscribe, get) {
      const inst = current, box = slot(() => ({}));
      if (!box.off) box.off = subscribe(() => inst.render());
      return get();
    },
  };
  function mount(component, props) {
    const inst = { slots: [], props, tree: null, rendering: false, dirty: false, dead: false };
    inst.render = () => {
      if (inst.dead) return;
      if (inst.rendering) { inst.dirty = true; return; }
      inst.rendering = true;
      do {
        inst.dirty = false; inst.index = 0; inst.pending = [];
        const before = current; current = inst;
        inst.tree = component(inst.props);
        current = before;
        inst.pending.forEach(run => run());
      } while (inst.dirty);
      inst.rendering = false;
    };
    inst.update = next => { inst.props = next ?? inst.props; inst.render(); };
    inst.unmount = () => { inst.dead = true; inst.slots.forEach(box => { box.cleanup?.(); box.off?.(); }); };
    inst.render();
    return inst;
  }
  return { react, mount };
}
const jsx = (type, props) => ({ type, props });
function nodes(tree) {
  if (!tree || typeof tree !== 'object') return [];
  if (typeof tree.type === 'function') return nodes(tree.type(tree.props));
  return [tree, ...[tree.props?.children].flat(Infinity).flatMap(nodes)];
}
const texts = view => nodes(view.tree).filter(n => n.type === 'Text').map(n => n.props.children);
const press = (view, label) => { const node = nodes(view.tree).find(n => n.type === 'Pressable' && n.props.accessibilityLabel === label); assert.ok(node, 'no button ' + label); node.props.onPress(); };

// One app process on a phone. Calling it again for the same phone is the next app start.
function boot(phone) {
  const { react, mount } = runtime();
  const auth = { loading: false, error: null, session: null };
  const buddy = { loaded: true, visible: false, covered: false }, place = { path: '/', pending: null };
  const listeners = {}, appState = new Set(), routes = [], unreadRefreshes = [];
  const step = async name => { phone.log.push(name); if (phone.fail[name]) await phone.fail[name](); };
  const sub = name => fn => { listeners[name] = fn; return { remove: () => { if (listeners[name] === fn) delete listeners[name]; } }; };
  const expoNotifications = {
    AndroidImportance: { HIGH: 6, DEFAULT: 5 },
    getPermissionsAsync: async () => { await step('permission'); return { status: phone.granted ? 'granted' : 'denied', canAskAgain: phone.canAskAgain }; },
    requestPermissionsAsync: async () => { await step('request'); phone.granted = phone.answer; if (!phone.answer) phone.canAskAgain = false; return { status: phone.granted ? 'granted' : 'denied', canAskAgain: phone.canAskAgain }; },
    setNotificationChannelAsync: async id => { await step('channel:' + id); },
    deleteNotificationChannelAsync: async id => { await step('delete-channel:' + id); },
    getDevicePushTokenAsync: async () => { await step('device-token'); return { data: phone.deviceToken }; },
    getExpoPushTokenAsync: async () => { await step('expo-token'); return { data: 'ExponentPushToken[synthetic-' + phone.deviceToken + ']' }; },
    setAutoServerRegistrationEnabledAsync: async () => {},
    unregisterForNotificationsAsync: async () => { await step('local-unregister'); },
    dismissAllNotificationsAsync: async () => { phone.cleared = (phone.cleared ?? 0) + 1; if (phone.clearFails) throw new Error('no manager'); },
    addPushTokenListener: sub('token'), addNotificationReceivedListener: sub('received'), addNotificationResponseReceivedListener: sub('response'),
    setNotificationHandler: handler => { listeners.handler = handler; },
    getLastNotificationResponse: () => phone.lastResponse,
    clearLastNotificationResponse: () => { phone.lastResponse = null; },
  };
  const reactNative = {
    Platform: { OS: phone.os, constants: { Brand: phone.brand ?? 'google', Manufacturer: phone.brand ?? 'Google' } }, Linking: { sendIntent: async () => { phone.log.push('settings'); }, openSettings: async () => {} },
    AppState: { currentState: 'active', addEventListener: (_type, fn) => { appState.add(fn); return { remove: () => appState.delete(fn) }; } },
    Modal: 'Modal', Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', View: 'View', StyleSheet: { create: value => value },
  };
  const model = load('src/lib/notifications/model.ts', {});
  const registration = load('src/lib/notifications/registration.ts', {});
  const controller = load('src/lib/notifications/controller.ts', { './model': model, './registration': registration });
  const signOut = load('src/lib/notifications/sign-out.ts', {});
  const adapter = load('src/lib/notifications/adapter.native.ts', {
    expo: { requireOptionalNativeModule: () => phone.modules ? {} : null },
    'expo-constants': { __esModule: true, default: { expoConfig: { android: { package: 'site.example.app' }, extra: { eas: { projectId: 'project' } } } } },
    'react-native': reactNative,
    get 'expo-notifications'() { assert.ok(phone.modules && phone.os === 'android', 'package loaded without the native module'); return expoNotifications; },
  });
  const guard = () => { if (phone.storageBroken) throw new Error('storage unavailable'); };
  const storage = {
    getItem: async name => { guard(); return phone.store.get(name) ?? null; },
    setItem: async (name, value) => { guard(); phone.store.set(name, value); },
    removeItem: async name => { guard(); phone.store.delete(name); },
  };
  const supabase = {
    rpc: async (name, args) => {
      const owner = phone.account; // the session at the time the request is sent
      await step(name);
      if (name === 'register_push_device') phone.rows.set(args.token, owner); else phone.rows.delete(args.token);
      return { error: null };
    },
    auth: { signOut: async () => { await step('sign-out'); if (phone.signOutError) return { error: phone.signOutError }; phone.account = null; return { error: null }; } },
  };
  const push = load('src/lib/notifications/push.ts', {
    '@react-native-async-storage/async-storage': { __esModule: true, default: storage },
    '../supabase/client': { supabase }, './adapter': adapter, './controller': controller, './sign-out': signOut,
  });
  const queries = load('src/lib/auth/queries.ts', {
    '../supabase/client': { supabase }, '../profile/edit-queries': { clearOwnProfileCache() {} },
    '../social/sharing': { emailConfirmedUrl: () => null }, './model': {}, '../notifications/sign-out': signOut,
  });
  const session = { useSessionState: () => auth };
  const router = { navigate: route => routes.push(route) };
  const links = load('src/lib/notifications/links.ts', { 'expo-constants': { __esModule: true, default: {} } });
  const marks = [], allRead = new Set();
  const connections = { connectionPort: (targetId, userId) => {
    if (phone.noBackend) throw new Error('Sign in to use connections.');
    return { write: async (id, command) => { marks.push([targetId, userId, id, command]); await step('mark-read'); } };
  } };
  const hooks = load('src/hooks/use-push.ts', {
    '@/lib/connections/queries': connections, '@/lib/notifications/links': links,
    react, 'react-native': reactNative,
    'expo-router': { useFocusEffect: fn => react.useEffect(fn, [fn]), useRootNavigationState: () => ({ key: 'root' }), useRouter: () => router },
    '@/lib/notifications/model': model, '@/lib/notifications/push': push,
    './use-inbox-unread': { refreshInboxUnread: () => unreadRefreshes.push(1), onInboxAllRead: listener => { allRead.add(listener); return () => allRead.delete(listener); } }, './session-context': session,
  });
  const common = { react, 'react/jsx-runtime': { jsx, jsxs: jsx }, 'react-native': reactNative, '@/hooks/use-push': hooks, '@/lib/notifications/model': model, '@/lib/notifications/push': push };
  const prompt = load('src/components/notifications/push-prompt.tsx', {
    ...common, 'expo-router': { usePathname: () => place.path }, '@/hooks/action-intent': { useActionIntent: () => ({ pending: place.pending }) }, 'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' }, '@/components/buddy/buddy-intro': { introStyles: {} },
    '@/components/buddy/buddy-sprite': { BuddySprite: 'BuddySprite' }, '@/hooks/session-context': session,
    '@/hooks/use-journey-buddy': { useBuddyIntro: () => ({ visible: buddy.visible, covered: buddy.covered }), useBuddyPreference: () => ({ loaded: buddy.loaded }) },
  });
  const cards = load('src/components/notifications/push-cards.tsx', {
    ...common, '@expo/vector-icons/Feather': { __esModule: true, default: 'Feather' },
    '@/theme/dark-pilot': { darkPilotStyles: value => value }, '@/theme/mobile-theme': { theme: {}, primaryControl: {} },
  });
  const app = {
    phone, push, model, hooks, routes, listeners, unreadRefreshes, marks, allRead, auth, buddy, place, mount, react,
    runtime: null,
    async start(userId = null) {
      phone.account = userId ?? phone.account;
      auth.session = userId ? { user: { id: userId } } : null;
      app.runtime = mount(hooks.PushRuntime);
      await settle();
      return app;
    },
    async signIn(userId) { phone.account = userId; auth.session = { user: { id: userId } }; app.runtime.update(); await settle(); },
    async sessionGone() { auth.session = null; app.runtime.update(); await settle(); },
    async signOut() { await queries.signOutAccount(); await app.sessionGone(); },
    signOutAccount: () => queries.signOutAccount(),
    async resume() { appState.forEach(fn => fn('active')); await settle(); },
    async home(patch = {}) { const view = mount(prompt.PushPrompt, { homeReady: true, busy: false, ...patch }); await settle(); return view; },
    // The copy beside the screens. nodes() cannot run its hooks, so the inner prompt is mounted with the props it gets.
    offHome() {
      const outer = mount(prompt.PushPromptOffHome), inner = mount(prompt.PushPrompt, outer.tree.props);
      const sync = async () => { outer.update(); inner.update(outer.tree.props); await settle(); };
      return { inner, sync, async go(path) { place.path = path; await sync(); }, unmount() { outer.unmount(); inner.unmount(); } };
    },
    async card(userId) { const view = mount(cards.PushCard, { userId }); await settle(); return view; },
    async reminder(userId) { const view = mount(cards.PushReminder, { userId }); await settle(); return view; },
  };
  return app;
}
const open = view => nodes(view.tree).some(n => n.type === 'Modal');
const shown = view => !!view.tree;

test('old build without the native module (and iOS): every entry point is quiet, no prompt, card or reminder', async () => {
  for (const patch of [{ modules: false }, { os: 'ios' }]) {
    const phone = makePhone({ granted: false, lastResponse: { notification: { request: { identifier: 'x' } } }, ...patch });
    const app = await boot(phone).start('a');
    assert.equal(open(await app.home()), false);
    assert.equal(shown(await app.card('a')), false);
    assert.equal(shown(await app.reminder('a')), false);
    await app.resume(); await app.push.push.turnOn(); await app.push.push.tokenChanged(); app.push.push.restore();
    await app.signOut(); app.runtime.unmount(); await settle();
    assert.deepEqual(phone.log, ['sign-out'], JSON.stringify(patch));
    assert.equal(phone.store.size, 0);
    assert.deepEqual(app.routes, []);
  }
});

test('once all is read the waiting notifications go, and the icon number with them; a failure is quiet', async () => {
  const phone = makePhone(), app = await boot(phone).start('a');
  const before = phone.cleared ?? 0;
  assert.equal(app.allRead.size, 1);
  app.allRead.forEach(fn => fn()); await settle(); assert.equal(phone.cleared, before + 1);
  phone.clearFails = true; app.allRead.forEach(fn => fn()); await settle(); assert.equal(phone.cleared, before + 2);
  app.runtime.unmount(); assert.equal(app.allRead.size, 0);
  const old = makePhone({ modules: false }), quiet = await boot(old).start('a');
  quiet.allRead.forEach(fn => fn()); await settle(); assert.equal(old.cleared, undefined, 'nothing without the native module');
});

test('ask screen: the decided words, once per account, two accounts on one phone, Back counts as Not now', async () => {
  const phone = makePhone({ granted: false });
  let app = await boot(phone).start('a');
  const first = await app.home();
  assert.ok(open(first));
  assert.deepEqual(texts(first), ['Never miss a buddy request', 'Get a notification when someone wants to travel with you, and when we have news.', 'Turn on', 'Not now', "You can change this anytime in your phone's settings."]);
  assert.equal(phone.count('request'), 0, 'Android is not asked before Turn on');
  nodes(first.tree).find(n => n.type === 'Modal').props.onRequestClose();
  assert.equal(open(first), false);
  assert.equal(open(await app.home()), false, 'not again after Back');
  await app.signOut(); await app.signIn('b');
  const second = await app.home();
  assert.ok(open(second), 'the second account is asked once');
  press(second, 'Not now');
  app = await boot(phone).start('a');
  assert.equal(open(await app.home()), false);
  await app.signOut(); await app.signIn('b');
  assert.equal(open(await app.home()), false);
});

test('ask screen: not above an intro or sheet, not off Home, not signed out, not when granted or cannot ask again', async () => {
  const phone = makePhone({ granted: false });
  const app = await boot(phone).start('a');
  app.buddy.visible = true;
  const view = await app.home();
  assert.equal(open(view), false);
  view.update({ homeReady: true, busy: true }); app.buddy.visible = false; view.update(); await settle();
  view.update({ homeReady: false, busy: false }); await settle();
  app.buddy.loaded = false; view.update({ homeReady: true, busy: false }); await settle();
  assert.equal(open(view), false);
  assert.equal([...phone.store.keys()].some(key => key.startsWith('push:ask:')), false, 'nothing is used up while it cannot show');
  app.buddy.loaded = true; view.update(); await settle();
  assert.ok(open(view), 'Meet Buddy closed: now it shows');
  app.buddy.visible = true; view.update(); assert.equal(open(view), false);
  app.buddy.visible = false; view.update(); assert.ok(open(view));

  for (const patch of [{ granted: true }, { granted: false, canAskAgain: false }]) {
    const other = makePhone(patch);
    assert.equal(open(await (await boot(other).start('a')).home()), false, JSON.stringify(patch));
  }
  assert.equal(open(await (await boot(makePhone({ granted: false })).start()).home()), false, 'signed out');
});

test('ask screen off Home: after sign-in on the page that opens, once it has settled; never over sign-in, a trip or Home', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const phone = makePhone({ granted: false }), app = await boot(phone).start('a'), view = app.offHome();
    const wait = async ms => { mock.timers.tick(ms); await view.sync(); };
    const asked = () => [...phone.store.keys()].some(key => key.startsWith('push:ask:'));
    app.buddy.visible = true; // Meet Buddy waits on Home and does not hold back other pages.
    for (const path of ['/', '/index', '/discover', '/auth', '/travel/j1']) { await view.go(path); await wait(2000); assert.equal(open(view.inner), false, path); }
    assert.equal(asked(), false, 'nothing is used up there');
    await view.go('/account'); await wait(799); assert.equal(open(view.inner), false, 'not while the page changes');
    await wait(1); assert.ok(open(view.inner));
    assert.equal(texts(view.inner)[0], 'Never miss a buddy request');
    press(view.inner, 'Not now'); assert.equal(open(view.inner), false);
    await view.go('/search'); await wait(2000); assert.equal(open(view.inner), false, 'once per account');
    app.buddy.visible = false; assert.equal(open(await app.home()), false, 'and not again on Home');
    view.unmount();
  } finally { mock.timers.reset(); }
});

test('ask screen off Home: waits for an open sheet and for the action that led to sign-in', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const phone = makePhone({ granted: false }), app = await boot(phone).start('a'), view = app.offHome();
    app.place.pending = { token: 1 };
    await view.go('/journey/j1'); mock.timers.tick(2000); await view.sync(); assert.equal(open(view.inner), false, 'the action comes first');
    app.place.pending = null; app.buddy.covered = true; await view.sync(); assert.equal(open(view.inner), false, 'then its sheet');
    assert.equal(phone.store.has('push:ask:a'), false);
    app.buddy.covered = false; await view.sync(); assert.ok(open(view.inner));
    view.unmount();
  } finally { mock.timers.reset(); }
});

test('icon number: right after allowing on an Oppo phone, once per phone, and Turn on opens the phone settings', async () => {
  const phone = makePhone({ granted: false, brand: 'OPPO' });
  let app = await boot(phone).start('a');
  const view = await app.home();
  assert.equal(texts(view)[0], 'Never miss a buddy request', 'notifications first');
  press(view, 'Turn on'); await settle();
  assert.deepEqual(texts(view), ['Show a number on the app icon?', 'See at a glance when a buddy request is waiting. In the next screen, tick App icon badges.', 'Turn on', 'Not now', 'You can find this later in Account settings.']);
  assert.equal(phone.count('settings'), 0, 'settings open only on Turn on');
  press(view, 'Turn on'); await settle();
  assert.equal(phone.count('settings'), 1);
  assert.equal(open(view), false);
  app = await boot(phone).start('b');
  assert.equal(open(await app.home()), false, 'not again, also for another account');
});

test('icon number: not on other brands, after a refusal, signed out or above an intro; Back counts as Not now', async () => {
  const claimed = phone => phone.store.has('push:icon-number');
  const other = makePhone({ granted: true, brand: 'samsung' });
  assert.equal(open(await (await boot(other).start('a')).home()), false); assert.equal(claimed(other), false);
  const refused = makePhone({ granted: false, answer: false, brand: 'OPPO' });
  const no = await (await boot(refused).start('a')).home();
  press(no, 'Turn on'); await settle();
  assert.equal(open(no), false); assert.equal(claimed(refused), false);
  const out = makePhone({ granted: true, brand: 'OPPO' });
  assert.equal(open(await (await boot(out).start()).home()), false); assert.equal(claimed(out), false);
  const phone = makePhone({ granted: true, brand: 'OPPO' }), app = await boot(phone).start('a');
  app.buddy.visible = true;
  const view = await app.home();
  assert.equal(open(view), false); assert.equal(claimed(phone), false, 'not used up while it cannot show');
  app.buddy.visible = false; view.update(); await settle();
  assert.ok(open(view));
  nodes(view.tree).find(n => n.type === 'Modal').props.onRequestClose();
  assert.equal(open(view), false); assert.equal(phone.count('settings'), 0);
  assert.equal(open(await app.home()), false);
});

test('Notification settings row: opens the phone settings; hidden in a build without notifications', async () => {
  const row = adapter => load('src/components/notifications/notification-settings-row.tsx', { 'react/jsx-runtime': { jsx, jsxs: jsx }, '@/components/profile/settings-list': { SettingsRow: 'SettingsRow' }, '@/lib/notifications/push': { pushAdapter: adapter } }).NotificationSettingsRow();
  let opened = 0;
  row({ available: true, openSettings: async () => { opened++; } }).props.onPress();
  assert.equal(opened, 1);
  assert.equal(row({ available: false }), null);
});

test('Turn on: allowed registers at once; denied then shows Open settings and settings changes are read on return', async () => {
  const phone = makePhone({ granted: false });
  let app = await boot(phone).start('a');
  press(await app.home(), 'Turn on'); await settle();
  assert.equal(phone.count('request'), 1);
  assert.deepEqual([...phone.rows.values()], ['a']);

  const denied = makePhone({ granted: false, answer: false });
  app = await boot(denied).start('a');
  press(await app.home(), 'Turn on'); await settle();
  assert.equal(denied.count('register_push_device'), 0);
  const card = await app.card('a');
  assert.deepEqual(texts(card), ['Turn on notifications', 'See buddy requests and news on your phone.', 'Open settings']);
  press(card, 'Open settings'); await settle();
  assert.deepEqual([denied.count('settings'), denied.count('request')], [1, 1]);
  denied.granted = true; await app.resume(); card.update();
  assert.equal(shown(card), false);
  assert.equal(denied.count('register_push_device'), 1);
});

test('card: closed for exactly 30 days per account, over restarts and clock changes', async () => {
  const start = 1_800_000_000_000;
  mock.timers.enable({ apis: ['Date'], now: start });
  try {
    const phone = makePhone({ granted: false });
    let app = await boot(phone).start('a');
    press(await app.card('a'), 'Close Turn on notifications'); await settle();
    const visible = async (at, user = 'a') => { mock.timers.setTime(at); app = await boot(phone).start(user); return shown(await app.card(user)); };
    assert.equal(await visible(start), false);
    assert.equal(await visible(start + 30 * DAY - 1), false);
    assert.equal(await visible(start + 30 * DAY - 1, 'b'), true, 'another account has its own');
    assert.equal(await visible(start + 30 * DAY), true);
    assert.equal(await visible(start + 400 * DAY), true, 'clock far ahead');
    // As written: any clock set back before the close time (even by 1 s) shows the card again.
    assert.equal(await visible(start - 1000), true);
  } finally { mock.timers.reset(); }
});

test('reminder: used by the first confirmed request only, once per account, closable', async () => {
  const phone = makePhone({ granted: false });
  const app = await boot(phone).start('a');
  const first = await app.reminder('a');
  assert.deepEqual(texts(first), ['Know when they answer', 'Turn on']);
  press(first, 'Close Know when they answer'); assert.equal(shown(first), false);
  assert.equal(shown(await app.reminder('a')), false);
  assert.equal(shown(await app.reminder('b')), true);
  const on = makePhone();
  const granted = await boot(on).start('a');
  assert.equal(shown(await granted.reminder('a')), false);
  on.granted = false; await granted.resume();
  assert.equal(shown(await granted.reminder('a')), false, 'the first request was already used');
});

test('profile: the reminder mounts only after the server confirms the request as outgoing', async () => {
  const peer = 'peer';
  for (const [result, status, expected] of [[true, 'outgoing', true], [undefined, 'none', false], [true, 'none', false], [true, 'friends', false]]) {
    const { react, mount } = runtime();
    let state = { friendStatus: 'none' };
    const blockList = { ready: true, ids: new Set() };
    const controller = {
      requestFriend: async () => { state = { ...state, friendStatus: status }; return result; },
      getSnapshot: () => ({ summary: state }),
    };
    const summary = () => ({ targetId: peer, friendsCount: 0, followingCount: 0, following: false, requestId: null, requestRevision: null, followRevision: 0, unreadCount: 0, ...state });
    const { ProfileConnections } = load('src/components/profile/profile-connections.tsx', {
      react: { ...react, useRef: value => react.useState({ current: value })[0] }, 'react/jsx-runtime': { jsx, jsxs: jsx },
      'react-native': { AccessibilityInfo: { announceForAccessibility() {} }, Pressable: 'Pressable', StyleSheet: { create: value => value }, Text: 'Text', View: 'View' },
      '@expo/vector-icons/Feather': { __esModule: true, default: 'Feather' }, 'expo-router': { useRouter: () => ({ push() {} }) },
      '@/components/journey/story-sheet': { StorySheet: 'StorySheet' }, '@/components/popup-sheet': { PopupSheet: 'PopupSheet' }, '@/components/notifications/push-cards': { PushReminder: 'PushReminder' },
      '@/components/profile/connection-list': { ConnectionFeedback: 'Feedback', ConnectionList: 'List', Control: 'Control' },
      '@/hooks/use-profile-connections': { useProfileConnections: () => ({ summary: summary(), owner: false, auth: { loading: false, session: { user: { id: 'a' } } }, loading: false, busy: null, uncertain: false, error: null, message: null, collection: null, items: [], controller }) },
      '@/hooks/use-blocked-creators': { useBlockedCreators: () => blockList }, '@/lib/release-flags': { messagesEnabled: () => false },
      './profile-stats-row': { ProfileStatsRow: 'Stats' }, '@/components/profile/profile-stats-row': { ProfileStatsRow: 'Stats' },
      '@/theme/dark-pilot': { darkPilotStyles: value => value }, '@/theme/mobile-theme': { theme: {}, primaryControl: {} },
    });
    const view = mount(() => ProfileConnections({ targetId: peer, name: 'Traveler' }), {});
    const flat = tree => !tree || typeof tree !== 'object' ? [] : [tree, ...[tree.props?.children].flat(Infinity).flatMap(flat)];
    const reminder = () => flat(view.tree).some(n => n.type === 'PushReminder');
    assert.equal(reminder(), false);
    flat(view.tree).find(n => n.props?.accessibilityLabel === 'Add buddy Traveler' || n.props?.label === 'Add buddy').props.onPress();
    await settle(); view.update();
    assert.equal(reminder(), expected, `${result} ${status}`);
  }
});

test('registration: channels, then token, then RPC; one in flight through resume and token events', async () => {
  const phone = makePhone(), hung = deferred();
  phone.fail.register_push_device = () => hung.promise;
  const app = await boot(phone).start('a');
  const order = phone.log.filter(name => name !== 'permission');
  assert.ok(order.indexOf('channel:news') < order.indexOf('expo-token') && order.indexOf('expo-token') < order.indexOf('register_push_device'), order.join());
  await app.resume(); await app.resume();
  phone.deviceToken = 'device-2'; app.listeners.token({ data: 'device-2' }); await settle();
  assert.equal(phone.count('register_push_device'), 1, 'one in flight');
  delete phone.fail.register_push_device; hung.resolve(); await settle();
  assert.equal(phone.count('register_push_device'), 2, 'the new token is sent afterwards');
  assert.ok(phone.rows.has('ExponentPushToken[synthetic-device-2]'));
  app.listeners.token({ data: 'device-2' }); await settle();
  assert.equal(phone.count('register_push_device'), 2);
});

test('account switch while the token or the RPC is pending: the new account ends up registered', async () => {
  for (const pending of ['expo-token', 'register_push_device']) {
    const phone = makePhone(), slow = deferred();
    phone.fail[pending] = () => slow.promise;
    const app = await boot(phone).start('a');
    delete phone.fail[pending];
    await app.signIn('b');
    slow.resolve(); await settle();
    assert.deepEqual([...phone.rows.values()], ['b'], pending);
    assert.equal(phone.count('register_push_device'), pending === 'expo-token' ? 1 : 2, pending);
  }
});

test('RPC failure is silent and retried only after a pause, on return to the app', async () => {
  mock.timers.enable({ apis: ['Date'], now: 1_800_000_000_000 });
  try {
    const phone = makePhone();
    phone.fail.register_push_device = () => { throw new Error('server down'); };
    const app = await boot(phone).start('a');
    for (let i = 0; i < 5; i++) await app.resume();
    assert.equal(phone.count('register_push_device'), 1);
    mock.timers.tick(59_999); await app.resume(); assert.equal(phone.count('register_push_device'), 1);
    delete phone.fail.register_push_device; mock.timers.tick(1); await app.resume();
    assert.equal(phone.count('register_push_device'), 2);
    assert.deepEqual([...phone.rows.values()], ['a']);
  } finally { mock.timers.reset(); }
});

test('sign-out: fast server removes the row, then the phone token, before the session ends', async () => {
  const phone = makePhone();
  const app = await boot(phone).start('a');
  phone.log.length = 0;
  await app.signOut();
  assert.deepEqual(phone.log, ['unregister_push_device', 'local-unregister', 'sign-out']);
  assert.equal(phone.rows.size, 0); assert.equal(phone.store.has('push:token'), false);
});

test('sign-out: a hanging server and phone delay it by 3 s + 2 s at most, never block it', async () => {
  const phone = makePhone();
  const app = await boot(phone).start('a');
  phone.fail.unregister_push_device = () => new Promise(() => {});
  phone.fail['local-unregister'] = () => new Promise(() => {});
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    let done = false;
    const leaving = app.signOutAccount().then(() => { done = true; });
    await settle(); mock.timers.tick(2999); await settle(); assert.equal(phone.count('local-unregister'), 0);
    mock.timers.tick(1); await settle(); assert.equal(phone.count('local-unregister'), 1); assert.equal(done, false);
    mock.timers.tick(2000); await leaving;
    assert.equal(phone.count('sign-out'), 1);
  } finally { mock.timers.reset(); }
});

test('sign-out: failing server still signs out; a failed sign-out registers again', async () => {
  const phone = makePhone();
  let app = await boot(phone).start('a');
  phone.fail.unregister_push_device = () => { throw new Error('500'); };
  await app.signOut();
  assert.equal(phone.count('local-unregister'), 1);

  delete phone.fail.unregister_push_device;
  app = await boot(phone).start('a');
  phone.signOutError = { message: 'no' };
  await assert.rejects(app.signOutAccount(), /couldn’t sign you out/); await settle();
  assert.deepEqual([...phone.rows.values()], ['a']);
});

test('offline sign-out, then another account signs in: it takes over once online', async () => {
  mock.timers.enable({ apis: ['Date'], now: 1_800_000_000_000 });
  try {
    const phone = makePhone();
    const app = await boot(phone).start('a');
    const offline = () => { throw new Error('offline'); };
    for (const name of ['unregister_push_device', 'local-unregister', 'register_push_device']) phone.fail[name] = offline;
    await app.signOut();
    assert.ok(phone.store.has('push:token'), 'kept for another try');
    // The server still names the old account: deleting the phone token needs the network too.
    assert.deepEqual([...phone.rows.values()], ['a']);
    await app.signIn('b');
    phone.fail = {}; mock.timers.tick(60_000); await app.resume();
    assert.deepEqual([...phone.rows.values()], ['b']);
  } finally { mock.timers.reset(); }
});

test('offline sign-out, app closed: the next start online while signed out deletes the phone token', async () => {
  const phone = makePhone();
  const app = await boot(phone).start('a');
  for (const name of ['unregister_push_device', 'local-unregister']) phone.fail[name] = () => { throw new Error('offline'); };
  await app.signOut();
  phone.fail = {}; phone.log.length = 0;
  await boot(phone).start();
  assert.equal(phone.count('local-unregister'), 1);
  assert.equal(phone.store.has('push:token'), false);
});

const response = (identifier, data) => ({ actionIdentifier: 'default', notification: { request: { identifier, content: { data } } } });
test('taps: cold start, background and open open Notifications once; old responses are not reopened', async () => {
  const phone = makePhone({ lastResponse: response('cold', { v: 1, type: 'buddy_request', url: 'https://evil.example' }) });
  const app = await boot(phone).start('a');
  assert.deepEqual(app.routes, ['/notifications']);
  app.listeners.response(response('cold', {}));
  app.listeners.response(response('warm', { v: 99, type: 'something_new' }));
  app.listeners.response(response('warm', {}));
  app.listeners.response(response('bare', undefined));
  assert.deepEqual(app.routes, ['/notifications', '/notifications', '/notifications']);
  app.runtime.update(); await app.resume();
  app.runtime.unmount(); app.runtime = app.mount(app.hooks.PushRuntime); await settle();
  assert.equal(app.routes.length, 3, 'a remount does not reopen');
  assert.deepEqual((await boot(phone).start('a')).routes, [], 'next start');
  const out = await boot(makePhone({ lastResponse: response('n', {}) })).start();
  assert.deepEqual(out.routes, ['/notifications'], 'signed out still opens the screen with its sign-in message');
  assert.match(readFileSync('src/app/notifications.tsx', 'utf8'), /Sign in to see your notifications/);
});

const journey = '/journey/abcdefab-1234-4abc-8def-abcdefabcdef', noteId = '12345678-1234-4234-8234-123456789012';
const journeyData = { v: 1, type: 'journey', notificationId: noteId, url: journey };
const markOf = user => [user, user, user, { action: 'read', notificationIds: [noteId] }];

test('journey taps: cold start, background and open app open the journey once and mark it read', async () => {
  const phone = makePhone({ lastResponse: response('cold', journeyData) });
  const app = await boot(phone).start('a');
  assert.deepEqual(app.routes, [journey]);
  assert.deepEqual(app.marks, [markOf('a')]);
  assert.equal(app.unreadRefreshes.length, 1, 'the bell is read again');
  app.listeners.response(response('cold', journeyData));
  app.listeners.response(response('warm', journeyData)); app.listeners.response(response('warm', journeyData));
  await app.resume(); app.listeners.response(response('back', journeyData)); await settle();
  assert.deepEqual(app.routes, [journey, journey, journey]);
  assert.equal(app.marks.length, 3);
  const next = await boot(phone).start('a');
  assert.deepEqual([next.routes, next.marks], [[], []], 'an old tap is not opened or saved at the next start');
});

test('journey taps: the session may still be loading; signed out nothing is saved, also after signing in', async () => {
  const phone = makePhone({ lastResponse: response('cold', journeyData) });
  const app = boot(phone);
  app.auth.loading = true;
  app.runtime = app.mount(app.hooks.PushRuntime); await settle();
  assert.deepEqual([app.routes, app.marks], [[journey], []], 'navigation does not wait');
  app.auth.loading = false; await app.signIn('a');
  assert.deepEqual(app.marks, [markOf('a')]);
  const out = await boot(makePhone({ lastResponse: response('n', journeyData) })).start();
  await out.signIn('a');
  assert.deepEqual([out.routes, out.marks], [[journey], []]);
});

test('journey taps: a failed save or no backend is silent; bad data opens Notifications and saves nothing', async () => {
  for (const patch of [{ fail: { 'mark-read': () => { throw new Error('offline'); } } }, { noBackend: true }]) {
    const app = await boot(makePhone(patch)).start('a');
    app.listeners.response(response('x', journeyData)); await settle();
    assert.deepEqual([app.routes, app.unreadRefreshes.length], [[journey], 0]);
  }
  const app = await boot(makePhone()).start('a');
  app.listeners.response(response('no-id', { ...journeyData, notificationId: 'nope' }));
  for (const [name, data] of [['buddy', { v: 1, type: 'buddy_request', notificationId: noteId, url: '/notifications' }], ['text', 'x'], ['null', null], ['number', { url: 5 }], ['host', { ...journeyData, url: 'https://evil.example' + journey }]]) app.listeners.response(response(name, data));
  await settle();
  assert.deepEqual(app.routes, [journey, ...Array(5).fill('/notifications')]);
  assert.deepEqual(app.marks, []);
});

test('open app: banner unless Notifications is in front; the bell and the open list refresh', async () => {
  const app = await boot(makePhone()).start('a');
  assert.equal((await app.listeners.handler.handleNotification()).shouldShowBanner, true);
  app.listeners.received({});
  assert.equal(app.unreadRefreshes.length, 1);
  let reloads = 0;
  const reload = () => { reloads++; };
  const screen = app.mount(() => { app.hooks.useNotificationsInFront(reload); return null; });
  assert.deepEqual(await app.listeners.handler.handleNotification(), { shouldShowBanner: false, shouldShowList: false, shouldPlaySound: false, shouldSetBadge: false });
  app.listeners.received({});
  assert.deepEqual([app.unreadRefreshes.length, reloads], [2, 1]);
  screen.unmount();
  assert.equal((await app.listeners.handler.handleNotification()).shouldShowBanner, true);
  app.listeners.received({});
  assert.equal(reloads, 1);
});

test('bell: a push during a running read is read once more, so the newer count wins', async () => {
  const reads = [], seen = [], focus = [];
  let value = null;
  const hook = load('src/hooks/use-inbox-unread.ts', {
    'expo-router': { useFocusEffect: fn => focus.push(fn) },
    react: { useCallback: fn => fn, useSyncExternalStore: (subscribe, get) => { value = get; subscribe(() => seen.push(get().count)); return get(); } },
    'react-native': { AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) } },
    '@/lib/connections/queries': { connectionPort: () => ({ unread: () => new Promise(resolve => reads.push(resolve)) }) },
    './session-context': { useSessionState: () => ({ loading: false, error: null, session: { user: { id: 'a' }, access_token: 't' } }) },
  });
  hook.useInboxUnread('/x');
  const blur = focus[0]();
  hook.refreshInboxUnread(); hook.refreshInboxUnread();
  assert.equal(reads.length, 1);
  reads[0](1); await settle();
  assert.equal(reads.length, 2);
  reads[1](2); await settle();
  assert.equal(value().count, 2);
  blur(); hook.refreshInboxUnread();
  assert.equal(reads.length, 2, 'no bar in front: no read');
});

// The quiet list reload against the real connections controller.
async function inbox() {
  const { createConnectionsController } = load('src/lib/connections/model.ts', {});
  const me = 'me', gates = {};
  const row = (id, readAt = null) => ({ id, person: null, kind: 'announcement', title: id, body: id, link: null, readAt, createdAt: '2026-12-31T00:00:00Z' });
  const server = { unread: 1, items: [row('b')], next: 'older' };
  const summary = () => ({ targetId: me, friendStatus: 'none', requestId: null, requestRevision: null, following: false, followRevision: 0, friendsCount: 0, followingCount: 0, unreadCount: server.unread });
  // Each answer is fixed when the request is made and can be held back.
  const answer = async (name, value) => { const gate = gates[name]; if (gate) await gate(); return value; };
  const port = {
    read: () => answer('read', summary()),
    list: (_collection, cursor) => answer(cursor ? 'more' : 'list', cursor ? { items: [row('a')], nextCursor: null } : { items: [...server.items], nextCursor: server.next }),
    // The server handles the save when the request is let through.
    write: async () => { await answer('write'); server.unread -= 1; return summary(); },
  };
  const controller = createConnectionsController(port, me, me, () => 'id');
  controller.select('inbox'); controller.resume(); await settle();
  const hold = name => { const gate = deferred(); gates[name] = () => gate.promise; return () => { delete gates[name]; gate.resolve(); }; };
  return { controller, server, gates, hold, row, me, state: () => controller.getSnapshot(), ids: () => controller.getSnapshot().items.map(item => item.id) };
}

test('quiet refresh: during mark as read the row stays read and the count settles', async () => {
  const h = await inbox();
  const save = h.hold('write');
  void h.controller.act(h.me, { action: 'read', notificationIds: ['b'] }); await settle();
  h.server.items = [h.row('c'), h.row('b')]; h.server.unread = 2;
  await h.controller.refresh();
  assert.deepEqual(h.ids(), ['c', 'b']);
  assert.ok(h.state().items[1].readAt);
  assert.equal(h.state().summary.unreadCount, 1);
  save(); await settle();
  assert.equal(h.state().summary.unreadCount, 1);
});

test('quiet refresh: an error or a hung answer leaves the list visible and unchanged', async () => {
  const h = await inbox();
  const seen = []; h.controller.subscribe(() => seen.push(h.state().items.length));
  h.gates.list = () => { throw new Error('offline'); };
  await h.controller.refresh();
  h.gates.list = () => new Promise(() => {});
  mock.timers.enable({ apis: ['setTimeout'] });
  try { const waiting = h.controller.refresh(); await settle(); mock.timers.tick(15000); await waiting; }
  finally { mock.timers.reset(); }
  assert.deepEqual([h.ids(), h.state().listError, h.state().error, h.state().loading, h.state().listLoading], [['b'], null, null, false, false]);
  assert.ok(seen.every(length => length > 0));
});

test('quiet refresh: loading more or an Accept started meanwhile wins', async () => {
  const h = await inbox();
  const list = h.hold('list');
  h.server.items = [h.row('c'), h.row('b')];
  const quiet = h.controller.refresh(); await settle();
  h.controller.more(); await settle();
  list(); await quiet;
  assert.deepEqual(h.ids(), ['c', 'b', 'a'], 'the older page is kept, and the late quiet answer is read again instead of lost');
});

test('finding (low): a push during Load more is not shown when the page arrives', async () => {
  const h = await inbox();
  const more = h.hold('more');
  h.controller.more(); await settle();
  h.server.items = [h.row('c'), h.row('b')];
  await h.controller.refresh();
  more(); await settle();
  assert.ok(h.ids().includes('c'), h.ids().join());
});

test('finding (low): a quiet answer older than a finished mark as read restores the old count', async () => {
  const h = await inbox();
  const list = h.hold('list');
  const quiet = h.controller.refresh(); await settle();
  await h.controller.act(h.me, { action: 'read', notificationIds: ['b'] });
  assert.equal(h.state().summary.unreadCount, 0);
  list(); await quiet;
  assert.equal(h.state().summary.unreadCount, 0);
});

test('finding (low): a save answered before a new push, arriving after the quiet reload, hides it from the count', async () => {
  const h = await inbox();
  const reply = deferred();
  // The server saved at once (count 0); only the reply is slow.
  const summary = { targetId: h.me, friendStatus: 'none', requestId: null, requestRevision: null, following: false, followRevision: 0, friendsCount: 0, followingCount: 0, unreadCount: 0 };
  const { createConnectionsController } = load('src/lib/connections/model.ts', {});
  let unread = 1, items = [h.row('b')];
  const controller = createConnectionsController({ read: async () => ({ ...summary, unreadCount: unread }), list: async () => ({ items, nextCursor: null }), write: () => reply.promise }, h.me, h.me, () => 'id');
  controller.select('inbox'); controller.resume(); await settle();
  const save = controller.act(h.me, { action: 'read', notificationIds: ['b'] }); await settle();
  unread = 1; items = [h.row('c'), h.row('b')];
  await controller.refresh();
  reply.resolve({ ...summary, unreadCount: 0 }); await save;
  assert.equal(controller.getSnapshot().summary.unreadCount, 1);
});

test('finding (low): off then on again in Android settings does not register again in the same run', async () => {
  const phone = makePhone();
  const app = await boot(phone).start('a');
  phone.granted = false; await app.resume();
  phone.granted = true; await app.resume();
  assert.equal(phone.count('register_push_device'), 2);
});

test('storage unavailable or corrupted: no crash, no prompt loop, sign-out still completes', async () => {
  const broken = makePhone({ granted: false, storageBroken: true });
  const app = await boot(broken).start('a');
  assert.equal(open(await app.home()), false);
  assert.equal(shown(await app.card('a')), false);
  assert.equal(shown(await app.reminder('a')), false);
  broken.granted = true; await app.resume(); await app.signOut();
  assert.equal(broken.count('sign-out'), 1);
  assert.equal(broken.count('register_push_device'), 0, 'the token is not sent unless it can be remembered');

  const corrupted = makePhone({ granted: false });
  corrupted.store.set('push:card:a', '{not a time').set('push:ask:a', '\u0000').set('push:token', '%%%');
  const other = await boot(corrupted).start('a');
  assert.equal(shown(await other.card('a')), true);
  assert.equal(open(await other.home()), false);
  await other.signOut();
  assert.equal(corrupted.store.has('push:token'), false);
});

test('nothing is written to the console, also when every step fails with the token in the error', async () => {
  const written = [];
  const spies = ['log', 'info', 'warn', 'error', 'debug', 'trace'].map(name => mock.method(console, name, (...args) => written.push(args)));
  try {
    const phone = makePhone();
    for (const name of ['register_push_device', 'unregister_push_device', 'local-unregister']) phone.fail[name] = () => { throw new Error('ExponentPushToken[synthetic-device-1]'); };
    const app = await boot(phone).start('a');
    await app.resume(); await app.signOut(); await app.signIn('b'); app.listeners.received({});
  } finally { spies.forEach(spy => spy.mock.restore()); }
  assert.deepEqual(written, []);
});

test('app.config.js: env path wins, else the local file, else app.json unchanged', () => {
  const source = readFileSync('app.config.js', 'utf8');
  const base = JSON.parse(readFileSync('app.json', 'utf8')).expo;
  const real = createRequire(import.meta.url);
  const run = (env, hasFile) => {
    const module = { exports: {} };
    new Function('module', 'require', 'process', '__dirname', source)(module, name => name === 'fs' ? { existsSync: file => { assert.equal(path.basename(file), 'google-services.json'); return hasFile; } } : real(name), { env }, 'root');
    return module.exports({ config: structuredClone(base) });
  };
  const withFile = value => ({ ...base, android: { ...base.android, googleServicesFile: value } });
  assert.deepEqual(run({ GOOGLE_SERVICES_JSON: 'synthetic/env.json' }, true), withFile('synthetic/env.json'));
  assert.deepEqual(run({ GOOGLE_SERVICES_JSON: 'synthetic/env.json' }, false), withFile('synthetic/env.json'));
  assert.deepEqual(run({}, true), withFile('./google-services.json'));
  assert.deepEqual(run({}, false), base);
  assert.deepEqual(run({ GOOGLE_SERVICES_JSON: '' }, false), base);
});
