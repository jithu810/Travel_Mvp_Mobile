import { legalPageUrl } from '../social/sharing';

export type PolicyPage = 'privacy' | 'terms';
export const policyLabels: Record<PolicyPage, string> = { privacy: 'Privacy Policy', terms: 'Terms of Service' };

// Opens the website's policy page. Returns the text to show when it can't, otherwise null.
export async function openPolicy(page: PolicyPage, openUrl: (url: string) => Promise<unknown>, origin = process.env.EXPO_PUBLIC_SITE_URL): Promise<string | null> {
  const url = legalPageUrl(page, origin);
  if (!url) return 'The ' + policyLabels[page] + ' page isn’t available in this build. Visit the Journey Creator website to read it.';
  try { await openUrl(url); return null; }
  catch { return 'Couldn’t open the browser. Visit this page to read it:\n' + url; }
}
