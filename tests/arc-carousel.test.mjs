import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

// Pure helpers (no React / RN imports), executed from the real source.
const arc = {};
new Function('exports', ts.transpileModule(readFileSync('src/lib/discovery/arc-carousel.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(arc);

test('arcCopies: one copy for 0 or 1 journey, otherwise an odd count of at least 3 covering about 24 cells', () => {
  assert.equal(arc.arcCopies(0), 1);
  assert.equal(arc.arcCopies(1), 1);
  assert.equal(arc.arcCopies(2), 13, '12 copies for 24 cells, bumped to odd');
  assert.equal(arc.arcCopies(3), 9, '8 copies for 24 cells, bumped to odd');
  assert.equal(arc.arcCopies(24), 3, 'Never fewer than 3 copies');
  assert.equal(arc.arcCopies(13), 3, '2 copies would cover 24 cells; bumped to odd');
  assert.equal(arc.arcCopies(100), 3);
  for (const bad of [-3, NaN, undefined]) assert.equal(arc.arcCopies(bad), 1);
  for (let n = 2; n <= 100; n++) {
    const copies = arc.arcCopies(n);
    assert.equal(copies % 2, 1, 'odd so a true middle copy exists, n=' + n);
    assert.ok(copies >= 3, 'n=' + n);
    assert.ok(n * copies >= 24, 'enough cells to scroll a long way before a re-centre, n=' + n);
  }
});

test('arcCellCount multiplies journeys by copies and is 0 for an empty list', () => {
  assert.equal(arc.arcCellCount(0), 0);
  assert.equal(arc.arcCellCount(1), 1);
  assert.equal(arc.arcCellCount(2), 26);
  assert.equal(arc.arcCellCount(3), 27);
  assert.equal(arc.arcCellCount(24), 72);
});

test('arcInitialIndex lands journey 0 (the newest) in the middle copy', () => {
  assert.equal(arc.arcInitialIndex(0), 0);
  assert.equal(arc.arcInitialIndex(1), 0);
  assert.equal(arc.arcInitialIndex(2), 12, 'copy 6 of 13');
  assert.equal(arc.arcInitialIndex(3), 12, 'copy 4 of 9');
  assert.equal(arc.arcInitialIndex(24), 24, 'copy 1 of 3');
  for (let n = 2; n <= 61; n++) {
    const start = arc.arcInitialIndex(n), copies = arc.arcCopies(n);
    assert.equal(start, Math.floor(copies / 2) * n);
    assert.equal(arc.arcRealIndex(start, n), 0, 'Opens on the newest journey, n=' + n);
    assert.equal(start / n, (copies - 1) / 2, 'Same number of whole copies on each side, n=' + n);
  }
});

test('arcRealIndex maps any cell back to its journey with a non-negative modulo', () => {
  assert.equal(arc.arcRealIndex(0, 3), 0);
  assert.equal(arc.arcRealIndex(2, 3), 2);
  assert.equal(arc.arcRealIndex(3, 3), 0);
  assert.equal(arc.arcRealIndex(13, 3), 1);
  assert.equal(arc.arcRealIndex(-1, 3), 2, 'Negative cells wrap instead of returning -1');
  assert.equal(arc.arcRealIndex(-3, 3), 0);
  assert.equal(arc.arcRealIndex(5, 1), 0);
  assert.equal(arc.arcRealIndex(7, 0), 0, 'Empty list never yields NaN');
  assert.equal(arc.arcRealIndex(7, -2), 0);
});

test('arcRecentreIndex: null in the middle copy and for a single journey; outer copies jump to the same journey in the middle', () => {
  assert.equal(arc.arcRecentreIndex(0, 1), null);
  assert.equal(arc.arcRecentreIndex(5, 1), null);
  assert.equal(arc.arcRecentreIndex(0, 0), null);
  const n = 3, start = arc.arcInitialIndex(n); // middle copy = cells 12..14
  for (let cell = start; cell < start + n; cell++) assert.equal(arc.arcRecentreIndex(cell, n), null, 'cell ' + cell + ' is already in the middle copy');
  assert.equal(arc.arcRecentreIndex(start - 1, n), start + 2, 'Last journey of the previous copy');
  assert.equal(arc.arcRecentreIndex(start + n, n), start, 'First journey of the next copy');
  assert.equal(arc.arcRecentreIndex(0, n), start);
  assert.equal(arc.arcRecentreIndex(arc.arcCellCount(n) - 1, n), start + 2);
  // Every cell, every list size: the target is in the middle copy and is the same real journey.
  for (let count = 2; count <= 40; count++) {
    const mid = arc.arcInitialIndex(count);
    for (let cell = 0; cell < arc.arcCellCount(count); cell++) {
      const target = arc.arcRecentreIndex(cell, count);
      const inMiddle = cell >= mid && cell < mid + count;
      if (inMiddle) { assert.equal(target, null); continue; }
      assert.ok(target >= mid && target < mid + count, 'target in middle copy, n=' + count + ' cell=' + cell);
      assert.equal(arc.arcRealIndex(target, count), arc.arcRealIndex(cell, count), 'Same journey after the silent jump (no second locate)');
      assert.equal(arc.arcRecentreIndex(target, count), null, 'Idempotent');
    }
  }
});

test('arcSettleIndex rounds to the nearest card and clamps to the cell range', () => {
  const interval = 100;
  assert.equal(arc.arcSettleIndex(0, interval, 10), 0);
  assert.equal(arc.arcSettleIndex(49, interval, 10), 0, 'Below half a step rounds down');
  assert.equal(arc.arcSettleIndex(51, interval, 10), 1, 'Above half a step rounds up');
  assert.equal(arc.arcSettleIndex(300, interval, 10), 3);
  assert.equal(arc.arcSettleIndex(-250, interval, 10), 0, 'Rubber-band overscroll before the first card clamps to 0');
  assert.equal(arc.arcSettleIndex(9999, interval, 10), 9, 'Overscroll past the end clamps to the last cell');
  assert.equal(arc.arcSettleIndex(900, interval, 10), 9);
  for (const [offset, step, count] of [[100, 100, 0], [100, 0, 5], [100, -4, 5], [NaN, 100, 5], [Infinity, 100, 5], [100, 100, NaN]])
    assert.equal(arc.arcSettleIndex(offset, step, count), 0, 'Invalid input is safe: ' + [offset, step, count]);
});

test('shouldLocateOnSettle: locate only a new journey that is not already located or just requested', () => {
  assert.equal(arc.shouldLocateOnSettle('a', null, null), true);
  assert.equal(arc.shouldLocateOnSettle('a', 'b', 'c'), true);
  assert.equal(arc.shouldLocateOnSettle('a', 'a', null), false, 'Already the located journey');
  assert.equal(arc.shouldLocateOnSettle('a', null, 'a'), false, 'Already requested for this gesture (silent re-centre must not repeat it)');
  assert.equal(arc.shouldLocateOnSettle('a', 'a', 'a'), false);
  assert.equal(arc.shouldLocateOnSettle(undefined, null, null), false);
  assert.equal(arc.shouldLocateOnSettle('', null, null), false);
});

test('arcOutputs(true) removes the rotate and translate arc but keeps scale and opacity focus cues', () => {
  const still = arc.arcOutputs(true);
  assert.deepEqual(still.translateY, [0, 0, 0]);
  assert.deepEqual(still.rotate, ['0deg', '0deg', '0deg']);
  assert.deepEqual(still.scale, [arc.ARC_SCALE, 1, arc.ARC_SCALE]);
  assert.deepEqual(still.opacity, [arc.ARC_OPACITY, 1, arc.ARC_OPACITY]);
  const moving = arc.arcOutputs(false);
  assert.deepEqual(moving.translateY, [arc.ARC_TRANSLATE_Y, 0, arc.ARC_TRANSLATE_Y]);
  assert.deepEqual(moving.rotate, ['7deg', '0deg', '-7deg'], 'Right-hand card tilts clockwise, left-hand card anticlockwise');
  assert.deepEqual(moving.scale, still.scale);
  for (const out of [still, moving]) for (const key of ['scale', 'opacity', 'translateY', 'rotate']) assert.equal(out[key].length, 3, key + ' matches the 3-point input range');
});

test('geometry helpers: card width, snap interval, side padding, offsets and interpolation ranges', () => {
  assert.equal(arc.arcCardWidth(360), 230);
  assert.equal(arc.arcCardWidth(1000), 300, 'Capped on wide screens');
  assert.equal(arc.arcCardWidth(-5), 0);
  assert.equal(arc.arcCardWidth(NaN), 0);
  assert.equal(arc.arcInterval(230), 230 + arc.ARC_GAP);
  assert.equal(arc.arcInterval(0), arc.ARC_GAP);
  assert.equal(arc.arcInterval(NaN), arc.ARC_GAP);
  assert.ok(arc.arcInterval(-10) >= 1, 'Snap interval is always positive');
  const interval = arc.arcInterval(arc.arcCardWidth(360));
  assert.equal(arc.arcSidePadding(360, interval), Math.round((360 - interval) / 2));
  assert.equal(arc.arcSidePadding(100, 400), 0, 'No negative padding');
  assert.equal(arc.arcOffsetFor(0, interval), 0);
  assert.equal(arc.arcOffsetFor(3, interval), 3 * interval);
  assert.equal(arc.arcOffsetFor(-2, interval), 0);
  assert.deepEqual(arc.arcInputRange(4, 100), [300, 400, 500]);
  // Offset and settle index are inverses for every cell, so a programmatic jump settles on the cell it targets.
  for (let cell = 0; cell < 40; cell++) assert.equal(arc.arcSettleIndex(arc.arcOffsetFor(cell, interval), interval, 40), cell);
});

test('loop=false (screen reader) is a plain one-copy list: no repeats, no re-centre', () => {
  for (const n of [0, 1, 2, 3, 24, 61]) {
    assert.equal(arc.arcCopies(n, false), 1, 'n=' + n);
    assert.equal(arc.arcCellCount(n, false), n);
    assert.equal(arc.arcMiddleStart(n, false), 0);
    assert.equal(arc.arcInitialIndex(n, false), 0, 'Newest first, at the start of the list');
    for (let cell = 0; cell < n; cell++) assert.equal(arc.arcRecentreIndex(cell, n, false), null);
  }
  assert.equal(arc.arcInitialIndex(5, false, 3), 3, 'Opens on the located journey without any loop offset');
  assert.equal(arc.arcRecentreIndex(40, 5, false), null, 'Never jumps even if asked about an outer cell');
  assert.equal(arc.arcCopies(3, true), 9, 'loop defaults to true');
  assert.equal(arc.arcCellCount(3, true), 27);
});

test('arcMiddleStart is the first cell of the middle copy; arcInitialIndex opens on any real index there', () => {
  assert.equal(arc.arcMiddleStart(0), 0);
  assert.equal(arc.arcMiddleStart(1), 0);
  assert.equal(arc.arcMiddleStart(3), 12);
  assert.equal(arc.arcMiddleStart(24), 24);
  assert.equal(arc.arcInitialIndex(3), 12, 'Default is the newest');
  assert.equal(arc.arcInitialIndex(3, true, 0), 12);
  assert.equal(arc.arcInitialIndex(3, true, 2), 14, 'Located journey #2 opens centred in the middle copy');
  assert.equal(arc.arcInitialIndex(3, true, 99), 14, 'Out-of-range real index clamps to the last journey');
  assert.equal(arc.arcInitialIndex(3, true, -4), 12, 'Negative clamps to the newest');
  assert.equal(arc.arcInitialIndex(0, true, 5), 0);
  assert.equal(arc.arcInitialIndex(1, true, 5), 0);
  for (let n = 2; n <= 40; n++) for (let real = 0; real < n; real++) {
    const cell = arc.arcInitialIndex(n, true, real);
    assert.equal(arc.arcRealIndex(cell, n), real);
    assert.equal(arc.arcRecentreIndex(cell, n), null, 'The opening cell is already in the middle copy, so no jump on open');
  }
});

test('arcAtSnapPoint: true only within 1px of a multiple of the interval', () => {
  assert.equal(arc.arcAtSnapPoint(0, 100), true);
  assert.equal(arc.arcAtSnapPoint(300, 100), true);
  assert.equal(arc.arcAtSnapPoint(300.9, 100), true);
  assert.equal(arc.arcAtSnapPoint(299.2, 100), true);
  assert.equal(arc.arcAtSnapPoint(301.5, 100), false);
  assert.equal(arc.arcAtSnapPoint(350, 100), false, 'Mid-snap drag end must wait for momentum end');
  assert.equal(arc.arcAtSnapPoint(149, 100), false);
  assert.equal(arc.arcAtSnapPoint(303, 100, 5), true, 'Tolerance is adjustable');
  for (const [offset, step] of [[NaN, 100], [Infinity, 100], [100, 0], [100, -5], [100, NaN]]) assert.equal(arc.arcAtSnapPoint(offset, step), false, 'Invalid input: ' + [offset, step]);
});

test('loop scenario: opens without locating; swiping past either edge locates the real journey once, then re-centres silently', () => {
  const ids = ['newest', 'b', 'c'], n = ids.length, start = arc.arcInitialIndex(n);
  // The component does not locate on open: nothing is selected and nothing has been requested.
  let selected = null, last = null;
  const located = [];
  const settle = cell => {
    const id = ids[arc.arcRealIndex(cell, n)];
    if (arc.shouldLocateOnSettle(id, selected, last)) { last = id; located.push(id); selected = id; }
    return arc.arcRecentreIndex(cell, n);
  };
  assert.deepEqual(located, [], 'No locate on open');
  assert.equal(settle(start + 1), null, 'First swipe to journey b locates it');
  assert.deepEqual(located, ['b']);
  assert.equal(settle(start), null, 'Back to newest locates the newest (it was never located before)');
  assert.deepEqual(located, ['b', 'newest']);
  const next = settle(start + n); // swipe forward past the end of the middle copy
  assert.deepEqual(located, ['b', 'newest'], 'The newest is already located: no repeat locate across the seam');
  assert.equal(next, start);
  const back = settle(start - 1); // swipe back from newest into the previous copy
  assert.deepEqual(located, ['b', 'newest', 'c']);
  assert.equal(back, start + 2);
  assert.equal(settle(back), null, 'After the silent jump the settle re-check finds the middle copy and does nothing');
  assert.deepEqual(located, ['b', 'newest', 'c']);
});

test('three copies: recentre maps outer copies to the same journey in the middle copy for large lists', () => {
  for (const n of [13, 24, 40, 100]) {
    assert.equal(arc.arcCopies(n), 3);
    const mid = arc.arcMiddleStart(n);
    assert.equal(mid, n);
    assert.equal(arc.arcRecentreIndex(0, n), n, 'first cell of the first copy jumps to the first of the middle');
    assert.equal(arc.arcRecentreIndex(n - 1, n), 2 * n - 1, 'last cell of the first copy jumps to the last of the middle');
    assert.equal(arc.arcRecentreIndex(2 * n, n), n);
    assert.equal(arc.arcRecentreIndex(3 * n - 1, n), 2 * n - 1);
    for (let cell = n; cell < 2 * n; cell++) assert.equal(arc.arcRecentreIndex(cell, n), null);
    for (let cell = 0; cell < 3 * n; cell++) {
      const target = arc.arcRecentreIndex(cell, n);
      if (target !== null) assert.equal(arc.arcRealIndex(target, n), arc.arcRealIndex(cell, n));
    }
  }
});
