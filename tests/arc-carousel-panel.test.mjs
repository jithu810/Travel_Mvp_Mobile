import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { lightPilotTheme } from './helpers/dark-pilot-harness.mjs';
import { buddyGeometryStub } from './helpers/buddy-geometry-stub.mjs';
import { arcModule, arcPanelModules, arcRn, socialModel } from './helpers/arc-panel-stubs.mjs';

// Behaviour of the Home arc carousel inside the real DiscoveryPanel: screen-reader mode, drag-end gating,
// locate-once-per-real-journey, card props and the shared per-journey social controller. Synthetic journeys only.
// Native scroll events, the native driver and TalkBack itself still need device QA.
const tick = () => new Promise(resolve => setImmediate(resolve));

function harness({ journeys, selectedId = null, userId = null, screenReader = false, reduceMotion = false, extraModules = {} } = {}) {
  const slots = [], effects = [], reads = [], located = [], opened = [];
  let cursor = 0, dirty = true, tree;
  const same = (a, b) => a && b && a.length === b.length && a.every((value, index) => Object.is(value, b[index]));
  const react = {
    useState(initial) { const index = cursor++; if (!(index in slots)) { const slot = { value: typeof initial === 'function' ? initial() : initial }; slot.set = next => { const value = typeof next === 'function' ? next(slot.value) : next; if (!Object.is(value, slot.value)) { slot.value = value; dirty = true; } }; slots[index] = slot; } return [slots[index].value, slots[index].set]; },
    useRef(initial) { const index = cursor++; return slots[index] ??= { current: initial }; },
    useMemo(factory, deps) { const index = cursor++; if (!same(slots[index]?.deps, deps)) slots[index] = { deps, value: factory() }; return slots[index].value; },
    useCallback(callback, deps) { return react.useMemo(() => callback, deps); },
    useEffect(effect, deps) { const index = cursor++; if (!same(slots[index]?.deps, deps)) { const previous = slots[index]; slots[index] = { deps, cleanup: previous?.cleanup }; effects.push(() => { slots[index].cleanup?.(); slots[index].cleanup = effect(); }); } },
    useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
  };
  const rn = Object.assign(arcRn({ screenReader, reduceMotion }), { StyleSheet: { create: value => value } });
  for (const name of ['View', 'Pressable', 'Text', 'ActivityIndicator']) rn[name] = name;
  const jsx = (type, props, key) => ({ type, props, key });
  const modules = {
    ...arcPanelModules({ userId, reads }), react, 'react-native': rn, 'react/jsx-runtime': { jsx, jsxs: jsx },
    '@/theme/dark-pilot': lightPilotTheme, '@/hooks/use-buddy-geometry': buddyGeometryStub,
    'expo-router': { useFocusEffect: callback => react.useEffect(() => callback(), [callback]) },
    '@/hooks/use-discovery-sheet': { useDiscoverySheet: () => ({ height: 200, expanded: false, toggle() {}, offset: { current: 0 }, responders: { handle: {}, content: {} } }) },
    './home-journey-card': { HomeJourneyCard: 'Card' }, './explore-tile': { ExploreTile: 'ExploreTile' }, './ui': { colors: {} },
    ...extraModules,
  };
  const exports = {};
  const source = ts.transpileModule(readFileSync('src/components/discovery/discovery-panel.tsx', 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function('require', 'exports', source)(name => { if (name in modules) return modules[name]; throw Error(name); }, exports);
  const props = { journeys, selectedId, onLocate: id => located.push(id), onOpen: id => opened.push(id), notice: '', onClear() {}, loading: false, refreshing: false, error: null,
    onRefresh() {}, onHeight() {}, onInteraction() {}, availableHeight: 700, availableWidth: 360, bottomClearance: 0 };
  // Render function components (the carousel) depth-first, sharing the hook cursor, like React.
  const expand = node => {
    if (!node || typeof node !== 'object') return node;
    if (typeof node.type === 'function') return expand(node.type(node.props));
    if (node.props?.children === undefined) return node;
    return { ...node, props: { ...node.props, children: Array.isArray(node.props.children) ? node.props.children.map(expand) : expand(node.props.children) } };
  };
  const nodes = (node = tree) => !node || typeof node !== 'object' ? [] : [node, ...[node.props?.children].flat(Infinity).flatMap(child => nodes(child ?? null))];
  function render(force = false) {
    if (force) dirty = true;
    for (let rounds = 0; dirty; rounds++) {
      assert.ok(rounds < 30, 'Render must settle'); dirty = false; cursor = 0;
      tree = expand(exports.DiscoveryPanel(props)); effects.splice(0).forEach(effect => effect());
    }
    return tree;
  }
  const list = () => nodes().find(node => node.type === 'AnimatedFlatList');
  const interval = () => arcModule.arcInterval(arcModule.arcCardWidth(props.availableWidth));
  // Attach a recording list ref, as the real FlatList would.
  const scrolls = [];
  const attach = () => { list().props.ref.current = { scrollToOffset: value => scrolls.push(value) }; };
  const event = (cell, velocity = 0, extra = 0) => ({ nativeEvent: { contentOffset: { x: cell * interval() + extra, y: 0 }, velocity: { x: velocity, y: 0 } } });
  const card = (cell, copy = 0) => list().props.renderItem({ item: { journey: props.journeys[arcModule.arcRealIndex(cell, props.journeys.length)], copy }, index: cell }).props.children;
  return { rn, props, render, list, interval, scrolls, attach, event, card, located, opened, reads, react, dispose: () => slots.forEach(slot => slot?.cleanup?.()) };
}
const journeys = n => Array.from({ length: n }, (_, i) => ({ id: 'j' + i, title: 'Trip ' + i, destination: 'Place', creatorName: 'Traveler', stops: [], likes: 3 }));

test('without a screen reader the carousel loops (odd copies, middle copy) and opens on the newest without locating', async () => {
  const h = harness({ journeys: journeys(3) });
  try {
    h.render(); await tick(); h.render();
    const data = h.list().props.data;
    assert.equal(data.length, 3 * arcModule.arcCopies(3), '9 copies of 3 journeys');
    assert.equal(h.list().props.initialScrollIndex, arcModule.arcInitialIndex(3), 'Opens on the newest in the middle copy');
    assert.deepEqual(h.located, [], 'No locate on open');
  } finally { h.dispose(); }
});

test('screen-reader mode renders exactly one copy, opens on the located journey and never auto-locates on scroll', async () => {
  const h = harness({ journeys: journeys(5), selectedId: 'j3', screenReader: true });
  try {
    h.render(); await tick(); h.render();
    assert.equal(h.list().props.data.length, 5, 'One copy: no repeated cells for TalkBack to read');
    assert.deepEqual(h.list().props.data.map(cell => cell.copy), [0, 0, 0, 0, 0]);
    assert.ok(h.list().key.endsWith(':false'), 'The reset id records loop=false so toggling TalkBack rebuilds the list');
    assert.equal(h.list().props.initialScrollIndex, 3, 'Opens on the located journey (no middle-copy offset)');
    h.attach();
    for (const velocity of [0, 0.5]) { h.list().props.onMomentumScrollEnd(h.event(1, velocity)); h.list().props.onScrollEndDrag(h.event(2, 0)); }
    h.render(true);
    assert.deepEqual(h.located, [], 'Scrolling never locates with a screen reader on');
    assert.deepEqual(h.scrolls, [], 'And never silently re-centres');
    // Activation opens; Locate goes through the card accessibility action.
    h.card(1).props.onPress(1);
    assert.deepEqual(h.opened, ['j1'], 'Screen-reader activation opens the story even for a non-centred card');
    h.card(1).props.onLocate('j1');
    assert.deepEqual(h.located, ['j1'], 'The explicit locate action still works');
  } finally { h.dispose(); }
});

test('turning a screen reader on or off at runtime rebuilds the list with or without loop copies', async () => {
  const h = harness({ journeys: journeys(3) });
  try {
    h.render(); await tick(); h.render();
    assert.equal(h.list().props.data.length, 27);
    const loopKey = h.list().key;
    h.rn.emit('screenReaderChanged', true); h.render();
    assert.equal(h.list().props.data.length, 3);
    assert.notEqual(h.list().key, loopKey);
    h.rn.emit('screenReaderChanged', false); h.render();
    assert.equal(h.list().props.data.length, 27);
    assert.equal(h.list().key, loopKey);
  } finally { h.dispose(); }
});

test('settling locates the centred real journey once; the silent re-centre never locates again', async () => {
  const h = harness({ journeys: journeys(3) });
  try {
    h.render(); await tick(); h.render(); h.attach();
    const start = arcModule.arcInitialIndex(3);
    h.list().props.onMomentumScrollEnd(h.event(start + 1));
    assert.deepEqual(h.located, ['j1']);
    assert.deepEqual(h.scrolls, [], 'Still in the middle copy: no re-centre');
    h.list().props.onMomentumScrollEnd(h.event(start + 1));
    assert.deepEqual(h.located, ['j1'], 'Settling on the same journey again does not repeat the locate');
    // Swipe left past the middle copy onto journey 2 of the previous copy.
    h.list().props.onScrollBeginDrag();
    h.list().props.onMomentumScrollEnd(h.event(start - 1));
    assert.deepEqual(h.located, ['j1', 'j2']);
    assert.deepEqual(h.scrolls, [{ offset: (start + 2) * h.interval(), animated: false }], 'Jumps, without animation, to the same journey in the middle copy');
    // The jump's own settle (if the platform emits one) lands in the middle copy on the same journey.
    h.list().props.onMomentumScrollEnd(h.event(start + 2));
    assert.deepEqual(h.located, ['j1', 'j2'], 'No second locate for the same real journey');
    assert.equal(h.scrolls.length, 1);
  } finally { h.dispose(); }
});

test('a drag that ends off a snap point or while still moving does not settle; one at rest on a snap point does', async () => {
  const h = harness({ journeys: journeys(3) });
  try {
    h.render(); await tick(); h.render(); h.attach();
    const start = arcModule.arcInitialIndex(3);
    h.list().props.onScrollEndDrag(h.event(start + 1, 0, 30));
    assert.deepEqual(h.located, [], 'Resting 30px off a snap point: wait for momentum end');
    h.list().props.onScrollEndDrag(h.event(start + 1, 0.8));
    assert.deepEqual(h.located, [], 'On the snap point but still flinging');
    h.list().props.onScrollEndDrag(h.event(start + 1, 0.04, 0.4));
    assert.deepEqual(h.located, ['j1'], 'Slow and within 1px of a snap point settles');
    // Momentum end then follows the same gesture without a second locate.
    h.list().props.onMomentumScrollEnd(h.event(start + 1));
    assert.deepEqual(h.located, ['j1']);
    // Missing velocity counts as at rest (no momentum event will follow).
    h.list().props.onScrollEndDrag({ nativeEvent: { contentOffset: { x: (start + 2) * h.interval(), y: 0 } } });
    assert.deepEqual(h.located, ['j1', 'j2']);
  } finally { h.dispose(); }
});

test('side tap centres (animated) and centre tap opens; reduce motion locates and jumps in one step', async () => {
  for (const reduceMotion of [false, true]) {
    const h = harness({ journeys: journeys(3), reduceMotion });
    try {
      h.render(); await tick(); h.render(); h.attach();
      const start = arcModule.arcInitialIndex(3);
      h.list().props.onMomentumScrollEnd(h.event(start)); // establish the centre (also locates j0)
      h.located.length = 0;
      h.card(start).props.onPress(start);
      assert.deepEqual(h.opened, ['j0'], 'Tapping the centred card opens it');
      h.card(start + 1).props.onPress(start + 1);
      assert.deepEqual(h.opened, ['j0'], 'A side tap does not open');
      if (reduceMotion) { assert.deepEqual(h.located, ['j1']); assert.deepEqual(h.scrolls.at(-1), { offset: (start + 1) * h.interval(), animated: false }); }
      else { assert.deepEqual(h.located, [], 'Animated: located when the scroll settles'); assert.deepEqual(h.scrolls.at(-1), { offset: (start + 1) * h.interval(), animated: true }); }
    } finally { h.dispose(); }
  }
});

test('cards receive liked/likes props and one stable press handler; there is no per-cell social hook', async () => {
  const h = harness({ journeys: journeys(3), userId: 'viewer' });
  try {
    h.render(); await tick(); h.render(true);
    const first = h.card(12), second = h.card(13, 1);
    assert.equal(first.type, 'Card');
    assert.equal(typeof first.props.liked, 'boolean');
    assert.equal(first.props.likes, 7, 'Verified count from the shared controller replaces the list count');
    assert.equal(first.props.liked, false);
    assert.equal(first.props.index, 12);
    assert.equal(first.props.onPress, second.props.onPress, 'One handler for every cell keeps the card memo effective');
    assert.equal(first.props.width, arcModule.arcCardWidth(360));
    const before = h.list().props.renderItem, keys = h.list().props.keyExtractor;
    h.render(true);
    assert.equal(h.list().props.renderItem, before, 'renderItem is stable across unrelated re-renders');
    assert.equal(h.list().props.keyExtractor, keys);
    assert.equal(keys({ journey: { id: 'j1' }, copy: 4 }), 'j1:4');
  } finally { h.dispose(); }
});

test('signed-out Home shows list counts and never reads social state', async () => {
  const h = harness({ journeys: journeys(3), userId: null });
  try {
    h.render(); await tick(); h.render(true);
    assert.deepEqual(h.reads, []);
    const card = h.card(12);
    assert.equal(card.props.likes, 3);
    assert.equal(card.props.liked, false);
  } finally { h.dispose(); }
});

test('a journey in several loop copies shares one social controller: at most one load per journey, lazily around the centre', async () => {
  const h = harness({ journeys: journeys(8), userId: 'viewer' });
  try {
    h.render(); await tick(); h.render(true);
    const unique = ids => new Set(ids).size;
    // Opening centre is journey 0: only the centred +/-2 (wrapping) are read, 5 of 8, each once.
    assert.equal(h.reads.length, 5);
    assert.equal(unique(h.reads), 5, 'No journey is read twice although it is rendered in several copies');
    assert.deepEqual([...h.reads].sort(), ['j0', 'j1', 'j2', 'j6', 'j7']);
    // Rendering every cell of every copy triggers no further reads.
    for (let cell = 0; cell < h.list().props.data.length; cell++) h.card(cell, Math.floor(cell / 8));
    h.render(true);
    assert.equal(h.reads.length, 5);
    // Centre moves to journey 4: only the not-yet-loaded neighbours (j3, j4, j5) load.
    h.attach();
    h.list().props.onMomentumScrollEnd(h.event(arcModule.arcInitialIndex(8) + 4)); h.render(true); await tick();
    assert.equal(h.reads.length, 8);
    assert.equal(unique(h.reads), 8, 'Every journey loaded exactly once while browsing');
    // The same journey in different copies reads the same state object.
    assert.equal(h.card(4).props.likes, h.card(4 + 8).props.likes);
    // Foreground resets the guard: the centred window refreshes once, not once per copy.
    h.rn.foreground(); await tick(); h.render(true);
    assert.equal(h.reads.length, 8 + 5);
  } finally { h.dispose(); }
});

// ---- speed pass 2: the social store is keyed on journey ids + viewer, not on the data array identity ----
function countingSocial(session) {
  const created = [];
  return { created, extraModules: {
    '@/lib/social/model': { ...socialModel, createSocialController: (...args) => { created.push(args[0]?.id ?? args[0]); return socialModel.createSocialController(...args); } },
    '@/hooks/session-context': { useSessionState: () => ({ session: session.userId ? { user: { id: session.userId } } : null, loading: false, error: null }) },
  } };
}
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
const refreshed = (list, likes) => list.map(journey => ({ ...journey, likes }));

test('a same-id refresh keeps the social controllers, re-reads around the centre and shows the fresh likes until re-read', async () => {
  const session = { userId: 'viewer' }, counting = countingSocial(session);
  const h = harness({ journeys: journeys(8), userId: 'viewer', extraModules: counting.extraModules });
  try {
    h.render(); await tick(); h.render(true);
    assert.equal(counting.created.length, 8, 'one controller per journey id');
    assert.equal(h.reads.length, 5);
    assert.equal(h.card(4).props.likes, 3, 'j4 was never read: list count');
    assert.equal(h.card(0 + 8).props.likes, 7, 'j0 was read: verified count');
    // Pull-to-refresh returns new objects for the same ids with new like counts.
    h.props.journeys = refreshed(h.props.journeys, 9);
    h.render(true);
    assert.equal(counting.created.length, 8, 'No controller rebuilt on a same-id refresh');
    assert.equal(h.card(8).props.likes, 9, 'Before the re-read finishes the fresh list count is shown, not the older controller state');
    assert.equal(h.card(8 + 4).props.likes, 9, 'An unloaded card reads the fresh list count');
    await tick(); h.render(true);
    assert.equal(h.reads.length, 10, 'The centred window (5 journeys) is re-read once after the refresh');
    assert.equal(h.card(8).props.likes, 7, 'Re-read state replaces the list count');
    assert.equal(h.card(8 + 4).props.likes, 9, 'Never re-read cards keep showing the fresh list count');
    // A second refresh with the same ids again re-reads only once.
    h.props.journeys = refreshed(h.props.journeys, 11); h.render(true); await tick(); h.render(true);
    assert.equal(counting.created.length, 8); assert.equal(h.reads.length, 15);
  } finally { h.dispose(); }
});

test('the social store is rebuilt when the journey id set or the viewer changes', async () => {
  const session = { userId: 'viewer' }, counting = countingSocial(session);
  const h = harness({ journeys: journeys(4), userId: 'viewer', extraModules: counting.extraModules });
  try {
    h.render(); await tick(); h.render(true);
    assert.equal(counting.created.length, 4);
    h.props.journeys = journeys(4).concat({ id: 'extra', title: 'New', destination: 'Place', creatorName: 'T', stops: [], likes: 1 });
    h.render(true); await tick(); h.render(true);
    assert.equal(counting.created.length, 4 + 5, 'A new id set builds a new store');
    h.props.journeys = h.props.journeys.slice().reverse();
    h.render(true); await tick(); h.render(true);
    assert.equal(counting.created.length, 4 + 5 + 5, 'Reordered ids are a different key');
    session.userId = 'other'; h.render(true); await tick(); h.render(true);
    assert.equal(counting.created.length, 4 + 5 + 5 + 5, 'A different viewer builds a new store');
    session.userId = null; h.render(true); await tick(); h.render(true);
    assert.equal(counting.created.length, 4 + 5 + 5 + 5 + 5, 'Signing out builds a new store');
    assert.equal(h.card(h.props.journeys.length * 1).props.likes, h.props.journeys[0].likes, 'Signed out shows list counts');
  } finally { h.dispose(); }
});

test('a refresh landing while a like load is in flight keeps the card stale until a post-refresh load completes', async () => {
  const hold = { current: deferred() }, results = [], reads = [];
  let call = 0;
  const port = id => ({ read: async () => { reads.push(id); const n = ++call; await hold.current.promise; return { liked: false, saved: false, likes: 100 + n }; }, write: async () => { throw new Error('never'); } });
  const h = harness({ journeys: journeys(8), userId: 'viewer', extraModules: { '@/lib/social/queries': { socialPort: port } } });
  try {
    h.render(); await tick(); h.render(true);
    assert.equal(reads.length, 5, 'the centred window is loading (reads pending)');
    // Refresh lands while those loads are in flight.
    h.props.journeys = refreshed(h.props.journeys, 9);
    h.render(true); await tick();
    assert.equal(reads.length, 5, 'no extra read while the old loads are still busy');
    assert.equal(h.card(8).props.likes, 9, 'stale card shows the fresh list count');
    // The pre-refresh loads finish; the post-refresh loads start and stay pending.
    const first = hold.current; hold.current = deferred();
    first.resolve(); await tick(); await tick(); h.render(true);
    assert.equal(reads.length, 10, 'each in-window journey is re-read once after its busy load settled');
    assert.equal(h.card(8).props.likes, 9, 'the pre-refresh result is never shown: still the fresh list count');
    assert.equal(h.card(8 + 4).props.likes, 9, 'a never-loaded card shows the fresh list count');
    // The post-refresh loads finish: the card now shows verified state.
    hold.current.resolve(); await tick(); await tick(); h.render(true);
    assert.ok(h.card(8).props.likes > 105, 'post-refresh state shown: ' + h.card(8).props.likes);
    assert.equal(reads.length, 10, 'no further reads for any card');
    assert.equal(h.card(8 + 4).props.likes, 9, 'cards outside the window were never loaded and stay on the list count');
  } finally { h.dispose(); }
});

// ---- waiters for stale cards with a load in flight ----
function gatedSocial(session) {
  const hold = { current: deferred() }, reads = []; let n = 0;
  const modules = {
    '@/lib/social/queries': { socialPort: (id, user) => ({ read: async () => { reads.push(user + ':' + id); const call = ++n; await hold.current.promise; return { liked: false, saved: false, likes: 100 + call }; }, write: async () => { throw new Error('never'); } }) },
    '@/hooks/session-context': { useSessionState: () => ({ session: session.userId ? { user: { id: session.userId } } : null, loading: false, error: null }) },
  };
  const release = async () => { const done = hold.current; hold.current = deferred(); done.resolve(); await tick(); await tick(); };
  return { hold, reads, modules, release };
}

test('stale busy cards register one waiter each: repeated refresh, focus and foreground before idle add no reads', async () => {
  const session = { userId: 'viewer' }, g = gatedSocial(session);
  const h = harness({ journeys: journeys(8), userId: 'viewer', extraModules: g.modules });
  try {
    h.render(); await tick(); h.render(true);
    assert.equal(g.reads.length, 5);
    h.props.journeys = refreshed(h.props.journeys, 9); h.render(true); await tick();
    h.props.journeys = refreshed(h.props.journeys, 10); h.render(true); await tick();
    h.rn.foreground(); await tick(); h.render(true);
    h.rn.foreground(); await tick(); h.render(true);
    assert.equal(g.reads.length, 5, 'nothing is read while the loads are busy');
    await g.release(); h.render(true);
    assert.equal(g.reads.length, 10, 'exactly one re-read per window card, not one per ensure call');
    await g.release(); h.render(true);
    assert.equal(g.reads.length, 10);
    assert.ok(h.card(8).props.likes > 100, 'verified state shown once the post-refresh load finished');
  } finally { h.dispose(); }
});

test('stale clears only after a load that started after the latest refresh; a refresh during a load triggers another one', async () => {
  const session = { userId: 'viewer' }, g = gatedSocial(session);
  const h = harness({ journeys: journeys(8), userId: 'viewer', extraModules: g.modules });
  try {
    h.render(); await tick(); h.render(true);
    h.props.journeys = refreshed(h.props.journeys, 9); h.render(true); await tick();
    await g.release(); h.render(true);                       // pre-refresh loads done; post-refresh loads (#2) now pending
    assert.equal(g.reads.length, 10);
    assert.equal(h.card(8).props.likes, 9, 'the pre-refresh result is not shown');
    h.props.journeys = refreshed(h.props.journeys, 11); h.render(true); await tick();   // second refresh while load #2 is in flight
    assert.equal(g.reads.length, 10, 'no read starts on top of a busy load');
    await g.release(); h.render(true);                       // load #2 finishes (started before refresh 2) -> must not clear stale; load #3 starts
    assert.equal(g.reads.length, 15, 'a third load starts for the newer refresh');
    assert.equal(h.card(8).props.likes, 11, 'still the fresh list count: load #2 started before the latest refresh');
    await g.release(); h.render(true);                       // load #3 finishes
    assert.ok(h.card(8).props.likes > 100, 'now the verified state is shown');
    assert.equal(g.reads.length, 15);
  } finally { h.dispose(); }
});

test('after the store is replaced (viewer or id-set change) a pending waiter never starts a read through the old port', async () => {
  for (const change of ['viewer', 'ids']) {
    const session = { userId: 'viewer' }, g = gatedSocial(session);
    const h = harness({ journeys: journeys(8), userId: 'viewer', extraModules: g.modules });
    try {
      h.render(); await tick(); h.render(true);
      assert.equal(g.reads.length, 5);
      h.props.journeys = refreshed(h.props.journeys, 9); h.render(true); await tick();   // waiters registered on the old controllers
      if (change === 'viewer') session.userId = 'other'; else h.props.journeys = journeys(8).slice(0, 7);
      h.render(true); await tick();
      const newReads = g.reads.length - 5;
      await g.release(); h.render(true); await tick(); await tick(); h.render(true);
      if (change === 'viewer') {
        assert.equal(g.reads.length, 5 + newReads, 'no read starts after the old loads settle (old waiters were dropped)');
        assert.deepEqual(g.reads.slice(5).filter(read => read.startsWith('viewer:')), [], 'no read with the previous viewer after the switch');
      } else {
        // j7 exists only in the replaced store; a surviving waiter would re-read it after the old load settled.
        assert.deepEqual(g.reads.slice(5).filter(read => read.endsWith(':j7')), [], 'the dropped journey is never read again through the old port');
      }
      assert.ok(newReads > 0, 'the new store loads its own window');
    } finally { h.dispose(); }
  }
});
