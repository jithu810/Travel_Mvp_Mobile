import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

function load(file, modules = {}) {
  const exports = {};
  new Function('require', 'exports', ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText)(name => { assert.ok(name in modules, name); return modules[name]; }, exports);
  return exports;
}

test('login name: the typed name first, then Google; blanks and other types are skipped, 80 characters at most', () => {
  const { loginName } = load('src/lib/profile/login-name.ts');
  assert.equal(loginName({ display_name: ' Typed ', full_name: 'Google' }), 'Typed');
  assert.equal(loginName({ display_name: ' ', full_name: 'Google Name', name: 'Other' }), 'Google Name');
  assert.equal(loginName({ full_name: 42, name: 'Other' }), 'Other');
  for (const none of [undefined, null, {}]) assert.equal(loginName(none), '');
  assert.equal([...loginName({ name: '🌍'.repeat(90) })].length, 40, 'an emoji is never cut in half');
});

test('draft covers: one request per set of covers, small version first, and nothing while signed out', () => {
  const calls = []; let data = {};
  const { useDraftCovers } = load('src/hooks/use-draft-covers.ts', {
    react: { useMemo: fn => fn() }, '@/lib/discovery/model': { safePhoto: value => value.startsWith('https:') ? value : null },
    '@/lib/media/image-variants': { thumbnailStoragePath: path => path.includes('.full-v1.') ? path.replace('.full-v1.', '.thumb.') : null },
    './use-editor-photos': { useEditorPhotos: (key, owner) => { calls.push([key, owner]); return { data }; } },
  });
  const full = { coverPath: 'journey-media/b.full-v1.jpg' }, old = { coverPath: 'journey-media/a.jpg' };
  let cover = useDraftCovers([full, old, full, {}], 'me');
  assert.deepEqual(calls.at(-1), [JSON.stringify(['journey-media/a.jpg', 'journey-media/b.full-v1.jpg']), 'me']);
  assert.equal(cover(full), null, 'not ready yet'); assert.equal(cover({}), null);
  data = { 'journey-media/b.full-v1.jpg': 'full', 'journey-media/a.jpg': 'old' };
  cover = useDraftCovers([full, old], 'me'); assert.equal(cover(full), 'full', 'no stored thumbnail'); assert.equal(cover(old), 'old');
  data['journey-media/b.thumb.jpg'] = 'small'; assert.equal(cover(full), 'small');
  assert.equal(cover({ coverPath: 'https://test/c.jpg' }), 'https://test/c.jpg'); assert.equal(cover({ coverPath: 'file:///x' }), null);
  useDraftCovers([full], null); assert.deepEqual(calls.at(-1), ['[]', '']);
});

test('the shared header shows the app icon instead of the old initials', () => {
  const ui = readFileSync('src/components/discovery/ui.tsx', 'utf8');
  assert.ok(ui.includes("require('../../../assets/header-icon.png')")); assert.ok(!ui.includes('>JC<'));
  assert.ok(existsSync('assets/header-icon.png'));
});
