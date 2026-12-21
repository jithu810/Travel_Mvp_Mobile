import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';

// P44: Home "?" became the notification bell; Guide me moved to Account settings.
const account = readFileSync('src/app/account.tsx', 'utf8');

test('Account settings offer Guide me to everyone, opening the Home starting-point chooser', () => {
  const settings = account.slice(account.indexOf('Account settings</Text>'), account.indexOf('{auth.session ? <View style={{ gap: 12 }}>'));
  assert.ok(settings.includes('label="Guide me"'), 'Guide me sits in the Buddy part of settings, before the signed-in block');
  assert.ok(settings.includes("router.navigate({ pathname: '/discover', params: { guide: '1' } })"));
  assert.ok(settings.includes('setSettings(false)'), 'settings close before Home opens');
});

test('Account turns the bell deep link (collection=inbox) into a one-time openInbox request', () => {
  assert.ok(account.includes("params.collection === 'inbox'"));
  assert.ok(account.includes('openInbox={inboxRequest}'));
  // The existing one-time collection consumption still clears the param.
  assert.ok(account.includes('router.setParams({ collection: undefined })'));
});

test('the Home unread hook is read-only: it only reads the connection summary', () => {
  const hook = readFileSync('src/hooks/use-inbox-unread.ts', 'utf8');
  assert.ok(hook.includes('.read(controller.signal)'));
  assert.ok(!/\.write\(|\.list\(|mutate_|\.rpc\(/.test(hook), 'no writes, lists or direct RPCs');
});
