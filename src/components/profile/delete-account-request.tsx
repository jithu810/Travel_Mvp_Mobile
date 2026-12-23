import { useState } from 'react';
import { Linking, Text, View } from 'react-native';
import { Action, ui } from '@/components/discovery/ui';
import { accountDeletionUrl } from '@/lib/social/sharing';

// Play requirement: an in-app path to request account deletion. v1 opens the website's request page
// (support verifies ownership and deletes); nothing is deleted or sent from the app itself.
export function DeleteAccountRequest({ origin = process.env.EXPO_PUBLIC_SITE_URL, openUrl = (url: string) => Linking.openURL(url) }: { origin?: string; openUrl?: (url: string) => Promise<unknown> }) {
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const url = accountDeletionUrl(origin);
  async function open() {
    setMessage(null);
    if (!url) { setMessage('The deletion request page isn’t available in this build. Visit the Journey Creator website and open Request account deletion.'); return; }
    try { await openUrl(url); setConfirming(false); }
    catch { setMessage('Couldn’t open the browser. Visit this page to request deletion:\n' + url); }
  }
  if (!confirming) return <View style={{ gap: 8 }}>
    <Action label="Delete account" destructive onPress={() => { setMessage(null); setConfirming(true); }} />
    {message && <Text selectable accessibilityRole="alert" style={ui.body}>{message}</Text>}
  </View>;
  return <View style={{ gap: 12 }} accessibilityLiveRegion="polite">
    <Text accessibilityRole="header" style={ui.body}>Delete your account?</Text>
    <Text style={ui.body}>This removes your account, profile, journeys and drafts, photos, saved journeys, likes and connections. It can’t be undone. Copies other travellers made of your published journeys may remain.</Text>
    <Text style={ui.body}>Next you’ll open our deletion request page. We verify the request by email before deleting. Signing out or uninstalling does not delete your account.</Text>
    <Action label="Continue to deletion request" accessibilityLabel="Continue to the account deletion request page" onPress={() => { void open(); }} />
    <Action label="Keep my account" secondary onPress={() => { setMessage(null); setConfirming(false); }} />
    {message && <Text selectable accessibilityRole="alert" style={ui.body}>{message}</Text>}
  </View>;
}
