import Feather from '@expo/vector-icons/Feather';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { JourneyPhoto } from '@/components/discovery/journey-photo';
import { PopupSheet } from '@/components/popup-sheet';
import type { useProfileConnections } from '@/hooks/use-profile-connections';
import type { ConnectionCollection, ConnectionCommand, ConnectionItem, ConnectionPerson, InboxItem } from '@/lib/connections/types';
import { darkPilotStyles } from '@/theme/dark-pilot';
import { primaryControl, theme } from '@/theme/mobile-theme';

type Connections = ReturnType<typeof useProfileConnections>;
// Initials keep one colour per person, as in Notifications.
const tints = ['#4A35A0', '#1F4F94', '#6B4A12', '#24614C', '#7A2F5C'];
const emptyText: Record<ConnectionCollection, string> = {
  friends: 'No buddies yet. Open a traveller’s profile and tap Add buddy.', incoming: 'No requests waiting for you.',
  outgoing: 'No requests waiting for an answer.', following: 'You’re not following anyone yet. Open a traveller’s profile and tap Follow.', inbox: 'Nothing here yet.',
};

/** Progress, errors and results of connection reads and writes. */
export function ConnectionFeedback({ connections }: { connections: Connections }) {
  const { controller } = connections;
  return <View style={s.feedback}>
    {(connections.loading || connections.busy) && <View style={s.progress}><ActivityIndicator color={theme.accent} /><Text style={s.note}>{connections.busy ? 'Checking the update…' : 'Checking connections…'}</Text></View>}
    {connections.error && <><Text accessibilityRole="alert" style={s.note}>{connections.error}</Text><Control label="Retry connections" disabled={connections.loading || !!connections.busy} onPress={() => { void controller.load(); }} /></>}
    {connections.message && <Text accessibilityLiveRegion="polite" style={s.note}>{connections.message}</Text>}
  </View>;
}

/** The open collection: people with their actions. Used by the profile sheets; Notifications has its own list. */
export function ConnectionList({ connections, act, onLeave }: { connections: Connections; act: (peerId: string, command: ConnectionCommand) => void; onLeave?: () => void }) {
  const router = useRouter();
  const { controller, summary, collection } = connections;
  const blocked = !summary || connections.loading || !!connections.busy || connections.uncertain;
  // Removing a buddy needs a new request and their answer to undo, so it asks once.
  const [removing, setRemoving] = useState<{ person: ConnectionPerson; requestId: string } | null>(null);
  const listBlocked = blocked || connections.listLoading || !!connections.listError;
  function actions(item: ConnectionItem) {
    const { person, requestId, revision } = item, name = person.displayName;
    if (collection === 'following') return revision === null ? null
      : <RowButton label="Unfollow" accessibilityLabel={'Unfollow ' + name} disabled={listBlocked} onPress={() => act(person.id, { action: 'follow', enabled: false, expectedRevision: revision })} />;
    if (!requestId) return null;
    if (collection === 'friends') return item.status !== 'accepted' ? null
      : <RowButton label="Remove" accessibilityLabel={'Remove buddy ' + name} disabled={listBlocked} onPress={() => setRemoving({ person, requestId })} />;
    if (item.status !== 'pending' || revision === null) return null;
    const request = { requestId, expectedRevision: revision };
    if (collection === 'outgoing') return <RowButton label="Cancel" accessibilityLabel={'Cancel request to ' + name} disabled={listBlocked} onPress={() => act(person.id, { action: 'cancel', ...request })} />;
    if (collection !== 'incoming') return null;
    return <><RowButton label="Accept" accessibilityLabel={'Accept request from ' + name} primary disabled={listBlocked} onPress={() => act(person.id, { action: 'accept', ...request })} />
      <RowButton label="Decline" accessibilityLabel={'Decline request from ' + name} disabled={listBlocked} onPress={() => act(person.id, { action: 'decline', ...request })} /></>;
  }
  function renderItem({ item }: { item: InboxItem }) {
    // App notifications are only in the inbox, which has its own list.
    if (item.person === null) return null;
    const { username, displayName } = item.person;
    const copy = <><Avatar person={item.person} />
      <View style={s.personCopy}><Text style={s.personName} numberOfLines={2}>{displayName}</Text>
        {username && <Text style={s.note} numberOfLines={1}>@{username}</Text>}
      </View></>;
    // The photo and name open the profile. With large text the buttons move to the next line.
    return <View style={s.personRow}>
      {username ? <Pressable accessibilityRole="button" accessibilityLabel={'View profile of ' + displayName} style={({ pressed }) => [s.person, pressed && s.pressed]}
        onPress={() => { onLeave?.(); router.push({ pathname: '/profile/[username]', params: { username } }); }}>{copy}</Pressable> : <View style={s.person}>{copy}</View>}
      <View style={s.rowActions}>{actions(item)}</View>
    </View>;
  }
  return <>
    <ConnectionFeedback connections={connections} />
    <FlatList data={connections.items} keyExtractor={item => item.id} renderItem={renderItem} initialNumToRender={6} maxToRenderPerBatch={6} windowSize={3}
        contentContainerStyle={s.list} refreshing={connections.listLoading} onRefresh={() => controller.retryList()}
        ListEmptyComponent={connections.listLoading || connections.loading ? <ActivityIndicator color={theme.accent} accessibilityLabel="Loading connections" />
          : connections.listError ? <Text accessibilityRole="alert" style={s.note}>{connections.listError}</Text>
            : connections.error ? null : <View style={s.empty}>
              <View style={s.emptyIcon}><Feather name={collection === 'following' ? 'compass' : 'users'} size={24} accessible={false} color={theme.accent} /></View>
              <Text style={s.emptyText}>{emptyText[collection ?? 'inbox']}</Text></View>}
        ListFooterComponent={<View style={s.feedback}>
          {connections.listError && <Control label="Retry collection" disabled={connections.listLoading || blocked} onPress={() => controller.retryList()} />}
          {connections.nextCursor && !connections.listError && <Control label="Load more" disabled={connections.listLoading || blocked} onPress={() => controller.more()} />}
        </View>} />
    <PopupSheet visible={removing !== null && collection === 'friends'} title="Remove buddy?" buddyLine={(removing?.person.displayName ?? 'They') + ' will need to accept a new request to be your buddy again.'} onClose={() => setRemoving(null)}>
      <View style={s.answers}>
        <Control label="Keep buddy" onPress={() => setRemoving(null)} />
        <Control label="Remove buddy" disabled={listBlocked} onPress={() => { if (removing) act(removing.person.id, { action: 'remove', requestId: removing.requestId }); setRemoving(null); }} />
      </View>
    </PopupSheet>
  </>;
}

// Only ready web links are shown; a stored path or a photo that fails shows the initial.
function Avatar({ person }: { person: ConnectionPerson }) {
  const initial = <View style={[s.initial, { backgroundColor: tints[parseInt(person.id.slice(-2), 16) % tints.length] }]}><Text maxFontSizeMultiplier={1.3} style={s.initialText}>{Array.from(person.displayName)[0]?.toUpperCase()}</Text></View>;
  return <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={s.avatar}>
    {person.avatar?.startsWith('https://') ? <JourneyPhoto uri={person.avatar} ratio={1} thumbnail label={person.displayName} fallback={initial} /> : initial}
  </View>;
}
function RowButton({ label, accessibilityLabel, disabled, primary = false, onPress }: { label: string; accessibilityLabel: string; disabled: boolean; primary?: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{ disabled }} disabled={disabled} hitSlop={4} onPress={onPress}
    style={({ pressed }) => [s.rowButton, primary && s.primary, disabled && s.disabled, pressed && s.pressed]}><Text style={s.rowButtonText}>{label}</Text></Pressable>;
}

export function Control({ label, accessibilityLabel, disabled = false, selected = false, onPress, tab = false }: {
  label: string; accessibilityLabel?: string; disabled?: boolean; selected?: boolean; onPress: () => void; tab?: boolean;
}) {
  return <Pressable accessibilityRole={tab ? 'tab' : 'button'} accessibilityLabel={accessibilityLabel || label} accessibilityState={{ disabled, selected }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [s.control, tab && s.tab, selected && s.selected, disabled && s.disabled, pressed && s.pressed]}><Text style={s.controlText}>{label}</Text></Pressable>;
}
const s = darkPilotStyles(StyleSheet.create({
  control: { minHeight: 48, minWidth: 48, flexGrow: 1, paddingHorizontal: 10, paddingVertical: 9, justifyContent: 'center', alignItems: 'center', borderRadius: 14, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surface },
  controlText: { color: theme.text, fontSize: 12, lineHeight: 18, fontWeight: '600', textAlign: 'center' },
  // Tabs sit inside one rounded bar (`tabs` in profile-connections.tsx).
  tab: { flexBasis: 0, borderRadius: 13, borderColor: 'transparent', backgroundColor: 'transparent' },
  selected: { backgroundColor: theme.lavender, borderColor: theme.accent }, disabled: { opacity: 0.55 }, pressed: { opacity: 0.7 },
  feedback: { gap: 5 }, progress: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  note: { color: theme.muted, fontSize: 12, lineHeight: 18 },
  list: { paddingTop: 8, paddingBottom: 20 },
  personRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', columnGap: 10, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.border },
  person: { flexGrow: 1, flexShrink: 1, flexBasis: 180, minWidth: 0, minHeight: 56, flexDirection: 'row', gap: 12, alignItems: 'center' }, personCopy: { flex: 1, minWidth: 0 },
  personName: { color: theme.text, fontSize: 15, lineHeight: 21, fontWeight: '600' },
  avatar: { width: 48, height: 48, borderRadius: 24, overflow: 'hidden', backgroundColor: theme.inset },
  initial: { flex: 1, minHeight: 48, justifyContent: 'center', alignItems: 'center' }, initialText: { color: '#FFFFFF', fontSize: 19, fontWeight: '600' },
  answers: { flexDirection: 'row', gap: 8 },
  rowActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 },
  rowButton: { minWidth: 84, minHeight: 40, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center', borderRadius: 14, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surface },
  rowButtonText: { color: theme.text, fontSize: 13, lineHeight: 20, fontWeight: '600' }, primary: { ...primaryControl, borderRadius: 14 },
  empty: { alignItems: 'center', gap: 14, paddingTop: 56, paddingHorizontal: 24 },
  emptyIcon: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.inset },
  emptyText: { color: theme.muted, fontSize: 14, lineHeight: 21, textAlign: 'center' },
}));
