import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mock, test } from 'node:test';
import ts from 'typescript';

const jsx = (type, props) => ({ type, props });
function load(path, modules) {
  const exports = {};
  const source = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  new Function('require', 'exports', source)(name => { assert.ok(name in modules, name); return modules[name]; }, exports);
  return exports;
}
function nodes(tree) {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== 'object') return [];
  if (typeof tree.type === 'function') return nodes(tree.type(tree.props));
  return [tree, ...nodes(tree.props?.children)];
}
const viewer = '11111111-1111-4111-8111-111111111111', peer = '22222222-2222-4222-8222-222222222222', requestId = '33333333-3333-4333-8333-333333333333', id = '44444444-4444-4444-8444-444444444444';
const item = (patch = {}) => ({ id, person: { id: peer, username: 'traveler', displayName: 'Traveler', avatar: 'profile-avatars/private/raw.jpg' }, requestId, revision: 3, status: 'pending', kind: 'friend_request', readAt: null, createdAt: '2026-11-02T00:00:00Z', ...patch });
const { timeAgo, dayGroup } = load('src/lib/connections/time-ago.ts', {});
const constants = { expoConfig: { android: { package: JSON.parse(readFileSync('app.json', 'utf8')).expo.android.package } } };
const links = load('src/lib/notifications/links.ts', { 'expo-constants': { __esModule: true, default: constants } });
const model = load('src/lib/connections/model.ts', {});

// Just enough of the hooks: state kept between renders, effects run after each render.
function hooks() {
  let index = 0, effects = [];
  const slots = [];
  const slot = make => { const at = index++; slots[at] ??= make(); return slots[at]; };
  const effect = (fn, deps) => {
    const box = slot(() => ({}));
    if (deps && box.deps && deps.every((value, i) => value === box.deps[i])) return;
    box.deps = deps; effects.push(() => { box.cleanup?.(); box.cleanup = fn(); });
  };
  return {
    react: { useCallback: fn => slot(() => ({ fn })).fn, useEffect: effect,
      useState: initial => { const box = slot(() => ({ value: typeof initial === 'function' ? initial() : initial })); return [box.value, next => { box.value = typeof next === 'function' ? next(box.value) : next; }]; } },
    useFocusEffect: fn => effect(fn, [fn]),
    render(component) { index = 0; effects = []; const tree = component(); effects.forEach(run => run()); return tree; },
    blur() { slots.forEach(box => { box.cleanup?.(); box.cleanup = undefined; box.deps = undefined; }); },
  };
}

function harness(patch = {}, fontScale = 1, openURL = async () => {}) {
  const calls = [], routes = [], opened = [];
  const controller = { load: () => calls.push(['load']), retryList: () => calls.push(['retry-list']), more: () => calls.push(['more']) };
  const connections = { controller, summary: { unreadCount: 1 }, auth: { session: { user: { id: viewer } } }, loading: false, busy: null, uncertain: false, error: null, message: null, collection: 'inbox', items: [item()], nextCursor: null, listLoading: false, listError: null, ...patch };
  const native = Object.fromEntries(['View', 'Text', 'Pressable', 'FlatList'].map(name => [name, name]));
  const runtime = hooks(), appState = new Set();
  native.AppState = { currentState: 'active', addEventListener: (_name, fn) => { appState.add(fn); return { remove: () => appState.delete(fn) }; } };
  native.Linking = { openURL: url => { opened.push(url);return openURL(url); } };
  native.StyleSheet = { create: value => value, hairlineWidth: 1 }; native.useWindowDimensions = () => ({ fontScale });
  const { NotificationList } = load('src/components/notifications/notification-list.tsx', {
    'react/jsx-runtime': { jsx, jsxs: jsx }, react: runtime.react, '@/lib/connections/model': model, 'react-native': native, 'expo-router': { useFocusEffect: runtime.useFocusEffect, useRouter: () => ({ push: route => routes.push(route), navigate: route => routes.push(route) }) },
    '@expo/vector-icons/Feather': { __esModule: true, default: 'Feather' }, '@/lib/connections/time-ago': { dayGroup, timeAgo: () => '5 min ago' }, '@/lib/notifications/links': links,
    '@/theme/dark-pilot': { darkPilotStyles: value => value }, '@/theme/mobile-theme': { theme: { surface: 'surface' }, primaryControl: { backgroundColor: 'primary' } },
  });
  const act = (...args) => calls.push(args);
  const render = (next = {}) => runtime.render(() => NotificationList({ connections: Object.assign(connections, next), act }));
  const list = render();
  // What FlatList reports for one of the two viewability rules.
  const see = (ids, rule = 0) => list.props.viewabilityConfigCallbackPairs[rule].onViewableItemsChanged({ viewableItems: ids.map(value => ({ item: { id: value }, isViewable: true })) });
  const app = next => appState.forEach(fn => fn(next));
  const { ListHeaderComponent: header, ListEmptyComponent: empty, ListFooterComponent: footer } = list.props;
  // The first row of a day comes with its heading; `rows` holds the rows alone.
  const rendered = connections.items.map((value, index) => list.props.renderItem({ item: value, index }));
  const headed = rendered.map(node => [node.props.children].flat().find(child => child?.props?.accessibilityRole === 'header'));
  return { list, calls, routes, render, see, app, blur: runtime.blur, connections, days: headed.map(node => node?.props.children ?? null), opened, rows: rendered.map((node, index) => headed[index] ? node.props.children[1] : node), header, footer, empty: connections.items.length ? null : empty };
}
const texts = tree => nodes(tree).filter(n => n.type === 'Text').map(n => [n.props.children].flat().join(''));
const buttons = tree => nodes(tree).filter(n => n.type === 'Pressable');
const button = (tree, label) => buttons(tree).find(n => n.props.accessibilityLabel === label);
const unread = tree => nodes(tree).some(n => n.props.accessible && n.props.accessibilityLabel === 'Unread');
const style = node => Object.assign({}, ...[typeof node.props.style === 'function' ? node.props.style({ pressed: false }) : node.props.style].flat().filter(Boolean));

test('a waiting request is highlighted with Accept as the main action and exact commands', () => {
  const h = harness(), [row] = h.rows;
  assert.equal(style(row).backgroundColor, 'surface');
  assert.deepEqual(texts(row), ['T', 'Traveler', '5 min ago', '@traveler', 'Sent you a buddy request.', 'Accept', 'Decline', 'View profile']);
  assert.equal(style(button(row, 'Accept request from Traveler')).backgroundColor, 'primary');
  assert.equal(style(button(row, 'Decline request from Traveler')).backgroundColor, undefined);
  assert.deepEqual(h.calls, [], 'showing the list writes nothing');
  button(row, 'Accept request from Traveler').props.onPress(); assert.deepEqual(h.calls.at(-1), [peer, { action: 'accept', requestId, expectedRevision: 3 }]);
  button(row, 'Decline request from Traveler').props.onPress(); assert.deepEqual(h.calls.at(-1), [peer, { action: 'decline', requestId, expectedRevision: 3 }]);
  button(row, 'View profile of Traveler').props.onPress(); assert.deepEqual(h.routes, [{ pathname: '/profile/[username]', params: { username: 'traveler' } }]);
  assert.ok(buttons(row).every(b => style(b).minHeight + 2 * b.props.hitSlop >= 48), 'touch targets stay at least 48dp');
  assert.equal(nodes(row).some(n => n.type === 'Image'), false, 'raw avatar paths are never shown');
});

test('settled notifications cannot be answered and only unread ones are highlighted; accepted ones carry a tick', () => {
  const [accepted, stale, noName] = harness({ items: [item({ kind: 'friend_accepted', status: 'accepted' }), item({ status: 'cancelled', readAt: '2026-11-03T00:00:00Z' }), item({ person: { ...item().person, username: null }, readAt: '2026-11-03T00:00:00Z', status: 'declined' })] }).rows;
  assert.equal(style(accepted).backgroundColor, 'surface'); assert.equal(style(stale).backgroundColor, undefined);
  for (const row of [accepted, stale]) { assert.equal(button(row, 'Accept request from Traveler'), undefined); }
  assert.ok(texts(accepted).includes('Accepted your buddy request.')); assert.ok(nodes(accepted).some(n => n.type === 'Feather' && n.props.name === 'check'));
  assert.ok(unread(accepted), 'the dot is spoken as Unread');
  assert.ok(texts(stale).includes('This buddy request is no longer pending.')); assert.ok(!unread(stale));
  assert.equal(nodes(stale).some(n => n.type === 'Feather'), false); assert.equal(buttons(noName).length, 0, 'no profile link without a username');
});

test('an emoji initial is not cut in half and the colour follows the person', () => {
  const rows = harness({ items: [item({ person: { ...item().person, displayName: '😀 Traveler' } }), item()] }).rows;
  assert.equal(texts(rows[0])[0], '😀');
  const colour = row => style(nodes(row).find(n => n.props.accessibilityElementsHidden)).backgroundColor;
  assert.equal(colour(rows[0]), colour(rows[1])); assert.match(colour(rows[0]), /^#/);
});

test('the time sits beside the name; with large text it moves below the message', () => {
  const order = scale => texts(harness({}, scale).rows[0]).slice(0, 5);
  assert.deepEqual(order(1), ['T', 'Traveler', '5 min ago', '@traveler', 'Sent you a buddy request.']);
  assert.deepEqual(order(1.5), ['T', 'Traveler', '@traveler', 'Sent you a buddy request.', '5 min ago']);
});

test('writes are blocked while loading, busy, uncertain or failed; View profile still works', () => {
  for (const patch of [{ loading: true }, { busy: 'accept' }, { uncertain: true }, { listLoading: true }, { listError: 'x' }, { summary: null }]) {
    const [row] = harness(patch).rows;
    for (const label of ['Accept request from Traveler', 'Decline request from Traveler']) assert.equal(button(row, label).props.disabled, true, JSON.stringify(patch) + label);
    assert.ok(!button(row, 'View profile of Traveler').props.disabled);
  }
  assert.deepEqual(texts(harness({ busy: 'accept' }).header), ['Checking the update…']);
  assert.deepEqual(texts(harness({ message: 'Connection updated.' }).header), ['Connection updated.']);
});

test('loading, empty and error are separate states', () => {
  for (const patch of [{ summary: null }, { loading: true }, { listLoading: true }, { collection: null }]) {
    const h = harness({ items: [], ...patch });
    assert.deepEqual(texts(h.header), ['Loading notifications…']); assert.deepEqual(texts(h.empty), [], 'placeholder rows, never "No notifications yet"');
  }
  const empty = harness({ items: [] });
  assert.deepEqual(texts(empty.header), []); assert.deepEqual(texts(empty.empty), ['No notifications yet. Buddy requests and news appear here.']);
  const failed = harness({ items: [], summary: null, uncertain: true, error: 'Unconfirmed' });
  assert.equal(failed.empty, null); assert.deepEqual(texts(failed.header), ['Unconfirmed', 'Try again']);
  button(failed.header, 'Try again').props.onPress(); assert.deepEqual(failed.calls, [['load']]);
  const list = harness({ items: [], listError: 'List failed' });
  assert.equal(list.empty, null); button(list.header, 'Try again').props.onPress(); list.list.props.onRefresh(); assert.deepEqual(list.calls, [['retry-list'], ['retry-list']]);
});

test('Load more shows only with another page and no failure', () => {
  const h = harness({ nextCursor: 'c' }); button(h.footer, 'Load more').props.onPress(); assert.deepEqual(h.calls, [['more']]);
  assert.equal(harness().footer, null); assert.equal(harness({ nextCursor: 'c', listError: 'x' }).footer, null);
  assert.equal(button(harness({ nextCursor: 'c', listLoading: true }).footer, 'Loading…').props.disabled, true);
});

const appItem = (patch = {}) => ({ id, person: null, kind: 'welcome', title: 'Welcome to Journey Buddy', body: 'Line one\nLine two', link: '/discover', readAt: null, createdAt: '2026-11-02T00:00:00Z', ...patch });
const appRow = (patch, fontScale) => { const h = harness({ items: [appItem(patch)] }, fontScale);return { ...h, row: h.rows[0] }; };
const icon = tree => nodes(tree).find(n => n.type === 'Feather').props.name;
const readAt = '2026-11-03T00:00:00Z';

test('unread app notifications are highlighted, with their icon, full text and link, and no Mark as read', () => {
  for (const [patch, name] of [[{}, 'compass'], [{ kind: 'announcement' }, 'bell']]) {
    const h = appRow(patch), row = h.row;
    assert.equal(style(row).backgroundColor, 'surface');assert.equal(icon(row), name);assert.ok(unread(row));
    assert.deepEqual(texts(row), ['Welcome to Journey Buddy', '5 min ago', 'Line one\nLine two', 'Explore journeys']);
    const [title, body] = ['Welcome to Journey Buddy', 'Line one\nLine two'].map(value => nodes(row).find(n => n.type === 'Text' && n.props.children === value));
    assert.equal(title.props.numberOfLines, 3);assert.equal(body.props.numberOfLines, undefined);
    const circle = style(nodes(row).find(n => n.props.accessibilityElementsHidden));
    assert.deepEqual([circle.width, circle.height, circle.borderRadius, circle.backgroundColor], [40, 40, 20, 'primary']);
    assert.deepEqual(h.calls, []);
    button(row, 'Explore journeys').props.onPress();assert.deepEqual(h.routes, ['/discover']);
    assert.ok(buttons(row).every(b => style(b).minHeight + 2 * b.props.hitSlop >= 48));
  }
});

test('read app notifications are not highlighted; large text moves the time below the body', () => {
  const { row } = appRow({ readAt });
  assert.equal(style(row).backgroundColor, undefined);assert.ok(!unread(row));assert.deepEqual(buttons(row).map(b => b.props.accessibilityLabel), ['Explore journeys']);
  assert.equal(style(row).paddingBottom, 4);assert.equal(nodes(appRow({}, 1.5).row).find(n => n.type === 'Text' && n.props.children === 'Welcome to Journey Buddy').props.numberOfLines, undefined, 'large text never cuts the title');
  const bare = appRow({ readAt, link: null }).row;assert.equal(buttons(bare).length, 0);assert.equal(style(bare).paddingBottom, 10);
  assert.deepEqual(texts(appRow({}, 1.5).row).slice(0, 3), ['Welcome to Journey Buddy', 'Line one\nLine two', '5 min ago']);
});

test('the link of an unread app notification works while the list is not ready', () => {
  const [row] = harness({ items: [appItem()], busy: 'accept' }).rows;
  assert.ok(!button(row, 'Explore journeys').props.disabled);
});

test('only the allowed links get a button', async () => {
  const create = appRow({ link: '/create' });button(create.row, 'Create a journey').props.onPress();assert.deepEqual(create.routes, ['/create']);
  const update = harness({ items: [appItem({ link: '/app-update' })] }, 1, async () => { throw Error('no store'); });
  button(update.rows[0], 'Update the app').props.onPress();await new Promise(setImmediate);
  assert.deepEqual(update.opened, ['https://play.google.com/store/apps/details?id=site.journeycreator.app']);assert.deepEqual(update.routes, []);
  const journey = '/journey/abcdefab-1234-4abc-8def-abcdefabcdef';
  const view = appRow({ link: journey });button(view.row, 'View journey').props.onPress();assert.deepEqual(view.routes, [journey]);
  for (const link of [null, '//evil', 'https://evil.example', 'https:', '/account', '/discover/x', '/discover?x=1', 'constructor', '/DISCOVER',
    '/journey', '/journey/', '/journey/abc', journey.toUpperCase(), '/journey/ABCDEFAB-1234-4ABC-8DEF-ABCDEFABCDEF', journey + '/', journey + '?x=1', journey + '#a', journey + '\n', ' ' + journey,
    '//evil.example' + journey, 'https://evil.example' + journey, 'journeycreator:/' + journey, '/journey/../account']) {
    assert.equal(links.notificationLink(link), null, String(link));
    const { row } = appRow({ link });
    assert.deepEqual(buttons(row), [], String(link));assert.ok(texts(row).includes('Line one\nLine two'));
  }
});

test('a page with nothing to show but more to load offers Load more, not the empty text', () => {
  const h = harness({ items: [], nextCursor: 'c' });
  assert.equal(h.empty, null);button(h.footer, 'Load more').props.onPress();assert.deepEqual(h.calls, [['more']]);
});

test('days: one heading per group, in local calendar days', () => {
  const now = new Date(2026, 11, 31, 0, 5), at = (...parts) => dayGroup(new Date(...parts).toISOString(), now);
  assert.deepEqual([at(2026, 11, 31, 0, 0), at(2026, 11, 30, 23, 59), at(2026, 11, 30, 0, 0), at(2026, 11, 29, 23, 59), at(2027, 0, 1)], ['Today', 'Yesterday', 'Yesterday', 'Earlier', 'Today']);
  assert.equal(dayGroup(new Date(2026, 11, 31, 23, 59).toISOString(), new Date(2027, 0, 1, 8)), 'Yesterday', 'across a new year');
  const noon = days => { const day = new Date(); return new Date(day.getFullYear(), day.getMonth(), day.getDate() - days, days ? 12 : 0).toISOString(); };
  const h = harness({ items: [0, 0, 1, 1, 3, 40].map((days, index) => index % 2 ? item({ createdAt: noon(days) }) : appItem({ createdAt: noon(days) })) });
  assert.deepEqual(h.days, ['Today', null, 'Yesterday', null, 'Earlier', null]);
  assert.deepEqual(harness({ items: [item({ createdAt: noon(3) })] }).days, ['Earlier'], 'no empty headings');
});

const nth = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const saved = h => h.calls.map(call => call[1].notificationIds);
function timed(run) {
  return () => { mock.timers.enable({ apis: ['setTimeout'] }); try { run(ms => mock.timers.tick(ms)); } finally { mock.timers.reset(); } };
}

test('seen: two stable viewability rules, at 60% of the row or of the list', () => {
  const h = harness(), pairs = h.list.props.viewabilityConfigCallbackPairs;
  assert.deepEqual(pairs.map(pair => pair.viewabilityConfig), [{ itemVisiblePercentThreshold: 60 }, { viewAreaCoveragePercentThreshold: 60 }]);
  assert.equal(h.render().props.viewabilityConfigCallbackPairs, pairs);
});

test('seen: a row on screen for 1.5 s is saved once; too short or never on screen stays unread', timed(tick => {
  const h = harness({ items: [item({ id: nth(1) }), appItem({ id: nth(2) }), appItem({ id: nth(3) }), appItem({ id: nth(4), readAt })] });
  h.see([nth(1), nth(2), nth(4)]);
  tick(1000); h.see([nth(1)]); tick(499); assert.deepEqual(h.calls, []);
  tick(1);
  assert.deepEqual(h.calls, [[viewer, { action: 'read', notificationIds: [nth(1)] }]], 'the row that left early is not saved');
  h.see([]); h.see([nth(1)]); tick(5000); assert.equal(h.calls.length, 1);
  // Back on screen: the time starts again.
  h.see([nth(2)]); tick(1499); assert.equal(h.calls.length, 1); tick(1); assert.deepEqual(saved(h)[1], [nth(2)]);
}));

test('seen: a tall row counts through the list rule; rows seen together are one save of at most 50', timed(tick => {
  const tall = harness({ items: [appItem()] });
  tall.see([id], 1); tick(1500); assert.deepEqual(saved(tall), [[id]]);
  const many = Array.from({ length: 120 }, (_, n) => nth(n)), h = harness({ items: many.map(value => appItem({ id: value })) });
  h.see(many); tick(1500);
  assert.deepEqual(saved(h).map(ids => ids.length), [50, 50, 20]); assert.deepEqual(saved(h).flat(), many);
}));

test('seen: nothing while not ready; rows seen then are saved once it is', timed(tick => {
  for (const patch of [{ busy: 'accept' }, { uncertain: true }, { listLoading: true }, { listError: 'x' }, { summary: null }, { loading: true }]) {
    const h = harness({ items: [appItem()] });
    h.render(patch); h.see([id]); tick(5000); assert.deepEqual(h.calls, [], JSON.stringify(patch));
    h.render({ busy: null, uncertain: false, listLoading: false, listError: null, summary: { unreadCount: 1 }, loading: false });
    assert.deepEqual(saved(h), [[id]], JSON.stringify(patch));
  }
  const other = harness({ collection: 'incoming' }); other.see([id]); tick(5000); assert.deepEqual(other.calls, []);
  const late = harness({ items: [] });
  late.see([id]); tick(5000); assert.deepEqual(late.calls, [], 'reported before the rows are there');
  late.render({ items: [appItem()] }); tick(1500); assert.deepEqual(saved(late), [[id]]);
}));

test('seen: a timer never fires after leaving or in the background, and the time starts again on return', timed(tick => {
  const h = harness({ items: [appItem()] });
  h.see([id]); tick(1000); h.app('background'); tick(5000); assert.deepEqual(h.calls, []);
  h.see([id]); tick(5000); assert.deepEqual(h.calls, []);
  h.app('active'); tick(1499); assert.deepEqual(h.calls, []); tick(1); assert.equal(h.calls.length, 1);
  const left = harness({ items: [appItem()] });
  left.see([id]); tick(1000); left.blur(); tick(5000); left.see([id]); tick(5000); assert.deepEqual(left.calls, []);
}));

test('seen: the row read here keeps the dot space, spoken as New, so its text does not move', timed(tick => {
  const h = harness({ items: [appItem(), appItem({ id: nth(2), readAt })] });
  h.see([id]); tick(1500);
  const list = h.render({ items: [appItem({ readAt }), appItem({ id: nth(2), readAt })] });
  const spaces = index => nodes(list.props.renderItem({ item: h.connections.items[index], index })).filter(n => n.type === 'View' && n.props.style?.width === 8 && n.props.accessible && n.props.accessibilityLabel === 'New').length;
  assert.deepEqual([spaces(0), spaces(1)], [1, 0]);
}));

test('seen, with the real list state: a failure is silent and not repeated until the list is loaded again; the count follows', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const writes = [], tick = async ms => { mock.timers.tick(ms); for (let i = 0; i < 20; i++) await new Promise(setImmediate); };
    let fail = true, count = 2, rows = [item(), appItem({ id: nth(2) })];
    const summary = () => ({ targetId: viewer, friendStatus: 'none', requestId: null, requestRevision: null, following: false, followRevision: 0, friendsCount: 0, followingCount: 0, unreadCount: count });
    const controller = model.createConnectionsController({ read: async () => summary(), list: async () => ({ items: rows.map(row => ({ ...row })), nextCursor: null }),
      write: async (_target, command) => { writes.push(command.notificationIds); if (fail) throw new Error('offline'); count -= command.notificationIds.length; return summary(); } }, viewer, viewer, () => requestId);
    controller.select('inbox'); controller.resume(); await tick(0);
    const h = harness({ ...controller.getSnapshot(), controller });
    const act = () => { const [peerId, command] = h.calls.shift(); void controller.act(peerId, command); };
    const sync = () => h.render({ ...controller.getSnapshot() });
    h.see([id]); await tick(1500); act(); await tick(0); sync();
    assert.deepEqual(writes, [[id]]);
    assert.deepEqual([controller.getSnapshot().items[0].readAt, controller.getSnapshot().message, controller.getSnapshot().summary.unreadCount], [null, null, 2]);
    h.see([]); h.see([id]); await tick(10000); await controller.refresh(); sync(); await tick(10000);
    assert.deepEqual(h.calls, [], 'no retry loop, also after a quiet reload');
    fail = false; controller.retryList(); sync(); await tick(0); sync(); await tick(1500);
    act(); await tick(0); sync();
    assert.deepEqual(writes, [[id], [id]]);
    assert.equal(controller.getSnapshot().summary.unreadCount, 1);
    assert.ok(controller.getSnapshot().items[0].readAt);
    // The waiting request keeps its answers and background after being read.
    const row = h.render().props.renderItem({ item: controller.getSnapshot().items[0], index: 0 });
    assert.ok(button(row, 'Accept request from Traveler') && button(row, 'Decline request from Traveler'));
    assert.equal(nodes(row).some(n => n.type === 'View' && [n.props.style].flat().some(value => value?.backgroundColor === 'surface')), true);
    controller.dispose();
  } finally { mock.timers.reset(); }
});

test('rows fill the width without gaps', () => {
  for (const row of [harness().rows[0], appRow({ readAt }).row]) for (const key of ['margin', 'marginVertical', 'marginHorizontal', 'marginBottom', 'borderRadius']) assert.equal(style(row)[key], undefined, key);
});

test('times: minutes, hours, days, then a date; the year only when it is over a year old', () => {
  const now = Date.parse('2026-12-31T12:00:00Z'), ago = minutes => timeAgo(new Date(now - minutes * 60000).toISOString(), now);
  assert.deepEqual([-5, 0, 5, 59, 60, 1439, 1440, 10079].map(ago), ['Just now', 'Just now', '5 min ago', '59 min ago', '1 h ago', '23 h ago', '1 d ago', '6 d ago']);
  assert.match(ago(20 * 1440), /^11 Dec$/); assert.match(ago(400 * 1440), /2025$/);
});
