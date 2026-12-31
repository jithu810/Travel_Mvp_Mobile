import type { JourneyStop } from '@/types/journey';
import { hasCoordinates, type Coordinate } from './map-data';
import { travelLegs, travelPosition, type TravelLeg } from '../discovery/travel';

type Clock = { now: () => number; set: (fn: () => void, delay: number) => unknown; clear: (handle: unknown) => void };
// The stop Buddy is heading to now; a new object per run, null while he rests.
export type StoryBuddyRun = { id: number; target: Coordinate; duration: number };
type Snapshot = { run: StoryBuddyRun | null; coordinate: Coordinate | null; moving: boolean; facing: 'left' | 'right'; revision: number; loopPhase: 'jump' | 'return' | null; loopCameraRevision: number; loopTarget: Coordinate | null; loopSelectionId: string | null; loopCameraDuration: 0 | 1600 };
const defaultClock: Clock = { now: Date.now, set: setTimeout, clear: handle => clearTimeout(handle as ReturnType<typeof setTimeout>) };
const normalized = ([longitude, latitude]: Coordinate): Coordinate => [((longitude + 180) % 360 + 360) % 360 - 180, latitude];

// One controller belongs to the Story, not either map instance. Changing cards
// retargets the current position; expansion never restarts a journey preview.
export function createStoryBuddyPlayback(stops: JourneyStop[], clock: Clock = defaultClock) {
  const ordered = [...stops].sort((a, b) => a.sequence - b.sequence), listeners = new Set<() => void>();
  let snapshot: Snapshot = { run: null, coordinate: null, moving: false, facing: 'left', revision: 0, loopPhase: null, loopCameraRevision: 0, loopTarget: null, loopSelectionId: null, loopCameraDuration: 0 };
  let selected: string | null = null, cursor = -1, direction = 0, ready = false, reduced = true;
  let timer: unknown = null, generation = 0, started = 0, runs = 0;
  let route: { leg: TravelLeg; index: number }[] = [];
  const coordinate = (index: number): Coordinate | null => {
    const stop = ordered[index]; return stop && hasCoordinates(stop) ? [stop.longitude, stop.latitude] : null;
  };
  const publish = (patch: Partial<Snapshot>) => { snapshot = { ...snapshot, ...patch, revision: snapshot.revision + 1 }; listeners.forEach(fn => fn()); };
  const cancel = () => { snapshot = { ...snapshot, run: null }; generation++; if (timer !== null) clock.clear(timer); timer = null; };
  function begin(version: number) {
    const { leg } = route[0];
    started = clock.now(); snapshot = { ...snapshot, run: { id: ++runs, target: leg.target, duration: leg.duration } }; tick(version);
  }
  function tick(version: number) {
    if (version !== generation || !ready || reduced || !route.length) return;
    const step = route[0], progress = Math.min(1, Math.max(0, (clock.now() - started) / step.leg.duration));
    publish({ coordinate: normalized(travelPosition(step.leg, progress)), moving: progress < 1, run: progress < 1 ? snapshot.run : null, facing: step.leg.bearing >= 0 ? 'right' : 'left' });
    if (progress >= 1) {
      cursor = step.index; route.shift();
      if (!route.length && snapshot.loopPhase) publish({ loopPhase: null, loopTarget: null });
      if (route.length) timer = clock.set(() => { if (version === generation) begin(version); }, 250);
      return;
    }
    timer = clock.set(() => tick(version), 32);
  }
  function resume() {
    if (!ready || reduced || !route.length || !snapshot.coordinate) return;
    // Resume from the exact displayed coordinate rather than replaying a leg.
    const first = route[0], leg = travelLegs([[snapshot.coordinate, normalized(first.leg.target)]])[0];
    if (leg) route[0] = { ...first, leg: { ...leg, duration: 1800 } };
    begin(generation);
  }
  function select(id: string | null) {
    if (selected === id) return;
    const previous = ordered.findIndex(stop => stop.id === selected), target = ordered.findIndex(stop => stop.id === id);
    selected = id; cancel();
    if (snapshot.loopSelectionId) publish({ loopPhase: null, loopTarget: null, loopSelectionId: null, loopCameraDuration: 0 });
    const destination = coordinate(target);
    const oldRoute = route; route = [];
    if (!destination) { cursor = target; direction = 0; publish({ coordinate: null, moving: false }); return; }
    const low = Math.min(previous, target), high = Math.max(previous, target);
    if (!snapshot.coordinate || cursor < 0 || reduced || previous < 0 || ordered.slice(low, high + 1).some(stop => !hasCoordinates(stop))) {
      cursor = target; direction = 0; publish({ coordinate: destination, moving: false }); return;
    }
    const nextDirection = Math.sign(target - cursor);
    const indices: number[] = [];
    // A reversal while between stops first returns to the last reached stop.
    if (oldRoute.length && direction && nextDirection !== direction) indices.push(cursor);
    for (let index = cursor + nextDirection; nextDirection && (nextDirection > 0 ? index <= target : index >= target); index += nextDirection) indices.push(index);
    let start = snapshot.coordinate;
    for (const index of indices) {
      const end = coordinate(index);
      if (!end) { route = []; cursor = target; direction = 0; publish({ coordinate: destination, moving: false }); return; }
      const leg = travelLegs([[start, end]])[0];
      if (leg) route.push({ leg: { ...leg, duration: 1800 }, index });
      else if (route.length) route[route.length - 1].index = index;
      else cursor = index;
      start = end;
    }
    direction = nextDirection;
    if (!route.length) { cursor = target; publish({ coordinate: destination, moving: false }); return; }
    publish({ moving: false }); resume();
  }
  function settleLoop() {
    if (!snapshot.loopPhase) return;
    route = []; direction = 0; cursor = ordered.findIndex(stop => stop.id === selected);
    publish({ coordinate: coordinate(cursor), moving: false, loopPhase: null, loopTarget: null });
  }
  function restart(reduceMotion = reduced) {
    if (ordered.length < 2 || selected !== ordered[ordered.length - 1].id || snapshot.loopPhase) return;
    selected = ordered[0].id; cancel(); route = []; direction = 0;
    const destination = coordinate(0), origin = coordinate(ordered.length - 1);
    if (!ready || reduced || reduceMotion || !origin || !destination) {
      cursor = 0; publish({ coordinate: destination, moving: false, loopPhase: null, loopTarget: null, loopSelectionId: selected, loopCameraDuration: 0 }); return;
    }
    publish({ coordinate: origin, moving: false, loopPhase: 'jump', loopTarget: destination, loopSelectionId: selected, loopCameraDuration: 1600 });
    const version = generation;
    // Eight existing jump frames play once at10fps, then return directly to stop1.
    timer = clock.set(() => {
      if (version !== generation || !ready || reduced) return;
      timer = null;
      const leg = travelLegs([[origin, destination]])[0];
      route = leg ? [{ leg: { ...leg, duration: 1600 }, index: 0 }] : [];
      publish({ coordinate: route.length ? origin : destination, moving: route.length > 0, loopPhase: 'return', loopCameraRevision: snapshot.loopCameraRevision + 1 });
      if (route.length) begin(version);
      else { cursor = 0; publish({ loopPhase: null, loopTarget: null }); }
    }, 800);
  }
  return {
    get: () => snapshot,
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    select, restart,
    cancelLoop() { if (snapshot.loopPhase) { cancel(); settleLoop(); } },
    configure(active: boolean, reduceMotion: boolean) {
      if (ready === active && reduced === reduceMotion) return;
      ready = active; reduced = reduceMotion; cancel();
      if (!active || reduced) settleLoop();
      if (reduced) {
        const index = ordered.findIndex(stop => stop.id === selected); cursor = index; route = []; direction = 0;
        publish({ coordinate: coordinate(index), moving: false });
      } else { publish({ moving: false }); resume(); }
    },
    pause() { ready = false; cancel(); settleLoop(); publish({ moving: false }); },
    dispose() { ready = false; cancel(); route = []; listeners.clear(); },
  };
}
export type StoryBuddyPlayback = ReturnType<typeof createStoryBuddyPlayback>;
