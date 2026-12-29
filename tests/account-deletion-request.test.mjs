import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const transpile = file => ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
function load(file, modules) {
  const exports = {};
  new Function('require', 'exports', transpile(file))(name => { assert.ok(name in modules, name); return modules[name]; }, exports);
  return exports;
}
const model = { isJourneyId: id => /^[0-9a-f-]{36}$/.test(id) };
const sharing = load('src/lib/social/sharing.ts', { '../discovery/model': model });

test('accountDeletionUrl: only a plain public https origin gives the /delete-account page', () => {
  assert.equal(sharing.accountDeletionUrl('https://www.example.test'), 'https://www.example.test/delete-account');
  assert.equal(sharing.accountDeletionUrl(' https://www.example.test/ '), 'https://www.example.test/delete-account');
  for (const bad of [undefined, '', 'http://www.example.test', 'https://localhost', 'https://10.0.0.2', 'https://www.example.test:8443',
    'https://user:pw@www.example.test', 'https://www.example.test/app', 'https://www.example.test/?x=1', 'not a url']) {
    assert.equal(sharing.accountDeletionUrl(bad), null, String(bad));
    assert.equal(sharing.emailConfirmedUrl(bad), null, String(bad));
  }
});

test('publicJourneyUrl keeps its behaviour after the shared origin check', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  assert.equal(sharing.publicJourneyUrl(id, 'https://www.example.test'), 'https://www.example.test/journey/' + id);
  assert.equal(sharing.publicJourneyUrl('nope', 'https://www.example.test'), null);
  assert.equal(sharing.publicJourneyUrl(id, 'http://www.example.test'), null);
});

// Tiny hook harness: state survives re-renders so the confirm step can be driven.
function harness(props) {
  const slots = []; let cursor = 0;
  const jsx = (type, p) => ({ type, props: p });
  const react = { useState: initial => { const i = cursor++; if (!(i in slots)) slots[i] = initial; return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }]; } };
  const { DeleteAccountRequest } = load('src/components/profile/delete-account-request.tsx', {
    react, 'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { Linking: { openURL: async () => { throw Error('Linking must not be used in tests'); } }, Text: 'Text', View: 'View' },
    '@/components/discovery/ui': { Action: 'Action', ui: { body: {} } },
    '@/lib/social/sharing': sharing,
  });
  const render = () => { cursor = 0; return DeleteAccountRequest(props); };
  const flat = tree => !tree || typeof tree !== 'object' ? [] : [tree, ...[tree.props?.children].flat(Infinity).flatMap(flat)];
  const actions = () => flat(render()).filter(n => n.type === 'Action');
  const texts = () => flat(render()).filter(n => n.type === 'Text').map(n => [n.props.children].flat().join(''));
  const press = label => { const action = actions().find(a => a.props.label === label); assert.ok(action, label); return action.props.onPress(); };
  return { actions, texts, press };
}

test('Delete account asks first, then opens the request page; Keep my account backs out', async () => {
  const opened = [];
  const ui = harness({ origin: 'https://www.example.test', openUrl: async url => { opened.push(url); } });
  assert.deepEqual(ui.actions().map(a => a.props.label), ['Delete account']);
  assert.equal(ui.actions()[0].props.destructive, true);
  ui.press('Delete account');
  assert.deepEqual(ui.actions().map(a => a.props.label), ['Continue to deletion request', 'Keep my account']);
  assert.ok(ui.texts().some(t => t.includes('can’t be undone')));
  assert.equal(opened.length, 0, 'nothing opens before confirming');
  ui.press('Keep my account');
  assert.deepEqual(ui.actions().map(a => a.props.label), ['Delete account']);
  ui.press('Delete account');
  await ui.press('Continue to deletion request');
  assert.deepEqual(opened, ['https://www.example.test/delete-account']);
  assert.deepEqual(ui.actions().map(a => a.props.label), ['Delete account']);
});

test('Delete account explains what to do when the page is unavailable or the browser fails', async () => {
  const missing = harness({ origin: undefined, openUrl: async () => { throw Error('should not open'); } });
  missing.press('Delete account');
  await missing.press('Continue to deletion request');
  assert.ok(missing.texts().some(t => t.includes('isn’t available in this build')));

  const failing = harness({ origin: 'https://www.example.test', openUrl: async () => { throw Error('no browser'); } });
  failing.press('Delete account');
  await failing.press('Continue to deletion request');
  assert.ok(failing.texts().some(t => t.includes('https://www.example.test/delete-account')));
  assert.ok(failing.actions().some(a => a.props.label === 'Continue to deletion request'), 'stays on the confirm step to retry');
});

test('Account settings show the deletion entry for signed-in users only', () => {
  const source = readFileSync('src/app/account.tsx', 'utf8');
  const signedIn = source.slice(source.indexOf('{auth.session ? <View style={{ gap: 12 }}>'), source.indexOf(': <Action label="Sign in or register"'));
  assert.ok(signedIn.includes('<DeleteAccountRequest />'));
});
