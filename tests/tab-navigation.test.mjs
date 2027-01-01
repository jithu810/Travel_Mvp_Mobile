import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
const output = ts.transpileModule(readFileSync('src/lib/tab-navigation.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const tabs = {}; Function('exports', output)(tabs);
const hrefs = ['/discover', '/search?view=search', '/create', '/notifications', '/account'];
// The native stack: navigate adds a page, dismissTo drops everything above an open page.
function tap(pages, href, unsaved = false) {
  const move = tabs.tabMove(href, pages, unsaved, 'n');
  const name = move.href === '/' ? 'index' : move.href.slice(1).split('?')[0];
  if (move.method === 'navigate') return [...pages, name];
  assert.ok(pages.includes(name), 'dismissTo never replaces a page that is not open');
  return pages.slice(0, pages.lastIndexOf(name) + 1);
}
test('switching tabs for a long time keeps one copy of each page, and Explore returns to the first Home', () => {
  let pages = ['index'];
  for (let i = 0; i < 200; i++) {
    pages = tap(pages, hrefs[(i * 7 + i % 3) % hrefs.length]);
    assert.equal(new Set(pages).size, pages.length, pages.join());
    assert.equal(pages[0], 'index'); assert.ok(!pages.includes('discover'));
  }
  assert.deepEqual(tap(['index', 'search', 'journey/[id]'], '/discover'), ['index']);
  assert.deepEqual(tap(['index', 'search', 'journey/[id]'], '/search?view=search'), ['index', 'search']);
  assert.deepEqual(tap(['index', 'journey/[id]'], '/account'), ['index', 'journey/[id]', 'account'], 'Back still returns to the journey');
});
test('an unsaved page is never removed by a tab tap', () => {
  for (const href of hrefs) assert.deepEqual(tabs.tabMove(href, ['index', 'search', 'create'], true, 'n'), { method: 'navigate', href });
  assert.equal(tabs.hasUnsavedPage(), false);
  const first = tabs.holdUnsavedPage(), second = tabs.holdUnsavedPage();
  first(); first(); assert.equal(tabs.hasUnsavedPage(), true, 'Another unsaved page still holds');
  second(); assert.equal(tabs.hasUnsavedPage(), false);
});
test('Create opens a fresh form when an old one is still open', () => {
  assert.deepEqual(tabs.tabMove('/create', ['index', 'create', 'journey/[id]'], false, '42'), { method: 'dismissTo', href: '/create?fresh=42' });
  assert.deepEqual(tabs.tabMove('/create', ['index'], false, '42'), { method: 'navigate', href: '/create' });
  assert.match(readFileSync('src/app/create.tsx', 'utf8'), /key=\{auth\.session\.user\.id \+ ':' \+ \(params\.fresh \?\? ''\)\}/);
});
test('open pages are read through the router wrapper; no Home in the stack opens one', () => {
  const routes = [{ name: 'index' }, { name: 'search' }];
  assert.deepEqual(tabs.openPages({ routes }), ['index', 'search']);
  assert.deepEqual(tabs.openPages({ routes: [{ name: '__root', state: { routes } }] }), ['index', 'search']);
  assert.deepEqual(tabs.openPages(undefined), []);
  assert.deepEqual(tabs.tabMove('/discover', ['journey/[id]'], false, 'n'), { method: 'navigate', href: '/discover' });
});
test('Create and Edit profile hold their page with the same condition that guards leaving', () => {
  for (const file of ['src/app/create.tsx', 'src/app/profile/edit.tsx']) assert.match(readFileSync(file, 'utf8'), /useUnsavedPage\(unsaved\);\s+usePreventRemove\(unsaved,/);
});
