import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import ts from 'typescript';
// P59: Mapbox temporary search results are never stored; saved places come from a user-placed pin.
// The "no permanent param" request guard already lives in tests/create.test.mjs
// ("place transport requests temporary v6 search (no permanent flag) ...") and is not duplicated here.
const output = mkdtempSync(join(tmpdir(), 'journey-pin-'));
after(() => rmSync(output, { recursive: true, force: true }));
const program = ts.createProgram(['src/lib/create/pin.ts', 'src/lib/create/model.ts', 'src/lib/create/editor-model.ts', 'src/lib/create/memory.ts', 'src/lib/create/recovery.ts'], {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, types: ['node'], esModuleInterop: true,
  outDir: output, rootDir: resolve('src'), strict: true, skipLibCheck: true,
});
const diagnostics = ts.getPreEmitDiagnostics(program).concat(program.emit().diagnostics);
assert.equal(diagnostics.length, 0, ts.formatDiagnosticsWithColorAndContext(diagnostics, {
  getCanonicalFileName: file => file, getCurrentDirectory: () => process.cwd(), getNewLine: () => '\n',
}));
const require = createRequire(import.meta.url);
const model = require(join(output, 'lib/create/model.js'));
const { pinPlace } = require(join(output, 'lib/create/pin.js'));
const editorModel = require(join(output, 'lib/create/editor-model.js'));
const id = '11111111-1111-4111-8111-111111111111', uid = '22222222-2222-4222-8222-222222222222';
const stopA = '33333333-3333-4333-8333-333333333333', stopB = '44444444-4444-4444-8444-444444444444', stopC = '55555555-5555-4555-8555-555555555555';
const center = { latitude: 10.5, longitude: 20.25 };

test('pinPlace trims the name, keeps pin coordinates and never carries a Mapbox id', () => {
  const result = pinPlace('  My spot  ', center);
  assert.deepEqual(result, { name: 'My spot', label: 'My spot', latitude: 10.5, longitude: 20.25, mapboxId: null });
  assert.equal(pinPlace('x'.repeat(200), center).name.length, 200);
});
test('pinPlace rejects empty, whitespace and over-long names', () => {
  for (const name of ['', '   ', '\n\t', 'x'.repeat(201)]) assert.equal(pinPlace(name, center), null);
});
test('pinPlace rejects non-finite and out-of-range coordinates, accepts zero and edge values', () => {
  for (const bad of [{ latitude: NaN, longitude: 0 }, { latitude: 0, longitude: NaN }, { latitude: Infinity, longitude: 0 }, { latitude: 0, longitude: -Infinity },
    { latitude: 90.0001, longitude: 0 }, { latitude: -91, longitude: 0 }, { latitude: 0, longitude: 180.5 }, { latitude: 0, longitude: -181 }, null, undefined]) assert.equal(pinPlace('Spot', bad), null);
  for (const good of [{ latitude: 0, longitude: 0 }, { latitude: 90, longitude: 180 }, { latitude: -90, longitude: -180 }, { latitude: 90, longitude: -180 }]) {
    const result = pinPlace('Spot', good);
    assert.ok(result); assert.equal(result.latitude, good.latitude); assert.equal(result.longitude, good.longitude); assert.equal(result.mapboxId, null);
  }
});
const legacyStop = (stopId, patch = {}) => ({ id: stopId, name: 'Legacy', description: '', latitude: 1, longitude: 2, mapboxId: 'mapbox.legacy', day: '', rating: '', ...patch });
test('savePayload never sends a Mapbox id, even when form places carry legacy ids', () => {
  const form = { ...model.newForm(id), title: 'Trip', traveler: 'solo', days: '2',
    destination: { name: 'Town', label: 'Town', latitude: 0, longitude: 0, mapboxId: 'mapbox.dest' },
    stops: [legacyStop(stopA), legacyStop(stopB, { latitude: 3, longitude: 4, mapboxId: 'mapbox.other' }), legacyStop(stopC, { latitude: 5, longitude: 6, mapboxId: null })] };
  const payload = model.savePayload(form, 'draft');
  assert.equal(payload.stops.length, 3);
  for (const stop of payload.stops) assert.equal(stop.mapbox_place_id, null);
  assert.ok(!JSON.stringify(Object.keys(payload)).toLowerCase().includes('mapbox'), 'no destination mapbox field');
  assert.ok(!JSON.stringify(payload).includes('mapbox.'), 'no legacy id text anywhere in the payload');
});
test('legacy draft rows with a stored mapbox_place_id hydrate and save back as null', () => {
  const draftRow = { id, user_id: uid, title: 'Old', description: null, status: 'draft', is_demo: false, updated_at: '2026-10-14T10:00:00.123456Z',
    destination_slug: 'town', destination_name: 'Town', destination_latitude: 0, destination_longitude: 0, traveler_type: 'solo', duration_days: 2, cover_image_path: null };
  const rows = [{ id: stopA, journey_id: id, sequence: 1, name: 'Old stop', description: null, latitude: 1, longitude: 2, mapbox_place_id: 'mapbox.legacy', photo_path: null, rating: null, day_number: null }];
  const form = editorModel.hydrateDraft(draftRow, rows, id, uid);
  assert.equal(form.stops[0].mapboxId, null, 'legacy id is dropped on load, row still loads');
  const payload = model.savePayload(form, 'draft');
  assert.equal(payload.stops[0].mapbox_place_id, null);
  assert.equal(payload.stops[0].latitude, 1); assert.equal(payload.stops[0].longitude, 2);
});
test('addStop refuses only exact rounded coordinate repeats and stores a null Mapbox id', () => {
  const first = { name: 'One', label: 'One', latitude: 1, longitude: 2, mapboxId: 'mapbox.same' };
  const second = { name: 'Two', label: 'Two', latitude: 1.001, longitude: 2, mapboxId: 'mapbox.same' };
  let stops = model.addStop([], first, stopA);
  stops = model.addStop(stops, second, stopB);
  assert.equal(stops.length, 2, 'same id, different coordinates: both kept');
  assert.deepEqual(stops.map(stop => stop.mapboxId), [null, null]);
  assert.equal(model.addStop(stops, { ...first, name: 'Renamed', mapboxId: 'mapbox.new' }, stopC), stops, 'same coordinates rejected');
  assert.equal(model.addStop(stops, { ...first, latitude: NaN }, stopC), stops, 'invalid coordinates rejected');
  const pinned = model.addStop([], pinPlace('Pinned', { latitude: 0, longitude: 0 }), stopA);
  assert.equal(pinned.length, 1, '0,0 is a valid stop'); assert.equal(pinned[0].mapboxId, null);
});

test('pinPlace rounds to 6 decimals and keeps 0,0', () => {
  const r = pinPlace('Spot', { latitude: 10.123456789, longitude: -20.987654321 });
  assert.equal(r.latitude, 10.123457); assert.equal(r.longitude, -20.987654);
  const z = pinPlace('Zero', { latitude: 0, longitude: 0 }); assert.ok(z); assert.equal(z.latitude, 0);
});
test('samePlace uses a 25 m threshold; addStop only refuses exact rounded repeats', () => {
  const at = (lat, lon, name = 'P') => ({ name, label: name, latitude: lat, longitude: lon, mapboxId: null });
  const base = model.addStop([], at(10, 20), stopA);
  assert.equal(model.addStop(base, at(10.0000001, 20), stopB), base, 'equal after 6-dp rounding');
  assert.equal(model.addStop(base, at(10.0001, 20), stopB).length, 2, 'near (11 m) is allowed: warning only lives in memory.ts');
  assert.equal(model.samePlace({ latitude: 10, longitude: 20 }, { latitude: 10.0001, longitude: 20 }), true);
  assert.equal(model.samePlace({ latitude: 10, longitude: 20 }, { latitude: 10.0003, longitude: 20 }), false);
  assert.equal(model.samePlace({ latitude: 10, longitude: 20 }, { latitude: 10.000224, longitude: 20 }), true);
  assert.equal(model.samePlace({ latitude: 10, longitude: 20 }, { latitude: 10.00023, longitude: 20 }), false);
});
test('memory snapshot warns (throws NearMemoryError) within 25 m, saves when acknowledged, and not-near saves directly', () => {
  const memories = require(join(output, 'lib/create/memory.js'));
  const form = { ...model.newForm(id), title: 'T', traveler: 'solo', days: '1', destination: { name: 'D', label: 'D', latitude: 0, longitude: 0, mapboxId: null },
    stops: model.addStop([], pinPlace('A', { latitude: 10, longitude: 20 }), stopA) };
  const edit = (lat) => ({ isNew: true, baseline: memories.emptyMemory(stopB), value: { ...memories.emptyMemory(stopB), name: 'B', latitude: lat, longitude: 20 } });
  assert.throws(() => memories.memorySnapshot(form, edit(10.0001)), err => err instanceof memories.NearMemoryError && err.message === memories.NEAR_MEMORY_MESSAGE);
  assert.throws(() => memories.memorySnapshot(form, edit(10)), /very close/, 'exact same coordinates warn too, no hard block');
  assert.equal(memories.memorySnapshot(form, edit(10.0001), true).stops.length, 2, 'acknowledged: allowed');
  assert.equal(memories.memorySnapshot(form, edit(10.001)).stops.length, 2);
});
test('recovery read nulls any stored Mapbox id', () => {
  const recovery = require(join(output, 'lib/create/recovery.js'));
  const form = { ...model.newForm(id), title: 'T', traveler: 'solo', days: '1', destination: { name: 'D', label: 'D', latitude: 1, longitude: 2, mapboxId: 'mapbox.dest' },
    stops: [{ id: stopA, name: 'A', description: '', latitude: 3, longitude: 4, mapboxId: 'mapbox.stop', day: '', rating: '' }] };
  const snap = recovery.buildSnapshot(uid, form, null, false, Date.now());
  const read = recovery.parseSnapshot(JSON.stringify(snap), uid, id);
  assert.ok(read, 'snapshot still loads'); assert.equal(read.form.stops[0].mapboxId, null); assert.equal(read.form.destination.mapboxId, null);
});
test('destination slug comes from the user text, not a geocoder name', () => {
  const dest = pinPlace('my goa', { latitude: 15.3, longitude: 74.0 });
  const form = editorModel.selectDestination(model.newForm(id), dest, false);
  assert.equal(form.destinationSlug, 'my-goa'); assert.equal(form.destination.mapboxId, null); assert.equal(form.title, 'my goa journey');
});

// Native sheet render test with the Mapbox module mocked.
function nativeSheet({ token = 'pk.test' } = {}) {
  const slots = []; let cursor = 0; const effects = [];
  const hooks = {
    useState: init => { const i = cursor++; if (!(i in slots)) slots[i] = typeof init === 'function' ? init() : init; return [slots[i], v => { slots[i] = typeof v === 'function' ? v(slots[i]) : v; }]; },
    useRef: v => { const i = cursor++; return slots[i] ??= { current: v }; },
    useEffect: fn => { const i = cursor++; if (!(i in slots)) { slots[i] = true; effects.push(fn); } },
  };
  const rn = Object.fromEntries(['KeyboardAvoidingView', 'Modal', 'Pressable', 'Text', 'TextInput', 'View'].map(n => [n, n]));
  rn.StyleSheet = { create: v => v, absoluteFill: {} }; rn.Pressable = 'Pressable';
  rn.AccessibilityInfo = { isReduceMotionEnabled: async () => true, addEventListener: () => ({ remove() {} }) };
  const maps = { MapView: 'MapView', Camera: 'Camera', StyleURL: { Outdoors: 'o' }, setAccessToken() {} }; maps.default = maps;
  const jsx = (type, props) => ({ type, props });
  const code = ts.transpileModule(readFileSync('src/components/create/pin-drop-sheet.native.tsx', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText;
  const mod = { exports: {} };
  const old = process.env.EXPO_PUBLIC_MAPBOX_TOKEN;
  if (token) process.env.EXPO_PUBLIC_MAPBOX_TOKEN = token; else delete process.env.EXPO_PUBLIC_MAPBOX_TOKEN;
  try {
    new Function('require', 'exports', 'module', code)(name => ({ react: hooks, 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' }, 'react-native': rn, 'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
      '@/lib/create/pin': { pinPlace }, '@/lib/create/model': { round6: model.round6 }, '@rnmapbox/maps': maps })[name], mod.exports, mod);
  } finally { if (old === undefined) delete process.env.EXPO_PUBLIC_MAPBOX_TOKEN; else process.env.EXPO_PUBLIC_MAPBOX_TOKEN = old; }
  const confirmed = []; let cancelled = 0;
  const props = { initial: { latitude: 10, longitude: 20 }, initialName: 'my place', onConfirm: p => confirmed.push(p), onCancel: () => { cancelled++; } };
  const render = () => { cursor = 0; effects.length = 0; const tree = mod.exports.PinDropSheet(props); effects.forEach(fn => fn()); return tree; };
  const find = (node, pred, out = []) => { if (!node || typeof node !== 'object') return out; if (pred(node)) out.push(node); [node.props?.children].flat(Infinity).forEach(c => find(c, pred, out)); return out; };
  return { render, find, confirmed, setInitial: v => { props.initial = v; }, get cancelled() { return cancelled; } };
}
const useBtn = (h, tree) => h.find(tree, n => n.props?.accessibilityLabel === 'Use this spot')[0];
test('native pin sheet: confirm disabled until the user drags the map to a new centre', () => {
  const h = nativeSheet(); let tree = h.render();
  assert.equal(useBtn(h, tree).props.disabled, true);
  const map = h.find(tree, n => n.type === 'MapView')[0];
  map.props.onCameraChanged({ properties: { center: [20, 10] }, gestures: { isGestureActive: true } });
  tree = h.render(); assert.equal(useBtn(h, tree).props.disabled, true, 'gesture without moving is not enough');
  map.props.onCameraChanged({ properties: { center: [21.5, 11.25] }, gestures: { isGestureActive: false } });
  tree = h.render(); assert.equal(useBtn(h, tree).props.disabled, false, 'gesture seen earlier and centre moved');
  useBtn(h, tree).props.onPress();
  assert.deepEqual(h.confirmed, [{ name: 'my place', label: 'my place', latitude: 11.25, longitude: 21.5, mapboxId: null }], 'lng/lat order: centre is [lng, lat]');
  useBtn(h, tree).props.onPress(); assert.equal(h.confirmed.length, 1, 'double confirm calls onConfirm once');
});
test('native pin sheet: a programmatic move without a gesture never enables confirm; bad centres are ignored', () => {
  const h = nativeSheet(); let tree = h.render();
  const map = h.find(tree, n => n.type === 'MapView')[0];
  map.props.onCameraChanged({ properties: { center: [30, 30] }, gestures: { isGestureActive: false } });
  map.props.onMapIdle({ properties: { center: [NaN, 1] } }); map.props.onMapIdle(undefined); map.props.onMapIdle({ properties: { center: [1] } });
  tree = h.render(); assert.equal(useBtn(h, tree).props.disabled, true);
  useBtn(h, tree).props.onPress(); assert.equal(h.confirmed.length, 0);
});
test('native pin sheet: disabled with no map when the token is missing; web fallback never confirms', () => {
  const h = nativeSheet({ token: '' }); const tree = h.render();
  assert.equal(h.find(tree, n => n.type === 'MapView').length, 0);
  assert.equal(useBtn(h, tree).props.disabled, true); useBtn(h, tree).props.onPress(); assert.equal(h.confirmed.length, 0);
  const code = ts.transpileModule(readFileSync('src/components/create/pin-drop-sheet.tsx', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText;
  const mod = { exports: {} }; const jsx = (type, props) => ({ type, props });
  const rn = Object.fromEntries(['Modal', 'Pressable', 'Text', 'View'].map(n => [n, n])); rn.StyleSheet = { create: v => v };
  new Function('require', 'exports', 'module', code)(name => ({ 'react/jsx-runtime': { jsx, jsxs: jsx }, 'react-native': rn, 'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' } })[name], mod.exports, mod);
  let confirms = 0, cancels = 0;
  const web = mod.exports.PinDropSheet({ initial: { latitude: 1, longitude: 2 }, initialName: 'x', onConfirm: () => confirms++, onCancel: () => cancels++ });
  const btns = h.find(web, n => n.type === 'Pressable'); const use = btns.find(n => n.props.accessibilityLabel === 'Use this spot');
  assert.equal(use.props.disabled, true); assert.equal(use.props.onPress, undefined);
  btns.find(n => n.props.accessibilityLabel === 'Cancel').props.onPress(); assert.equal(cancels, 1); assert.equal(confirms, 0);
});

const nudgeBtn = (h, tree, label) => h.find(tree, n => n.props?.accessibilityLabel === label)[0];
test('native pin sheet: arrow buttons pan about 50 m in the right direction and enable confirm', () => {
  const h = nativeSheet(); let tree = h.render();
  const calls = []; h.find(tree, n => n.type === 'Camera')[0].props.ref.current = { setCamera: c => calls.push(c.centerCoordinate) };
  assert.equal(useBtn(h, tree).props.disabled, true);
  nudgeBtn(h, tree, 'Move pin north').props.onPress();
  assert.ok(calls[0][1] > 10 && calls[0][1] - 10 < 0.0006 && calls[0][0] === 20, 'north: latitude up, lng unchanged');
  nudgeBtn(h, tree, 'Move pin east').props.onPress();
  const east = calls[1]; assert.ok(east[0] > 20, 'east: longitude up'); assert.ok(east[0] - 20 > 50 / (111320 * Math.cos(10 * Math.PI / 180)) * 0.99, 'lng scaled by cos(lat)');
  nudgeBtn(h, tree, 'Move pin south').props.onPress(); nudgeBtn(h, tree, 'Move pin west').props.onPress();
  assert.ok(calls[2][1] < calls[1][1] && calls[3][0] < calls[2][0], 'south lowers lat, west lowers lng');
  nudgeBtn(h, tree, 'Move pin north').props.onPress();
  tree = h.render(); assert.equal(useBtn(h, tree).props.disabled, false);
  useBtn(h, tree).props.onPress(); assert.equal(h.confirmed.length, 1);
  assert.ok(Math.abs(h.confirmed[0].latitude - calls[4][1]) < 1e-6 && Math.abs(h.confirmed[0].longitude - calls[4][0]) < 1e-6);
});
test('native pin sheet: touch-move on the map wrapper counts as the gesture when the SDK flag is missing', () => {
  const h = nativeSheet(); let tree = h.render();
  const map = h.find(tree, n => n.type === 'MapView')[0];
  map.props.onCameraChanged({ properties: { center: [20.01, 10.01] } });
  tree = h.render(); assert.equal(useBtn(h, tree).props.disabled, true, 'no gesture flag and no touch: not enough');
  h.find(tree, n => typeof n.props?.onTouchMove === 'function')[0].props.onTouchMove();
  map.props.onMapIdle({ properties: { center: [20.01, 10.01] } });
  tree = h.render(); assert.equal(useBtn(h, tree).props.disabled, false);
});
test('native pin sheet: a centre equal to the start after 6-dp rounding keeps confirm disabled', () => {
  const h = nativeSheet(); let tree = h.render();
  const map = h.find(tree, n => n.type === 'MapView')[0];
  map.props.onCameraChanged({ properties: { center: [20.0000004, 10.0000004] }, gestures: { isGestureActive: true } });
  tree = h.render(); assert.equal(useBtn(h, tree).props.disabled, true);
});

test('native pin sheet: moving away and back to the exact start disables confirm again (not latched)', () => {
  const h = nativeSheet(); let tree = h.render();
  const calls = []; h.find(tree, n => n.type === 'Camera')[0].props.ref.current = { setCamera: c => calls.push(c.centerCoordinate) };
  nudgeBtn(h, tree, 'Move pin north').props.onPress(); tree = h.render(); assert.equal(useBtn(h, tree).props.disabled, false);
  nudgeBtn(h, tree, 'Move pin south').props.onPress(); tree = h.render(); assert.equal(useBtn(h, tree).props.disabled, true, 'north then south');
  useBtn(h, tree).props.onPress(); assert.equal(h.confirmed.length, 0);
  const map = h.find(tree, n => n.type === 'MapView')[0];
  map.props.onCameraChanged({ properties: { center: [25, 15] }, gestures: { isGestureActive: true } }); tree = h.render(); assert.equal(useBtn(h, tree).props.disabled, false);
  map.props.onCameraChanged({ properties: { center: [20, 10] }, gestures: { isGestureActive: false } }); tree = h.render(); assert.equal(useBtn(h, tree).props.disabled, true, 'dragged back to start');
  map.props.onCameraChanged({ properties: { center: [25, 15] }, gestures: { isGestureActive: false } });
  map.props.onCameraChanged({ properties: { center: [20, 10] } }); useBtn(h, tree).props.onPress(); assert.equal(h.confirmed.length, 0, 'confirm re-checks even from a stale enabled button');
});
test('native pin sheet: east nudge wraps across the antimeridian and north stops at the Web Mercator limit', () => {
  const h = nativeSheet(); h.setInitial({ latitude: 0, longitude: 179.99995 }); let tree = h.render();
  const calls = []; h.find(tree, n => n.type === 'Camera')[0].props.ref.current = { setCamera: c => calls.push(c.centerCoordinate) };
  nudgeBtn(h, tree, 'Move pin east').props.onPress(); assert.ok(calls[0][0] < 0 && calls[0][0] > -180, 'wrapped to negative longitude');
  const g = nativeSheet(); g.setInitial({ latitude: 85.04999, longitude: 0 }); tree = g.render();
  const c2 = []; g.find(tree, n => n.type === 'Camera')[0].props.ref.current = { setCamera: c => c2.push(c.centerCoordinate) };
  for (let i = 0; i < 5; i++) nudgeBtn(g, tree, 'Move pin north').props.onPress();
  assert.ok(c2.every(c => c[1] <= 85.05)); assert.equal(c2.at(-1)[1], 85.05);
});
