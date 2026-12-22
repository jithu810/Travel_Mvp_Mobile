import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';
function load(path) {
  const module = { exports: {} };
  new Function('require', 'module', 'exports', ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(name => {
    throw new Error('unexpected import ' + name);
  }, module, module.exports);
  return module.exports;
}
const { googleMapsDirectionsUrl, startHandoff, handoffAppState, handoffPrompt, HANDOFF_POLICY } = load('src/lib/journey/maps-handoff.ts');
const stop = { id: 'stop-1', name: 'Fort', latitude: 9.9312, longitude: 76.2673 };
const trip = (patch = {}) => ({ journeyId: 'j1', status: 'active', destinationId: 'stop-1', ...patch });
const returned = (backAt = 1000) => handoffAppState(handoffAppState(startHandoff('j1', stop, 1000), 'background', 1500), 'active', backAt);

test('directions URL uses only the stop coordinates, no key, no travel mode', () => {
  assert.equal(googleMapsDirectionsUrl(stop), 'https://www.google.com/maps/dir/?api=1&destination=9.931200%2C76.267300');
  assert.equal(googleMapsDirectionsUrl({ latitude: -33.5, longitude: -70.25 }), 'https://www.google.com/maps/dir/?api=1&destination=-33.500000%2C-70.250000');
});

test('directions URL is unavailable for missing or invalid coordinates', () => {
  for (const bad of [{ latitude: null, longitude: 76 }, { latitude: 9, longitude: null }, { latitude: 91, longitude: 0 }, { latitude: 0, longitude: 181 }, { latitude: NaN, longitude: 0 }, { latitude: '9', longitude: '76' }]) {
    assert.equal(googleMapsDirectionsUrl(bad), null, JSON.stringify(bad));
    assert.equal(startHandoff('j1', { id: 's', name: 'x', ...bad }, 1), null);
  }
  assert.equal(startHandoff('', stop, 1), null);
});

test('prompt appears only after leaving the app and coming back', () => {
  const started = startHandoff('j1', stop, 1000);
  assert.equal(handoffPrompt(started, trip()), null, 'not before leaving');
  assert.equal(handoffPrompt(handoffAppState(started, 'active', 1100), trip()), null, 'active without leaving');
  const away = handoffAppState(started, 'background', 2000);
  assert.equal(handoffPrompt(away, trip()), null, 'not while away');
  assert.deepEqual(handoffPrompt(handoffAppState(away, 'active', 3000), trip()), { stopId: 'stop-1', name: 'Fort' });
  assert.deepEqual(handoffPrompt(handoffAppState(handoffAppState(started, 'inactive', 2000), 'active', 3000), trip()), { stopId: 'stop-1', name: 'Fort' });
});

test('app state updates keep identity when nothing changes', () => {
  const away = handoffAppState(startHandoff('j1', stop, 1), 'background', 2);
  assert.equal(handoffAppState(away, 'background', 3), away);
  const back = handoffAppState(away, 'active', 4);
  assert.equal(back.returnedAt, 4);
  assert.equal(handoffAppState(back, 'active', 5), back, 'first return time is kept');
  assert.equal(handoffAppState(null, 'active', 1), null);
});

test('prompt is suppressed for another journey, another stop, a non-active trip or a stale handoff', () => {
  const back = returned(2000);
  assert.equal(handoffPrompt(back, trip({ journeyId: 'j2' })), null);
  assert.equal(handoffPrompt(back, trip({ destinationId: 'stop-2' })), null, 'stop already completed elsewhere');
  for (const status of ['ready', 'paused', 'finished', 'completed']) assert.equal(handoffPrompt(back, trip({ status })), null, status);
  assert.ok(handoffPrompt(returned(1000 + HANDOFF_POLICY.maxAgeMs), trip()), 'boundary still prompts');
  assert.equal(handoffPrompt(returned(1001 + HANDOFF_POLICY.maxAgeMs), trip()), null, 'stale');
  assert.equal(handoffPrompt(returned(999), trip()), null, 'clock went backwards');
});
