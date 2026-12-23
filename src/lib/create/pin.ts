import { coordinates, round6, type Place } from './model';
/** Builds the saved place (coordinates rounded to 6 decimals) from a user-placed pin and the user's own text. Never carries a Mapbox id. */
export function pinPlace(name: string, center: { latitude: number; longitude: number }): Place | null {
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > 200 || !center || !coordinates(center.latitude, center.longitude)) return null;
  return { name: trimmed, label: trimmed, latitude: round6(center.latitude), longitude: round6(center.longitude), mapboxId: null };
}
