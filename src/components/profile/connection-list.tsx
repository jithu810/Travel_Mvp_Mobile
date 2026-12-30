import { useRouter } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import type { useProfileConnections } from '@/hooks/use-profile-connections';
import type { ConnectionCommand, ConnectionItem } from '@/lib/connections/types';
import { darkPilotStyles } from '@/theme/dark-pilot';
import { theme } from '@/theme/mobile-theme';

type Connections = ReturnType<typeof useProfileConnections>;

/** Progress, errors and results of connection reads and writes. */
export function ConnectionFeedback({ connections }: { connections: Connections }) {
  const { controller } = connections;
  return <View style={s.feedback}>
    {(connections.loading || connections.busy) && <View style={s.progress}><ActivityIndicator color={theme.accent} /><Text style={s.note}>{connections.busy ? 'Checking the update…' : 'Checking connections…'}</Text></View>}
    {connections.error && <><Text accessibilityRole="alert" style={s.note}>{connections.error}</Text><Control label="Retry connections" disabled={connections.loading || !!connections.busy} onPress={() => { void controller.load(); }} /></>}
    {connections.message && <Text accessibilityLiveRegion="polite" style={s.note}>{connections.message}</Text>}
  </View>;
}

/** The open collection: people with their actions. Used by the profile sheets and the Notifications screen. */
export function ConnectionList({ connections, act, onLeave }: { connections: Connections; act: (peerId: string, command: ConnectionCommand) => void; onLeave?: () => void }) {
  const router = useRouter();
  const { controller, summary, collection } = connections, viewerId = connections.auth.session?.user.id ?? '';
  const blocked = !summary || connections.loading || !!connections.busy || connections.uncertain;
  const listBlocked = blocked || connections.listLoading || !!connections.listError;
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
        {person.username && <Control label="View profile" onPress={() => { onLeave?.(); router.push({ pathname: '/profile/[username]', params: { username: person.username! } }); }} />}
        {pendingActions(item)}
        {collection === 'friends' && item.status === 'accepted' && item.requestId && <Control label="Remove buddy" disabled={listBlocked} onPress={() => act(person.id, { action: 'remove', requestId: item.requestId! })} />}
        {collection === 'following' && item.revision !== null && <Control label="Unfollow" disabled={listBlocked} onPress={() => act(person.id, { action: 'follow', enabled: false, expectedRevision: item.revision! })} />}
        {collection === 'inbox' && item.readAt === null && <Control label="Mark as read" disabled={listBlocked} onPress={() => act(viewerId, { action: 'read', notificationIds: [item.id] })} />}
      </View>
    </View>;
  }
  return <>
    <ConnectionFeedback connections={connections} />
    <FlatList data={connections.items} keyExtractor={item => item.id} renderItem={renderItem} initialNumToRender={6} maxToRenderPerBatch={6} windowSize={3}
        contentContainerStyle={s.list} refreshing={connections.listLoading} onRefresh={() => controller.retryList()}
        ListEmptyComponent={connections.listLoading || connections.loading ? <ActivityIndicator color={theme.accent} accessibilityLabel="Loading connections" />
          : connections.listError ? <Text accessibilityRole="alert" style={s.note}>{connections.listError}</Text>
            : connections.error ? null : <Text style={s.note}>{collection === 'inbox' ? 'No notifications yet. Buddy requests appear here.' : 'Nothing here yet.'}</Text>}
        ListFooterComponent={<View style={s.feedback}>
          {connections.listError && <Control label="Retry collection" disabled={connections.listLoading || blocked} onPress={() => controller.retryList()} />}
          {connections.nextCursor && !connections.listError && <Control label="Load more" disabled={connections.listLoading || blocked} onPress={() => controller.more()} />}
        </View>} />
  </>;
}

export function Control({ label, accessibilityLabel, disabled = false, selected = false, onPress, tab = false }: {
  label: string; accessibilityLabel?: string; disabled?: boolean; selected?: boolean; onPress: () => void; tab?: boolean;
}) {
  return <Pressable accessibilityRole={tab ? 'tab' : 'button'} accessibilityLabel={accessibilityLabel || label} accessibilityState={{ disabled, selected }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [s.control, selected && s.selected, disabled && s.disabled, pressed && s.pressed]}><Text style={s.controlText}>{label}</Text></Pressable>;
}
const s = darkPilotStyles(StyleSheet.create({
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
