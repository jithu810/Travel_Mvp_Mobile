import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { mock, test } from 'node:test';
import ts from 'typescript';

// P85: push in the app. Synthetic tokens and accounts only; no native module, network or backend.
function load(file, modules = {}) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  new Function('require', 'exports', code)(name => { assert.ok(name in modules, name); return modules[name]; }, exports);
  return exports;
}
const model = load('src/lib/notifications/model.ts');
const links = load('src/lib/notifications/links.ts', { 'expo-constants': { __esModule: true, default: {} } });
const registrationModule = load('src/lib/notifications/registration.ts');
const { createPushController } = load('src/lib/notifications/controller.ts', { './model': model, './registration': registrationModule });
const { createRegistration, TOKEN_ITEM } = registrationModule;
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(setImmediate); };
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const storageOf = (values = new Map()) => ({ values, getItem: async name => values.get(name) ?? null, setItem: async (name, value) => { values.set(name, value); }, removeItem: async name => { values.delete(name); } });

function world({ available = true, granted = true, canAskAgain = true, ...limits } = {}) {
  const log = [], storage = storageOf(), clock = { now: 1000 };
  const phone = { granted, canAskAgain };
  const fail = {};
  let tokens = 0;
  const step = async name => { log.push(name); if (fail[name]) await fail[name](); };
  const adapter = {
    available,
    permission: async () => ({ ...phone }),
    request: async () => { await step('request'); phone.granted = phone.answer ?? true; return { ...phone }; },
    openSettings: async () => { await step('settings'); },
    setChannels: async () => { await step('channels'); },
    token: async () => { await step('token'); return 'ExponentPushToken[synthetic-' + (++tokens) + ']'; },
    unregister: async () => { await step('local-unregister'); },
    dismiss: async () => { await step('dismiss'); },
  };
  const session = { ended: true };
  const port = { register: async () => { await step('register'); }, unregister: async () => { await step('server-unregister'); }, sessionEnded: async () => session.ended };
  const registration = createRegistration({ adapter, port, storage, granted: () => phone.granted, now: () => clock.now, ...limits });
  const count = name => log.filter(entry => entry === name).length;
  return { log, storage, clock, phone, session, fail, adapter, port, registration, count };
}

test('signed in and allowed: channels, then token, then register; once per start and sign-in', async () => {
  const w = world();
  await w.registration.setUser('a');
  assert.deepEqual(w.log, ['channels', 'token', 'register']);
  assert.ok(w.storage.values.get(TOKEN_ITEM));
  await w.registration.setUser('a'); await w.registration.resume(); await w.registration.sync();
  assert.equal(w.count('register'), 1, 'nothing to do while registered');
  await w.registration.sync(true);
  assert.equal(w.count('register'), 2, 'a new token or new permission registers again');
});

test('nothing is registered without permission, without the module or signed out', async () => {
  for (const options of [{ granted: false }, { available: false }]) {
    const w = world(options);
    await w.registration.setUser('a'); await w.registration.resume(); await w.registration.release();
    assert.equal(w.count('token') + w.count('register'), 0, JSON.stringify(options));
  }
  const w = world();
  await w.registration.setUser(null);
  assert.deepEqual(w.log, [], 'signed out with nothing stored does nothing');
});

test('a failure is silent and retried at a later return to the app, not in a loop', async () => {
  const w = world();
  w.fail.register = () => { throw new Error('offline'); };
  await w.registration.setUser('a'); await settle();
  assert.equal(w.count('register'), 1);
  await w.registration.resume();
  assert.equal(w.count('register'), 1, 'paused');
  delete w.fail.register; w.clock.now += 60001;
  await w.registration.resume();
  assert.equal(w.count('register'), 2);
});

test('one registration at a time; a slow answer for the previous account is ignored and the new one registers', async () => {
  const w = world(), slow = deferred();
  w.fail.token = () => slow.promise;
  const first = w.registration.setUser('a'); await settle();
  void w.registration.setUser('b'); await settle();
  assert.equal(w.count('token'), 1, 'one in flight');
  delete w.fail.token; slow.resolve(); await first; await settle();
  assert.equal(w.count('token'), 2);
  assert.equal(w.count('register'), 1, 'the old token request was dropped, only the new account registered');
});

test('a registration that hangs is given up, and its late token is never sent', async () => {
  const w = world({ runMs: 20 }), hung = deferred();
  w.fail.token = () => hung.promise;
  await w.registration.setUser('a');
  delete w.fail.token; hung.resolve(); await settle();
  assert.equal(w.count('register'), 0);
  w.clock.now += 60001; await w.registration.resume();
  assert.equal(w.count('register'), 1);
});

test('sign-out removes the registration on the server, then on the phone, and the next sign-in registers again', async () => {
  const w = world();
  await w.registration.setUser('a'); w.log.length = 0;
  await w.registration.release();
  assert.deepEqual(w.log, ['server-unregister', 'local-unregister']);
  assert.equal(w.storage.values.has(TOKEN_ITEM), false);
  await w.registration.sync(true); await w.registration.resume();
  assert.equal(w.count('register'), 0, 'nothing is registered between the release and the end of the session');
  await w.registration.setUser(null); await w.registration.setUser('a');
  assert.equal(w.count('register'), 1);
});

test('sign-out never hangs or fails; an offline one is finished later while signed out', async () => {
  const w = world({ serverMs: 20, localMs: 20 });
  await w.registration.setUser('a');
  w.fail['server-unregister'] = () => new Promise(() => {});
  w.fail['local-unregister'] = () => { throw new Error('offline'); };
  await w.registration.release();
  assert.ok(w.storage.values.has(TOKEN_ITEM), 'kept for another try');
  await w.registration.setUser(null); await settle();
  const tries = w.count('local-unregister');
  await w.registration.resume();
  assert.equal(w.count('local-unregister'), tries, 'paused after a failure');
  delete w.fail['local-unregister']; w.clock.now += 60001;
  await w.registration.resume();
  assert.equal(w.storage.values.has(TOKEN_ITEM), false);
});

test('a session that ended without Sign out also stops pushes to the phone', async () => {
  const w = world();
  await w.registration.setUser('a'); w.log.length = 0;
  await w.registration.setUser(null);
  await settle();
  assert.deepEqual([...w.log].sort(), ['dismiss', 'local-unregister']);
});

test('sign-out waits for a registration still being sent, so it cannot land after the removal', async () => {
  const w = world(), slow = deferred();
  w.fail.register = () => slow.promise;
  void w.registration.setUser('a'); await settle();
  const released = w.registration.release(); await settle();
  assert.equal(w.count('server-unregister'), 0);
  slow.resolve(); await released;
  assert.equal(w.count('server-unregister'), 1);
});

test('a sign-out that fails registers again', async () => {
  const w = world();
  w.session.ended = false;
  await w.registration.setUser('a'); await w.registration.release();
  await w.registration.restore();
  assert.equal(w.count('register'), 2);
});

test('turning on: Android box while it can show, settings afterwards; permission is read again on return', async () => {
  const w = world({ granted: false });
  const push = createPushController({ adapter: w.adapter, port: w.port, storage: w.storage, now: () => w.clock.now });
  let changes = 0; push.subscribe(() => { changes++; });
  await push.start();
  assert.deepEqual(w.log, ['channels'], 'channels at every start, nothing else while off');
  assert.deepEqual(push.getSnapshot(), { available: true, loaded: true, granted: false, canAskAgain: true });
  await push.setUser('a');
  w.phone.answer = false;
  await push.turnOn();
  assert.equal(w.count('request'), 1); assert.equal(w.count('register'), 0);
  w.phone.canAskAgain = false; await push.resume();
  await push.turnOn();
  assert.equal(w.count('settings'), 1); assert.equal(w.count('request'), 1);
  w.phone.granted = true; await push.resume();
  assert.equal(push.getSnapshot().granted, true);
  assert.equal(w.count('register'), 1, 'turned on in settings');
  assert.ok(changes >= 3);
});

test('allowing in the Android box registers at once', async () => {
  const w = world({ granted: false });
  const push = createPushController({ adapter: w.adapter, port: w.port, storage: w.storage });
  await push.start(); await push.setUser('a'); await push.turnOn();
  assert.equal(w.count('register'), 1);
  assert.ok(w.log.lastIndexOf('channels') < w.log.indexOf('register'));
});

test('without the native module everything is unavailable and nothing is called', async () => {
  const w = world({ available: false });
  const push = createPushController({ adapter: w.adapter, port: w.port, storage: w.storage });
  await push.start(); await push.setUser('a'); await push.resume(); await push.turnOn(); await push.release();
  assert.deepEqual(w.log, []);
  assert.deepEqual(push.getSnapshot(), { available: false, loaded: false, granted: false, canAskAgain: true });
  assert.equal(model.isOff(push.getSnapshot()), false);
});

test('the first-sign-in screen: signed in, Home ready, no intro, off and Android can still ask', () => {
  const off = { available: true, loaded: true, granted: false, canAskAgain: true };
  const view = { userId: 'a', homeReady: true, introPending: false };
  assert.equal(model.canAsk(off, view), true);
  for (const patch of [{ userId: null }, { homeReady: false }, { introPending: true }]) assert.equal(model.canAsk(off, { ...view, ...patch }), false, JSON.stringify(patch));
  for (const patch of [{ available: false }, { loaded: false }, { granted: true }, { canAskAgain: false }]) assert.equal(model.canAsk({ ...off, ...patch }, view), false, JSON.stringify(patch));
});

test('asked and reminded once per account; a closed card stays hidden for 30 days', async () => {
  const storage = storageOf(), clock = { now: 5000 };
  const memory = model.createPromptMemory(storage, () => clock.now);
  assert.deepEqual(await Promise.all([memory.claimAsk('a'), memory.claimAsk('a')]), [true, false]);
  assert.equal(await memory.claimAsk('b'), true);
  assert.equal(await memory.claimReminder('a'), true);
  const later = model.createPromptMemory(storage, () => clock.now);
  assert.deepEqual([await later.claimAsk('a'), await later.claimReminder('a'), await later.claimReminder('b')], [false, false, true]);
  assert.equal(await memory.cardHidden('a'), false);
  await memory.closeCard('a');
  clock.now += model.CARD_PAUSE_MS - 1; assert.equal(await memory.cardHidden('a'), true);
  assert.equal(await memory.cardHidden('b'), false);
  clock.now += 1; assert.equal(await memory.cardHidden('a'), false);
  assert.equal(model.cardPaused(String(clock.now + 1000), clock.now), false, 'a changed clock does not hide it for good');
  const broken = model.createPromptMemory({ getItem: async () => { throw Error('x'); }, setItem: async () => {}, removeItem: async () => {} });
  assert.deepEqual([await broken.claimAsk('a'), await broken.cardHidden('a')], [false, true]);
});

test('every tap opens Notifications once, whatever it carries', () => {
  let opened = 0;
  const tap = model.createTapHandler(() => { opened++; });
  const response = (identifier, data) => ({ actionIdentifier: 'default', notification: { request: { identifier, content: { data } } } });
  tap(response('one', { v: 1, type: 'buddy_request', url: '/notifications' }));
  tap(response('one', {}));
  tap(response('two', { v: 9, type: 'unknown', url: 'https://evil.example' }));
  tap(null); tap(undefined);
  assert.equal(opened, 2);
});

test('a tap hands on its data; only an exact journey path with a lower-case uuid opens a journey', () => {
  const got = [], uuid = 'abcdefab-1234-4abc-8def-abcdefabcdef', path = '/journey/' + uuid;
  const tap = model.createTapHandler(data => got.push(data));
  tap({ notification: { request: { identifier: 'a', content: { data: { url: path } } } } }); tap({ notification: {} }); tap({});
  assert.deepEqual(got, [{ url: path }, undefined, undefined]);
  assert.deepEqual(links.tapTarget({ v: 1, type: 'journey', url: path, notificationId: uuid }), { route: path, notificationId: uuid });
  for (const notificationId of [undefined, null, 7, '', 'x', uuid + ' ', { toString: () => uuid }, [uuid]]) assert.equal(links.tapTarget({ url: path, notificationId }).notificationId, null);
  for (const data of [undefined, null, 0, 1, true, '', path, [], [path], {}, { url: null }, { url: 7 }, { url: [path] }, { url: { toString: () => path } }, { url: '/notifications' }, { url: path.toUpperCase() },
    { url: path + '\n' }, { url: path + '?a=1' }, { url: path + '/edit' }, { url: 'https://evil.example' + path }, { url: '/journey/constructor' }, { link: path }]) assert.equal(links.tapTarget(data), null, JSON.stringify(data));
});

test('with Notifications in front there is no banner or sound; otherwise there is', () => {
  assert.deepEqual(model.foregroundBehaviour(false), { shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false });
  assert.deepEqual(model.foregroundBehaviour(true), { shouldShowBanner: false, shouldShowList: false, shouldPlaySound: false, shouldSetBadge: false });
});

function nativeAdapter({ modules = true, os = 'android' } = {}) {
  const calls = [], listeners = {}, requiredPackage = [];
  const sub = name => fn => { listeners[name] = fn; return { remove: () => { delete listeners[name]; } }; };
  const notifications = {
    AndroidImportance: { HIGH: 6, DEFAULT: 5 },
    setNotificationChannelAsync: async (id, channel) => { calls.push([id, channel.name, channel.importance]); },
    deleteNotificationChannelAsync: async id => { calls.push(['delete', id]); },
    getDevicePushTokenAsync: async () => ({ data: 'device-1' }),
    getExpoPushTokenAsync: async options => { calls.push(['expo-token', options.projectId, options.devicePushToken.data]); return { data: 'ExponentPushToken[synthetic-native]' }; },
    addPushTokenListener: sub('token'), addNotificationReceivedListener: sub('received'), addNotificationResponseReceivedListener: sub('response'),
    setNotificationHandler: handler => { listeners.handler = handler; },
    getLastNotificationResponse: () => ({ notification: { request: { identifier: 'cold' } } }),
    clearLastNotificationResponse: () => { calls.push(['cleared']); },
  };
  const exports = {};
  const code = ts.transpileModule(readFileSync('src/lib/notifications/adapter.native.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function('require', 'exports', code)(name => {
    if (name === 'expo') return { requireOptionalNativeModule: () => modules ? {} : null };
    if (name === 'expo-constants') return { __esModule: true, default: { expoConfig: { android: { package: 'site.example.app' }, extra: { eas: { projectId: 'project' } } } } };
    if (name === 'react-native') return { Platform: { OS: os, constants: { Brand: 'google', Manufacturer: 'Google' } }, Linking: {} };
    if (name === 'expo-notifications') { requiredPackage.push(name); return notifications; }
    throw new Error(name);
  }, exports);
  return { adapter: exports.pushAdapter, calls, listeners, requiredPackage };
}

test('an old build without the native module, and iOS, never load the package', async () => {
  for (const options of [{ modules: false }, { os: 'ios' }]) {
    const h = nativeAdapter(options);
    assert.equal(h.adapter.available, false);
    h.adapter.onTap(() => {}); h.adapter.onReceived(() => ({}), () => {}); h.adapter.onTokenChange(() => {});
    await assert.rejects(h.adapter.permission());
    assert.deepEqual(h.requiredPackage, []);
  }
});

test('native adapter: the sender\'s channel ids, one token change per new device token, taps including the one that started the app', async () => {
  const h = nativeAdapter();
  assert.deepEqual(h.requiredPackage, [], 'loaded only when used');
  await h.adapter.setChannels();
  assert.deepEqual(h.calls, [['buddy-requests', 'Buddy requests', 6], ['news', 'News and updates', 6], ['delete', 'news-updates']]);
  let changes = 0; h.adapter.onTokenChange(() => { changes++; });
  h.listeners.token({ data: 'device-1' }); assert.equal(changes, 0, 'nothing registered yet');
  assert.equal(await h.adapter.token(), 'ExponentPushToken[synthetic-native]');
  assert.deepEqual(h.calls.at(-1), ['expo-token', 'project', 'device-1']);
  h.listeners.token({ data: 'device-1' }); assert.equal(changes, 0, 'reading the token is not a change');
  h.listeners.token({ data: 'device-2' }); h.listeners.token({ data: 'device-2' }); assert.equal(changes, 1);
  const taps = []; const stop = h.adapter.onTap(tap => taps.push(tap.notification.request.identifier));
  h.listeners.response({ notification: { request: { identifier: 'warm' } } });
  assert.deepEqual(taps, ['cold', 'warm']); stop(); assert.equal(h.listeners.response, undefined);
});

test('only a session confirmed as gone counts as ended; a failed refresh or an unavailable backend does not', async () => {
  let port, answer;
  const wire = supabase => load('src/lib/notifications/push.ts', {
    '@react-native-async-storage/async-storage': { default: {} }, '../supabase/client': { supabase }, './adapter': { pushAdapter: {} },
    './controller': { createPushController: options => { port = options.port; return {}; } }, './sign-out': { setSignOutHooks() {} },
  });
  wire({ auth: { getSession: async () => answer } });
  answer = { data: { session: null }, error: null }; assert.equal(await port.sessionEnded(), true);
  answer = { data: { session: { user: { id: 'a' } } }, error: null }; assert.equal(await port.sessionEnded(), false);
  answer = { data: { session: null }, error: { message: 'offline' } }; assert.equal(await port.sessionEnded(), false);
  wire(null); assert.equal(await port.sessionEnded(), false);
});

test('the web adapter reports unavailable', () => {
  assert.equal(load('src/lib/notifications/adapter.ts').pushAdapter.available, false);
});

test('sign-out releases the push registration before the session ends and ignores its failure', async () => {
  const hooks = load('src/lib/notifications/sign-out.ts'), order = [];
  let error = null;
  const auth = load('src/lib/auth/queries.ts', {
    '../supabase/client': { supabase: { auth: { signOut: async () => { order.push('sign-out'); return { error }; } } } },
    '../profile/edit-queries': { clearOwnProfileCache() {} }, '../social/sharing': { emailConfirmedUrl: () => null },
    './model': {}, '../notifications/sign-out': hooks,
  });
  hooks.setSignOutHooks({ before: async () => { order.push('release'); throw new Error('offline'); }, failed: () => order.push('restore') });
  await auth.signOutAccount();
  assert.deepEqual(order, ['release', 'sign-out']);
  order.length = 0; error = { message: 'x' };
  await assert.rejects(auth.signOutAccount());
  assert.deepEqual(order, ['release', 'sign-out', 'restore']);
});

test('the quiet reload adds new rows in place without a loading state', async () => {
  const { createConnectionsController } = load('src/lib/connections/model.ts');
  const me = 'me', row = (id, readAt = null) => ({ id, person: null, kind: 'announcement', title: id, body: id, link: null, readAt, createdAt: '2026-12-31T00:00:00Z' });
  const summary = { targetId: me, friendStatus: 'none', requestId: null, requestRevision: null, following: false, followRevision: 0, friendsCount: 0, followingCount: 0, unreadCount: 1 };
  let page = { items: [row('b')], nextCursor: 'older' }, broken = false;
  const port = { read: async () => ({ ...summary }), list: async (_collection, cursor) => { if (broken) throw new Error('offline'); return cursor ? { items: [row('a')], nextCursor: null } : page; } };
  const controller = createConnectionsController(port, me, me, () => 'id');
  controller.select('inbox'); controller.resume(); await settle();
  controller.more(); await settle();
  const seen = []; controller.subscribe(() => { const s = controller.getSnapshot(); seen.push([s.items.length, s.loading, s.listLoading]); });
  page = { items: [row('c'), row('b')], nextCursor: 'other' };
  await controller.refresh();
  assert.deepEqual(controller.getSnapshot().items.map(item => item.id), ['c', 'b', 'a'], 'older pages stay');
  assert.equal(controller.getSnapshot().nextCursor, null);
  assert.ok(seen.every(([length, loading, listLoading]) => length > 0 && !loading && !listLoading), 'never blank or loading');
  broken = true; await controller.refresh();
  assert.equal(controller.getSnapshot().items.length, 3); assert.equal(controller.getSnapshot().listError, null);
  controller.suspend(); seen.length = 0; broken = false; await controller.refresh();
  assert.deepEqual(controller.getSnapshot().items, [], 'nothing is read in the background');
});

test('config: the Firebase file is ignored by git, added only when there is one, and the icon is 96x96', () => {
  assert.match(readFileSync('.gitignore', 'utf8'), /^google-services\.json\r?$/m);
  const config = createRequire(import.meta.url)('../app.config.js');
  const base = JSON.parse(readFileSync('app.json', 'utf8')).expo;
  const before = process.env.GOOGLE_SERVICES_JSON;
  try {
    process.env.GOOGLE_SERVICES_JSON = 'dummy-path/google-services.json';
    assert.equal(config({ config: base }).android.googleServicesFile, 'dummy-path/google-services.json');
    delete process.env.GOOGLE_SERVICES_JSON;
    assert.equal(config({ config: base }).android.googleServicesFile, existsSync('google-services.json') ? './google-services.json' : undefined);
  } finally { if (before === undefined) delete process.env.GOOGLE_SERVICES_JSON; else process.env.GOOGLE_SERVICES_JSON = before; }
  const plugin = base.plugins.find(entry => Array.isArray(entry) && entry[0] === 'expo-notifications')[1];
  assert.equal(plugin.defaultChannel, 'news');
  const png = readFileSync(plugin.icon);
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20), png[25]], [96, 96, 6], '96x96 with transparency');
});

const { SIGNED_OUT_ITEM } = registrationModule;

test('a failed session refresh at start never unregisters or dismisses; a really ended session does', async () => {
  const w = world();
  await w.registration.setUser('a');
  // Next start: the refresh fails, so the app sees no session although there still is one.
  const next = createRegistration({ adapter: w.adapter, port: w.port, storage: w.storage, granted: () => true });
  w.session.ended = false; w.log.length = 0;
  await next.setUser(null); await next.resume(); await settle();
  assert.deepEqual(w.log, []);
  w.port.sessionEnded = async () => { throw new Error('unknown'); };
  await next.resume(); await settle();
  assert.deepEqual(w.log, [], 'unknown does nothing');
  w.port.sessionEnded = async () => true;
  await next.resume(); await settle();
  assert.deepEqual(w.log, ['local-unregister']);
});

test('a token deletion that finishes late does not kill the newer registration', async () => {
  const w = world({ localMs: 20 }), slow = deferred();
  await w.registration.setUser('a');
  w.fail['local-unregister'] = () => slow.promise;
  await w.registration.release(); await w.registration.setUser(null);
  await w.registration.setUser('b'); await settle();
  assert.equal(w.count('register'), 2, 'registration waits only so long');
  slow.resolve(); await settle();
  assert.equal(w.count('register'), 3, 'registered again after the late deletion');
  assert.notEqual(w.storage.values.get(TOKEN_ITEM), undefined);
});

test('cleaning waits for a running registration, and a token made after sign-out stays marked', async () => {
  const w = world({ serverMs: 20 }), slow = deferred();
  w.fail.token = () => slow.promise;
  void w.registration.setUser('a'); await settle();
  assert.equal(w.storage.values.get(TOKEN_ITEM), 'pending', 'marked before the token is made');
  await w.registration.release(); await w.registration.setUser(null); await settle();
  assert.equal(w.count('server-unregister'), 0, 'there was no token to remove');
  assert.equal(w.storage.values.has(TOKEN_ITEM), false);
  slow.resolve(); await settle();
  assert.equal(w.count('register'), 0);
  assert.equal(w.storage.values.get(TOKEN_ITEM), 'pending', 'the leftover is known');
  const before = w.count('local-unregister');
  await w.registration.resume();
  assert.equal(w.count('local-unregister'), before + 1);
  assert.equal(w.storage.values.has(TOKEN_ITEM), false);
});

test('restore after a failed sign-out does nothing once the session is gone', async () => {
  const w = world();
  w.session.ended = false;
  await w.registration.setUser('a'); await w.registration.release();
  w.session.ended = true; await w.registration.restore();
  assert.equal(w.count('register'), 1);
  w.session.ended = false; await w.registration.restore();
  assert.equal(w.count('register'), 2);
  assert.equal(w.storage.values.has(SIGNED_OUT_ITEM), false);
});

test('a thrown sign-out also restores registration', async () => {
  const hooks = load('src/lib/notifications/sign-out.ts'), order = [];
  const auth = load('src/lib/auth/queries.ts', {
    '../supabase/client': { supabase: { auth: { signOut: async () => { throw new Error('network'); } } } },
    '../profile/edit-queries': { clearOwnProfileCache() {} }, '../social/sharing': { emailConfirmedUrl: () => null },
    './model': {}, '../notifications/sign-out': hooks,
  });
  hooks.setSignOutHooks({ before: async () => { order.push('release'); }, failed: () => order.push('restore') });
  await assert.rejects(auth.signOutAccount(), /network/);
  assert.deepEqual(order, ['release', 'restore']);
});

test('sign-out dismisses the notifications already shown', async () => {
  const w = world();
  await w.registration.setUser('a'); w.session.ended = false;
  await w.registration.release(); await w.registration.setUser(null); await settle();
  assert.equal(w.count('dismiss'), 1);
});

test('setUser calls apply in order, also when the first one is still reading the permission', async () => {
  const w = world(), slow = deferred();
  let first = true;
  w.adapter.permission = async () => { if (first) { first = false; await slow.promise; } return { granted: true, canAskAgain: true }; };
  const push = createPushController({ adapter: w.adapter, port: w.port, storage: w.storage });
  const signedIn = push.setUser('a');
  await push.setUser(null);
  slow.resolve(); await signedIn; await settle();
  assert.equal(w.count('register'), 0, 'the older sign-in does not come back');
});

test('off and on again in Android settings registers again', async () => {
  const w = world();
  const push = createPushController({ adapter: w.adapter, port: w.port, storage: w.storage });
  await push.start(); await push.setUser('a');
  w.phone.granted = false; await push.resume(); w.phone.granted = true; await push.resume();
  assert.equal(w.count('register'), 2);
});

test('an old tap handed over again at the next start is not opened; a new one is', async () => {
  const storage = storageOf();
  let opened = 0;
  const run = async (identifier, cold) => {
    const memory = model.createPromptMemory(storage);
    model.createTapHandler(() => { opened++; }, { read: memory.lastTap, save: memory.saveTap })({ notification: { request: { identifier } } }, cold);
    await settle();
  };
  await run('one', true); await run('one', true);
  assert.equal(opened, 1);
  await run('two', false); await run('two', true); await run('three', true);
  assert.equal(opened, 3);
  assert.equal(storage.values.get('push:tap'), 'three', 'only the id is stored');
});

// The floating reminder, with a small hooks stand-in: states by position, effects rerun when their inputs change.
function bar({ reader = false, state = { available: true, loaded: true, granted: false, canAskAgain: true } } = {}) {
  const slots = [], jsx = (type, props) => ({ type, props });
  let cursor = 0, pending = [], closed = 0, readerListener;
  const react = {
    useState: initial => { const i = cursor++; slots[i] ??= { value: initial }; return [slots[i].value, next => { slots[i].value = typeof next === 'function' ? next(slots[i].value) : next; }]; },
    useEffect: (fn, deps) => { const i = cursor++; const old = slots[i]; if (old && deps.every((v, j) => Object.is(v, old.deps[j]))) return; pending.push(() => { old?.cleanup?.(); slots[i] = { deps, cleanup: fn() }; }); },
  };
  const { PushReminderBar } = load('src/components/notifications/push-cards.tsx', {
    react, 'react/jsx-runtime': { jsx, jsxs: jsx }, '@expo/vector-icons/Feather': { __esModule: true, default: 'Feather' },
    'react-native': { AccessibilityInfo: { addEventListener: (_n, fn) => { readerListener = fn; return { remove() {} }; }, isScreenReaderEnabled: async () => reader }, Pressable: 'Pressable', Text: 'Text', View: 'View', StyleSheet: { create: value => value } },
    '@/hooks/use-push': { usePushState: () => state }, '@/lib/notifications/model': model, '@/lib/notifications/push': { push: {} },
    '@/theme/dark-pilot': { darkPilotStyles: value => value }, '@/theme/mobile-theme': { theme: {}, primaryControl: {} },
  });
  const onClose = () => { closed++; };
  const render = () => { cursor = 0; const tree = PushReminderBar({ onClose }); const run = pending; pending = []; run.forEach(fn => fn()); return tree; };
  return { render, closed: () => closed, reader: value => readerListener(value), state };
}

test('the floating reminder leaves after 10 s without a touch, and stays while a screen reader is on', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const h = bar();
    h.render(); await settle();
    let tree = h.render();
    assert.equal(tree.props.style.position, 'absolute');
    mock.timers.tick(9000);
    tree.props.children.props.onTouchStart(); tree = h.render();
    mock.timers.tick(9999); assert.equal(h.closed(), 0, 'a touch starts the 10 s again');
    mock.timers.tick(1); assert.equal(h.closed(), 1);

    const spoken = bar({ reader: true });
    spoken.render(); await settle(); spoken.render();
    mock.timers.tick(60000); assert.equal(spoken.closed(), 0);
    spoken.reader(false); spoken.render(); mock.timers.tick(10000); assert.equal(spoken.closed(), 1);
  } finally { mock.timers.reset(); }
});

test('the floating reminder leaves when notifications are turned on', async () => {
  const h = bar({ state: { available: true, loaded: true, granted: true, canAskAgain: true } });
  assert.equal(h.render(), null);
  assert.equal(h.closed(), 1);
});

test('the profile screen holds the reminder, outside the profile card, and drops it on leaving', () => {
  const screen = readFileSync('src/app/profile/[username].tsx', 'utf8');
  assert.match(screen, /onReminder=\{\(\) => setReminderFor\(value\.profile\.id\)\}/);
  assert.match(screen, /refreshStats\(\); return closeReminder; \}/);
  assert.ok(screen.indexOf('<PushReminderBar') > screen.indexOf('ListEmptyComponent'), 'a sibling of the list, not part of its header');
});

test('the ask screen waits for Buddy map help and the tour bubble; settings sheets close on leaving Account', () => {
  assert.match(readFileSync('src/hooks/use-journey-buddy.tsx', 'utf8'), /sheetOpen/);
  assert.match(readFileSync('src/components/notifications/push-prompt.tsx', 'utf8'), /intro\.sheetOpen/);
  assert.match(readFileSync('src/app/account.tsx', 'utf8'), /listener\.remove\(\); setSettings\(false\); setPreferences\(false\);/);
});
