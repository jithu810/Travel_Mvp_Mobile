import Feather from '@expo/vector-icons/Feather';
import { useFocusEffect, useRouter } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { AppState, FlatList, Linking, Pressable, StyleSheet, Text, useWindowDimensions, View, type ViewToken } from 'react-native';
import type { useProfileConnections } from '@/hooks/use-profile-connections';
import { createSeenTracker } from '@/lib/connections/model';
import { dayGroup, timeAgo } from '@/lib/connections/time-ago';
import type { AppNotification, ConnectionCommand, ConnectionItem, InboxItem } from '@/lib/connections/types';
import { notificationLink } from '@/lib/notifications/links';
import { darkPilotStyles } from '@/theme/dark-pilot';
import { primaryControl, theme } from '@/theme/mobile-theme';

type Connections = ReturnType<typeof useProfileConnections>;
// Initials keep one colour per person. Same colours and rule as the website.
const tints = ['#4A35A0', '#1F4F94', '#6B4A12', '#24614C', '#7A2F5C'];

/**
 * Buddy and app notifications under day headings. Waiting requests and unread rows have a lighter background.
 * An unread row that stays on screen is marked as read by itself.
 */
export function NotificationList({ connections, act, header }: { connections: Connections; act: (peerId: string, command: ConnectionCommand) => void; header?: ReactNode }) {
  const router = useRouter();
  // With large text the time moves below the message, so names keep their width.
  const stacked = useWindowDimensions().fontScale >= 1.3;
  const { controller, summary, items, loading, listLoading, busy, error, listError, nextCursor, message } = connections;
  const viewerId = connections.auth.session?.user.id ?? '';
  const working = loading || listLoading || !!busy;
  const blocked = !summary || working || connections.uncertain || !!listError;
  const waiting = !error && !listError && !items.length && (!summary || working || connections.collection !== 'inbox');
  const retry = () => { if (summary) controller.retryList(); else void controller.load(); };

  const [seen] = useState(() => createSeenTracker());
  // Rows read here keep the dot's space, so their text does not move when the dot goes. A screen reader still hears
  // "New" there during this visit, as it may reach the row later than that.
  const [readHere, setReadHere] = useState<ReadonlySet<string>>(() => new Set());
  // Seen: 60% of the row is on screen, or a row taller than that covers 60% of the list.
  const [viewability] = useState(() => [{ itemVisiblePercentThreshold: 60 }, { viewAreaCoveragePercentThreshold: 60 }].map((viewabilityConfig, rule) => ({
    viewabilityConfig,
    onViewableItemsChanged: ({ viewableItems }: { viewableItems: ViewToken[] }) => seen.visible(rule, viewableItems.map(token => (token.item as InboxItem).id)),
  })));
  useFocusEffect(useCallback(() => {
    seen.setActive(AppState.currentState === 'active');
    const listener = AppState.addEventListener('change', next => seen.setActive(next === 'active'));
    return () => { listener.remove(); seen.setActive(false); };
  }, [seen]));
  useEffect(() => {
    seen.update({ loaded: items.length > 0, ready: !blocked && connections.collection === 'inbox',
      unread: items.filter(item => item.readAt === null).map(item => item.id),
      save: ids => { setReadHere(previous => new Set([...previous, ...ids])); act(viewerId, { action: 'read', notificationIds: ids }); } });
  });

  const metaOf = (item: InboxItem) => <View style={stacked ? s.metaStacked : s.meta}>
    <Text style={s.time}>{timeAgo(item.createdAt)}</Text>
    {item.readAt === null ? <View accessible accessibilityLabel="Unread" style={s.dot} /> : readHere.has(item.id) && <View accessible accessibilityLabel="New" style={s.dotSpace} />}
  </View>;

  function renderAppItem(item: AppNotification) {
    const unread = item.readAt === null, welcome = item.kind === 'welcome';
    const link = notificationLink(item.link), meta = metaOf(item);
    return <View style={[s.row, unread && s.fresh, !link && s.bare]}>
      <View style={s.heading}>
        <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[s.avatar, s.appIcon]}>
          <Feather name={welcome ? 'compass' : 'bell'} size={20} color="#FFFFFF" />
        </View>
        <View style={s.copy}>
          <View style={s.top}><Text style={s.name} numberOfLines={stacked ? undefined : 3}>{item.title}</Text>{!stacked && meta}</View>
          <Text style={[s.body, !unread && s.read]}>{item.body}</Text>
          {stacked && meta}
        </View>
      </View>
      {link && <View style={s.links}>
        <Link label={link.label} accessibilityLabel={link.label} onPress={() => {
          if (link.route) router.navigate(link.route);
          // No store app or browser to open it: stay here.
          else void Linking.openURL(link.url).catch(() => {});
        }} />
      </View>}
    </View>;
  }

  // A heading starts each day group; the list arrives newest first.
  function renderItem({ item, index }: { item: InboxItem; index: number }) {
    const row = item.person === null ? renderAppItem(item) : renderBuddyItem(item);
    const group = dayGroup(item.createdAt), previous = items[index - 1];
    if (previous && dayGroup(previous.createdAt) === group) return row;
    return <View><Text accessibilityRole="header" style={s.day}>{group}</Text>{row}</View>;
  }

  function renderBuddyItem(item: ConnectionItem) {
    const { person, requestId, revision } = item, name = person.displayName;
    const accepted = item.kind === 'friend_accepted', unread = item.readAt === null;
    const request = item.kind === 'friend_request' && item.status === 'pending' && requestId && revision !== null ? { requestId, expectedRevision: revision } : null;
    const meta = metaOf(item);
    return <View style={[s.row, (request || unread) && s.fresh, !person.username && s.bare]}>
      <View style={s.heading}>
        <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[s.avatar, { backgroundColor: tints[parseInt(person.id.slice(-2), 16) % tints.length] }]}>
          <Text maxFontSizeMultiplier={1.3} style={s.initial}>{Array.from(name)[0]?.toUpperCase()}</Text>
          {accepted && <View style={s.tick}><Feather name="check" size={11} color="#FFFFFF" /></View>}
        </View>
        <View style={s.copy}>
          <View style={s.top}><Text style={s.name} numberOfLines={2}>{name}</Text>{!stacked && meta}</View>
          {person.username && <Text style={s.username} numberOfLines={1}>@{person.username}</Text>}
          <Text style={[s.body, !unread && s.read]}>{accepted ? 'Accepted your buddy request.' : item.status === 'pending' ? 'Sent you a buddy request.' : 'This buddy request is no longer pending.'}</Text>
          {stacked && meta}
        </View>
      </View>
      {request && <View style={s.answers}>
        <Button label="Accept" accessibilityLabel={'Accept request from ' + name} primary disabled={blocked} onPress={() => act(person.id, { action: 'accept', ...request })} />
        <Button label="Decline" accessibilityLabel={'Decline request from ' + name} disabled={blocked} onPress={() => act(person.id, { action: 'decline', ...request })} />
      </View>}
      {person.username && <View style={s.links}>
        <Link label="View profile" accessibilityLabel={'View profile of ' + name} onPress={() => router.push({ pathname: '/profile/[username]', params: { username: person.username! } })} />
      </View>}
    </View>;
  }

  const status = busy ? 'Checking the update…' : waiting ? 'Loading notifications…' : message;
  const failure = error ?? listError;
  // `refreshing` stays false: a pull clears the list and shows the placeholder rows instead of a second spinner.
  return <FlatList data={items} keyExtractor={item => item.id} renderItem={renderItem} initialNumToRender={6} maxToRenderPerBatch={6} windowSize={3}
    extraData={readHere} viewabilityConfigCallbackPairs={viewability}
    contentContainerStyle={s.list} refreshing={false} onRefresh={retry}
    ListHeaderComponent={<View>
      {header}
      {status && <Text accessibilityLiveRegion="polite" style={s.status}>{status}</Text>}
      {failure && <View style={s.failure}><Text accessibilityRole="alert" style={s.body}>{failure}</Text>
        <Button label="Try again" disabled={working} onPress={retry} /></View>}
    </View>}
    ListEmptyComponent={waiting ? <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>{[0, 1, 2].map(value => <View key={value} style={s.placeholder}>
      <View style={s.placeholderAvatar} /><View style={s.placeholderCopy}><View style={s.placeholderName} /><View style={s.placeholderText} /></View>
    </View>)}</View> : failure || nextCursor ? null : <View style={[s.card, s.empty]}>
      <View style={s.bell}><Feather name="bell" size={22} color={theme.accent} /></View>
      <Text style={[s.body, s.read, s.emptyText]}>No notifications yet. Buddy requests and news appear here.</Text>
    </View>}
    ListFooterComponent={nextCursor && !failure ? <View style={s.more}><Button label={listLoading ? 'Loading…' : 'Load more'} disabled={blocked} onPress={() => controller.more()} /></View> : null} />;
}

type PressProps = { label: string; accessibilityLabel?: string; disabled?: boolean; onPress: () => void };
function Button({ label, accessibilityLabel = label, disabled = false, primary = false, onPress }: PressProps & { primary?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{ disabled }} disabled={disabled} hitSlop={4} onPress={onPress}
    style={({ pressed }) => [s.button, primary && s.primary, disabled && s.disabled, pressed && s.pressed]}><Text style={[s.buttonText, primary && s.primaryText]}>{label}</Text></Pressable>;
}
function Link({ label, accessibilityLabel, onPress }: PressProps) {
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} hitSlop={6} onPress={onPress}
    style={({ pressed }) => [s.link, pressed && s.pressed]}><Text style={s.linkText}>{label}</Text></Pressable>;
}

const s = darkPilotStyles(StyleSheet.create({
  list: { paddingTop: 10, paddingBottom: 20 },
  status: { color: theme.muted, fontSize: 13, lineHeight: 19, paddingBottom: 8, paddingHorizontal: 20 },
  failure: { gap: 10, alignItems: 'flex-start', paddingBottom: 12, paddingHorizontal: 20 },
  card: { padding: 12, paddingBottom: 4, marginVertical: 6, marginHorizontal: 16, borderRadius: 18, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surface },
  // Rows fill the screen edge to edge; new ones and waiting requests have a lighter background.
  row: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.border },
  fresh: { backgroundColor: theme.surface },
  day: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8, color: theme.muted, fontSize: 13, lineHeight: 18, fontWeight: '600' },
  heading: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  appIcon: { ...primaryControl, borderRadius: 20 }, bare: { paddingBottom: 10 },
  initial: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
  tick: { position: 'absolute', right: -4, bottom: -3, width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: theme.background, backgroundColor: '#2F7D5E', alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, minWidth: 0 }, top: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  name: { flex: 1, color: theme.text, fontSize: 14, lineHeight: 20, fontWeight: '600' },
  username: { color: theme.muted, fontSize: 12, lineHeight: 16 },
  body: { color: theme.text, fontSize: 13, lineHeight: 18, marginTop: 2 }, read: { color: theme.muted },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6 }, metaStacked: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  time: { color: theme.muted, fontSize: 12, lineHeight: 20 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accent }, dotSpace: { width: 8, height: 8 },
  answers: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  button: { flexGrow: 1, flexBasis: 120, minHeight: 40, paddingHorizontal: 16, paddingVertical: 8, alignItems: 'center', justifyContent: 'center', borderRadius: 24, borderWidth: 1, borderColor: theme.border },
  buttonText: { color: theme.text, fontSize: 13, lineHeight: 20, fontWeight: '600', textAlign: 'center' },
  primary: primaryControl, primaryText: { color: '#FFFFFF' },
  links: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 20, paddingLeft: 50 },
  link: { minWidth: 48, minHeight: 36, justifyContent: 'center' }, linkText: { color: theme.accent, fontSize: 13, lineHeight: 18, fontWeight: '500' },
  disabled: { opacity: 0.55 }, pressed: { opacity: 0.7 },
  placeholder: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, paddingVertical: 14 },
  placeholderAvatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: theme.inset }, placeholderCopy: { flex: 1, gap: 12, paddingTop: 6 },
  placeholderName: { width: '45%', height: 16, borderRadius: 8, backgroundColor: theme.inset }, placeholderText: { width: '70%', height: 12, borderRadius: 6, backgroundColor: theme.inset },
  empty: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 16 }, emptyText: { flex: 1, marginTop: 0 },
  bell: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.inset },
  more: { flexDirection: 'row', marginTop: 12, paddingHorizontal: 20 },
}));
