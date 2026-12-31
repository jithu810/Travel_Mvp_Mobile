import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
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
const { timeAgo } = load('src/lib/connections/time-ago.ts', {});

function harness(patch = {}, fontScale = 1) {
  const calls = [], routes = [];
  const controller = { load: () => calls.push(['load']), retryList: () => calls.push(['retry-list']), more: () => calls.push(['more']) };
  const connections = { controller, summary: { unreadCount: 1 }, auth: { session: { user: { id: viewer } } }, loading: false, busy: null, uncertain: false, error: null, message: null, collection: 'inbox', items: [item()], nextCursor: null, listLoading: false, listError: null, ...patch };
  const native = Object.fromEntries(['View', 'Text', 'Pressable', 'FlatList'].map(name => [name, name]));
  native.StyleSheet = { create: value => value, hairlineWidth: 1 }; native.useWindowDimensions = () => ({ fontScale });
  const { NotificationList } = load('src/components/notifications/notification-list.tsx', {
    'react/jsx-runtime': { jsx, jsxs: jsx }, 'react-native': native, 'expo-router': { useRouter: () => ({ push: route => routes.push(route) }) },
    '@expo/vector-icons/Feather': { __esModule: true, default: 'Feather' }, '@/lib/connections/time-ago': { timeAgo: () => '5 min ago' },
    '@/theme/dark-pilot': { darkPilotStyles: value => value }, '@/theme/mobile-theme': { theme: { surface: 'surface' }, primaryControl: { backgroundColor: 'primary' } },
  });
  const list = NotificationList({ connections, act: (...args) => calls.push(args) });
  const { ListHeaderComponent: header, ListEmptyComponent: empty, ListFooterComponent: footer } = list.props;
  return { list, calls, routes, rows: connections.items.map(value => list.props.renderItem({ item: value })), header, footer, empty: connections.items.length ? null : empty };
}
const texts = tree => nodes(tree).filter(n => n.type === 'Text').map(n => [n.props.children].flat().join(''));
const buttons = tree => nodes(tree).filter(n => n.type === 'Pressable');
const button = (tree, label) => buttons(tree).find(n => n.props.accessibilityLabel === label);
const unread = tree => nodes(tree).some(n => n.props.accessible && n.props.accessibilityLabel === 'Unread');
const style = node => Object.assign({}, ...[typeof node.props.style === 'function' ? node.props.style({ pressed: false }) : node.props.style].flat().filter(Boolean));

test('a waiting request is a raised card with Accept as the main action and exact commands', () => {
  const h = harness(), [row] = h.rows;
  assert.equal(style(row).backgroundColor, 'surface');
  assert.deepEqual(texts(row), ['T', 'Traveler', '5 min ago', '@traveler', 'Sent you a buddy request.', 'Accept', 'Decline', 'View profile', 'Mark as read']);
  assert.equal(style(button(row, 'Accept request from Traveler')).backgroundColor, 'primary');
  assert.equal(style(button(row, 'Decline request from Traveler')).backgroundColor, undefined);
  assert.deepEqual(h.calls, [], 'showing the list writes nothing');
  button(row, 'Accept request from Traveler').props.onPress(); assert.deepEqual(h.calls.at(-1), [peer, { action: 'accept', requestId, expectedRevision: 3 }]);
  button(row, 'Decline request from Traveler').props.onPress(); assert.deepEqual(h.calls.at(-1), [peer, { action: 'decline', requestId, expectedRevision: 3 }]);
  button(row, 'Mark as read, notification from Traveler').props.onPress(); assert.deepEqual(h.calls.at(-1), [viewer, { action: 'read', notificationIds: [id] }]);
  button(row, 'View profile of Traveler').props.onPress(); assert.deepEqual(h.routes, [{ pathname: '/profile/[username]', params: { username: 'traveler' } }]);
  assert.ok(buttons(row).every(b => style(b).minHeight + 2 * b.props.hitSlop >= 48), 'touch targets stay at least 48dp');
  assert.equal(nodes(row).some(n => n.type === 'Image'), false, 'raw avatar paths are never shown');
});

test('settled notifications stay flat and cannot be answered; accepted ones carry a tick', () => {
  const [accepted, stale, noName] = harness({ items: [item({ kind: 'friend_accepted', status: 'accepted' }), item({ status: 'cancelled', readAt: '2026-11-03T00:00:00Z' }), item({ person: { ...item().person, username: null }, readAt: '2026-11-03T00:00:00Z', status: 'declined' })] }).rows;
  for (const row of [accepted, stale]) { assert.equal(style(row).backgroundColor, undefined); assert.equal(button(row, 'Accept request from Traveler'), undefined); }
  assert.ok(texts(accepted).includes('Accepted your buddy request.')); assert.ok(nodes(accepted).some(n => n.type === 'Feather' && n.props.name === 'check'));
  assert.ok(unread(accepted), 'the dot is spoken as Unread');
  assert.ok(texts(stale).includes('This buddy request is no longer pending.')); assert.ok(!unread(stale) && !texts(stale).includes('Mark as read'));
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
    for (const label of ['Accept request from Traveler', 'Decline request from Traveler', 'Mark as read, notification from Traveler']) assert.equal(button(row, label).props.disabled, true, JSON.stringify(patch) + label);
    assert.equal(button(row, 'View profile of Traveler').props.disabled, false);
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
  assert.deepEqual(texts(empty.header), []); assert.deepEqual(texts(empty.empty), ['No notifications yet. Buddy requests appear here.']);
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

test('times: minutes, hours, days, then a date; the year only when it is over a year old', () => {
  const now = Date.parse('2026-12-31T12:00:00Z'), ago = minutes => timeAgo(new Date(now - minutes * 60000).toISOString(), now);
  assert.deepEqual([-5, 0, 5, 59, 60, 1439, 1440, 10079].map(ago), ['Just now', 'Just now', '5 min ago', '59 min ago', '1 h ago', '23 h ago', '1 d ago', '6 d ago']);
  assert.match(ago(20 * 1440), /^11 Dec$/); assert.match(ago(400 * 1440), /2025$/);
});
