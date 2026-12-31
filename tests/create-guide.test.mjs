import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
const ts = createRequire(import.meta.url)('typescript');
function load(file, modules = {}, timers = {}) {
  const exports = {}, code = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  new Function('require', 'exports', 'setInterval', 'clearInterval', code)(name => { assert.ok(name in modules, name); return modules[name]; }, exports, timers.set, timers.clear);
  return exports;
}
const guide = load('src/lib/create/guide.ts'), motionModule = load('src/lib/discovery/idle-motion.ts');
const choice = (traveler, days = '1', saving = false) => ({ traveler, days, saving });
const groups = ['solo', 'couple', 'friends', 'family'];
test('Buddy asks who, then how many days, and answers the choice', () => {
  assert.equal(guide.guideLine(choice(null)), 'Who’s coming with you?'); assert.equal(guide.guideLine(choice('solo')), 'How many days?');
  assert.equal(guide.guideLine(choice('family', '5')), '5 days, sounds great!'); assert.equal(guide.guideLine(choice('family', '5', true)), 'Let’s go!');
  for (const days of ['', '0', '2.5', 'x', '999']) assert.equal(guide.guideLine(choice('couple', days)), 'How many days?');
});
test('each group has its own standing and walking row inside the sheet', () => {
  const sheet = guide.partySheet, png = readFileSync('assets/journey-buddy/party.png');
  assert.equal(png.readUInt32BE(16), sheet.width); assert.equal(png.readUInt32BE(20), sheet.height); assert.equal(png[25], 6, 'RGBA');
  assert.equal(sheet.cellWidth * sheet.frames, sheet.width); assert.equal(sheet.cellHeight * 9, sheet.height);
  assert.deepEqual([null, ...groups].map(name => guide.partyFrame(choice(name), false).row), [0, 1, 2, 3, 4]);
  assert.deepEqual([null, ...groups].map(name => guide.partyFrame(choice(name), true).row), [5, 5, 6, 7, 8]);
  assert.ok(guide.partyFrame(choice('solo', '1', true), true).fps > guide.partyFrame(choice('solo'), true).fps, 'They hurry while the journey is created');
});
test('the group fits above the globe below the status bar, or is left out', () => {
  for (const [height, top] of [[260, 30], [320, 40], [420, 53]]) {
    const layout = guide.guideLayout(height, top); assert.ok(layout.sceneTop >= top + 8); assert.ok(layout.paddingTop > top && layout.paddingTop < height);
  }
  assert.equal(guide.guideLayout(150, 30), null);
});
test('the globe reports turning truthfully, stops after its limit, and a new choice starts it again', () => {
  let now = 0, id = 0; const jobs = new Map(), turns = [], moves = [];
  const clock = { now: () => now, set: (fn, ms) => { jobs.set(++id, { fn, at: now + ms }); return id; }, clear: key => jobs.delete(key) };
  const run = ms => { const end = now + ms; for (;;) { const next = [...jobs].filter(([, job]) => job.at <= end).sort((a, b) => a[1].at - b[1].at)[0]; if (!next) break; jobs.delete(next[0]); now = next[1].at; next[1].fn(); } now = end; };
  const motion = motionModule.createIdleMotion(camera => moves.push(camera.centerCoordinate[0]), () => {}, clock, value => turns.push(value));
  motion.configure({ focused: true, active: true, ready: true, reduceMotion: false, step: motionModule.walkStep, request: 'a' });
  motion.observe({ centerCoordinate: [0, 18], zoomLevel: 0, heading: 0, pitch: 0 }, false); run(9000);
  assert.deepEqual(turns, [true], 'No stop between steps'); assert.deepEqual(moves.slice(0, 2), [24, 48]);
  run(motionModule.idleRotationLimit + 5000); assert.deepEqual(turns, [true, false]); assert.equal(jobs.size, 0);
  motion.configure({ request: 'b' }); run(100); assert.deepEqual(turns, [true, false, true]);
  motion.configure({ reduceMotion: true }); assert.equal(turns.at(-1), false); motion.dispose(); assert.equal(jobs.size, 0);
});
function harness({ enabled = true, reduce = false } = {}) {
  const slots = [], jobs = new Map(), help = []; let cursor = 0, effects = [], id = 0;
  const react = {
    useState(initial) { const i = cursor++; if (!(i in slots)) slots[i] = initial; return [slots[i], next => { slots[i] = typeof next === 'function' ? next(slots[i]) : next; }]; },
    useEffect(fn, deps) { const i = cursor++; if (!slots[i] || deps.some((value, j) => value !== slots[i].deps[j])) { slots[i]?.cleanup?.(); const entry = slots[i] = { deps }; effects.push(() => { entry.cleanup = fn(); }); } },
  };
  const jsx = (type, props) => ({ type, props });
  const { CreateGuideScene } = load('src/components/create/create-guide-scene.tsx', { react, 'react/jsx-runtime': { jsx, jsxs: jsx }, '../../../assets/journey-buddy/party.png': 1,
    'react-native': { Image: 'Image', Pressable: 'Pressable', Text: 'Text', View: 'View', StyleSheet: { create: value => value }, AccessibilityInfo: { isReduceMotionEnabled: async () => reduce, addEventListener: () => ({ remove() {} }) } },
    '@/hooks/use-map-buddy': { useMapBuddy: available => ({ enabled, visible: available && enabled, helping: false, canHelp: true, openHelp: anchor => help.push(anchor) }) }, '@/lib/create/guide': guide },
  { set: (fn, ms) => { jobs.set(++id, { fn, ms }); return id; }, clear: key => jobs.delete(key) });
  const all = (node, type) => !node || typeof node !== 'object' ? [] : [...(node.type === type ? [node] : []), ...[node.props?.children].flat(Infinity).flatMap(child => all(child, type))];
  const props = { guide: choice('friends'), turning: true, top: 40 };
  const render = () => { let tree; for (let i = 0; i < 2; i++) { cursor = 0; effects = []; tree = CreateGuideScene(props); effects.forEach(fn => fn()); } return tree; };
  return { props, jobs, help, all, render, async ready() { all(render(), 'Image')[0].props.onLoad(); await new Promise(resolve => setImmediate(resolve)); return render(); } };
}
test('the group walks while the globe turns, stands when it stops, and Buddy stays tappable', async () => {
  const h = harness(); assert.equal(h.render().props.style[1].opacity, 0); let tree = await h.ready(); assert.equal(tree.props.style[1].opacity, 1);
  const cell = guide.partySheet.cellHeight * guide.partyScale, image = () => h.all(tree, 'Image')[0].props.style;
  assert.equal(Math.round(-image().top / cell), 7); assert.equal(h.jobs.size, 1); [...h.jobs.values()][0].fn(); tree = h.render(); assert.ok(image().left < 0);
  h.all(tree, 'Pressable')[0].props.onPress({ nativeEvent: { pageX: 4, pageY: 6 } }); assert.deepEqual(h.help, [{ x: 4, y: 6 }]);
  h.props.turning = false; tree = h.render(); assert.equal(Math.round(-image().top / cell), 3);
});
test('reduced motion keeps one still picture without timers; Buddy off shows nothing; broken artwork gives way', async () => {
  const still = harness({ reduce: true }); still.props.turning = false; const tree = await still.ready(); assert.equal(still.jobs.size, 0); assert.equal(tree.props.style[1].opacity, 1);
  assert.equal(harness({ enabled: false }).render(), null);
  const broken = harness(); broken.all(await broken.ready(), 'Image')[0].props.onError(); assert.equal(broken.render(), null); assert.equal(broken.jobs.size, 0);
});
