import Constants from 'expo-constants';

// Notification links come from the server, so only these are followed. Any other link gets no button.
export type NotificationLink =
  | { label: string; route: '/discover' | '/create' | JourneyRoute; url?: never }
  | { label: string; url: string; route?: never };

type JourneyRoute = `/journey/${string}`;
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const journeyPath = new RegExp('^/journey/' + UUID + '$'), anyUuid = new RegExp('^' + UUID + '$', 'i');

/** Exactly /journey/<lower-case uuid>: no host, query or anything after it. */
export function journeyLink(value: unknown): JourneyRoute | null {
  return typeof value === 'string' && journeyPath.test(value) ? value as JourneyRoute : null;
}

/** The journey a tapped pop-up opens, from its data, and the notification it stands for. Null: open Notifications. */
export function tapTarget(data: unknown): { route: JourneyRoute; notificationId: string | null } | null {
  if (!data || typeof data !== 'object') return null;
  const { url, notificationId } = data as { url?: unknown; notificationId?: unknown };
  const route = journeyLink(url);
  return route && { route, notificationId: typeof notificationId === 'string' && anyUuid.test(notificationId) ? notificationId : null };
}

export function notificationLink(link: string | null): NotificationLink | null {
  if (link === '/discover') return { label: 'Explore journeys', route: '/discover' };
  if (link === '/create') return { label: 'Create a journey', route: '/create' };
  const journey = journeyLink(link);
  if (journey) return { label: 'View journey', route: journey };
  if (link !== '/app-update') return null;
  const appId = Constants.expoConfig?.android?.package;
  return appId ? { label: 'Update the app', url: 'https://play.google.com/store/apps/details?id=' + encodeURIComponent(appId) } : null;
}
