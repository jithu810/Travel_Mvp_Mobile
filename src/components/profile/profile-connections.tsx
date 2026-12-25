import Feather from '@expo/vector-icons/Feather';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { AccessibilityInfo, ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { StorySheet } from '@/components/journey/story-sheet';
import { useProfileConnections } from '@/hooks/use-profile-connections';
import { useBlockedCreators } from '@/hooks/use-blocked-creators';
import { ProfileStatsRow, type ProfileIdentityStats } from '@/components/profile/profile-stats-row';
import type { ConnectionCollection, ConnectionCommand, ConnectionItem } from '@/lib/connections/types';
import { darkPilotStyles } from '@/theme/dark-pilot';
import { primaryControl, theme } from '@/theme/mobile-theme';
import { messagesEnabled } from '@/lib/release-flags';

type Dialog = 'respond' | 'remove' | 'signin' | 'buddy' | null;
const collectionNames: Record<ConnectionCollection, string> = { friends: 'Buddies', following: 'Following', incoming: 'Requests', outgoing: 'Sent', inbox: 'Inbox' };

// Renders the counts row (Journeys · Buddies · Followers) and the stamp actions. The controller lives here, so the owner's
// tappable Buddies count can open the Buddies sheet without lifting the controller up to the screens.
// Owner stamps: Edit / Following / Inbox. Visitor stamps: Follow / Add buddy / Message. "Buddies" = `friends` in code and backend.
export function ProfileConnections({ targetId, name = 'this traveler', compact = false, onChanged, stats, openInbox = 0 }: { targetId: string; name?: string; compact?: boolean; onChanged?: () => void; stats?: ProfileIdentityStats; openInbox?: number }) {
  const connections = useProfileConnections(targetId), router = useRouter();
  const { controller, summary, collection } = connections;
  // Owner only: each new openInbox value (from the Home bell) opens the Inbox once, not again on a controller change.
  const handledInbox = useRef(0);
  useEffect(() => {
    if (!openInbox || openInbox === handledInbox.current || !connections.owner) return;
    handledInbox.current = openInbox;
    controller.select('inbox');
  }, [openInbox, connections.owner, controller]);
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
  const blocked = !summary || connections.loading || !!connections.busy || connections.uncertain;
  const listBlocked = blocked || connections.listLoading || !!connections.listError;
  const friendList = collection === 'friends' || collection === 'incoming' || collection === 'outgoing';
  const feedback = <View style={s.feedback}>
    {(connections.loading || connections.busy) && <View style={s.progress}><ActivityIndicator color={theme.accent} /><Text style={s.note}>{connections.busy ? 'Checking the update…' : 'Checking connections…'}</Text></View>}
    {connections.error && <><Text accessibilityRole="alert" style={s.note}>{connections.error}</Text><Control label="Retry connections" disabled={connections.loading || !!connections.busy} onPress={() => { void controller.load(); }} /></>}
    {connections.message && <Text accessibilityLiveRegion="polite" style={s.note}>{connections.message}</Text>}
  </View>;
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
  function pendingActions(item: ConnectionItem) {
    if (item.status !== 'pending' || !item.requestId || item.revision === null) return null;
    const requestId = item.requestId, expectedRevision = item.revision;
    if (collection === 'outgoing') return <Control label="Cancel request" disabled={listBlocked} onPress={() => act(item.person.id, { action: 'cancel', requestId, expectedRevision })} />;
    if (collection !== 'incoming' && !(collection === 'inbox' && item.kind === 'friend_request')) return null;
    return <><Control label="Accept" disabled={listBlocked} onPress={() => act(item.person.id, { action: 'accept', requestId, expectedRevision })} />
      <Control label="Decline" disabled={listBlocked} onPress={() => act(item.person.id, { action: 'decline', requestId, expectedRevision })} /></>;
  }
  function renderItem({ item }: { item: ConnectionItem }) {
    const person = item.person;
    return <View style={s.personRow}>
      <View style={s.personHeading}>
        <View accessible={false} style={s.initial}><Text style={s.initialText}>{person.displayName.slice(0, 1).toUpperCase()}</Text></View>
        <View style={s.personCopy}><Text style={s.personName} numberOfLines={2}>{person.displayName}</Text>
          {person.username && <Text style={s.note} numberOfLines={1}>@{person.username}</Text>}
          {collection === 'inbox' && <Text style={s.note}>{item.kind === 'friend_accepted' ? 'Accepted your buddy request.' : item.status === 'pending' ? 'Sent you a buddy request.' : 'This buddy request is no longer pending.'}</Text>}
          {collection === 'inbox' && item.readAt === null && <Text style={s.unread}>Unread</Text>}
        </View>
      </View>
      <View style={s.rowActions}>
        {person.username && <Control label="View profile" onPress={() => { controller.close(); router.push({ pathname: '/profile/[username]', params: { username: person.username! } }); }} />}
        {pendingActions(item)}
        {collection === 'friends' && item.status === 'accepted' && item.requestId && <Control label="Remove buddy" disabled={listBlocked} onPress={() => act(person.id, { action: 'remove', requestId: item.requestId! })} />}
        {collection === 'following' && item.revision !== null && <Control label="Unfollow" disabled={listBlocked} onPress={() => act(person.id, { action: 'follow', enabled: false, expectedRevision: item.revision! })} />}
        {collection === 'inbox' && item.readAt === null && <Control label="Mark as read" disabled={listBlocked} onPress={() => act(targetId, { action: 'read', notificationIds: [item.id] })} />}
      </View>
    </View>;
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
      <StampAction icon="inbox" label="Inbox" dot={!!summary && summary.unreadCount > 0} accessibilityLabel={'Inbox, ' + (summary ? summary.unreadCount + ' unread' : 'unread count unavailable')} disabled={blocked} onPress={() => controller.select('inbox')} />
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
    <StorySheet visible={collection !== null} title={collection ? friendList ? 'Buddies' : collectionNames[collection] : 'Connections'} onClose={() => controller.close()} scrollable={false}>
      {friendList && <View accessibilityRole="tablist" style={s.row}>
        {(['friends', 'incoming', 'outgoing'] as const).map(value => <Control key={value} label={collectionNames[value]} selected={collection === value} disabled={!!connections.busy} tab onPress={() => controller.select(value)} />)}
      </View>}
      {feedback}
      <FlatList data={connections.items} keyExtractor={item => item.id} renderItem={renderItem} initialNumToRender={6} maxToRenderPerBatch={6} windowSize={3}
        contentContainerStyle={s.list} refreshing={connections.listLoading} onRefresh={() => controller.retryList()}
        ListEmptyComponent={connections.listLoading || connections.loading ? <ActivityIndicator color={theme.accent} accessibilityLabel="Loading connections" />
          : connections.listError ? <Text accessibilityRole="alert" style={s.note}>{connections.listError}</Text>
            : connections.error ? null : <Text style={s.note}>Nothing here yet.</Text>}
        ListFooterComponent={<View style={s.feedback}>
          {connections.listError && <Control label="Retry collection" disabled={connections.listLoading || blocked} onPress={() => controller.retryList()} />}
          {connections.nextCursor && !connections.listError && <Control label="Load more" disabled={connections.listLoading || blocked} onPress={() => controller.more()} />}
        </View>} />
    </StorySheet>
    <StorySheet visible={dialog === 'buddy'} title={'Add ' + name + ' as a travel buddy?'} onClose={() => setDialog(null)}>
      <Text style={s.note}>Buddies can be invited to collaborate on your journeys. Followers just see your public journeys.</Text>
      <View style={s.row}>
        <Control label="Send buddy request" disabled={blocked || summary?.friendStatus !== 'none'} onPress={() => { setDialog(null); void controller.requestFriend(); }} />
        <Control label="Not now" onPress={() => setDialog(null)} />
      </View>
    </StorySheet>
    <StorySheet visible={dialog === 'respond' || dialog === 'remove'} title={dialog === 'respond' ? 'Buddy request' : 'Buddies'} onClose={() => setDialog(null)}>
      <Text style={s.note}>{dialog === 'respond' ? name + ' wants to be your travel buddy.' : 'You and ' + name + ' are buddies. Following is managed separately.'}</Text>
      {feedback}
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

function Control({ label, accessibilityLabel, disabled = false, selected = false, onPress, tab = false }: {
  label: string; accessibilityLabel?: string; disabled?: boolean; selected?: boolean; onPress: () => void; tab?: boolean;
}) {
  return <Pressable accessibilityRole={tab ? 'tab' : 'button'} accessibilityLabel={accessibilityLabel || label} accessibilityState={{ disabled, selected }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [s.control, selected && s.selected, disabled && s.disabled, pressed && s.pressed]}><Text style={s.controlText}>{label}</Text></Pressable>;
}
// Passport-stamp action: dashed ring + icon with the label under it. Filled with the accent when active. Labels are visual only.
function StampAction({ icon, label, accessibilityLabel, disabled = false, active = false, dot = false, onPress }: {
  icon: ComponentProps<typeof Feather>['name']; label: string; accessibilityLabel?: string; disabled?: boolean; active?: boolean; dot?: boolean; onPress: () => void;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel || label} accessibilityState={{ disabled, selected: active }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [s.stampButton, disabled && s.disabled, pressed && s.stampPressed]}>
    <View style={[s.stamp, active && s.stampActive]}><Feather name={icon} size={18} accessible={false} color={active ? '#FFFFFF' : theme.accent} />{dot && <View accessible={false} style={s.stampDot} />}</View>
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
  stampDot: { position: 'absolute', top: 1, right: 1, width: 9, height: 9, borderRadius: 5, backgroundColor: theme.accent, borderWidth: 1.5, borderColor: theme.surface },
  stampLabel: { color: theme.text, fontSize: 11, lineHeight: 14, fontWeight: '600', textAlign: 'center' },
  stampPressed: { opacity: 0.7, transform: [{ scale: 0.95 }] },
  control: { minHeight: 48, minWidth: 48, flexGrow: 1, paddingHorizontal: 10, paddingVertical: 9, justifyContent: 'center', alignItems: 'center', borderRadius: 14, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surface },
  controlText: { color: theme.text, fontSize: 12, lineHeight: 18, fontWeight: '600', textAlign: 'center' },
  selected: { backgroundColor: theme.lavender, borderColor: theme.accent }, disabled: { opacity: 0.55 }, pressed: { opacity: 0.7 },
  feedback: { gap: 5 }, progress: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  note: { color: theme.muted, fontSize: 12, lineHeight: 18 }, unread: { color: theme.accent, fontSize: 11, lineHeight: 16, fontWeight: '600' },
  list: { paddingTop: 10, paddingBottom: 20 }, personRow: { gap: 8, paddingVertical: 12, borderBottomWidth: 1, borderColor: theme.border },
  personHeading: { flexDirection: 'row', gap: 10, alignItems: 'center' }, personCopy: { flex: 1, minWidth: 0, gap: 2 },
  personName: { color: theme.text, fontSize: 14, lineHeight: 20, fontWeight: '600' },
  initial: { width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center', backgroundColor: theme.lavender },
  initialText: { color: theme.text, fontSize: 18, fontWeight: '600' }, rowActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
}));
