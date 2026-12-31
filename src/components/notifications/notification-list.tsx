import Feather from '@expo/vector-icons/Feather';
import { useRouter } from 'expo-router';
import { FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { useProfileConnections } from '@/hooks/use-profile-connections';
import { timeAgo } from '@/lib/connections/time-ago';
import type { ConnectionCommand, ConnectionItem } from '@/lib/connections/types';
import { darkPilotStyles } from '@/theme/dark-pilot';
import { primaryControl, theme } from '@/theme/mobile-theme';

type Connections = ReturnType<typeof useProfileConnections>;
// Initials keep one colour per person. Same colours and rule as the website.
const tints = ['#4A35A0', '#1F4F94', '#6B4A12', '#24614C', '#7A2F5C'];

/** Buddy requests and accepted requests. Requests waiting for an answer are raised; the rest stay flat. */
export function NotificationList({ connections, act }: { connections: Connections; act: (peerId: string, command: ConnectionCommand) => void }) {
  const router = useRouter();
  // With large text the time moves below the message, so names keep their width.
  const stacked = useWindowDimensions().fontScale >= 1.3;
  const { controller, summary, items, loading, listLoading, busy, error, listError, nextCursor, message } = connections;
  const viewerId = connections.auth.session?.user.id ?? '';
  const working = loading || listLoading || !!busy;
  const blocked = !summary || working || connections.uncertain || !!listError;
  const waiting = !error && !listError && !items.length && (!summary || working || connections.collection !== 'inbox');
  const retry = () => { if (summary) controller.retryList(); else void controller.load(); };

  function renderItem({ item }: { item: ConnectionItem }) {
    const { person, requestId, revision } = item, name = person.displayName;
    const accepted = item.kind === 'friend_accepted', unread = item.readAt === null;
    const request = item.kind === 'friend_request' && item.status === 'pending' && requestId && revision !== null ? { requestId, expectedRevision: revision } : null;
    const meta = <View style={stacked ? s.metaStacked : s.meta}>
      <Text style={s.time}>{timeAgo(item.createdAt)}</Text>
      {unread && <View style={s.unread}><View style={s.dot} /><Text style={s.unreadText}>Unread</Text></View>}
    </View>;
    return <View style={request ? s.card : s.row}>
      <View style={s.heading}>
        <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[s.avatar, { backgroundColor: tints[parseInt(person.id.slice(-2), 16) % tints.length] }]}>
          <Text maxFontSizeMultiplier={1.3} style={s.initial}>{Array.from(name)[0]?.toUpperCase()}</Text>
          {accepted && <View style={s.tick}><Feather name="check" size={11} color="#FFFFFF" /></View>}
        </View>
        <View style={s.copy}>
          <Text style={s.name} numberOfLines={2}>{name}</Text>
          {person.username && <Text style={s.username} numberOfLines={1}>@{person.username}</Text>}
          <Text style={[s.body, !unread && s.read]}>{accepted ? 'Accepted your buddy request.' : item.status === 'pending' ? 'Sent you a buddy request.' : 'This buddy request is no longer pending.'}</Text>
          {stacked && meta}
        </View>
        {!stacked && meta}
      </View>
      {request && <View style={s.answers}>
        <Button label="Accept" accessibilityLabel={'Accept request from ' + name} primary disabled={blocked} onPress={() => act(person.id, { action: 'accept', ...request })} />
        <Button label="Decline" accessibilityLabel={'Decline request from ' + name} disabled={blocked} onPress={() => act(person.id, { action: 'decline', ...request })} />
      </View>}
      <View style={s.links}>
        {person.username && <Link label="View profile" accessibilityLabel={'View profile of ' + name} onPress={() => router.push({ pathname: '/profile/[username]', params: { username: person.username! } })} />}
        {unread && <Link label="Mark as read" accessibilityLabel={'Mark as read, notification from ' + name} disabled={blocked} onPress={() => act(viewerId, { action: 'read', notificationIds: [item.id] })} />}
      </View>
    </View>;
  }

  const status = busy ? 'Checking the update…' : waiting ? 'Loading notifications…' : message;
  const failure = error ?? listError;
  // `refreshing` stays false: a pull clears the list and shows the placeholder rows instead of a second spinner.
  return <FlatList data={items} keyExtractor={item => item.id} renderItem={renderItem} initialNumToRender={6} maxToRenderPerBatch={6} windowSize={3}
    contentContainerStyle={s.list} refreshing={false} onRefresh={retry}
    ListHeaderComponent={<View>
      {status && <Text accessibilityLiveRegion="polite" style={s.status}>{status}</Text>}
      {failure && <View style={s.failure}><Text accessibilityRole="alert" style={s.body}>{failure}</Text>
        <Button label="Try again" disabled={working} onPress={retry} /></View>}
    </View>}
    ListEmptyComponent={waiting ? <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>{[0, 1, 2].map(value => <View key={value} style={s.placeholder}>
      <View style={s.placeholderAvatar} /><View style={s.placeholderCopy}><View style={s.placeholderName} /><View style={s.placeholderText} /></View>
    </View>)}</View> : failure ? null : <View style={[s.card, s.empty]}>
      <View style={s.bell}><Feather name="bell" size={22} color={theme.accent} /></View>
      <Text style={[s.body, s.read, s.emptyText]}>No notifications yet. Buddy requests appear here.</Text>
    </View>}
    ListFooterComponent={nextCursor && !failure ? <View style={s.more}><Button label={listLoading ? 'Loading…' : 'Load more'} disabled={blocked} onPress={() => controller.more()} /></View> : null} />;
}

type PressProps = { label: string; accessibilityLabel?: string; disabled?: boolean; onPress: () => void };
function Button({ label, accessibilityLabel = label, disabled = false, primary = false, onPress }: PressProps & { primary?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [s.button, primary && s.primary, disabled && s.disabled, pressed && s.pressed]}><Text style={[s.buttonText, primary && s.primaryText]}>{label}</Text></Pressable>;
}
function Link({ label, accessibilityLabel, disabled = false, onPress }: PressProps) {
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [s.link, disabled && s.disabled, pressed && s.pressed]}><Text style={s.linkText}>{label}</Text></Pressable>;
}

const s = darkPilotStyles(StyleSheet.create({
  list: { paddingTop: 10, paddingBottom: 20 },
  status: { color: theme.muted, fontSize: 13, lineHeight: 19, paddingBottom: 8 },
  failure: { gap: 10, alignItems: 'flex-start', paddingBottom: 12 },
  card: { padding: 16, paddingBottom: 4, marginBottom: 12, borderRadius: 22, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surface },
  row: { paddingHorizontal: 16, paddingTop: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.border },
  heading: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  avatar: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  initial: { color: '#FFFFFF', fontSize: 19, fontWeight: '600' },
  tick: { position: 'absolute', right: -4, bottom: -3, width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: theme.background, backgroundColor: '#2F7D5E', alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, minWidth: 0 },
  name: { color: theme.text, fontSize: 16, lineHeight: 22, fontWeight: '600' },
  username: { color: theme.muted, fontSize: 13, lineHeight: 19 },
  body: { color: theme.text, fontSize: 14, lineHeight: 20, marginTop: 3 }, read: { color: theme.muted },
  meta: { alignItems: 'flex-end' }, metaStacked: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, marginTop: 4 },
  time: { color: theme.muted, fontSize: 12, lineHeight: 20 },
  unread: { flexDirection: 'row', alignItems: 'center', gap: 5 }, dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: theme.accent },
  unreadText: { color: theme.accent, fontSize: 12, lineHeight: 20, fontWeight: '600' },
  answers: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  button: { flexGrow: 1, flexBasis: 120, minHeight: 48, paddingHorizontal: 20, paddingVertical: 10, alignItems: 'center', justifyContent: 'center', borderRadius: 24, borderWidth: 1, borderColor: theme.border },
  buttonText: { color: theme.text, fontSize: 14, lineHeight: 20, fontWeight: '600', textAlign: 'center' },
  primary: primaryControl, primaryText: { color: '#FFFFFF' },
  links: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 22, paddingLeft: 60 },
  link: { minWidth: 48, minHeight: 48, justifyContent: 'center' }, linkText: { color: theme.accent, fontSize: 14, lineHeight: 20, fontWeight: '500' },
  disabled: { opacity: 0.55 }, pressed: { opacity: 0.7 },
  placeholder: { flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
  placeholderAvatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: theme.inset }, placeholderCopy: { flex: 1, gap: 12, paddingTop: 6 },
  placeholderName: { width: '45%', height: 16, borderRadius: 8, backgroundColor: theme.inset }, placeholderText: { width: '70%', height: 12, borderRadius: 6, backgroundColor: theme.inset },
  empty: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 16 }, emptyText: { flex: 1, marginTop: 0 },
  bell: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.inset },
  more: { flexDirection: 'row', marginTop: 12 },
}));
