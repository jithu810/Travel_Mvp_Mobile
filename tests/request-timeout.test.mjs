import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const transpile = file => ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;

function load() {
  const exports = {};
  new Function('exports', transpile('src/lib/supabase/request-timeout.ts'))(exports);
  return exports;
}

const base = 'https://example.supabase.co';

test('Storage object uploads get the long timeout; everything else keeps 15 s', () => {
  const { requestTimeoutMs, DEFAULT_TIMEOUT_MS, UPLOAD_TIMEOUT_MS } = load();
  assert.equal(DEFAULT_TIMEOUT_MS, 15000);
  assert.equal(UPLOAD_TIMEOUT_MS, 120000);
  const upload = base + '/storage/v1/object/journey-media/u/j/cover/x.full-v1.jpg';
  assert.equal(requestTimeoutMs(upload, { method: 'POST' }), UPLOAD_TIMEOUT_MS);
  assert.equal(requestTimeoutMs(upload, { method: 'put' }), UPLOAD_TIMEOUT_MS);
  assert.equal(requestTimeoutMs(new URL(upload), { method: 'POST' }), UPLOAD_TIMEOUT_MS);
  assert.equal(requestTimeoutMs({ url: upload, method: 'POST' }), UPLOAD_TIMEOUT_MS);
});

test('Reads, signing, deletes and database calls are not treated as uploads', () => {
  const { requestTimeoutMs, DEFAULT_TIMEOUT_MS } = load();
  const cases = [
    [base + '/storage/v1/object/journey-media/u/j/cover/x.jpg', undefined],
    [base + '/storage/v1/object/journey-media/u/j/cover/x.jpg', { method: 'GET' }],
    [base + '/storage/v1/object/journey-media', { method: 'DELETE' }],
    [base + '/rest/v1/journeys?id=eq.1', { method: 'POST' }],
    [base + '/rest/v1/rpc/storage_v1_object', { method: 'POST' }],
    [base + '/auth/v1/token?grant_type=refresh_token', { method: 'POST' }],
    ['not a url', { method: 'POST' }],
    [undefined, { method: 'POST' }],
  ];
  for (const [input, init] of cases) assert.equal(requestTimeoutMs(input, init), DEFAULT_TIMEOUT_MS, String(input) + ' ' + init?.method);
});
