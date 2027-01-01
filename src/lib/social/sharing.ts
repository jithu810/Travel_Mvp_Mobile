import { isJourneyId } from '../discovery/model';
// The public website origin, only when it is a plain public https origin (no credentials, port, path or local host).
function publicSiteOrigin(origin: string | undefined): string | null {
  try {
    const url = new URL(origin?.trim() || '');
    const host = url.hostname.toLowerCase();
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.search || url.hash || url.pathname !== '/'
      || !host.includes('.') || host.endsWith('.localhost') || host.endsWith('.local') || host === 'localhost'
      || /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':')) return null;
    return url.origin;
  } catch { return null; }
}
export function publicJourneyUrl(id: string, origin: string | undefined): string | null {
  if (!isJourneyId(id)) return null;
  const site = publicSiteOrigin(origin);
  return site ? new URL('/journey/' + encodeURIComponent(id), site).href : null;
}
/** The website's account-deletion request page (Play: in-app path to request deletion). */
export function accountDeletionUrl(origin: string | undefined): string | null {
  const site = publicSiteOrigin(origin);
  return site ? new URL('/delete-account', site).href : null;
}
/** The website's privacy and terms pages (Play: reachable from inside the app). */
export function legalPageUrl(page: 'privacy' | 'terms', origin: string | undefined): string | null {
  const site = publicSiteOrigin(origin);
  return site ? new URL('/' + page, site).href : null;
}
/** The website's password reset request page. The app has no reset screens and adds nothing to the address. */
export function passwordResetUrl(origin: string | undefined): string | null {
  const site = publicSiteOrigin(origin);
  return site ? new URL('/forgot-password', site).href : null;
}
/** Where sign-up confirmation emails land: a page telling the person to open the app and sign in. */
export function emailConfirmedUrl(origin: string | undefined): string | null {
  const site = publicSiteOrigin(origin);
  return site ? new URL('/email-confirmed', site).href : null;
}
export type SharePort = (content: { title: string; message: string; url?: string }) => Promise<{ action: string }>;
export async function sharePublicJourney(id: string, title: string, origin: string | undefined, platform: string, share: SharePort) {
  const url = publicJourneyUrl(id, origin);
  if (!url) return { kind: 'unavailable' as const, url: null };
  try {
    const result = await share({ title, message: platform === 'ios' ? title : title + '\n' + url, ...(platform === 'ios' || platform === 'web' ? { url } : {}) });
    // Android's sharedAction does not prove delivery (or distinguish dismissal).
    return { kind: result.action === 'dismissedAction' ? 'cancelled' as const : 'opened' as const, url };
  } catch (error) {
    return { kind: error instanceof Error && error.name === 'AbortError' ? 'cancelled' as const : 'unavailable' as const, url };
  }
}
