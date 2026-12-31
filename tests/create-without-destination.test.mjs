import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import ts from 'typescript';
import { appMobileTheme, lightPilotTheme } from './helpers/dark-pilot-harness.mjs';
// Creating a journey without choosing a destination first: titles, fill from stops, payload and the publish review.
const output = mkdtempSync(join(tmpdir(), 'journey-nodest-'));
after(() => rmSync(output, { recursive: true, force: true }));
const program = ts.createProgram(['src/lib/create/model.ts', 'src/lib/create/editor-model.ts', 'src/lib/create/recovery.ts'], {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, types: ['node'], esModuleInterop: true,
  outDir: output, rootDir: resolve('src'), strict: true, skipLibCheck: true,
});
const diagnostics = ts.getPreEmitDiagnostics(program).concat(program.emit().diagnostics);
assert.equal(diagnostics.length, 0, ts.formatDiagnosticsWithColorAndContext(diagnostics, {
  getCanonicalFileName: file => file, getCurrentDirectory: () => process.cwd(), getNewLine: () => '\n',
}));
const require = createRequire(import.meta.url);
const model = require(join(output, 'lib/create/model.js'));
const editor = require(join(output, 'lib/create/editor-model.js'));
const recovery = require(join(output, 'lib/create/recovery.js'));
const id = '11111111-1111-4111-8111-111111111111', uid = '22222222-2222-4222-8222-222222222222';
const stopA = '33333333-3333-4333-8333-333333333333', stopB = '44444444-4444-4444-8444-444444444444';
const stop = (stopId, name, latitude = null, longitude = null) => ({ id: stopId, name, description: '', latitude, longitude, mapboxId: null, day: '', rating: '' });
const draft = (patch = {}) => ({ ...model.newForm(id), title: 'Journey 1', traveler: 'solo', ...patch });
const nulls = payload => [payload.destination_slug, payload.destination_name, payload.destination_latitude, payload.destination_longitude];

test('automatic titles take the lowest free number; unknown drafts give New journey', () => {
  assert.equal(editor.nextAutomaticTitle([]), 'Journey 1');
  assert.equal(editor.nextAutomaticTitle(['Journey 2', 'Journey 1', 'Journey 4']), 'Journey 3');
  assert.equal(editor.nextAutomaticTitle(['journey 1', 'Journey 1 ', 'Journey 01', 'My Journey 1']), 'Journey 1', 'only exact titles are taken');
  assert.equal(editor.nextAutomaticTitle(null), 'New journey');
});
test('only generated titles count as automatic', () => {
  const destination = { name: 'Cliff', label: 'Cliff', latitude: 1, longitude: 2, mapboxId: null };
  for (const title of ['Journey 1', 'Journey 25', 'New journey']) assert.equal(editor.isAutomaticTitle(draft({ title })), true, title);
  assert.equal(editor.isAutomaticTitle(draft({ title: 'Cliff journey', destination })), true);
  for (const title of ['', 'Journey 0', 'Journey 01', 'Journey one', 'Journey 1 again', 'Cliff journey']) assert.equal(editor.isAutomaticTitle(draft({ title })), false, title);
});
test('a missing destination comes from the first located, named stop, not the first stop', () => {
  const form = draft({ stops: [stop(stopA, 'No location'), stop(stopB, '  North Cliff  ', 8.7, 76.7)] });
  const filled = editor.fillDestination(form);
  assert.deepEqual(filled.destination, { name: 'North Cliff', label: 'North Cliff', latitude: 8.7, longitude: 76.7, mapboxId: null });
  assert.equal(filled.destinationSlug, 'north-cliff'); assert.equal(filled.title, 'North Cliff journey');
  assert.equal(form.destination, null, 'the input is not changed');
  assert.equal(editor.fillDestination({ ...form, title: 'My words' }).title, 'My words');
  assert.equal(editor.fillDestination(filled), filled);
});
test('filling never replaces an existing destination', () => {
  const filled = editor.fillDestination(draft({ stops: [stop(stopA, 'First', 1, 2), stop(stopB, 'Second', 3, 4)] }));
  for (const stops of [model.moveStop(filled.stops, 1, -1), [{ ...filled.stops[0], name: 'Renamed' }], []]) {
    const changed = { ...filled, stops };
    assert.equal(editor.fillDestination(changed), changed);
  }
});
test('removing or moving the stop behind the destination releases its point; other edits keep it', () => {
  const before = editor.fillDestination(draft({ stops: [stop(stopA, 'Home', 1, 2), stop(stopB, 'Beach', 3, 4)] })), [home, beach] = before.stops;
  const release = (stops, patch = {}) => editor.releaseDestination({ ...before, ...patch }, { ...before, ...patch, stops });
  const point = form => [form.destination.name, form.destinationSlug, form.destination.latitude, form.destination.longitude, form.title];
  assert.deepEqual(point(release([beach])), ['Beach', 'beach', 3, 4, 'Beach journey']);
  assert.deepEqual(point(release([{ ...home, latitude: 5 }, beach])), ['Home', 'home', 5, 2, 'Home journey']);
  assert.deepEqual(point(release([{ ...home, latitude: null, longitude: null }, beach])), ['Beach', 'beach', 3, 4, 'Beach journey']);
  assert.equal(release([beach], { title: 'My words' }).title, 'My words');
  for (const stops of [[beach, home], [{ ...home, name: 'Renamed' }, beach], [home], [beach, { ...home, id: id }]]) assert.deepEqual(point(release(stops)), ['Home', 'home', 1, 2, 'Home journey']);
  const none = release([]); assert.deepEqual(nulls(model.savePayload(none, 'draft')), [null, null, null, null]); assert.equal(none.title, 'New journey');
});
test('a place name the user typed is kept, but never with the released point', () => {
  const stops = [stop(stopA, 'Home', 1, 2), stop(stopB, 'Beach', 3, 4)];
  const before = draft({ title: 'My words', stops, destination: { name: 'Kerala', label: 'Kerala', latitude: 1, longitude: 2, mapboxId: null }, destinationSlug: 'kerala' });
  assert.deepEqual(nulls(model.savePayload(editor.releaseDestination(before, { ...before, stops: [stops[1]] }), 'draft')), ['kerala', 'Kerala', 3, 4]);
  assert.deepEqual(nulls(model.savePayload(editor.releaseDestination(before, { ...before, stops: [] }), 'draft')), [null, null, null, null]);
  const chosen = { ...before, destination: { ...before.destination, latitude: 9, longitude: 9 } }, after = { ...chosen, stops: [] };
  assert.equal(editor.releaseDestination(chosen, after), after, 'a destination that never came from a stop stays');
});
test('without a located, named stop the draft payload carries four nulls and no stale slug', () => {
  for (const stops of [[], [stop(stopA, 'Unlocated')], [stop(stopA, '   ', 1, 2)], [stop(stopA, 'Half', 1, null)]]) {
    const form = draft({ stops, destinationSlug: 'left-over' });
    assert.equal(editor.fillDestination(form), form);
    assert.deepEqual(nulls(model.savePayload(form, 'draft')), [null, null, null, null]);
  }
});
test('publishing needs a destination and reports an unlocated stop first', () => {
  assert.equal(model.validateForm(draft(), 'draft'), null);
  assert.match(model.validateForm(draft(), 'published'), /at least one stop/);
  assert.match(model.validateForm(draft({ stops: [stop(stopA, 'Unlocated')] }), 'published'), /valid coordinates/);
  const located = draft({ stops: [stop(stopA, 'Cliff', 1, 2)] });
  assert.equal(model.validateForm(located, 'published'), 'Search and select a destination.');
  assert.equal(model.validateForm(editor.fillDestination(located), 'published'), null);
});
test('a saved draft with no destination hydrates and saves back with four nulls', () => {
  const row = { id, user_id: uid, title: 'Journey 1', description: null, status: 'draft', is_demo: false, updated_at: '2026-10-14T10:00:00.123456Z',
    destination_slug: null, destination_name: null, destination_latitude: null, destination_longitude: null, traveler_type: 'solo', duration_days: 2, cover_image_path: null };
  const form = editor.hydrateDraft(row, [], id, uid);
  assert.equal(form.destination, null); assert.equal(model.validateForm(form, 'draft'), null);
  const payload = model.savePayload(form, 'draft');
  assert.deepEqual(nulls(payload), [null, null, null, null]); assert.equal(payload.updated_at, row.updated_at);
});
test('a device recovery copy keeps a null destination', () => {
  const read = recovery.parseSnapshot(JSON.stringify(recovery.buildSnapshot(uid, draft(), null, false, Date.now())), uid, id);
  assert.ok(read); assert.equal(read.form.destination, null); assert.equal(read.form.title, 'Journey 1');
});

function sheet(initial = { title: 'Cliff journey', place: 'Cliff' }) {
  const slots = []; let cursor = 0;
  const hooks = { useState: value => { const i = cursor++; if (!(i in slots)) slots[i] = value; return [slots[i], next => { slots[i] = next; }]; } };
  const jsx = (type, props) => ({ type, props });
  const native = Object.fromEntries(['KeyboardAvoidingView', 'Modal', 'Pressable', 'ScrollView', 'Text', 'TextInput', 'View'].map(name => [name, name]));
  native.StyleSheet = { create: value => value };
  const modules = { react: hooks, 'react/jsx-runtime': { jsx, jsxs: jsx }, 'react-native': native, 'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
    '../discovery/ui': { Action: 'Action' }, '@/theme/mobile-theme': appMobileTheme, '@/theme/dark-pilot': lightPilotTheme };
  const code = ts.transpileModule(readFileSync('src/components/create/publish-review-sheet.tsx', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  new Function('require', 'exports', code)(name => { assert.ok(name in modules, name); return modules[name]; }, exports);
  const published = []; let closed = 0;
  const all = (node, type) => !node || typeof node !== 'object' ? [] : [...(node.type === type ? [node] : []), ...[node.props?.children].flat(Infinity).flatMap(child => all(child, type))];
  const render = () => { cursor = 0; return exports.PublishReviewSheet({ ...initial, reduceMotion: true, onPublish: (...values) => published.push(values), onClose: () => closed++ }); };
  return { render, all, published, closed: () => closed };
}
test('publish review is prefilled, disables Publish when either field is blank and closes by button or Android back', () => {
  const h = sheet(); let tree = h.render();
  const inputs = () => h.all(tree, 'TextInput'), publish = () => h.all(tree, 'Action')[0];
  assert.deepEqual(inputs().map(input => input.props.value), ['Cliff journey', 'Cliff']);
  assert.ok(inputs().every(input => input.props.maxLength === 200 && input.props.style.minHeight >= 48));
  assert.ok(h.all(tree, 'Text').some(node => node.props.children === 'Everyone will see this title and place.'));
  assert.equal(h.all(tree, 'Modal')[0].props.animationType, 'none');
  assert.equal(h.all(tree, 'View').some(node => node.props.accessibilityViewIsModal), true);
  for (const [index, other] of [[0, 'Cliff'], [1, 'Cliff journey']]) {
    inputs()[index].props.onChangeText('  '); tree = h.render(); assert.equal(publish().props.disabled, true);
    inputs()[index].props.onChangeText(index ? 'Cliff' : 'Cliff journey'); tree = h.render(); assert.equal(publish().props.disabled, false, other);
  }
  inputs()[1].props.onChangeText('North Cliff'); tree = h.render(); publish().props.onPress();
  assert.deepEqual(h.published, [['Cliff journey', 'North Cliff']]);
  h.all(tree, 'Modal')[0].props.onRequestClose();
  h.all(tree, 'Pressable').find(node => node.props.accessibilityLabel === 'Keep editing').props.onPress();
  assert.equal(h.closed(), 2); assert.equal(h.published.length, 1);
});
