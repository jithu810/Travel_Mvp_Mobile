import { useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { StorySheet } from '@/components/journey/story-sheet';
import { useBlockedCreators } from '@/hooks/use-blocked-creators';
import { blockedStore, setUserBlocked } from '@/lib/safety/blocked-list';
import { blockedName } from '@/lib/safety/model';
import type { BlockedUser } from '@/lib/safety/types';
import { theme } from '@/theme/mobile-theme';
import { SettingsRow } from '@/components/profile/settings-list';
import { Option, safetyStyles } from './parts';

export function BlockedPeople({ userId, onClose }: { userId: string; onClose: () => void }) {
  const s = safetyStyles;
  const list = useBlockedCreators(userId);
  const [busy, setBusy] = useState<string | null>(null), [error, setError] = useState<string | null>(null);
  const lock = useRef(false);
  async function unblock(user: BlockedUser) {
    if (lock.current) return;
    lock.current = true; setBusy(user.id); setError(null);
    try { await setUserBlocked(userId, user, false); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Couldn’t confirm that. Please retry.'); }
    finally { lock.current = false; setBusy(null); }
  }
  return <StorySheet visible title="Blocked people" onClose={onClose}>
    {error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    {list.error && <View style={s.list}><Text accessibilityRole="alert" style={s.error}>{list.error}</Text>
      <Option label="Retry" disabled={list.loading} onPress={() => { void blockedStore.refresh(userId); }} /></View>}
    {list.loading && <ActivityIndicator color={theme.accent} accessibilityLabel="Loading blocked people" />}
    {!list.users.length && !list.loading && !list.error && <Text accessibilityLiveRegion="polite" style={s.body}>You haven’t blocked anyone.</Text>}
    {list.users.map(user => <View key={user.id} style={s.list}>
      <Text style={s.body}>{blockedName(user)}{user.displayName && user.username ? ' · @' + user.username : ''}</Text>
      <Option label={busy === user.id ? 'Unblocking…' : 'Unblock'} accessibilityLabel={'Unblock ' + blockedName(user)} disabled={busy !== null} onPress={() => { void unblock(user); }} />
    </View>)}
  </StorySheet>;
}

// Account settings row; the list opens in its own sheet.
export function BlockedPeopleRow({ userId, first }: { userId: string; first?: boolean }) {
  const [openFor, setOpenFor] = useState<string | null>(null);
  return <>
    <SettingsRow first={first} icon="slash" label="Blocked people" onPress={() => { setOpenFor(userId); void blockedStore.refresh(userId); }} />
    {openFor === userId && <BlockedPeople key={userId} userId={userId} onClose={() => setOpenFor(null)} />}
  </>;
}
