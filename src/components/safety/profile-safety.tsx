import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSessionState } from '@/hooks/session-context';
import { useBlockedCreators } from '@/hooks/use-blocked-creators';
import { setUserBlocked } from '@/lib/safety/blocked-list';
import { blockedName } from '@/lib/safety/model';
import { Option, safetyStyles } from './parts';
import { SafetySheet } from './safety-sheet';

type Person = { id: string; username: string | null; displayName: string | null };

// Another person's profile: the '⋯' action, its sheet and the blocked state.
export function useProfileSafety(profile: Person | null | undefined) {
  const router = useRouter(), auth = useSessionState();
  const userId = auth.session?.user.id ?? null;
  const list = useBlockedCreators(userId);
  const [openFor, setOpenFor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const lock = useRef(false);
  const other = profile && !auth.loading && profile.id.toLowerCase() !== userId?.toLowerCase() ? profile : null;
  // Tied to the viewing account, so typed report text never carries over to another.
  const owner = userId + ':' + other?.id;
  const blocked = Boolean(other && list.ids.has(other.id.toLowerCase()));
  const person = other ? { id: other.id.toLowerCase(), username: other.username, displayName: other.displayName, blockedAt: null } : null;
  async function unblock() {
    if (!userId || !person || lock.current) return;
    lock.current = true; setBusy(true); setError(null);
    try { await setUserBlocked(userId, person, false); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Couldn’t confirm that. Please retry.'); }
    finally { lock.current = false; setBusy(false); }
  }
  const s = safetyStyles;
  return {
    blocked,
    // A blocked profile offers Unblock instead of the menu.
    onMore: other && !blocked ? () => { if (userId) setOpenFor(owner); else router.push('/auth'); } : undefined,
    sheet: other && person && userId && openFor === owner
      ? <SafetySheet key={owner} userId={userId} initial="menu" kind="profile" targetId={person.id} name={blockedName(person)} person={person} onClose={() => setOpenFor(null)} /> : null,
    notice: blocked ? <View style={s.list}>
      <Text accessibilityLiveRegion="polite" style={s.body}>You blocked this person</Text>
      {error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
      <Option label={busy ? 'Unblocking…' : 'Unblock'} disabled={busy} onPress={() => { void unblock(); }} />
    </View> : null,
  };
}
