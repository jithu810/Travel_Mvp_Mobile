// Google Maps handoff for Travel Mode. Opens the next stop in Google Maps through the public
// directions URL (no API key, no native module, no Mapbox Directions request) and, when the
// traveller comes back to the app, offers a manual "arrived?" check for that same stop.
// Only the stop's own public coordinates go into the URL; the traveller's position is never added.

export const HANDOFF_POLICY = { maxAgeMs: 12 * 60 * 60 * 1000 } as const;

type Target = { id: string; name: string; latitude: number | null; longitude: number | null };
export type MapsHandoff = { journeyId: string; stopId: string; stopName: string; startedAt: number; left: boolean; returnedAt: number | null };
export type HandoffPrompt = { stopId: string; name: string };

function validCoordinates(stop: Pick<Target, 'latitude' | 'longitude'>): stop is { latitude: number; longitude: number } {
  return typeof stop.latitude === 'number' && Number.isFinite(stop.latitude) && Math.abs(stop.latitude) <= 90
    && typeof stop.longitude === 'number' && Number.isFinite(stop.longitude) && Math.abs(stop.longitude) <= 180;
}

// No travelmode parameter: Google Maps keeps the traveller's own choice (driving, walking, transit).
export function googleMapsDirectionsUrl(stop: Pick<Target, 'latitude' | 'longitude'>): string | null {
  if (!validCoordinates(stop)) return null;
  return 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(stop.latitude.toFixed(6) + ',' + stop.longitude.toFixed(6));
}

// Clock reads live here (not in the hook) so rendering stays pure; tests pass `now` explicitly.
export function startHandoff(journeyId: string, stop: Target, now = Date.now()): MapsHandoff | null {
  if (!journeyId || !stop.id || !validCoordinates(stop)) return null;
  return { journeyId, stopId: stop.id, stopName: stop.name, startedAt: now, left: false, returnedAt: null };
}

// Leaving the app marks the handoff as used; coming back afterwards makes it eligible for the prompt.
export function handoffAppState(current: MapsHandoff | null, state: string, now = Date.now()): MapsHandoff | null {
  if (!current) return null;
  if (state !== 'active') return current.left ? current : { ...current, left: true };
  return current.left && current.returnedAt === null ? { ...current, returnedAt: now } : current;
}

// The prompt only appears for the same journey, an active trip and the stop that is still next,
// and only when the traveller came back within the policy window.
export function handoffPrompt(current: MapsHandoff | null, trip: { journeyId: string; status: string; destinationId: string | null | undefined }): HandoffPrompt | null {
  if (!current || current.returnedAt === null || trip.status !== 'active') return null;
  if (current.journeyId !== trip.journeyId || current.stopId !== trip.destinationId) return null;
  const away = current.returnedAt - current.startedAt;
  if (away > HANDOFF_POLICY.maxAgeMs || away < 0) return null;
  return { stopId: current.stopId, name: current.stopName };
}
