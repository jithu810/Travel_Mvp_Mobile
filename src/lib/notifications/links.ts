import Constants from 'expo-constants';

// Notification links come from the server, so only these are followed. Any other link gets no button.
export type NotificationLink =
  | { label: string; route: '/discover' | '/create'; url?: never }
  | { label: string; url: string; route?: never };

export function notificationLink(link: string | null): NotificationLink | null {
  if (link === '/discover') return { label: 'Explore journeys', route: '/discover' };
  if (link === '/create') return { label: 'Create a journey', route: '/create' };
  if (link !== '/app-update') return null;
  const appId = Constants.expoConfig?.android?.package;
  return appId ? { label: 'Update the app', url: 'https://play.google.com/store/apps/details?id=' + encodeURIComponent(appId) } : null;
}
