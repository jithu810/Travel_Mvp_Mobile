// Pure helpers for the Home "Recently shared" arc carousel (no React / RN imports).
export const ARC_CARD_HEIGHT = 132;
// The old compact card measured ~142dp. The arc needs the room below the centred card for the
// neighbours that ride down the arc, so the panel adds this to the measured card height.
export const ARC_SLACK = 10;
export const ARC_GAP = 4;
export const ARC_SCALE = 0.82;
export const ARC_OPACITY = 0.6;
export const ARC_TRANSLATE_Y = 18;
export const ARC_ROTATE_DEG = 7;

function finite(value: number) { return Number.isFinite(value) ? Math.max(0, value) : 0; }

export function arcCardWidth(availableWidth: number) {
  return Math.min(300, Math.round(finite(availableWidth) * 0.64));
}
// Distance between two card centres; also the snap interval and the width of one list cell.
export function arcInterval(cardWidth: number) { return Math.max(1, Math.round(finite(cardWidth)) + ARC_GAP); }
// Side padding so the first and last card can sit in the middle of the viewport.
export function arcSidePadding(availableWidth: number, interval: number) { return Math.max(0, Math.round((finite(availableWidth) - interval) / 2)); }
// Which card is centred for a scroll offset (offset 0 = first card centred).
export function arcSettleIndex(offsetX: number, interval: number, count: number) {
  if (!(count > 0) || !(interval > 0) || !Number.isFinite(offsetX)) return 0;
  return Math.min(count - 1, Math.max(0, Math.round(offsetX / interval)));
}
export function arcOffsetFor(index: number, interval: number) { return Math.max(0, index) * interval; }
// Scroll input range for card `index`: previous card centred, this card centred, next card centred.
export function arcInputRange(index: number, interval: number) { return [(index - 1) * interval, index * interval, (index + 1) * interval]; }
// Output ranges for the same input. A card to the right of centre (first value) tilts clockwise
// and sits lower, so the row follows a convex arc like the globe's curve.
export function arcOutputs(reduceMotion: boolean) {
  return {
    scale: [ARC_SCALE, 1, ARC_SCALE],
    opacity: [ARC_OPACITY, 1, ARC_OPACITY],
    translateY: reduceMotion ? [0, 0, 0] : [ARC_TRANSLATE_Y, 0, ARC_TRANSLATE_Y],
    rotate: reduceMotion ? ['0deg', '0deg', '0deg'] : [ARC_ROTATE_DEG + 'deg', '0deg', '-' + ARC_ROTATE_DEG + 'deg'],
  };
}
// Locate once per gesture, only when the centred card is new and is not already the located one.
export function shouldLocateOnSettle(id: string | undefined, selectedId: string | null, lastRequestedId: string | null) {
  return !!id && id !== selectedId && id !== lastRequestedId;
}

// Looping wheel: the loaded journeys repeat in an odd number of copies and the view lives in the
// middle copy, re-centring silently (same real journey, same relative position) after a settle.
// loop=false (screen reader) is a plain list: one copy, no re-centring.
const LOOP_MIN_CELLS = 24;
export function arcCopies(count: number, loop = true) {
  if (!loop || !(count > 1)) return 1;
  const copies = Math.max(5, Math.ceil(LOOP_MIN_CELLS / count));
  return copies % 2 === 0 ? copies + 1 : copies;
}
export function arcCellCount(count: number, loop = true) { return count > 0 ? count * arcCopies(count, loop) : 0; }
// Cell index of journey 0 in the middle copy.
export function arcMiddleStart(count: number, loop = true) { return count > 0 ? Math.floor(arcCopies(count, loop) / 2) * count : 0; }
// Cell index that opens centred: journey `real` (default the newest) in the middle copy.
export function arcInitialIndex(count: number, loop = true, real = 0) { return count > 0 ? arcMiddleStart(count, loop) + Math.min(Math.max(0, real), count - 1) : 0; }
export function arcRealIndex(cell: number, count: number) { return count > 0 ? ((cell % count) + count) % count : 0; }
// Cell to jump to (non-animated) when the centred cell left the middle copy; null = stay.
export function arcRecentreIndex(cell: number, count: number, loop = true) {
  if (!loop || !(count > 1)) return null;
  const start = arcMiddleStart(count, loop);
  if (cell >= start && cell < start + count) return null;
  return start + arcRealIndex(cell, count);
}
// True when the offset sits on a snap point (a drag that ends mid-snap must wait for momentum end).
export function arcAtSnapPoint(offsetX: number, interval: number, tolerance = 1) {
  if (!(interval > 0) || !Number.isFinite(offsetX)) return false;
  return Math.abs(offsetX - Math.round(offsetX / interval) * interval) <= tolerance;
}
