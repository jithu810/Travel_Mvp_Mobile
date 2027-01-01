import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
const ts = createRequire(import.meta.url)('typescript');
function load(file, modules = {}, timers = {}) {
  const exports = {}, code = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  new Function('require', 'exports', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', code)(name => { assert.ok(name in modules, name); return modules[name]; }, exports, timers.setTimeout, timers.clearTimeout, timers.setInterval, timers.clearInterval);
  return exports;
}
const model = load('src/lib/profile/route-cover.ts'), { coverSteps: steps, coverLaps, coverRoute, coverHeight, coverBuddySize, coverOverlap } = model;
const flush = () => new Promise(setImmediate);

function harness({ enabled = true, loaded = true, reduced = false } = {}) {
  const slots = [], jobs = new Map(), moves = []; let cursor = 0, effects = [], id = 0, blur, appState, motion, preference = { enabled, loaded };
  const same = (a, b) => a && a.length === b.length && a.every((value, i) => value === b[i]);
  const useEffect = (fn, deps) => { const i = cursor++; if (!same(slots[i]?.deps, deps)) { const old = slots[i], entry = slots[i] = { deps }; effects.push(() => { old?.cleanup?.(); entry.cleanup = fn(); }); } };
  const memo = (fn, deps) => { const i = cursor++; if (!same(slots[i]?.deps, deps)) slots[i] = { deps, value: fn() }; return slots[i].value; };
  const react = { useEffect, useMemo: memo, useCallback: (fn, deps) => memo(() => fn, deps), memo: value => value,
    useState(initial) { const i = cursor++; if (!(i in slots)) slots[i] = { value: typeof initial === 'function' ? initial() : initial }; return [slots[i].value, next => { slots[i].value = typeof next === 'function' ? next(slots[i].value) : next; }]; } };
  const add = kind => (fn, ms) => { jobs.set(++id, { kind, fn, ms }); return id; }, remove = key => jobs.delete(key);
  const jsx = (type, props) => ({ type, props });
  let progress;
  const Animated = { View: 'AnimatedView', Value: class { constructor(value) { this.value = value; progress = this; } setValue(value) { this.value = value; } interpolate(config) { return config; } },
    timing: (value, config) => { const move = { ...config, start() { this.started = true; }, stop() { this.stopped = true; } }; moves.push(move); return move; } };
  let focus;
  const { RouteCover } = load('src/components/profile/route-cover.tsx', { react, 'react/jsx-runtime': { jsx, jsxs: jsx },
    'expo-router': { useFocusEffect: fn => { focus = fn; } },
    'react-native': { Animated, Easing: { linear: 'linear' }, Image: 'Image', Text: 'Text', View: 'View', StyleSheet: { create: value => value, absoluteFill: {} }, useWindowDimensions: () => ({ width: 360, height: 780 }),
      AppState: { currentState: 'active', addEventListener: (_n, fn) => { appState = fn; return { remove() {} }; } },
      AccessibilityInfo: { addEventListener: (_n, fn) => { motion = fn; return { remove() {} }; }, isReduceMotionEnabled: async () => reduced } },
    '@/hooks/use-journey-buddy': { useBuddyPreference: () => preference },
    '@/lib/buddy/animations': { resolveBuddyAnimation: name => ({ source: name, frames: 8, fps: 10, loop: name === 'run', facing: 'left' }), spriteFrame: (_clip, frame) => ({ left: -frame }) },
    '@/lib/profile/route-cover': model, './profile-styles': { coverColor: '#1B2A55' } },
  { setTimeout: add('timeout'), clearTimeout: remove, setInterval: add('interval'), clearInterval: remove });
  const all = (node, type) => !node || typeof node !== 'object' ? [] : [...(node.type === type ? [node] : []), ...[node.props?.children].flat(Infinity).flatMap(child => all(child, type))];
  const cover = RouteCover({ active: true }), buddy = [cover.props.children].flat().find(child => 'active' in child.props);
  const props = { ...buddy.props };
  // The cover's own memo used the first slots; Buddy gets his own.
  slots.length = 0;
  const render = () => { let tree; for (let i = 0; i < 3; i++) { cursor = 0; effects = []; tree = buddy.type(props); effects.forEach(fn => fn()); } return tree; };
  const ready = async () => { render(); await flush(); blur = focus(); all(render(), 'Image').forEach(image => image.props.onLoad()); return render(); };
  const fire = kind => { const [key, job] = [...jobs].find(([, entry]) => entry.kind === kind); if (kind === 'timeout') jobs.delete(key); job.fn(); return render(); };
  return { cover, props, jobs, moves, all, render, ready, fire, progress: () => progress.value, blur: () => blur(), focus: () => { blur = focus(); }, app: value => appState(value), motion: value => motion(value), setPreference: value => { preference = value; },
    shown: tree => all(tree, 'Image').find(image => image.props.style.opacity === 1).props.source, name: tree => all(tree, 'Text')[0]?.props.children, flip: tree => all(tree, 'View').find(view => Array.isArray(view.props.style)).props.style[1].transform[0].scaleX };
}

test('the route stays inside the cover, moves only forward and keeps Buddy clear of the photo on every phone width', () => {
  for (const width of [320, 360, 393, 412, 800]) {
    const route = coverRoute(width);
    assert.equal(route.progress[0], 0); assert.equal(route.progress.at(-1), 1);
    assert.ok(route.progress.every((value, i) => i === 0 || value > route.progress[i - 1]), 'Animated needs rising input');
    assert.equal(route.x.length, route.progress.length); assert.equal(route.y.length, route.progress.length);
    assert.ok(route.x.every(x => x - coverBuddySize / 2 >= 0 && x + coverBuddySize / 2 <= width), 'Buddy is never cut off at the sides');
    assert.ok(route.y.every(y => y - coverBuddySize >= 0 && y < coverHeight));
    const photo = width < 360 ? 84 : 92, top = coverHeight - coverOverlap;
    route.x.forEach((x, i) => { if (Math.abs(x - width / 2) < photo / 2) assert.ok(route.y[i] < top, 'His feet stay above the photo'); });
    assert.equal(route.stops.length, 3); assert.ok(route.dots.length > 20 && route.dots.length < 120);
  }
});
test('each lap is closed: every step starts where the last one ended, and he stands still to wave', () => {
  steps.forEach((step, i) => assert.equal(step.from, steps.at(i - 1).to));
  assert.ok(steps.filter(step => step.clip === 'wave').every(step => step.from === step.to));
});
test('the cover is decoration: no touch, hidden from screen readers', () => {
  const { cover } = harness();
  assert.equal(cover.props.pointerEvents, 'none'); assert.equal(cover.props.accessibilityElementsHidden, true); assert.equal(cover.props.importantForAccessibility, 'no-hide-descendants');
});
test('Buddy waits for his artwork, runs facing his way, waves, comes back and rests after his laps', async () => {
  const h = harness(); h.render(); await flush(); h.render(); assert.equal(h.jobs.size, 0, 'Nothing runs before the artwork is ready');
  let tree = await h.ready(); const seen = [], named = [];
  for (let i = 0; i < steps.length * coverLaps; i++) { seen.push([h.shown(tree), h.flip(tree)]); if (h.name(tree)) named.push([i, h.name(tree)]); tree = h.fire('timeout'); }
  assert.deepEqual(seen.slice(0, 4), [['run', -1], ['wave', 1], ['run', 1], ['wave', 1]]);
  assert.deepEqual(named, [[1, 'Buddy']], 'His name shows once per visit, on the first wave'); assert.equal(h.name(tree), undefined);
  assert.equal(h.jobs.size, 0, 'No timers while he rests'); assert.equal(h.shown(tree), 'wave'); assert.equal(h.progress(), 0);
  assert.equal(h.moves.length, 2 * coverLaps); assert.ok(h.moves.every(move => move.useNativeDriver && move.started));
  h.blur(); h.render(); h.focus(); h.render(); assert.equal(h.jobs.size, 2, 'Opening the page again starts new laps');
});
test('scrolling away, leaving the page or the app stops every timer; coming back repeats the same step', async () => {
  const h = harness(); await h.ready(); h.fire('timeout'); let tree = h.fire('timeout'); assert.equal(h.shown(tree), 'run'); assert.equal(h.flip(tree), 1); assert.equal(h.jobs.size, 2);
  for (const [pause, resume] of [[() => { h.props.active = false; }, () => { h.props.active = true; }], [() => h.app('background'), () => h.app('active')]]) {
    pause(); h.render(); assert.equal(h.jobs.size, 0); assert.equal(h.moves.at(-1).stopped, true);
    resume(); tree = h.render(); assert.equal(h.jobs.size, 2); assert.equal(h.flip(tree), 1, 'Still on his way back');
  }
  h.blur(); h.render(); assert.equal(h.jobs.size, 0);
});
test('reduced motion: he stands at the middle stop; Buddy off or broken artwork: only the route', async () => {
  const reduced = harness({ reduced: true }); const tree = await reduced.ready(); assert.equal(reduced.shown(tree), 'wave'); assert.equal(reduced.progress(), 0.5); assert.equal(reduced.jobs.size, 0);
  const switched = harness(); await switched.ready(); switched.motion(true); switched.render(); assert.equal(switched.jobs.size, 0); assert.equal(switched.progress(), 0.5);
  for (const options of [{ enabled: false }, { loaded: false }]) { const off = harness(options); assert.equal(await off.ready(), null); assert.equal(off.jobs.size, 0); }
  const broken = harness(); broken.all(await broken.ready(), 'Image')[0].props.onError(); assert.equal(broken.render(), null); assert.equal(broken.jobs.size, 0);
});
test('the cover reports itself hidden only after it scrolled past, and a replaced list starts at the top', () => {
  let slot, passed = 0, key = 'grid';
  const { useCoverScroll: coverScroll } = load('src/hooks/use-cover-scroll.ts', { react: { useCallback: fn => fn, useState: initial => { slot ??= { value: initial }; return [slot.value, next => { slot.value = typeof next === 'function' ? next(slot.value) : next; }]; } }, '@/lib/profile/route-cover': model });
  const render = () => { coverScroll(() => { passed++; }, key); return coverScroll(() => { passed++; }, key); }, at = y => ({ nativeEvent: { contentOffset: { y } } });
  assert.equal(render().coverShown, true);
  render().onCoverScroll(at(coverHeight)); assert.equal(render().coverShown, true);
  render().onCoverScroll(at(coverHeight + 1)); assert.equal(render().coverShown, false);
  const before = slot.value; render().onCoverScroll(at(900)); assert.equal(slot.value, before, 'No redraw for every scroll event');
  key = 'drafts'; assert.equal(render().coverShown, true); key = 'grid'; assert.equal(render().coverShown, true, 'The remounted grid is at the top again');
  render().onCoverScroll(); assert.equal(passed, 4, 'The list keeps its own scroll handler');
});
