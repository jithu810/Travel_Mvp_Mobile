import type { CreateForm } from './model';
// What the + screen tells its header: the choices so far and whether the journey is being created.
export type CreateGuide = Readonly<{ traveler: Exclude<CreateForm['traveler'], ''> | null; days: string; saving: boolean }>;
const parties = ['solo', 'couple', 'friends', 'family'] as const;
// Feet and radius are where the drawn groups meet the globe's curve, in sheet pixels.
export const partySheet = { width: 1392, height: 1494, cellWidth: 348, cellHeight: 166, frames: 4, feet: 130, radius: 189 } as const;
// The preview globe's radius on screen in dp, measured on a phone; the groups are scaled to match it.
const globeRadius = 94;
export const partyScale = globeRadius / partySheet.radius;
export const speechHeight = 32, speechGap = 4;
const partyIndex = (traveler: CreateGuide['traveler']) => parties.findIndex(name => name === traveler);
function dayCount(days: string) { const count = Number(days); return Number.isInteger(count) && count >= 1 && count <= 365 ? count : null; }
// Rows: Buddy waving, the four groups standing, then the four groups walking.
export function partyFrame({ traveler, saving }: CreateGuide, turning: boolean) {
  const index = partyIndex(traveler);
  if (turning) return { row: 5 + Math.max(0, index), fps: saving ? 6 : 3 };
  return { row: index + 1, fps: 2 };
}
export function guideLine(guide: CreateGuide) {
  if (guide.saving) return 'Let’s go!';
  if (partyIndex(guide.traveler) < 0) return 'Who’s coming with you?';
  const count = dayCount(guide.days);
  return count === null || count === 1 ? 'How many days?' : count + ' days, sounds great!';
}
// Every choice keeps the globe turning, and the group walking, for another round.
export function guideRequest(guide: CreateGuide) { return [guide.traveler, guide.days, guide.saving].join(':'); }
// Places the globe low enough for the group to walk on top of it; null when the header is too short.
export function guideLayout(height: number, topInset: number) {
  const above = speechHeight + speechGap + partySheet.feet * partyScale, top = topInset + 8 + above;
  if (height - top < 60) return null;
  const center = Math.max(top + globeRadius, height - 4 - globeRadius);
  const paddingTop = Math.max(topInset + 4, 2 * center - height + 4);
  // The map needs real room below its padding to place the globe under the group.
  return height - paddingTop < 40 ? null : { sceneTop: center - globeRadius - above, paddingTop };
}
