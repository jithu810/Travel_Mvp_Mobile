import { useSyncExternalStore } from 'react';
import { legPhotoPoint, StopPhotoPop } from '@/components/discovery/globe/stop-photo-pop';
import type { DiscoveryPoints } from '@/lib/discovery/map';
import type { StoryBuddyPlayback } from '@/lib/journey/story-buddy-playback';

// The same growing photo as Home, for the stop Buddy is heading to. Reads only the
// run, so Buddy's per-frame steps never re-render it.
export function StoryStopPhoto({ playback, points, pinSize }: { playback: StoryBuddyPlayback; points: DiscoveryPoints; pinSize: number }) {
  const readRun = () => playback.get().run;
  const run = useSyncExternalStore(playback.subscribe, readRun, readRun);
  const point = run && legPhotoPoint(points, run);
  return run && point ? <StopPhotoPop key={run.id} point={point} duration={run.duration} pinSize={pinSize} /> : null;
}
