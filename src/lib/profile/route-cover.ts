// Decorative route on the profile cover. It is drawn for everyone and never shows real places or recorded travel.
export const coverHeight = 144, coverBuddySize = 56;
// The profile photo overlaps the bottom of the cover by this much.
export const coverOverlap = 46;
const designWidth = 390;
type Point = Readonly<{ x: number; y: number }>;
// Two smooth curves through the three stops, on a 390dp wide cover.
const curves: readonly (readonly [Point, Point, Point, Point])[] = [
  [{ x: 40, y: 98 }, { x: 90, y: 98 }, { x: 140, y: 60 }, { x: 195, y: 60 }],
  [{ x: 195, y: 60 }, { x: 250, y: 60 }, { x: 300, y: 94 }, { x: 350, y: 94 }],
];
function along(points: readonly [Point, Point, Point, Point], t: number): Point {
  const u = 1 - t, [a, b, c, d] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  const mix = (axis: 'x' | 'y') => a * points[0][axis] + b * points[1][axis] + c * points[2][axis] + d * points[3][axis];
  return { x: mix('x'), y: mix('y') };
}
const samples = 24;
const path: readonly Point[] = curves.flatMap((curve, index) =>
  Array.from({ length: samples + (index ? 0 : 1) }, (_, i) => along(curve, (i + (index ? 1 : 0)) / samples)));
const start = path[0].x, end = path[path.length - 1].x;
export type CoverRoute = Readonly<{ progress: readonly number[]; x: readonly number[]; y: readonly number[]; stops: readonly Point[]; dots: readonly Point[] }>;
// Only the width stretches with the phone; heights stay, so Buddy keeps clear of the photo.
export function coverRoute(width: number): CoverRoute {
  const scale = width / designWidth, points = path.map(point => ({ x: point.x * scale, y: point.y }));
  const dots: Point[] = [];
  let left = 9;
  for (let i = 1; i < points.length; i++) {
    const from = points[i - 1], to = points[i], length = Math.hypot(to.x - from.x, to.y - from.y);
    for (; left <= length; left += 9) dots.push({ x: from.x + (to.x - from.x) * left / length, y: from.y + (to.y - from.y) * left / length });
    left -= length;
  }
  return { progress: path.map(point => (point.x - start) / (end - start)), x: points.map(point => point.x), y: points.map(point => point.y),
    stops: [points[0], points[samples], points[points.length - 1]], dots };
}
export type CoverStep = Readonly<{ clip: 'run' | 'wave'; from: number; to: number; duration: number }>;
// One lap: run to the last stop, wave, run back, wave. After these laps he rests until the page is opened again.
export const coverLaps = 3;
// His name shows only during the first wave of a visit (the second step).
export const coverNameTurn = 1;
export const coverSteps: readonly CoverStep[] = [
  { clip: 'run', from: 0, to: 1, duration: 5300 },
  { clip: 'wave', from: 1, to: 1, duration: 2200 },
  { clip: 'run', from: 1, to: 0, duration: 5300 },
  { clip: 'wave', from: 0, to: 0, duration: 2200 },
];
