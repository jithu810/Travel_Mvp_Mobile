import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import nodeCrypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { afterEach, test } from 'node:test';
import ts from 'typescript';

// The real supabase-js PKCE code; only the phone's native module is a stand-in.
const helpers = createRequire(import.meta.url)('@supabase/auth-js/dist/main/lib/helpers.js');
const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
const { random } = Math, { warn } = console;
afterEach(() => { Object.defineProperty(globalThis, 'crypto', original); Math.random = random; console.warn = warn; });

function load(path, modules) {
  const output = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', output)(name => {
    assert.ok(name in modules, `Unexpected dependency ${name}`);
    return modules[name];
  }, module, module.exports);
  return module.exports;
}
function nativeModule() {
  const calls = [];
  return { calls,
    getRandomValues(values) { calls.push(['random', values.byteLength]); nodeCrypto.randomFillSync(values); },
    digest(algorithm, output, data) { assert.ok(output instanceof Uint8Array && data instanceof Uint8Array); calls.push(['digest', algorithm]); output.set(nodeCrypto.createHash('sha256').update(data).digest()); } };
}
function install(native) {
  load('src/lib/supabase/webcrypto.native.ts', { expo: { requireOptionalNativeModule: name => { assert.equal(name, 'ExpoCrypto'); return native; } } });
}
function phone() {
  Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true, writable: true });
  const seen = { random: 0, warnings: [] };
  Math.random = () => { seen.random++; return random(); };
  console.warn = (...args) => seen.warnings.push(args.join(' '));
  return seen;
}
async function flow() {
  const values = new Map();
  const storage = { getItem: async key => values.get(key) ?? null, setItem: async (key, value) => { values.set(key, value); }, removeItem: async key => { values.delete(key); } };
  const [challenge, method] = await helpers.getCodeChallengeAndMethod(storage, 'synthetic');
  return { challenge, method, stored: [...values.values()].join(' ') };
}

test('without the native module, startup is safe and supabase-js still falls back to plain', async () => {
  const seen = phone(); install(null);
  assert.equal(globalThis.crypto, undefined);
  assert.equal((await flow()).method, 'plain');
  assert.ok(seen.random > 0); assert.match(seen.warnings.join(), /WebCrypto API is not supported/);
});

test('on a phone, the PKCE secret is securely random and only its SHA-256 hash is sent', async () => {
  const seen = phone(), native = nativeModule(); install(native);
  const first = await flow(), second = await flow();
  for (const { challenge, method, stored } of [first, second]) {
    assert.equal(method, 's256');
    assert.match(challenge, /^[A-Za-z0-9_-]{43}$/);
    const verifier = /[0-9a-f]{112}/.exec(stored)?.[0];
    assert.ok(verifier, 'the verifier stays in storage');
    assert.equal(challenge, nodeCrypto.createHash('sha256').update(verifier).digest('base64url'));
  }
  assert.notEqual(first.challenge, second.challenge);
  assert.equal(seen.random, 0, 'Math.random is not used'); assert.deepEqual(seen.warnings, []);
  assert.ok(native.calls.some(([kind, bytes]) => kind === 'random' && bytes === 224), 'all 56 verifier words are filled');
  assert.ok(native.calls.some(([kind, algorithm]) => kind === 'digest' && algorithm === 'SHA-256'));
});

test('the digest matches the RFC 7636 example and refuses other algorithms', async () => {
  phone(); install(nativeModule());
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'));
  assert.equal(Buffer.from(digest).toString('base64url'), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  await assert.rejects(globalThis.crypto.subtle.digest('SHA-1', new Uint8Array(1)), /Only SHA-256/);
});

test('a failed digest stops sign-in instead of falling back to plain', async () => {
  const seen = phone(); install({ ...nativeModule(), digest() { throw new Error('synthetic digest failure'); } });
  await assert.rejects(flow(), /synthetic digest failure/);
  assert.equal(seen.random, 0); assert.deepEqual(seen.warnings, []);
});

test('a native module without digest is not used', () => {
  phone(); install({ getRandomValues() {} });
  assert.equal(globalThis.crypto, undefined);
});

test('an existing crypto object is left alone', () => {
  const existing = {};
  Object.defineProperty(globalThis, 'crypto', { value: existing, configurable: true, writable: true });
  install(nativeModule());
  assert.equal(globalThis.crypto, existing);
});

test('the Supabase client loads it before supabase-js', () => {
  const source = readFileSync('src/lib/supabase/client.ts', 'utf8');
  assert.ok(source.indexOf("import './webcrypto';") > -1 && source.indexOf("import './webcrypto';") < source.indexOf("from '@supabase/supabase-js'"));
});
