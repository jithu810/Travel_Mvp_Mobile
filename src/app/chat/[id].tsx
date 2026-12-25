import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Alert, AppState, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { ChatMenu } from '@/components/chat/chat-menu';
import { findChatById, findChatWithPeer } from '@/lib/chat/start';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, Message, ScreenHeader, ui } from '@/components/discovery/ui';
import { BrandedLoading } from '@/components/branded-loading';
import { DayBreak, LogbookEntry, TypingPin } from '@/components/chat/logbook';
import { useChatPort, useChatSignals, useChatUser } from '@/hooks/use-chat';
import { useBuddyScreen } from '@/hooks/use-journey-buddy';
import { supabase } from '@/lib/supabase/client';
import { idsAvailable, randomUUID } from '@/lib/create/id';
import { isJourneyId } from '@/lib/discovery/model';
import { changeChatBlock } from '@/lib/safety/blocked-list';
import { displayMessages, maxMessageLength, messageProblem, outboxItem } from '@/lib/chat/model';
import { createOutboxSender } from '@/lib/chat/outbox';
import { chatOutbox } from '@/lib/chat/outbox-store';
import { joinTyping } from '@/lib/chat/realtime';
import { buildThread, type ThreadEntry } from '@/lib/chat/thread';
import type { ChatCommand, ChatMessage, ChatMessagePage, ChatReportReason, ChatState, OutboxItem } from '@/lib/chat/types';
import { darkPilotStyles } from '@/theme/dark-pilot';
import { messagesEnabled } from '@/lib/release-flags';

// One chat in the route-logbook style. Message text is only ever shown here, never logged.
type Thread = { items: ChatMessage[]; state: ChatState | null; hasMore: boolean; peerReadSeq: number | null; lastReadSeq: number; loading: boolean; older: boolean; error: string | null };
const start: Thread = { items: [], state: null, hasMore: false, peerReadSeq: null, lastReadSeq: 0, loading: true, older: false, error: null };
const pageSize = 50, newerLimit = 100;

function merge(existing: ChatMessage[], incoming: ChatMessage[]) {
  const byId = new Map(existing.map(message => [message.id, message]));
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort((a, b) => a.seq - b.seq);
}

// Latest page: merge when it joins what we have, replace when there is a gap in between.
function applyLatest(previous: Thread, page: ChatMessagePage): Thread {
  const newestKept = previous.items.at(-1)?.seq ?? 0, oldestNew = page.items[0]?.seq ?? 0;
  const gap = previous.items.length > 0 && page.items.length > 0 && newestKept < oldestNew - 1;
  const items = gap ? page.items : merge(previous.items, page.items);
  return { ...previous, items, hasMore: gap || !previous.items.length ? page.hasMore : previous.hasMore, state: page.state,
    peerReadSeq: page.peerReadSeq, lastReadSeq: Math.max(previous.lastReadSeq, page.lastReadSeq), loading: false, error: null };
}

// Release flag: with Messages off, deep links to /chat/<id> land on Home and no chat reads start.
export default function ChatRoute() {
  return messagesEnabled() ? <ChatScreen /> : <Redirect href="/" />;
}

function ChatScreen() {
  const s = styles;
  const insets = useSafeAreaInsets();
  const router = useRouter();
  // /chat/<conversationId>, or /chat/new?target=<userId> when starting from someone's profile.
  // Optional draft = text placed in the composer (e.g. "Send in chat" from a journey); never sent by itself.
  const params = useLocalSearchParams<{ id?: string; name?: string; target?: string; draft?: string }>();
  const id = typeof params.id === 'string' && isJourneyId(params.id) ? params.id : null;
  const target = !id && params.id === 'new' && typeof params.target === 'string' && isJourneyId(params.target) ? params.target.toLowerCase() : null;
  // The name only labels the screen; what the server returns decides access.
  const peerName = (typeof params.name === 'string' && params.name.trim().slice(0, 100)) || 'Traveler';
  const draftParam = typeof params.draft === 'string' ? params.draft.slice(0, maxMessageLength) : '';
  const { userId, loading: sessionLoading } = useChatUser();
  const port = useChatPort();
  const [thread, setThread] = useState<Thread>(start);
  const [outbox, setOutbox] = useState<OutboxItem[]>([]);
  const [draft, setDraft] = useState(draftParam);
  // New chat: first look for an existing conversation with this person.
  const [fresh, setFresh] = useState<'checking' | 'new' | 'error'>('checking');
  const [menuOpen, setMenuOpen] = useState(false);
  const [acting, setActing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const targetRef = useRef(target);
  useEffect(() => { targetRef.current = target; }, [target]);
  const [problem, setProblem] = useState<string | null>(null);
  const [peerTyping, setPeerTyping] = useState(false);
  const [readTick, setReadTick] = useState(0);
  const current = useRef(thread);
  const sender = useRef<ReturnType<typeof createOutboxSender> | null>(null);
  const typing = useRef<{ typing(): void; leave(): void } | null>(null);
  const latestRequest = useRef<AbortController | null>(null), olderRequest = useRef<AbortController | null>(null);
  const focused = useRef(false), readSent = useRef(0);
  const jumpToLatest = useRef<(() => void) | null>(null);
  useEffect(() => { current.current = thread; }, [thread]);
  useBuddyScreen({ floating: true, suppressed: true });

  // 'latest' = newest page; 'newer' = only what arrived after the newest message we hold.
  const fetchPage = useCallback((mode: 'latest' | 'newer') => {
    if (!port || !id) return;
    const after = mode === 'newer' ? current.current.items.at(-1)?.seq ?? null : null;
    latestRequest.current?.abort();
    const controller = new AbortController();
    latestRequest.current = controller;
    port.messages(id, after !== null ? { after, limit: newerLimit } : { limit: pageSize }, controller.signal).then(page => {
      if (controller.signal.aborted) return;
      if (after === null) { setThread(previous => applyLatest(previous, page)); return; }
      setThread(previous => ({ ...previous, items: merge(previous.items, page.items), state: page.state, peerReadSeq: page.peerReadSeq,
        lastReadSeq: Math.max(previous.lastReadSeq, page.lastReadSeq), loading: false, error: null }));
      // A long time away: jump to the newest page instead of paging forward.
      if (page.items.length >= newerLimit) setTimeout(() => jumpToLatest.current?.(), 0);
    }, (reason: unknown) => {
      if (controller.signal.aborted) return;
      setThread(previous => ({ ...previous, loading: false, error: reason instanceof Error ? reason.message : 'Couldn’t load this chat. Please retry.' }));
    });
  }, [port, id]);
  useEffect(() => { jumpToLatest.current = () => fetchPage('latest'); }, [fetchPage]);

  const loadOlder = useCallback(() => {
    const t = current.current;
    if (!port || !id || !t.hasMore || t.older || !t.items.length) return;
    const controller = new AbortController();
    olderRequest.current = controller;
    setThread(previous => ({ ...previous, older: true }));
    port.messages(id, { before: t.items[0].seq, limit: pageSize }, controller.signal).then(page => {
      if (!controller.signal.aborted) setThread(previous => ({ ...previous, items: merge(page.items, previous.items), hasMore: page.hasMore, older: false }));
    }, () => { if (!controller.signal.aborted) setThread(previous => ({ ...previous, older: false })); });
  }, [port, id]);

  useFocusEffect(useCallback(() => {
    focused.current = true; fetchPage('latest'); setReadTick(n => n + 1);
    return () => { focused.current = false; };
  }, [fetchPage]));
  useEffect(() => () => { latestRequest.current?.abort(); olderRequest.current?.abort(); }, []);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', next => { if (next === 'active' && focused.current) { fetchPage('newer'); setReadTick(n => n + 1); } });
    return () => subscription.remove();
  }, [fetchPage]);

  // Signals carry ids + seq only: refetch to get the text.
  const live = useChatSignals(useCallback(signal => {
    if (signal.conversationId !== id) return;
    fetchPage(signal.event === 'chat.state' ? 'latest' : 'newer');
  }, [id, fetchPage]));
  const wasLive = useRef(live);
  useEffect(() => { if (live === 'live' && wasLive.current !== 'live' && current.current.items.length) fetchPage('newer'); wasLive.current = live; }, [live, fetchPage]);

  // Mark read up to the newest message while the chat is open and the app is in front.
  useEffect(() => {
    const newest = thread.items.at(-1)?.seq ?? 0;
    if (!port || !id || !focused.current || AppState.currentState !== 'active' || thread.state !== 'active') return;
    if (newest <= thread.lastReadSeq || newest <= readSent.current) return;
    const before = readSent.current;
    readSent.current = newest;
    const controller = new AbortController();
    port.mutate({ action: 'read', conversationId: id, upToSeq: newest }, controller.signal).then(result => {
      if (result.kind === 'read') setThread(previous => ({ ...previous, lastReadSeq: Math.max(previous.lastReadSeq, result.lastReadSeq) }));
    }, () => { if (readSent.current === newest) readSent.current = before; });
  }, [port, id, thread.items, thread.lastReadSeq, thread.state, readTick]);

  // New chat from a profile: open the existing conversation with this person if there is one.
  useEffect(() => {
    if (!target || !port) return;
    const controller = new AbortController();
    findChatWithPeer(port, target, controller.signal).then(found => {
      if (controller.signal.aborted) return;
      if (found) router.replace({ pathname: '/chat/[id]', params: { id: found.id, name: peerName, ...(draftParam ? { draft: draftParam } : {}) } });
      else setFresh('new');
    }, () => { if (!controller.signal.aborted) setFresh('error'); });
    return () => controller.abort();
  }, [target, port, router, peerName, draftParam]);

  // Unsent messages: kept on this phone and retried with the same id until the server confirms.
  useEffect(() => {
    if (!port || !userId) return;
    const next = createOutboxSender(port, chatOutbox, userId, setOutbox, (conversationId, _clientMsgId, message) => {
      // First message of a new chat: the server made the conversation, so move to its real address.
      if (targetRef.current && !id) { router.replace({ pathname: '/chat/[id]', params: { id: conversationId, name: peerName } }); return; }
      if (conversationId !== id) return;
      setThread(previous => ({ ...previous, items: merge(previous.items, [message]) }));
    });
    sender.current = next;
    void next.flush();
    return () => { next.stop(); if (sender.current === next) sender.current = null; };
  }, [port, userId, id, router, peerName]);

  // Typing only while the chat is active; leave on any state change or when the screen closes.
  useEffect(() => {
    if (!supabase || !id || thread.state !== 'active') return;
    let closed = false, handle: { typing(): void; leave(): void } | null = null;
    joinTyping(supabase, id, setPeerTyping).then(joined => { if (closed) joined.leave(); else { handle = joined; typing.current = joined; } }).catch(() => {});
    return () => { closed = true; handle?.leave(); typing.current = null; setPeerTyping(false); };
  }, [id, thread.state]);

  const origin = process.env.EXPO_PUBLIC_SITE_URL;
  // Only this chat's unsent messages (a new chat shows the ones addressed to this person).
  const mine = useMemo(() => outbox.filter(item => id ? item.conversationId === id : 'targetId' in item && item.targetId === target), [outbox, id, target]);
  const entries = useMemo(() => buildThread(displayMessages(thread.items, mine, id), thread.peerReadSeq, origin, new Date()).reverse(), [thread.items, thread.peerReadSeq, mine, id, origin]);

  const newChat = Boolean(target && fresh === 'new');
  const iSentFirst = newChat ? mine.length > 0 : thread.state === 'pending' && thread.items.some(message => message.mine);
  const closedState = thread.state === 'blocked' || thread.state === 'declined' || thread.state === 'none';
  const canWrite = newChat ? !iSentFirst : Boolean(id && !closedState && !iSentFirst && thread.state !== null);

  function send() {
    const body = draft.trim();
    const issue = messageProblem(body);
    if (issue) { setProblem(issue); return; }
    if (!idsAvailable) { setProblem('Sending needs a newer app build.'); return; }
    const to = id ? { conversationId: id } : target && newChat ? { targetId: target } : null;
    if (!to || !sender.current) { setProblem('Chat is still opening. Please retry.'); return; }
    setProblem(null); setDraft('');
    void sender.current.add(outboxItem(to, body, randomUUID(), new Date()));
  }

  // Accept / decline / block / unblock / report. Every one is the person's own tap; the server decides.
  const run = useCallback(async (command: ChatCommand) => {
    if (!port) return false;
    setActing(true); setActionError(null);
    try {
      const change = () => port.mutate(command, new AbortController().signal);
      // Keeps blocked journeys hidden in step with a block made from this chat.
      if ((command.action === 'block' || command.action === 'unblock') && userId && id) {
        await changeChatBlock(userId, command.action === 'block', async () => {
          const peer = (await findChatById(port, id, new AbortController().signal))?.peer;
          return peer?.id ? { id: peer.id, username: peer.username, displayName: peer.displayName, blockedAt: null } : null;
        }, change);
      } else await change();
      fetchPage('latest'); return true;
    }
    catch (reason) { setActionError(reason instanceof Error ? reason.message : 'Couldn’t update this chat. Please retry.'); return false; }
    finally { setActing(false); }
  }, [port, fetchPage, userId, id]);
  const accept = () => { if (id) void run({ action: 'accept', conversationId: id }); };
  const decline = () => {
    if (!id) return;
    Alert.alert('Decline this request?', peerName + ' won’t be told. The chat moves out of your requests.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Decline', style: 'destructive', onPress: () => { void run({ action: 'decline', conversationId: id }).then(done => { if (done) router.back(); }); } },
    ]);
  };
  const block = () => { if (!id) return Promise.resolve(false); typing.current?.leave(); typing.current = null; return run({ action: 'block', conversationId: id }); };
  const unblock = () => id ? run({ action: 'unblock', conversationId: id }) : Promise.resolve(false);
  const report = (reason: ChatReportReason, details: string | null) => id ? run({ action: 'report', conversationId: id, reason, details }) : Promise.resolve(false);
  const retry = useCallback((key: string) => { void sender.current?.retry(key); }, []);
  const discard = useCallback((key: string) => { void sender.current?.discard(key); }, []);
  const renderItem = useCallback(({ item }: { item: ThreadEntry }) => item.kind === 'day' ? <DayBreak label={item.label} />
    : <LogbookEntry entry={item} peerName={peerName} onRetry={retry} onDiscard={discard} />, [peerName, retry, discard]);

  if (sessionLoading) return <BrandedLoading message="Opening chat…" />;
  if (!userId) return <SafeAreaView style={ui.safe}><View style={ui.page}><ScreenHeader title="Chat" back />
    <Message title="Log in to chat" body="Sign in to see this conversation." /></View></SafeAreaView>;
  if (!id && !target) return <SafeAreaView style={ui.safe}><View style={ui.page}><ScreenHeader title="Chat" back />
    <View style={s.messageBox}><Message title="Chat unavailable" body="This conversation link isn’t valid." /></View></View></SafeAreaView>;
  if (target && fresh === 'checking') return <BrandedLoading message="Opening chat…" />;
  if (target && fresh === 'error') return <SafeAreaView style={ui.safe}><View style={ui.page}><ScreenHeader title={peerName} back compact />
    <View style={s.messageBox}><Message title="Chat didn’t open" body="Couldn’t check your chats. Go back and try again." /></View></View></SafeAreaView>;

  const banner = newChat ? (iSentFirst ? 'Sending your first message to ' + peerName + '…' : 'Your first message reaches ' + peerName + ' as a message request.')
    : thread.state === 'request' ? peerName + ' wants to message you. Replying also accepts.'
    : thread.state === 'pending' ? (iSentFirst ? 'Waiting for ' + peerName + ' to reply. You can send more once they answer.' : 'Say hello to ' + peerName + '.')
    : thread.state === 'blocked' ? 'You blocked this chat. Unblock it from ⋯ to send messages.'
    : thread.state === 'declined' ? 'This chat request was declined.' : null;
  const counter = [...draft].length;
  const menu = id && thread.state && thread.state !== 'none'
    ? <Pressable accessibilityRole="button" accessibilityLabel="Chat options" onPress={() => { setActionError(null); setMenuOpen(true); }} style={({ pressed }) => [s.menuButton, pressed && s.sendDim]}>
      <Text style={s.menuText}>⋯</Text></Pressable> : undefined;

  return <SafeAreaView edges={['top', 'left', 'right']} style={ui.safe}>
    <KeyboardAvoidingView style={s.fill} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={Platform.OS === 'ios' ? insets.top : 0}>
      <View style={ui.page}>
        <ScreenHeader title={peerName} back compact right={menu} />
        {banner && <View accessibilityLiveRegion="polite" style={s.banner}>
          <Text style={s.bannerText}>{banner}</Text>
          {thread.state === 'request' && !newChat && <View style={s.bannerActions}>
            <Pressable accessibilityRole="button" accessibilityLabel={'Accept chat request from ' + peerName} disabled={acting} onPress={accept} style={({ pressed }) => [s.accept, (acting || pressed) && s.sendDim]}><Text style={s.acceptText}>Accept</Text></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={'Decline chat request from ' + peerName} disabled={acting} onPress={decline} style={({ pressed }) => [s.declineButton, (acting || pressed) && s.sendDim]}><Text style={s.declineText}>Decline</Text></Pressable>
          </View>}
          {actionError && !menuOpen && <Text accessibilityRole="alert" style={s.problem}>{actionError}</Text>}
        </View>}
        {!newChat && thread.error && !thread.items.length ? <View style={s.messageBox}><Message title="Chat didn’t load" body={thread.error} retry={() => fetchPage('latest')} /></View>
          : !newChat && thread.loading && !thread.items.length ? <Text style={s.center}>Opening your route…</Text>
          : !entries.length ? <View style={s.emptyBox}>
            <Text style={s.emptyTitle}>Start your route with {peerName}</Text>
            <Text style={s.emptyBody}>Say hello, or send a journey as a postcard: open it, tap Share, then Send in a chat.</Text>
          </View>
          : <FlatList inverted data={entries} keyExtractor={item => item.key} renderItem={renderItem}
            onEndReachedThreshold={0.3} onEndReached={loadOlder} keyboardShouldPersistTaps="handled"
            ListHeaderComponent={peerTyping ? <TypingPin peerName={peerName} /> : null}
            ListFooterComponent={thread.older ? <Text style={s.edge}>Loading earlier messages…</Text>
              : !thread.hasMore ? <Text style={s.edge}>Start of your route with {peerName}</Text> : null}
            contentContainerStyle={s.list} />}
        {canWrite ? <View style={[s.composer, { paddingBottom: Math.max(insets.bottom, 8) }]}>
          {problem && <Text accessibilityLiveRegion="polite" style={s.problem}>{problem}</Text>}
          <View style={s.inputRow}>
            <TextInput value={draft} onChangeText={value => { setDraft(value); if (problem) setProblem(null); typing.current?.typing(); }}
              placeholder="Write a note…" placeholderTextColor={colors.muted} multiline maxLength={maxMessageLength * 2}
              accessibilityLabel={'Message ' + peerName} style={s.input} />
            <Pressable accessibilityRole="button" accessibilityLabel="Send message" disabled={!draft.trim()} accessibilityState={{ disabled: !draft.trim() }}
              onPress={send} style={({ pressed }) => [s.send, (!draft.trim() || pressed) && s.sendDim]}>
              <Text style={s.sendText}>➤</Text>
            </Pressable>
          </View>
          {counter > maxMessageLength - 200 && <Text style={s.counter}>{counter} / {maxMessageLength}</Text>}
        </View> : <View style={{ paddingBottom: Math.max(insets.bottom, 8) }} />}
      </View>
    </KeyboardAvoidingView>
    <ChatMenu visible={menuOpen} peerName={peerName} state={thread.state} busy={acting} error={actionError}
      onClose={() => setMenuOpen(false)} onBlock={block} onUnblock={unblock} onReport={report} />
  </SafeAreaView>;
}

const styles = darkPilotStyles(StyleSheet.create({
  fill: { flex: 1 },
  list: { paddingTop: 8, paddingBottom: 8 },
  banner: { marginHorizontal: 16, marginBottom: 6, padding: 10, borderRadius: 12, backgroundColor: colors.pale, borderWidth: 1, borderColor: colors.line },
  bannerText: { fontSize: 13, lineHeight: 18, color: colors.ink },
  bannerActions: { flexDirection: 'row', gap: 8, marginTop: 8 },
  accept: { flex: 1, minHeight: 44, borderRadius: 22, backgroundColor: '#6546CD', alignItems: 'center', justifyContent: 'center' },
  acceptText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
  declineButton: { flex: 1, minHeight: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  declineText: { fontSize: 14, fontWeight: '600', color: colors.ink },
  menuButton: { width: 48, height: 48, borderRadius: 16, backgroundColor: colors.pale, alignItems: 'center', justifyContent: 'center' },
  menuText: { fontSize: 22, lineHeight: 24, fontWeight: '700', color: colors.ink },
  // Starts below the floating Buddy control so it never covers the text or the button.
  messageBox: { flex: 1, paddingHorizontal: 22, paddingTop: 72 },
  center: { paddingTop: 96, textAlign: 'center', fontSize: 14, color: colors.muted },
  emptyBox: { flex: 1, paddingTop: 96, paddingHorizontal: 28, gap: 8 },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: colors.ink, textAlign: 'center' },
  emptyBody: { fontSize: 14, lineHeight: 20, color: colors.muted, textAlign: 'center' },
  edge: { paddingVertical: 14, textAlign: 'center', fontSize: 12, fontStyle: 'italic', color: colors.muted },
  composer: { paddingHorizontal: 12, paddingTop: 8, gap: 4, borderTopWidth: 1, borderTopColor: colors.line },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  input: { flex: 1, minHeight: 44, maxHeight: 120, paddingHorizontal: 14, paddingTop: 11, paddingBottom: 11, borderRadius: 22, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.pale, color: colors.ink, fontSize: 15 },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#6546CD', alignItems: 'center', justifyContent: 'center' },
  sendDim: { opacity: 0.5 },
  sendText: { fontSize: 18, color: '#FFFFFF' },
  problem: { fontSize: 12, color: '#F08A84' },
  counter: { fontSize: 11, color: colors.muted, textAlign: 'right' },
}));
