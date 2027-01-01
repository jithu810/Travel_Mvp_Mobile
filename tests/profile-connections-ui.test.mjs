import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

const jsx = (type, props) => ({ type, props });
function load(path, modules) {
  const exports = {};
  const source = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  new Function('require', 'exports', source)(name => {if (name === '@/lib/release-flags') return { messagesEnabled: () => true, buddyAiEnabled: () => false }; if (!(name in modules)) throw Error(name); return modules[name]; }, exports);
  return exports;
}
function nodes(tree) {
  if (!tree || typeof tree !== 'object' || (['StorySheet', 'PopupSheet'].includes(tree.type) && !tree.props.visible)) return [];
  if (typeof tree.type === 'function') return nodes(tree.type(tree.props));
  return [tree, ...[tree.props?.children].flat(Infinity).flatMap(nodes)];
}
const viewer = '11111111-1111-4111-8111-111111111111', peer = '22222222-2222-4222-8222-222222222222', requestId = '33333333-3333-4333-8333-333333333333';
const summary = (patch = {}) => ({ targetId: peer, friendStatus: 'none', requestId: null, requestRevision: null, following: false, followRevision: 0, friendsCount: 2, followingCount: 4, unreadCount: 1, ...patch });
const inboxItem = (patch = {}) => ({ id: requestId, person: { id: peer, username: 'traveler', displayName: 'Traveler', avatar: 'profile-avatars/private/raw.jpg' }, requestId, revision: 3, status: 'pending', kind: 'friend_request', readAt: null, createdAt: '2026-11-02T00:00:00Z', ...patch });

function uiHarness(patch = {}) {
  let cursor = 0;const slots = [], calls = [], routes = [], announced = [];
  let actResult;
  const blockList = { ready: false, ids: new Set() };
  const controller = { requestFriend: () => calls.push(['request']), act: (id, command) => { calls.push([id, command]);return actResult; }, load: () => calls.push(['read']),
    select: collection => { state = { ...state, collection };calls.push(['select', collection]); }, close: () => { state = { ...state, collection: null }; }, retryList: () => calls.push(['retry-list']), more: () => calls.push(['more']) };
  let state = { summary: summary(), owner: false, auth: { loading: false, session: { user: { id: viewer } } }, loading: false, busy: null, uncertain: false, error: null, message: null, collection: null, items: [], nextCursor: null, listLoading: false, listError: null, ...patch, controller };
  const native = Object.fromEntries(['View', 'Text', 'Pressable', 'ActivityIndicator', 'FlatList'].map(name => [name, name]));native.StyleSheet = { create: value => value };native.AccessibilityInfo = { announceForAccessibility: text => announced.push(text) };
  const { ProfileStatsRow } = load('src/components/profile/profile-stats-row.tsx', { 'react/jsx-runtime': { jsx, jsxs: jsx }, 'react-native': native, './profile-styles': { profileUIStyles: {} } });
  const theme = { '@/theme/dark-pilot': { darkPilotStyles: value => value }, '@/theme/mobile-theme': { theme: { text: '#fff', muted: '#ccc', accent: '#a0f' }, primaryControl: { backgroundColor: '#64c' } } };
  let removing = null;
  const list = load('src/components/profile/connection-list.tsx', { react: { useState: () => [removing, value => { removing = value; }] }, '@/components/popup-sheet': { PopupSheet: 'PopupSheet' }, 'react/jsx-runtime': { jsx, jsxs: jsx }, 'react-native': native, 'expo-router': { useRouter: () => ({ push: route => routes.push(route) }) }, ...theme,
    '@expo/vector-icons/Feather': { __esModule: true, default: 'Feather' }, '@/components/discovery/journey-photo': { JourneyPhoto: 'JourneyPhoto' } });
  const { ProfileConnections } = load('src/components/profile/profile-connections.tsx', {
    '@/components/profile/connection-list': list,
    '@/components/notifications/push-cards': { PushReminder: 'PushReminder' },
    '@/components/profile/profile-stats-row': { ProfileStatsRow },
    '@/hooks/use-blocked-creators': { useBlockedCreators: () => ({ ...blockList }) },
    'react/jsx-runtime': { jsx, jsxs: jsx }, react: { useState: initial => { const index = cursor++;slots[index] ??= initial;return [slots[index], value => { slots[index] = value; }]; }, useEffect: fn => { fn(); }, useRef: value => { const index = cursor++;slots[index] ??= { current: value };return slots[index]; } },
    'react-native': native, 'expo-router': { useRouter: () => ({ push: route => routes.push(route) }) },
    '@/hooks/use-profile-connections': { useProfileConnections: () => state }, '@/components/journey/story-sheet': { StorySheet: 'StorySheet' }, '@/components/popup-sheet': { PopupSheet: 'PopupSheet' },
    '@/theme/dark-pilot': { darkPilotStyles: value => value }, '@/theme/mobile-theme': { theme: { text: '#fff', muted: '#ccc', accent: '#a0f' }, primaryControl: { backgroundColor: '#64c' } }, '@expo/vector-icons/Feather': { __esModule: true, default: 'Feather' },
  });
  const render = (compact = false, onChanged, stats) => { cursor = 0;return ProfileConnections({ targetId: state.owner ? viewer : peer, name: 'Traveler', compact, onChanged, stats }); };
  return { render, blockList, calls, routes, announced, state: () => state, set: patch => { state = { ...state, ...patch }; }, setActResult: value => { actResult = value; } };
}
const button = (tree, label) => nodes(tree).find(node => node.type === 'Pressable' && node.props.accessibilityLabel === label);

const counts = { journeys: 6, friends: 3, followers: 24 };
test('the owner Following count opens its list and is blocked while reads are missing or uncertain; Edit needs no connection state', () => {
  const h = uiHarness({ owner: true }), render = () => h.render(true, undefined, counts);
  const control = button(render(), '4 following');
  assert.ok(control);assert.equal(control.props.disabled, false);control.props.onPress();
  assert.deepEqual(h.calls.at(-1), ['select', 'following']);
  h.set({ summary: null, collection: null });
  assert.equal(button(render(), 'Following, count unavailable').props.disabled, true);
  assert.equal(button(render(), 'Edit profile').props.disabled, false, 'Edit does not depend on the connections read');
  assert.ok(nodes(render()).some(node => node.type === 'Text' && node.props.children === '—'), 'Unknown count is a dash');
  h.set({ summary: summary({ followingCount: 0 }), uncertain: true });
  assert.equal(button(render(), '0 following').props.disabled, true);
});

test('the owner has one button, Edit profile; notifications live in the bottom bar', () => {
  const h = uiHarness({ owner: true }), tree = h.render(true);
  const buttons = nodes(tree).filter(node => node.type === 'Pressable');
  assert.deepEqual(buttons.map(b => nodes(b).find(n => n.type === 'Text').props.children), ['Edit profile']);
  assert.deepEqual(buttons.map(b => nodes(b).find(n => n.type === 'Feather').props.name), ['edit-2']);
  assert.ok(buttons.every(b => b.props.accessibilityRole === 'button'));
  button(tree, 'Edit profile').props.onPress();assert.deepEqual(h.routes.at(-1), '/profile/edit');
});

test('stats row: Journeys · Buddies · Followers, plus Following for the owner; owner Buddies opens the buddies sheet; visitor counts are display-only', () => {
  const stats = { journeys: 6, friends: 3, followers: 24 };
  const row = tree => nodes(tree).filter(n => n.type === 'Text').map(n => n.props.children);
  const owner = uiHarness({ owner: true });let tree = owner.render(true, undefined, stats);
  assert.deepEqual(row(tree).filter(t => ['Journeys', 'Buddies', 'Followers', 'Following'].includes(t)), ['Journeys', 'Buddies', 'Followers', 'Following']);
  const buddies = button(tree, '3 buddies');assert.ok(buddies);assert.equal(buddies.props.accessibilityRole, 'button');assert.equal(buddies.props.disabled, false);
  buddies.props.onPress();assert.deepEqual(owner.calls.at(-1), ['select', 'friends']);
  assert.equal(button(tree, '24 followers'), undefined, 'Followers is display-only');assert.equal(button(tree, '6 journeys'), undefined, 'Journeys is display-only');
  assert.ok(nodes(tree).some(n => n.type === 'View' && n.props.accessibilityLabel === '24 followers'));
  owner.set({ summary: null });assert.equal(button(owner.render(true, undefined, stats), '3 buddies').props.disabled, true, 'Blocked until connections load');
  const visitor = uiHarness();tree = visitor.render(true, undefined, stats);
  assert.equal(button(tree, '3 buddies'), undefined, 'Visitor Buddies is display-only');assert.ok(!row(tree).includes('Following'), 'Visitors see three counts');
  assert.ok(nodes(tree).some(n => n.type === 'View' && n.props.accessibilityLabel === '3 buddies'));
  tree = visitor.render(true, undefined, { journeys: 1, friends: 1, followers: null });
  assert.ok(nodes(tree).some(n => n.props?.accessibilityLabel === '1 buddy'));assert.ok(nodes(tree).some(n => n.props?.accessibilityLabel === 'Followers, count unavailable'));
  assert.ok(nodes(tree).some(n => n.type === 'Text' && n.props.children === '—'), 'Missing count is a dash only for that number');
  assert.ok(nodes(tree).some(n => n.type === 'Text' && n.props.children === 1), 'Other counts stay');
  assert.equal(nodes(visitor.render(true)).some(n => n.props?.children === 'Buddies' && n.type === 'Text'), false, 'No stats prop, no row');
});

test('visitor buttons: Add buddy first and filled, Follow, and Message as an icon; the state shows in label, icon and outline', () => {
  const buttons = tree => nodes(tree).filter(node => node.type === 'Pressable');
  const icon = item => nodes(item).find(node => node.type === 'Feather').props, label = item => nodes(item).find(node => node.type === 'Text')?.props.children;
  const style = (item, pressed = false) => Object.assign({}, ...item.props.style({ pressed }).filter(Boolean));
  const h = uiHarness();let tree = h.render(true);
  assert.deepEqual(buttons(tree).map(b => icon(b).name), ['user-plus', 'compass', 'send']);
  assert.deepEqual(buttons(tree).map(label), ['Add buddy', 'Follow', undefined]);
  assert.equal(buttons(tree)[2].props.accessibilityLabel, 'Message Traveler', 'The icon button keeps its spoken name');
  assert.ok(buttons(tree).every(b => style(b).minHeight >= 48), 'Touch target stays at least 48dp');assert.equal(style(buttons(tree)[2]).width, 48);
  assert.equal(style(buttons(tree)[0]).backgroundColor, '#64c');assert.notEqual(style(buttons(tree)[1]).backgroundColor, '#64c');
  h.set({ summary: summary({ following: true, followRevision: 1, friendStatus: 'friends', requestId, requestRevision: 1 }) });tree = h.render(true);
  assert.deepEqual(buttons(tree).map(label), ['Buddies', 'Following', undefined]);assert.equal(icon(buttons(tree)[0]).name, 'user-check');
  for (const item of buttons(tree).slice(0, 2)) { assert.equal(style(item).borderColor, '#a0f');assert.notEqual(style(item).backgroundColor, '#64c');assert.equal(item.props.accessibilityState.selected, true); }
  assert.equal(buttons(tree)[1].props.accessibilityLabel, 'Unfollow Traveler');
  h.set({ summary: summary({ friendStatus: 'outgoing', requestId, requestRevision: 1 }) });tree = h.render(true);
  assert.equal(label(buttons(tree)[0]), 'Request sent');assert.equal(icon(buttons(tree)[0]).name, 'user-check');assert.notEqual(style(buttons(tree)[0]).backgroundColor, '#64c');
  h.set({ summary: summary({ friendStatus: 'incoming', requestId, requestRevision: 1 }) });tree = h.render(true);
  assert.equal(label(buttons(tree)[0]), 'Respond');assert.equal(style(buttons(tree)[0]).backgroundColor, '#64c', 'A waiting request stands out');
  assert.ok(style(buttons(tree)[0], true).opacity < 1, 'Pressed feedback');
});

test('onChanged fires after any confirmed connection write (follow, cancel/accept/remove buddy), never unconfirmed', async () => {
  const h = uiHarness();let changed = 0;const onChanged = () => { changed++; };
  const tick = () => new Promise(resolve => setTimeout(resolve, 0));
  button(h.render(false, onChanged), 'Follow Traveler').props.onPress();await tick();assert.equal(changed, 0, 'act resolved without confirmation');
  h.setActResult(true);button(h.render(false, onChanged), 'Follow Traveler').props.onPress();await tick();assert.equal(changed, 1);
  button(h.render(false, onChanged), 'Add buddy Traveler').props.onPress();await tick();assert.equal(changed, 1, 'Buddy request does not touch the follow counts');
  h.setActResult(false);button(h.render(false, onChanged), 'Follow Traveler').props.onPress();await tick();assert.equal(changed, 1, 'Unconfirmed write');
  h.set({ summary: summary({ friendStatus: 'outgoing', requestId, requestRevision: 2 }) });h.setActResult(true);
  button(h.render(false, onChanged), 'Cancel buddy request to Traveler').props.onPress();await tick();assert.equal(changed, 2, 'Buddy count refreshes after a confirmed cancel');
});

test('Add buddy sends in one tap, explains it only after a confirmed send, and Request sent takes it back', async () => {
  const h = uiHarness(), hint = () => nodes(h.render()).some(n => n.type === 'Text' && String(n.props.children).includes('Tap Request sent to cancel'));
  let confirmed = false;
  h.state().controller.requestFriend = async () => { h.calls.push(['request']); return confirmed; };
  h.state().controller.getSnapshot = () => ({ summary: h.state().summary });
  button(h.render(), 'Add buddy Traveler').props.onPress();await new Promise(setImmediate);
  assert.deepEqual(h.calls, [['request']]);assert.equal(hint(), false, 'An unconfirmed send explains nothing');
  assert.equal(nodes(h.render()).some(n => n.type === 'PopupSheet' || n.type === 'StorySheet'), false, 'No question first');
  confirmed = true;
  button(h.render(), 'Add buddy Traveler').props.onPress();
  h.set({ summary: summary({ friendStatus: 'outgoing', requestId, requestRevision: 1 }) });await new Promise(setImmediate);
  assert.equal(hint(), true);
  button(h.render(), 'Cancel buddy request to Traveler').props.onPress();assert.deepEqual(h.calls.at(-1), [peer, { action: 'cancel', requestId, expectedRevision: 1 }]);
  h.set({ summary: summary() });assert.equal(hint(), false);
  h.set({ uncertain: true });assert.equal(button(h.render(), 'Add buddy Traveler').props.disabled, true, 'Blocked while a write is uncertain');
});

test('the notification reminder belongs to the account that sent the request, also after an account switch', async () => {
  const h = uiHarness(), reminder = () => nodes(h.render()).find(node => node.type === 'PushReminder');
  h.state().controller.requestFriend = async () => true;
  h.state().controller.getSnapshot = () => ({ summary: summary({ friendStatus: 'outgoing' }) });
  button(h.render(), 'Add buddy Traveler').props.onPress();
  await new Promise(setImmediate);
  h.set({ summary: summary({ friendStatus: 'outgoing', requestId, requestRevision: 1 }) });
  assert.equal(reminder()?.props.userId, viewer);
  h.set({ auth: { loading: false, session: { user: { id: '44444444-4444-4444-8444-444444444444' } } }, summary: null });
  assert.equal(reminder(), undefined, 'another account sent nothing');
});

test('public profile buddies and Follow are independent and confirmed incoming/outgoing states choose exact commands', () => {
  const h = uiHarness();let tree = h.render();
  button(tree, 'Follow Traveler').props.onPress();assert.deepEqual(h.calls.at(-1), [peer, { action: 'follow', enabled: true, expectedRevision: 0 }]);
  h.set({ summary: summary({ friendStatus: 'outgoing', requestId, requestRevision: 2, following: true, followRevision: 4 }) });tree = h.render();
  button(tree, 'Cancel buddy request to Traveler').props.onPress();assert.deepEqual(h.calls.at(-1), [peer, { action: 'cancel', requestId, expectedRevision: 2 }]);
  button(tree, 'Unfollow Traveler').props.onPress();assert.deepEqual(h.calls.at(-1), [peer, { action: 'follow', enabled: false, expectedRevision: 4 }]);
  h.set({ summary: summary({ friendStatus: 'incoming', requestId, requestRevision: 5 }) });tree = h.render();button(tree, 'Respond Traveler').props.onPress();tree = h.render();
  button(tree, 'Accept buddy request').props.onPress();assert.deepEqual(h.calls.at(-1), [peer, { action: 'accept', requestId, expectedRevision: 5 }]);
  button(tree, 'Decline buddy request').props.onPress();assert.deepEqual(h.calls.at(-1), [peer, { action: 'decline', requestId, expectedRevision: 5 }]);
  h.set({ summary: summary({ friendStatus: 'friends', requestId, requestRevision: 6 }) });tree = h.render();button(tree, 'Buddies Traveler').props.onPress();tree = h.render();
  button(tree, 'Remove buddy').props.onPress();assert.deepEqual(h.calls.at(-1), [peer, { action: 'remove', requestId }]);
});

test('anonymous sign-in explicitly requires a later tap; missing schema, loading and uncertainty never fabricate an enabled action', () => {
  const guest = uiHarness({ auth: { session: null, loading: false }, summary: null });let tree = guest.render();
  button(tree, 'Add buddy').props.onPress();tree = guest.render();assert.ok(nodes(tree).some(node => node.type === 'Text' && String(node.props.children).includes('Nothing is sent automatically')));
  button(tree, 'Sign in').props.onPress();assert.deepEqual(guest.routes, ['/auth']);assert.deepEqual(guest.calls, []);
  const h = uiHarness({ summary: null, error: 'Connections are not available in this build yet.' });tree = h.render();
  assert.equal(button(tree, 'Add buddy Traveler').props.disabled, true);assert.equal(button(tree, 'Follow Traveler').props.disabled, true);
  button(tree, 'Retry connections').props.onPress();assert.deepEqual(h.calls, [['read']]);
  h.set({ summary: summary(), uncertain: true, error: 'Unconfirmed' });tree = h.render();assert.equal(button(tree, 'Follow Traveler').props.disabled, true);
  h.set({ uncertain: false, loading: true });assert.equal(button(h.render(), 'Add buddy Traveler').props.disabled, true);
});

test('own counts use verified numbers, requests can be answered from the sheet and raw avatar paths are never displayed', () => {
  const h = uiHarness({ owner: true, summary: summary({ targetId: viewer }) });let tree = h.render();
  button(h.render(true, undefined, { journeys: 1, friends: 2, followers: 0 }), '2 buddies').props.onPress();assert.deepEqual(h.calls.at(-1), ['select', 'friends']);tree = h.render();
  button(tree, 'Requests').props.onPress();assert.deepEqual(h.calls.at(-1), ['select', 'incoming']);
  h.set({ collection: 'incoming', items: [inboxItem({ kind: null, person: { ...inboxItem().person, displayName: '😀 Traveler' } })] });tree = h.render();
  const list = nodes(tree).find(node => node.type === 'FlatList');const row = list.props.renderItem({ item: h.state().items[0] });
  assert.equal(nodes(row).some(node => node.type === 'JourneyPhoto'), false, 'Initials do not interpret raw avatar paths');
  assert.ok(nodes(row).some(node => node.type === 'Text' && node.props.children === '😀'), 'An emoji initial is not cut in half');
  button(row, 'Accept request from 😀 Traveler').props.onPress();assert.deepEqual(h.calls.at(-1), [peer, { action: 'accept', requestId, expectedRevision: 3 }]);
  button(row, 'View profile of 😀 Traveler').props.onPress();assert.deepEqual(h.routes.at(-1), { pathname: '/profile/[username]', params: { username: 'traveler' } });
  h.set({ collection: 'incoming', items: [inboxItem({ kind: null, status: 'cancelled' })] });const stale = nodes(h.render()).find(node => node.type === 'FlatList').props.renderItem({ item: h.state().items[0] });
  assert.deepEqual(nodes(stale).filter(node => node.type === 'Pressable').map(node => node.props.accessibilityLabel), ['View profile of Traveler'], 'A closed request cannot be answered');
  assert.equal(nodes(h.render()).find(node => node.type === 'FlatList').props.renderItem({ item: { id: requestId, person: null, kind: 'welcome' } }), null, 'app notifications are not people');
});

test('list rows show the photo, open the profile and keep one exact action per list; empty lists say what to do', () => {
  const person = { ...inboxItem().person, avatar: 'https://test/signed.jpg' };
  const h = uiHarness({ owner: true, collection: 'following', items: [inboxItem({ kind: null, requestId: null, person })] });
  const list = () => nodes(h.render()).find(node => node.type === 'FlatList'), row = () => list().props.renderItem({ item: h.state().items[0] });
  const labels = () => nodes(row()).filter(node => node.type === 'Pressable').map(node => node.props.accessibilityLabel);
  assert.equal(nodes(row()).find(node => node.type === 'JourneyPhoto').props.uri, 'https://test/signed.jpg');
  for (const [collection, status, label, command] of [['following', null, 'Unfollow Traveler', { action: 'follow', enabled: false, expectedRevision: 3 }],
    ['friends', 'accepted', 'Remove buddy Traveler', { action: 'remove', requestId }], ['outgoing', 'pending', 'Cancel request to Traveler', { action: 'cancel', requestId, expectedRevision: 3 }]]) {
    h.set({ collection, items: [inboxItem({ kind: null, status, person })], listLoading: false });
    assert.deepEqual(labels(), ['View profile of Traveler', label]);button(row(), label).props.onPress();
    if (collection === 'friends') {
      assert.notDeepEqual(h.calls.at(-1), [peer, command], 'Asks first');button(h.render(), 'Keep buddy').props.onPress();
      assert.equal(button(h.render(), 'Remove buddy'), undefined);assert.notDeepEqual(h.calls.at(-1), [peer, command], 'Keeping changes nothing');
      button(row(), label).props.onPress();button(h.render(), 'Remove buddy').props.onPress();assert.equal(button(h.render(), 'Remove buddy'), undefined, 'The question closes');
    }
    assert.deepEqual(h.calls.at(-1), [peer, command]);
    h.set({ listLoading: true });assert.equal(button(row(), label).props.disabled, true, 'No writes while the list loads');
  }
  h.set({ collection: 'outgoing', listLoading: false, items: [inboxItem({ kind: null, person: { ...person, username: null } })] });assert.deepEqual(labels(), ['Cancel request to Traveler'], 'No profile to open');
  for (const [collection, text] of [['friends', /Add buddy/], ['following', /tap Follow/], ['incoming', /waiting for you/], ['outgoing', /waiting for an answer/]]) {
    h.set({ collection, items: [] });assert.ok(nodes(list().props.ListEmptyComponent).some(node => node.type === 'Text' && text.test(node.props.children)), collection);
  }
});

function hookHarness() {
  let cursor = 0, effects = [];const slots = [];
  const memo = (fn, deps) => { const index = cursor++;if (!slots[index] || deps.some((value, i) => value !== slots[index].deps[i])) slots[index] = { value: fn(), deps };return slots[index].value; };
  const hooks = { useMemo: memo, useCallback: (fn, deps) => memo(() => fn, deps), useSyncExternalStore: (_subscribe, get) => get(),
    useEffect: (fn, deps) => { const index = cursor++;if (!slots[index] || deps.some((value, i) => value !== slots[index].deps[i])) { slots[index]?.cleanup?.();const slot = { deps };slots[index] = slot;effects.push(() => { slot.cleanup = fn(); }); } } };
  return { hooks, render(fn) { cursor = 0;effects = [];const result = fn();effects.forEach(fn => fn());return result; }, dispose() { slots.forEach(slot => slot?.cleanup?.()); } };
}

test('actual connection hook isolates account/token/target and cleans focus/background listeners without auto writes', async () => {
  const h = hookHarness(), listeners = new Set(), requests = [];let writes = 0;
  let auth = { loading: false, error: null, session: { user: { id: viewer }, access_token: 'token-a' } }, target = peer;
  const { createConnectionsController } = load('src/lib/connections/model.ts', {});
  const { useProfileConnections } = load('src/hooks/use-profile-connections.ts', {
    react: h.hooks, 'expo-crypto': { randomUUID: () => requestId },
    'expo-router': { useFocusEffect: fn => h.hooks.useEffect(fn, [fn]) },
    'react-native': { AppState: { currentState: 'active', addEventListener: (_name, fn) => { listeners.add(fn);return { remove: () => listeners.delete(fn) }; } } },
    '@/lib/connections/model': { createConnectionsController }, './session-context': { useSessionState: () => auth },
    '@/lib/connections/queries': { connectionPort: (targetId, userId, token) => ({ read: signal => new Promise(resolve => requests.push({ targetId, userId, token, signal, resolve })), write: async () => { writes++; } }) },
  });
  const render = () => h.render(() => useProfileConnections(target)), tick = () => new Promise(setImmediate);
  try {
    render();assert.equal(requests.length, 1);const staleListener = [...listeners][0];
    auth = { ...auth, session: { ...auth.session, access_token: 'token-b' } };let value = render();assert.equal(requests[0].signal.aborted, true);assert.equal(value.summary, null);assert.equal(requests[1].token, 'token-b');
    requests[0].resolve(summary({ following: true }));await tick();assert.equal(render().summary, null);
    requests[1].resolve(summary());await tick();assert.equal(render().summary.targetId, peer);
    const before = requests.length;staleListener('active');assert.equal(requests.length, before);
    [...listeners].forEach(listener => listener('background'));assert.equal(render().summary, null);
    [...listeners].forEach(listener => listener('active'));assert.equal(requests.length, before + 1);
    target = viewer;value = render();assert.equal(value.summary, null);assert.equal(requests.at(-1).targetId, viewer);
    auth = { loading: true, session: auth.session };render();assert.equal(requests.at(-1).signal.aborted, true);
    auth = { loading: false, session: null };render();assert.equal(writes, 0);
  } finally { h.dispose();assert.equal(listeners.size, 0); }
});

test('profile card hides success text (stamps show the result) but announces it; errors stay visible', () => {
  const h = uiHarness({ message: 'Connection updated.' });
  const texts = tree => nodes(tree).filter(node => node.type === 'Text').map(node => node.props.children).flat();
  assert.ok(!texts(h.render()).includes('Connection updated.'), 'no success text on the card');
  assert.ok(!texts(h.render()).some(t => typeof t === 'string' && t.startsWith('Checking the update')), 'no progress text on the card');
  assert.ok(h.announced.includes('Connection updated.'), 'screen readers still hear the result');
  h.set({ message: null, error: 'Couldn’t update this connection.' });
  assert.ok(texts(h.render()).includes('Couldn’t update this connection.'), 'errors are shown');
});
test('a block or unblock rereads the connection summary and counts once; the first known list does not', () => {
  const h = uiHarness({ owner: true });let changed = 0;const onChanged = () => { changed++; };
  const reads = () => h.calls.filter(call => call[0] === 'read').length;
  h.render(true, onChanged);
  h.blockList.ready = true;h.render(true, onChanged);h.render(true, onChanged);
  assert.equal(reads(), 0);
  h.blockList.ids = new Set([peer]);h.render(true, onChanged);h.render(true, onChanged);
  assert.equal(reads(), 1);assert.equal(changed, 1);
  h.blockList.ids = new Set();h.render(true, onChanged);
  assert.equal(reads(), 2);assert.equal(changed, 2);
});
