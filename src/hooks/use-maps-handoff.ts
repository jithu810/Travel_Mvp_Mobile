import { useCallback, useEffect, useState } from 'react';
import { AppState, Linking } from 'react-native';
import { googleMapsDirectionsUrl, handoffAppState, handoffPrompt, startHandoff, type MapsHandoff } from '@/lib/journey/maps-handoff';
import type { TripSession } from '@/lib/journey/trip-session';
import type { JourneyStop } from '@/types/journey';

export const handoffOpenError = 'Couldn’t open Google Maps. Check that Google Maps or a browser is installed, then try again.';

export function useMapsHandoff(journeyId: string, status: TripSession['status'], destination: JourneyStop | null | undefined) {
  const [pending, setPending] = useState<MapsHandoff | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => setPending(current => handoffAppState(current, state)));
    return () => subscription.remove();
  }, []);
  const url = destination ? googleMapsDirectionsUrl(destination) : null;
  const prompt = handoffPrompt(pending, { journeyId, status, destinationId: destination?.id });
  const open = useCallback(() => {
    if (!url || !destination || status !== 'active') return;
    const next = startHandoff(journeyId, destination);
    if (!next) return;
    setError(null);
    setPending(next);
    Linking.openURL(url).catch(() => {
      setPending(current => current === next ? null : current);
      setError(handoffOpenError);
    });
  }, [url, destination, status, journeyId]);
  const dismiss = useCallback(() => setPending(null), []);
  return { available: !!url, prompt, error, open, dismiss };
}
