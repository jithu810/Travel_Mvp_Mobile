import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

function compile(path, modules) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function('require', 'exports', code)(name => { assert.ok(name in modules, 'Unexpected import ' + name); return modules[name]; }, exports);
  return exports;
}
const { travellerLevel } = compile('src/lib/profile/badge.ts', {});
const journeys = (count, stopsEach = 0) => Array.from({ length: count }, () => ({ stops: Array(stopsEach).fill({}) }));

test('traveller level thresholds hold at every boundary, by journeys or by total stops', () => {
  const level = list => travellerLevel(list).label + ':' + travellerLevel(list).level;
  assert.equal(level([]), 'New Explorer:1');
  assert.equal(level(journeys(1, 4)), 'New Explorer:1');
  assert.equal(level(journeys(2)), 'Explorer:2'); assert.equal(level(journeys(1, 5)), 'Explorer:2');
  assert.equal(level(journeys(4, 4)), 'Explorer:2', '4 journeys, 16 stops');
  assert.equal(level(journeys(5)), 'Trailblazer:3'); assert.equal(level(journeys(1, 20)), 'Trailblazer:3');
  assert.equal(level(journeys(9, 5)), 'Trailblazer:3', '9 journeys, 45 stops');
  assert.equal(level(journeys(10)), 'Globetrotter:4'); assert.equal(level(journeys(1, 50)), 'Globetrotter:4'); assert.equal(level(journeys(2, 25)), 'Globetrotter:4');
  assert.equal(level([{ stops: undefined }]), 'New Explorer:1', 'Malformed stops never throw');
});

function queries({ rpc, client = true, id = '11111111-1111-4111-8111-111111111111' } = {}) {
  const calls = [];
  const publicSupabase = client ? { rpc: (...args) => { calls.push(args); return { abortSignal: async signal => { calls.push(['signal', signal]); return rpc(); } }; } } : null;
  const module = compile('src/lib/profile/queries.ts', {
    '../discovery/model': { isJourneyId: value => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) },
    '../supabase/public': { publicSupabase }, '../discovery/queries': { resolvePhotos: async rows => rows }, './model': {},
  });
  return { load: (target = id, signal = new AbortController().signal) => module.loadProfileStats(target, signal), calls };
}

test('loadProfileStats calls the anonymous RPC with the target id and returns validated counts', async () => {
  const q = queries({ rpc: () => ({ data: { friends: 3, followers: 24, following: 0 }, error: null }) });
  const signal = new AbortController().signal;
  assert.deepEqual(await q.load(undefined, signal), { friends: 3, followers: 24, following: 0 });
  assert.deepEqual(q.calls[0], ['get_profile_stats', { target_id: '11111111-1111-4111-8111-111111111111' }]);
  assert.equal(q.calls[1][1], signal);
});

test('loadProfileStats is fail-soft per key: a missing or invalid key only nulls that number', async () => {
  const load = data => queries({ rpc: () => ({ data, error: null }) }).load();
  assert.deepEqual(await load({ followers: 24, following: 11 }), { friends: null, followers: 24, following: 11 }, 'friends not deployed yet');
  assert.deepEqual(await load({ friends: 'x', followers: 24, following: 11 }), { friends: null, followers: 24, following: 11 });
  assert.deepEqual(await load({ friends: 2, followers: -1, following: 1.5 }), { friends: 2, followers: null, following: null });
  assert.deepEqual(await load({ friends: Infinity, followers: NaN, following: Number.MAX_SAFE_INTEGER + 1 }), { friends: null, followers: null, following: null });
  assert.deepEqual(await load({ friends: null, followers: '3', following: 0 }), { friends: null, followers: null, following: 0 });
  assert.deepEqual(await load({}), { friends: null, followers: null, following: null });
});

test('loadProfileStats fails soft: errors, throws, bad ids, missing client and non-object payloads give null', async () => {
  for (const data of [null, 'x', [], 5]) assert.equal(await queries({ rpc: () => ({ data, error: null }) }).load(), null, JSON.stringify(data));
  assert.equal(await queries({ rpc: () => ({ data: { friends: 1, followers: 1, following: 1 }, error: { message: 'function does not exist' } }) }).load(), null, 'RPC not deployed yet');
  assert.equal(await queries({ rpc: () => { throw new Error('network'); } }).load(), null);
  assert.equal(await queries({ rpc: () => ({ data: { friends: 1, followers: 1, following: 1 }, error: null }) }).load('not-a-uuid'), null);
  assert.equal(await queries({ client: false }).load(), null);
});
