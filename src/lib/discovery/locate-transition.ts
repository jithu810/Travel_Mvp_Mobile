import type { locateCamera } from './camera';
import { worldCamera } from './map';

type Target = NonNullable<ReturnType<typeof locateCamera>>;
type Command = Target & { animationMode: 'easeTo' | 'flyTo'; animationDuration: number };
type Clock = { set: (callback: () => void, delay: number) => unknown; clear: (handle: unknown) => void };
export const worldExitDuration = 800;
export const worldPauseDuration = 200;
export const journeyEnterDuration = 1350;
export const cinematicLocateDuration = worldExitDuration + worldPauseDuration + journeyEnterDuration;
export const worldViewDistanceKm = 1500;
/** Far journeys fly out to the globe first; near ones go straight there. Unknown start = globe. */
export function needsWorldView(from: readonly number[] | null, to: readonly number[]) {
  if (!from || ![from[0], from[1], to[0], to[1]].every(Number.isFinite)) return true;
  const radians = Math.PI / 180;
  const h = Math.sin((to[1] - from[1]) * radians / 2) ** 2
    + Math.cos(from[1] * radians) * Math.cos(to[1] * radians) * Math.sin((to[0] - from[0]) * radians / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h))) >= worldViewDistanceKm;
}
export function createLocateTransition(send: (command: Command) => void, clock: Clock = {
  set: (callback, delay) => setTimeout(callback, delay),
  clear: handle => clearTimeout(handle as ReturnType<typeof setTimeout>),
}, onSettled?: (request: string) => void) {
  let timer: unknown = null, generation = 0;
  let destination: Target | null = null;
  let phase: 'world' | 'flight' | null = null;
  let latestRequest: string | null = null, activeRequest: string | null = null;
  function clear() { phase = null; generation++; if (timer !== null) clock.clear(timer); timer = null; }
  function cancel() { clear(); activeRequest = null; destination = null; }
  function enter(request: string, version: number) {
    if (version !== generation || request !== activeRequest || !destination) return;
    const sent = destination;
    phase = 'flight';
    send({ ...sent, animationMode: 'flyTo', animationDuration: journeyEnterDuration });
    timer = clock.set(() => {
      if (version !== generation || request !== activeRequest) return;
      timer = null; phase = null;
      // A settled sheet may need a different fit. Finish the current approach
      // first, then apply the latest fit; never restart its world sequence.
      if (destination !== sent) enter(request, version);
      else onSettled?.(request);
    }, journeyEnterDuration);
  }
  return {
    cancel,
    // Register the request before detail loading completes. A canceled request
    // cannot be revived by late data, a layout event, or returning to Home.
    select(request: string | null) {
      if (request === latestRequest) return;
      clear(); latestRequest = request; activeRequest = request; destination = null;
    },
    run(request: string, target: Target, viaWorld = true) {
      if (request !== activeRequest) return false;
      destination = target;
      // A panel refit while zooming out updates the eventual fitted target,
      // without skipping the world hold or restarting its timer.
      if (!viaWorld && phase !== null) return true;
      clear();
      if (!viaWorld) {
        enter(request, generation);
        return true;
      }
      const version = generation;
      phase = 'world';
      send({ ...worldCamera, padding: target.padding, animationMode: 'easeTo', animationDuration: worldExitDuration });
      timer = clock.set(() => {
        if (version !== generation || request !== activeRequest || !destination) return;
        timer = null;
        enter(request, version);
      }, worldExitDuration + worldPauseDuration);
      return true;
    },
  };
}
