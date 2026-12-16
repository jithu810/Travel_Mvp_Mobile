import { useCallback, useEffect, useRef, useState } from 'react';
import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Action, colors, Message, ScreenHeader, ui } from '@/components/discovery/ui';
import { BrandedLoading } from '@/components/branded-loading';
import { useChatPort, useChatSignals, useChatUser } from '@/hooks/use-chat';
import { useBuddyScreen } from '@/hooks/use-journey-buddy';
import { darkPilotStyles } from '@/theme/dark-pilot';
import type { ChatConversation, ChatCursor, ChatFolder, ChatSummary } from '@/lib/chat/types';
import { messagesEnabled } from '@/lib/release-flags';

type ListState = { folder: ChatFolder; items: ChatConversation[]; cursor: ChatCursor | null; summary: ChatSummary | null; loading: boolean; more: boolean; error: string | null };
const empty = (folder: ChatFolder): ListState => ({ folder, items: [], cursor: null, summary: null, loading: true, more: false, error: null });

function when(value: string | null) {
  if (!value) return '';
  const date = new Date(value), now = new Date();
  return date.toDateString() === now.toDateString()
    ? date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleDateString([], { day: 'numeric', month: 'short' });
}

function Row({ item, onOpen }: { item: ChatConversation; onOpen: () => void }) {
  const s = styles;
  const unread = item.unreadCount > 0;
  const preview = item.state === 'blocked' ? 'Blocked' : item.lastMessage ? (item.lastMessage.mine ? 'You: ' : '') + item.lastMessage.preview : '';
  const status = item.state === 'pending' ? 'Waiting for a reply' : item.state === 'request' ? 'Wants to message you' : null;
  return <Pressable accessibilityRole="button" accessibilityLabel={'Chat with ' + item.peer.displayName + (unread ? ', ' + item.unreadCount + ' unread' : '')}
    onPress={onOpen} style={({ pressed }) => [s.row, pressed && s.pressed]}>
    <View accessible={false} style={s.avatar}><Text style={s.initial}>{(item.peer.displayName[0] || '?').toUpperCase()}</Text></View>
    <View style={s.body}>
      <View style={s.topLine}>
        <Text numberOfLines={1} style={[s.name, unread && s.strong]}>{item.peer.displayName}</Text>
        <Text style={s.time}>{when(item.lastMessageAt)}</Text>
      </View>
      <View style={s.topLine}>
        <Text numberOfLines={1} style={[s.preview, unread && s.strong]}>{status ?? preview}</Text>
        {unread && <View style={s.count}><Text style={s.countText}>{item.unreadCount > 99 ? '99+' : item.unreadCount}</Text></View>}
      </View>
    </View>
  </Pressable>;
}

// Release flag: with Messages off, deep links to /messages land on Home and no chat reads start.
export default function MessagesRoute() {
  return messagesEnabled() ? <MessagesScreen /> : <Redirect href="/" />;
}

function MessagesScreen() {
  const s = styles;
  const router = useRouter();
  const { userId, loading: sessionLoading } = useChatUser();
  const port = useChatPort();
  const [state, setState] = useState<ListState>(empty('chats'));
  const request = useRef<AbortController | null>(null);
  useBuddyScreen({ floating: true, suppressed: true });

  // Loads the first page of a folder (replacing the list) or the next page (appending).
  const load = useCallback((folder: ChatFolder, cursor: ChatCursor | null) => {
    if (!port) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setState(previous => ({ ...(cursor ? previous : { ...previous, folder, cursor: null, more: false }), loading: true, error: null }));
    port.list(folder, cursor, controller.signal).then(page => {
      if (controller.signal.aborted) return;
      setState(previous => ({ folder, items: cursor ? [...previous.items, ...page.items.filter(i => !previous.items.some(p => p.id === i.id))] : page.items,
        cursor: page.nextCursor, summary: page.summary, loading: false, more: Boolean(page.nextCursor), error: null }));
    }, (reason: unknown) => {
      if (controller.signal.aborted) return;
      setState(previous => ({ ...previous, loading: false, error: reason instanceof Error ? reason.message : 'Couldn’t load chats. Please retry.' }));
    });
  }, [port]);

  const folder = state.folder;
  useFocusEffect(useCallback(() => { load(folder, null); }, [load, folder]));
  useEffect(() => () => request.current?.abort(), []);
  // A live signal only says "something changed": reload the first page of the open folder.
  useChatSignals(useCallback(() => { load(folder, null); }, [load, folder]));

  if (sessionLoading) return <BrandedLoading message="Opening messages…" />;
  if (!userId) return <SafeAreaView style={ui.safe}><View style={ui.page}>
    <ScreenHeader title="Messages" />
    <View style={s.signedOut}>
      <Text style={s.signedOutTitle}>Log in to see your messages</Text>
      <Text style={s.signedOutBody}>Chat with travelers you meet on Journey. Your messages are only shown to you and the person you talk to.</Text>
      <Action label="Log in" onPress={() => router.push('/auth')} />
    </View>
  </View></SafeAreaView>;

  const requests = state.summary?.pendingRequests ?? 0;
  const tabs: { key: ChatFolder; label: string }[] = [{ key: 'chats', label: 'Chats' }, { key: 'requests', label: requests ? 'Requests (' + (requests > 99 ? '99+' : requests) + ')' : 'Requests' }];
  return <SafeAreaView style={ui.safe}><View style={ui.page}>
    <ScreenHeader title="Messages" />
    <View accessibilityRole="tablist" style={s.tabs}>
      {tabs.map(tab => <Pressable key={tab.key} accessibilityRole="tab" accessibilityState={{ selected: folder === tab.key }} accessibilityLabel={tab.label}
        onPress={() => { if (folder !== tab.key) { setState(empty(tab.key)); load(tab.key, null); } }} style={[s.tab, folder === tab.key && s.tabSelected]}>
        <Text style={[s.tabText, folder === tab.key && s.tabTextSelected]}>{tab.label}</Text>
      </Pressable>)}
    </View>
    {state.error && !state.items.length ? <Message title="Messages didn’t load" body={state.error} retry={() => load(folder, null)} />
      : <FlatList data={state.items} keyExtractor={item => item.id}
        renderItem={({ item }) => <Row item={item} onOpen={() => router.push({ pathname: '/chat/[id]', params: { id: item.id, name: item.peer.displayName } })} />}
        refreshControl={<RefreshControl refreshing={state.loading && state.items.length > 0 && !state.cursor} onRefresh={() => load(folder, null)} />}
        onEndReachedThreshold={0.4} onEndReached={() => { if (state.more && !state.loading) load(folder, state.cursor); }}
        ListEmptyComponent={state.loading ? <Text style={s.note}>Loading…</Text>
          : <Text style={s.note}>{folder === 'chats' ? 'No chats yet. Message a traveler from their profile.' : 'No message requests.'}</Text>}
        ListFooterComponent={state.error && state.items.length ? <Text style={s.note}>{state.error}</Text> : null}
        contentContainerStyle={s.list} />}
  </View></SafeAreaView>;
}

const styles = darkPilotStyles(StyleSheet.create({
  tabs: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 8 },
  tab: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, borderColor: colors.line, justifyContent: 'center' },
  tabSelected: { backgroundColor: colors.green, borderColor: colors.green },
  tabText: { fontSize: 14, fontWeight: '600', color: colors.ink },
  tabTextSelected: { color: colors.white },
  list: { paddingHorizontal: 16, paddingBottom: 24, gap: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingVertical: 8 },
  pressed: { opacity: 0.7 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.pale, alignItems: 'center', justifyContent: 'center' },
  initial: { fontSize: 18, fontWeight: '700', color: colors.ink },
  body: { flex: 1, minWidth: 0, gap: 2 },
  topLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flex: 1, fontSize: 16, color: colors.ink },
  preview: { flex: 1, fontSize: 14, color: colors.muted },
  strong: { fontWeight: '700', color: colors.ink },
  time: { fontSize: 12, color: colors.muted },
  count: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: '#D6453D', alignItems: 'center', justifyContent: 'center' },
  countText: { fontSize: 11, fontWeight: '700', color: '#FFFFFF' },
  // Starts below the floating Buddy control so the empty-state text is never covered.
  note: { paddingTop: 96, paddingBottom: 24, paddingHorizontal: 24, textAlign: 'center', fontSize: 14, lineHeight: 20, color: colors.muted },
  signedOut: { padding: 24, gap: 12 },
  signedOutTitle: { fontSize: 20, fontWeight: '700', color: colors.ink },
  signedOutBody: { fontSize: 15, lineHeight: 21, color: colors.muted },
}));
