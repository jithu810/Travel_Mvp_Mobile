import Feather from '@expo/vector-icons/Feather';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from 'react-native';
import { StorySheet } from '@/components/journey/story-sheet';
import { PushReminder } from '@/components/notifications/push-cards';
import { ConnectionFeedback, ConnectionList, Control } from '@/components/profile/connection-list';
import { useProfileConnections } from '@/hooks/use-profile-connections';
import { useBlockedCreators } from '@/hooks/use-blocked-creators';
import { ProfileStatsRow, type ProfileIdentityStats } from '@/components/profile/profile-stats-row';
import type { ConnectionCollection, ConnectionCommand } from '@/lib/connections/types';
import { darkPilotStyles } from '@/theme/dark-pilot';
import { primaryControl, theme } from '@/theme/mobile-theme';
import { messagesEnabled } from '@/lib/release-flags';

type Dialog = 'respond' | 'remove' | 'signin' | 'buddy' | null;
// Buddy notifications have their own screen (src/app/notifications.tsx).
const collectionNames: Record<ConnectionCollection, string> = { friends: 'Buddies', following: 'Following', incoming: 'Requests', outgoing: 'Sent', inbox: 'Notifications' };

// Renders the counts row (Journeys · Buddies · Followers) and the stamp actions. The controller lives here, so the owner's
// tappable Buddies count can open the Buddies sheet without lifting the controller up to the screens.
// Owner stamps: Edit / Following. Visitor stamps: Follow / Add buddy / Message. "Buddies" = `friends` in code and backend.
export function ProfileConnections({ targetId, name = 'this traveler', compact = false, onChanged, stats, onReminder }: { targetId: string; name?: string; compact?: boolean; onChanged?: () => void; stats?: ProfileIdentityStats; onReminder?: () => void }) {
  const connections = useProfileConnections(targetId), router = useRouter();
  const { controller, summary, collection } = connections;
  // A block or unblock changes follows, buddies and the inbox on the server: read them again.
  const blockList = useBlockedCreators(connections.auth.session?.user.id ?? null);
  const seenBlocks = useRef<ReadonlySet<string> | null>(null);
  useEffect(() => {
    if (!blockList.ready) return;
    const before = seenBlocks.current;
    seenBlocks.current = blockList.ids;
    if (before && before !== blockList.ids) { void controller.load(); onChanged?.(); }
  }, [blockList.ready, blockList.ids, controller, onChanged]);
  const [dialogState, setDialogState] = useState<{ controller: typeof controller; value: Dialog }>({ controller, value: null });
  const dialog = dialogState.controller === controller ? dialogState.value : null;
  const setDialog = (value: Dialog) => setDialogState({ controller, value });
  // Set once this account's buddy request to this person was confirmed as sent.
  const viewerId = connections.auth.session?.user.id;
  const [requested, setRequested] = useState<{ by?: string; to: string } | null>(null);
  async function sendRequest() {
    if (await controller.requestFriend() === true && controller.getSnapshot().summary?.friendStatus === 'outgoing') setRequested({ by: viewerId, to: targetId });
  }
  const blocked = !summary || connections.loading || !!connections.busy || connections.uncertain;
  const friendList = collection === 'friends' || collection === 'incoming' || collection === 'outgoing';
  // On the profile card the stamps show the result (filled / "Request sent"); only errors are written out.
  // Success messages are still announced to screen readers.
  const cardFeedback = connections.error ? <View style={s.feedback}><Text accessibilityRole="alert" style={s.note}>{connections.error}</Text>
    <Control label="Retry connections" disabled={connections.loading || !!connections.busy} onPress={() => { void controller.load(); }} /></View> : null;
  const message = collection || dialog ? null : connections.message;
  useEffect(() => { if (message) AccessibilityInfo.announceForAccessibility(message); }, [message]);
  // onChanged fires after any confirmed write (follow and buddy actions) so the profile refreshes its counts.
  const act = (peerId: string, command: ConnectionCommand) => { void Promise.resolve(controller.act(peerId, command)).then(done => { if (done === true && command.action !== 'read') onChanged?.(); }); };
  function requestAction() {
    if (!summary) return;
    if (summary.friendStatus === 'none') setDialog('buddy');
    else if (summary.friendStatus === 'incoming') setDialog('respond');
    else if (summary.friendStatus === 'friends') setDialog('remove');
    else if (summary.requestId && summary.requestRevision !== null)
      act(targetId, { action: 'cancel', requestId: summary.requestId, expectedRevision: summary.requestRevision });
  }
  const statsRow = stats ? <ProfileStatsRow stats={stats} onOpenBuddies={connections.owner ? () => controller.select('friends') : undefined} buddiesDisabled={blocked} /> : null;
  if (connections.auth.loading) return <View style={s.container}>{statsRow}<Text style={s.note}>Checking connection actions…</Text></View>;
  if (!connections.auth.session || connections.auth.error) return <View style={s.container}>
    {statsRow}
    <View style={s.stampRow}><StampAction icon="compass" label="Follow" onPress={() => setDialog('signin')} /><StampAction icon="user-plus" label="Add buddy" accessibilityLabel="Add buddy" onPress={() => setDialog('signin')} /></View>
    <Text style={s.note}>{connections.auth.error ? 'Your session is unavailable. Sign in again to use connections.' : 'Sign in to add buddies or follow public journeys.'}</Text>
    <StorySheet visible={dialog === 'signin'} title="Sign in to connect" onClose={() => setDialog(null)}>
      <Text style={s.note}>Sign in first, then return to this profile and choose Add buddy or Follow. No request will be sent automatically.</Text>
      <Control label="Sign in" onPress={() => { setDialog(null); router.push('/auth'); }} />
    </StorySheet>
  </View>;
  const friendLabel = summary?.friendStatus === 'incoming' ? 'Respond' : summary?.friendStatus === 'outgoing' ? 'Request sent' : summary?.friendStatus === 'friends' ? 'Buddies' : 'Add buddy';
  return <View style={compact ? s.compactContainer : s.container}>
    {statsRow}
    {connections.owner ? <View style={s.stampRow}>
      <StampAction icon="edit-2" label="Edit" accessibilityLabel="Edit profile" onPress={() => router.push('/profile/edit')} />
      <StampAction icon="compass" label={'Following · ' + (summary?.followingCount ?? '—')} accessibilityLabel={'Following, ' + (summary ? summary.followingCount : 'count unavailable')} disabled={blocked} onPress={() => controller.select('following')} />
    </View> : <View style={s.stampRow}>
      <StampAction icon="compass" label={summary?.following ? 'Following' : 'Follow'} accessibilityLabel={(summary?.following ? 'Unfollow ' : 'Follow ') + name} active={summary?.following ?? false} disabled={blocked}
        onPress={() => { if (summary) act(targetId, { action: 'follow', enabled: !summary.following, expectedRevision: summary.followRevision }); }} />
      <StampAction icon={summary?.friendStatus === 'friends' || summary?.friendStatus === 'outgoing' ? 'user-check' : 'user-plus'} label={friendLabel} active={summary?.friendStatus === 'friends'}
        accessibilityLabel={summary?.friendStatus === 'outgoing' ? 'Cancel buddy request to ' + name : friendLabel + ' ' + name} disabled={blocked} onPress={requestAction} />
      {/* Opens the existing chat with this person, or a new one; nothing is sent until they write. */}
      {messagesEnabled() && <StampAction icon="send" label="Message" accessibilityLabel={'Message ' + name}
        onPress={() => router.push({ pathname: '/chat/[id]', params: { id: 'new', target: targetId, name } })} />}
    </View>}
    {!collection && !dialog && cardFeedback}
    {/* By target, not controller: a renewed sign-in rebuilds the controller. */}
    {requested?.to === targetId && requested.by === viewerId && summary?.friendStatus !== 'none' && <PushReminder userId={connections.auth.session.user.id} onShow={onReminder} />}
    <StorySheet visible={collection !== null} title={collection ? friendList ? 'Buddies' : collectionNames[collection] : 'Connections'} onClose={() => controller.close()} scrollable={false}>
      {friendList && <View accessibilityRole="tablist" style={s.row}>
        {(['friends', 'incoming', 'outgoing'] as const).map(value => <Control key={value} label={collectionNames[value]} selected={collection === value} disabled={!!connections.busy} tab onPress={() => controller.select(value)} />)}
      </View>}
      <ConnectionList connections={connections} act={act} onLeave={() => controller.close()} />
    </StorySheet>
    <StorySheet visible={dialog === 'buddy'} title={'Add ' + name + ' as a travel buddy?'} onClose={() => setDialog(null)}>
      <Text style={s.note}>Buddies can be invited to collaborate on your journeys. Followers just see your public journeys.</Text>
      <View style={s.row}>
        <Control label="Send buddy request" disabled={blocked || summary?.friendStatus !== 'none'} onPress={() => { setDialog(null); void sendRequest(); }} />
        <Control label="Not now" onPress={() => setDialog(null)} />
      </View>
    </StorySheet>
    <StorySheet visible={dialog === 'respond' || dialog === 'remove'} title={dialog === 'respond' ? 'Buddy request' : 'Buddies'} onClose={() => setDialog(null)}>
      <Text style={s.note}>{dialog === 'respond' ? name + ' wants to be your travel buddy.' : 'You and ' + name + ' are buddies. Following is managed separately.'}</Text>
      <ConnectionFeedback connections={connections} />
      <View style={s.row}>
        {dialog === 'respond' && summary?.friendStatus === 'incoming' && summary.requestId && summary.requestRevision !== null && <>
          <Control label="Accept buddy request" disabled={blocked} onPress={() => act(targetId, { action: 'accept', requestId: summary.requestId!, expectedRevision: summary.requestRevision! })} />
          <Control label="Decline buddy request" disabled={blocked} onPress={() => act(targetId, { action: 'decline', requestId: summary.requestId!, expectedRevision: summary.requestRevision! })} />
        </>}
        {dialog === 'remove' && summary?.friendStatus === 'friends' && summary.requestId && <Control label="Remove buddy" disabled={blocked} onPress={() => act(targetId, { action: 'remove', requestId: summary.requestId! })} />}
      </View>
    </StorySheet>
  </View>;
}

// Passport-stamp action: dashed ring + icon with the label under it. Filled with the accent when active. Labels are visual only.
function StampAction({ icon, label, accessibilityLabel, disabled = false, active = false, onPress }: {
  icon: ComponentProps<typeof Feather>['name']; label: string; accessibilityLabel?: string; disabled?: boolean; active?: boolean; onPress: () => void;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel || label} accessibilityState={{ disabled, selected: active }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [s.stampButton, disabled && s.disabled, pressed && s.stampPressed]}>
    <View style={[s.stamp, active && s.stampActive]}><Feather name={icon} size={18} accessible={false} color={active ? '#FFFFFF' : theme.accent} /></View>
    <Text accessible={false} numberOfLines={1} style={s.stampLabel}>{label}</Text>
  </Pressable>;
}
const s = darkPilotStyles(StyleSheet.create({
  container: { marginTop: 6, gap: 4 },
  compactContainer: { marginTop: 2, gap: 2 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  stampRow: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'flex-start', gap: 4 },
  stampButton: { flex: 1, minWidth: 64, minHeight: 48, alignItems: 'center', gap: 2 },
  stamp: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderStyle: 'dashed', borderColor: theme.accent },
  stampActive: { ...primaryControl, borderRadius: 22, borderStyle: 'solid', borderWidth: 2 },
  stampLabel: { color: theme.text, fontSize: 11, lineHeight: 14, fontWeight: '600', textAlign: 'center' },
  stampPressed: { opacity: 0.7, transform: [{ scale: 0.95 }] },
  disabled: { opacity: 0.55 }, feedback: { gap: 5 }, note: { color: theme.muted, fontSize: 12, lineHeight: 18 },
}));
