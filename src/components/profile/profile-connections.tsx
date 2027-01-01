import Feather from '@expo/vector-icons/Feather';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from 'react-native';
import { StorySheet } from '@/components/journey/story-sheet';
import { PopupSheet } from '@/components/popup-sheet';
import { PushReminder } from '@/components/notifications/push-cards';
import { ConnectionFeedback, ConnectionList, Control } from '@/components/profile/connection-list';
import { useProfileConnections } from '@/hooks/use-profile-connections';
import { useBlockedCreators } from '@/hooks/use-blocked-creators';
import { ProfileStatsRow, type ProfileIdentityStats } from '@/components/profile/profile-stats-row';
import type { ConnectionCollection, ConnectionCommand } from '@/lib/connections/types';
import { darkPilotStyles } from '@/theme/dark-pilot';
import { primaryControl, theme } from '@/theme/mobile-theme';
import { messagesEnabled } from '@/lib/release-flags';

type Dialog = 'respond' | 'remove' | 'signin' | null;
// Buddy notifications have their own screen (src/app/notifications.tsx).
const collectionNames: Record<ConnectionCollection, string> = { friends: 'Buddies', following: 'Following', incoming: 'Requests', outgoing: 'Sent', inbox: 'Notifications' };

// Renders the counts row and the buttons under it. The controller lives here, so the owner's tappable Buddies and Following
// counts can open their lists without lifting the controller up to the screens.
// Owner button: Edit profile. Visitor buttons: Add buddy / Follow / Message. "Buddies" = `friends` in code and backend.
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
  const justRequested = requested?.to === targetId && requested.by === viewerId;
  async function sendRequest() {
    if (await controller.requestFriend() === true && controller.getSnapshot().summary?.friendStatus === 'outgoing') setRequested({ by: viewerId, to: targetId });
  }
  const blocked = !summary || connections.loading || !!connections.busy || connections.uncertain;
  const friendList = collection === 'friends' || collection === 'incoming' || collection === 'outgoing';
  // The buttons show the result ("Following" / "Request sent"); only errors are written out.
  // Success messages are still announced to screen readers.
  const cardFeedback = connections.error ? <View style={s.feedback}><Text accessibilityRole="alert" style={s.note}>{connections.error}</Text>
    <Control label="Retry connections" disabled={connections.loading || !!connections.busy} onPress={() => { void controller.load(); }} /></View> : null;
  const message = collection || dialog ? null : connections.message;
  useEffect(() => { if (message) AccessibilityInfo.announceForAccessibility(message); }, [message]);
  // onChanged fires after any confirmed write (follow and buddy actions) so the profile refreshes its counts.
  const act = (peerId: string, command: ConnectionCommand) => { void Promise.resolve(controller.act(peerId, command)).then(done => { if (done === true && command.action !== 'read') onChanged?.(); }); };
  function requestAction() {
    if (!summary) return;
    // One tap sends it; tapping "Request sent" takes it back.
    if (summary.friendStatus === 'none') void sendRequest();
    else if (summary.friendStatus === 'incoming') setDialog('respond');
    else if (summary.friendStatus === 'friends') setDialog('remove');
    else if (summary.requestId && summary.requestRevision !== null)
      act(targetId, { action: 'cancel', requestId: summary.requestId, expectedRevision: summary.requestRevision });
  }
  const statsRow = stats ? <ProfileStatsRow stats={stats} owner={connections.owner ? { following: summary?.followingCount ?? null, onOpen: list => controller.select(list) } : undefined} disabled={blocked} /> : null;
  if (connections.auth.loading) return <View style={s.container}>{statsRow}<Text style={s.note}>Checking connection actions…</Text></View>;
  if (!connections.auth.session || connections.auth.error) return <View style={s.container}>
    {statsRow}
    <View style={s.actionRow}><ProfileAction icon="user-plus" label="Add buddy" primary onPress={() => setDialog('signin')} /><ProfileAction icon="compass" label="Follow" onPress={() => setDialog('signin')} /></View>
    <Text style={s.note}>{connections.auth.error ? 'Your session is unavailable. Sign in again to use connections.' : 'Sign in to add buddies or follow public journeys.'}</Text>
    <PopupSheet visible={dialog === 'signin'} title="Sign in to connect" buddyLine="Sign in, then come back here and tap Follow or Add buddy." onClose={() => setDialog(null)}>
      <Text style={s.note}>Nothing is sent automatically.</Text>
      <Control label="Sign in" onPress={() => { setDialog(null); router.push('/auth'); }} />
    </PopupSheet>
  </View>;
  const friendLabel = summary?.friendStatus === 'incoming' ? 'Respond' : summary?.friendStatus === 'outgoing' ? 'Request sent' : summary?.friendStatus === 'friends' ? 'Buddies' : 'Add buddy';
  return <View style={compact ? s.compactContainer : s.container}>
    {statsRow}
    {connections.owner ? <View style={s.actionRow}>
      <ProfileAction icon="edit-2" label="Edit profile" onPress={() => router.push('/profile/edit')} />
    </View> : <View style={s.actionRow}>
      <ProfileAction icon={summary?.friendStatus === 'friends' || summary?.friendStatus === 'outgoing' ? 'user-check' : 'user-plus'} label={friendLabel}
        primary={summary?.friendStatus !== 'friends' && summary?.friendStatus !== 'outgoing'} active={summary?.friendStatus === 'friends'}
        accessibilityLabel={summary?.friendStatus === 'outgoing' ? 'Cancel buddy request to ' + name : friendLabel + ' ' + name} disabled={blocked} onPress={requestAction} />
      <ProfileAction icon="compass" label={summary?.following ? 'Following' : 'Follow'} accessibilityLabel={(summary?.following ? 'Unfollow ' : 'Follow ') + name} active={summary?.following ?? false} disabled={blocked}
        onPress={() => { if (summary) act(targetId, { action: 'follow', enabled: !summary.following, expectedRevision: summary.followRevision }); }} />
      {/* Opens the existing chat with this person, or a new one; nothing is sent until they write. */}
      {messagesEnabled() && <ProfileAction icon="send" label="Message" iconOnly accessibilityLabel={'Message ' + name}
        onPress={() => router.push({ pathname: '/chat/[id]', params: { id: 'new', target: targetId, name } })} />}
    </View>}
    {!collection && !dialog && cardFeedback}
    {/* By target, not controller: a renewed sign-in rebuilds the controller. */}
    {justRequested && summary?.friendStatus === 'outgoing' && <Text style={s.note}>Buddies can be invited to your journeys. Changed your mind? Tap Request sent to cancel.</Text>}
    {justRequested && summary?.friendStatus !== 'none' && <PushReminder userId={connections.auth.session.user.id} onShow={onReminder} />}
    <StorySheet visible={collection !== null} title={collection ? friendList ? 'Buddies' : collectionNames[collection] : 'Connections'} onClose={() => controller.close()} scrollable={false}>
      {friendList && <View accessibilityRole="tablist" style={s.tabs}>
        {(['friends', 'incoming', 'outgoing'] as const).map(value => <Control key={value} label={collectionNames[value]} selected={collection === value} disabled={!!connections.busy} tab onPress={() => controller.select(value)} />)}
      </View>}
      <ConnectionList connections={connections} act={act} onLeave={() => controller.close()} />
    </StorySheet>
    <PopupSheet visible={dialog === 'respond' || dialog === 'remove'} title={dialog === 'respond' ? 'Buddy request' : 'Buddies'} buddyLine={dialog === 'respond' ? name + ' wants to be your travel buddy.' : 'You and ' + name + ' are buddies. Following is managed separately.'} onClose={() => setDialog(null)}>
      <ConnectionFeedback connections={connections} />
      <View style={s.row}>
        {dialog === 'respond' && summary?.friendStatus === 'incoming' && summary.requestId && summary.requestRevision !== null && <>
          <Control label="Accept buddy request" disabled={blocked} onPress={() => act(targetId, { action: 'accept', requestId: summary.requestId!, expectedRevision: summary.requestRevision! })} />
          <Control label="Decline buddy request" disabled={blocked} onPress={() => act(targetId, { action: 'decline', requestId: summary.requestId!, expectedRevision: summary.requestRevision! })} />
        </>}
        {dialog === 'remove' && summary?.friendStatus === 'friends' && summary.requestId && <Control label="Remove buddy" disabled={blocked} onPress={() => act(targetId, { action: 'remove', requestId: summary.requestId! })} />}
      </View>
    </PopupSheet>
  </View>;
}

// One button in the row. `active` (following, already buddies) keeps an accent outline; `iconOnly` drops the written label.
function ProfileAction({ icon, label, accessibilityLabel, disabled = false, active = false, primary = false, iconOnly = false, onPress }: {
  icon: ComponentProps<typeof Feather>['name']; label: string; accessibilityLabel?: string; disabled?: boolean; active?: boolean; primary?: boolean; iconOnly?: boolean; onPress: () => void;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel || label} accessibilityState={{ disabled, selected: active }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [s.action, iconOnly && s.actionIcon, primary && s.actionPrimary, active && s.actionActive, disabled && s.disabled, pressed && s.actionPressed]}>
    <Feather name={icon} size={18} accessible={false} color={active ? theme.accent : theme.text} />
    {!iconOnly && <Text accessible={false} numberOfLines={1} maxFontSizeMultiplier={1.3} style={s.actionLabel}>{label}</Text>}
  </Pressable>;
}
const s = darkPilotStyles(StyleSheet.create({
  container: { alignSelf: 'stretch', marginTop: 6, gap: 12 },
  compactContainer: { alignSelf: 'stretch', gap: 12 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tabs: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 17, backgroundColor: theme.surface },
  actionRow: { flexDirection: 'row', gap: 8 },
  action: { flex: 1, minWidth: 0, minHeight: 48, paddingHorizontal: 8, borderRadius: 16, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surface, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  actionIcon: { flex: 0, width: 48, paddingHorizontal: 0 },
  actionPrimary: { ...primaryControl, borderRadius: 16 },
  actionActive: { borderColor: theme.accent },
  actionLabel: { flexShrink: 1, color: theme.text, fontSize: 14, lineHeight: 20, fontWeight: '600' },
  actionPressed: { opacity: 0.7 },
  disabled: { opacity: 0.55 }, feedback: { gap: 5 }, note: { color: theme.muted, fontSize: 12, lineHeight: 18 },
}));
