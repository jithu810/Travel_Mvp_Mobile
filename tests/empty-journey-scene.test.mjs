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
const scene = load('src/lib/create/empty-scene.ts'), { sceneSteps: steps, sceneSpots: spots, sceneWidth } = scene;
function harness({ enabled = true, canHelp = true, height = 781 } = {}) {
  const slots = [], jobs = new Map(), moves = [], owned = [], help = []; let cursor = 0, effects = [], id = 0, helping = false;
  const react = {
    useState(initial) { const i = cursor++; if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial; return [slots[i], next => { slots[i] = typeof next === 'function' ? next(slots[i]) : next; }]; },
    useEffect(fn, deps) { const i = cursor++; if (!slots[i] || deps.some((value, j) => value !== slots[i].deps[j])) { slots[i]?.cleanup?.(); const entry = slots[i] = { deps }; effects.push(() => { entry.cleanup = fn(); }); } },
  };
  const add = kind => (fn, ms) => { jobs.set(++id, { kind, fn, ms }); return id; }, remove = key => jobs.delete(key);
  const jsx = (type, props) => ({ type, props }), clip = name => ({ source: name, frames: 8, fps: 10, loop: name !== 'wave' && name !== 'camera', facing: 'left' });
  const Animated = { View: 'AnimatedView', Value: class { constructor(value) { this.value = value; } setValue(value) { this.value = value; } },
    timing: (value, config) => { const move = { value, ...config, start() { this.started = true; }, stop() { this.stopped = true; } }; moves.push(move); return move; } };
  const { EmptyJourneyScene } = load('src/components/create/empty-journey-scene.tsx', { react, 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
    'react-native': { Animated, Easing: { linear: 'linear' }, Image: 'Image', Pressable: 'Pressable', Text: 'Text', View: 'View', useWindowDimensions: () => ({ height }), StyleSheet: { create: value => value, absoluteFill: {} } },
    '@/hooks/use-map-buddy': { useMapBuddy(available) { owned.push(available); return { enabled, visible: available && enabled, helping, canHelp, openHelp: anchor => help.push(anchor) }; } },
    '@/lib/buddy/animations': { resolveBuddyAnimation: clip, spriteFrame: (_clip, frame) => ({ left: -frame }) },
    '@/lib/create/empty-scene': scene, './draft-route-illustration': { DraftRouteIllustration: 'Still' } },
  { setTimeout: add('timeout'), clearTimeout: remove, setInterval: add('interval'), clearInterval: remove });
  const all = (node, type) => !node || typeof node !== 'object' ? [] : [...(node.type === type ? [node] : []), ...[node.props?.children].flat(Infinity).flatMap(child => all(child, type))];
  const props = { active: true, reduceMotion: false };
  const render = () => { let tree; for (let i = 0; i < 2; i++) { cursor = 0; effects = []; tree = EmptyJourneyScene(props); effects.forEach(fn => fn()); } return tree; };
  const next = () => { const [, job] = [...jobs].find(([, entry]) => entry.kind === 'timeout'); job.fn(); return render(); };
  const ready = () => { all(render(), 'Image').forEach(image => image.props.onLoad()); return render(); };
  return { props, jobs, moves, owned, help, all, render, ready, next, setHelping: value => { helping = value; }, line: tree => all(tree, 'Text')[0]?.props.children,
    shown: tree => all(tree, 'Image').find(image => image.props.style.opacity === 1), picture: tree => all(tree, 'View')[2].props.children.some?.(child => typeof child?.type === 'function') };
}
test('the scene is one closed walk inside its width: every step starts where the last one ended', () => {
  steps.forEach((step, i) => { assert.equal(step.from, steps.at(i - 1).to); assert.ok(step.duration >= 1500); });
  assert.ok(spots[0] >= 36 && spots[2] <= sceneWidth - 36, 'Buddy stays inside the scene'); assert.ok(steps.filter(step => step.line).every(step => step.from === step.to), 'He stands still to talk');
});
test('Buddy waits for his artwork, then walks, photographs, runs, waves and starts again', () => {
  const h = harness(); let tree = h.render(); assert.equal(h.owned.at(-1), false); assert.equal(h.jobs.size, 0);
  tree = h.ready(); assert.equal(h.owned.at(-1), true); assert.equal(h.line(tree), 'Where shall we go first?');
  const seen = []; for (let i = 0; i < steps.length; i++) { seen.push([h.shown(tree).props.source, !!h.picture(tree)]); tree = h.next(); }
  assert.deepEqual(seen, steps.map(step => [step.clip, !!step.photo])); assert.equal(h.line(tree), 'Where shall we go first?');
  assert.deepEqual(h.moves.map(move => move.toValue), [spots[1], spots[2], spots[0]]); assert.ok(h.moves.every(move => move.useNativeDriver));
});
test('short phones get a smaller scene that reserves only its own smaller room', () => {
  for (const [height, scale] of [[640, 0.62], [781, 1]]) {
    const tree = harness({ height }).render(); assert.equal(tree.props.style.height, scene.sceneHeight * scale); assert.ok(tree.props.style.width <= 296);
    assert.deepEqual(tree.props.children.props.style[1].transform, [{ scale }]);
  }
});
test('a pause stops every timer and resumes the same step; tapping Buddy opens his help', () => {
  const h = harness(); let tree = h.ready(); tree = h.next(); assert.equal(h.shown(tree).props.source, 'walk'); assert.equal(h.jobs.size, 2);
  h.all(tree, 'Pressable')[0].props.onPress({ nativeEvent: { pageX: 5, pageY: 9 } }); assert.deepEqual(h.help, [{ x: 5, y: 9 }]);
  for (const [pause, resume] of [[() => { h.props.active = false; }, () => { h.props.active = true; }], [() => h.setHelping(true), () => h.setHelping(false)]]) {
    pause(); h.render(); assert.equal(h.jobs.size, 0); assert.equal(h.moves.at(-1).stopped, true);
    resume(); tree = h.render(); assert.equal(h.shown(tree).props.source, 'walk'); assert.equal(h.jobs.size, 2);
  }
});
test('reduced motion, Buddy off or broken artwork keep the still illustration without timers', () => {
  const reduced = harness(); reduced.ready(); reduced.props.reduceMotion = true; assert.equal(reduced.render().type, 'Still'); assert.equal(reduced.jobs.size, 0); assert.equal(reduced.owned.at(-1), false);
  const off = harness({ enabled: false }); assert.equal(off.render().type, 'Still'); assert.equal(off.jobs.size, 0);
  const broken = harness(); broken.all(broken.ready(), 'Image')[0].props.onError(); assert.equal(broken.render().type, 'Still'); assert.equal(broken.jobs.size, 0); assert.equal(broken.owned.at(-1), false);
});
