import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '@/components/discovery/ui';
import { StorySheet } from '@/components/journey/story-sheet';
import { useChatPort } from '@/hooks/use-chat';
import type { ChatConversation } from '@/lib/chat/types';
import { darkPilotStyles } from '@/theme/dark-pilot';

// Share journey: pick one of your active chats (opens it with the journey link ready to send),
// or share outside the app the way Share always worked. Nothing is sent from this sheet.
export function ShareToChatSheet({ visible, onClose, onPick, onOutside }: {
  visible: boolean; onClose: () => void; onPick: (chat: ChatConversation) => void; onOutside: () => void;
}) {
  const s = styles;
  const port = useChatPort();
  const [chats, setChats] = useState<{ status: 'loading' | 'ready' | 'error'; items: ChatConversation[] }>({ status: 'loading', items: [] });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!visible || !port) return;
    const controller = new AbortController();
    port.list('chats', null, controller.signal).then(page => {
      // Only chats you can write in right away; requests and blocked chats are left out.
      if (!controller.signal.aborted) setChats({ status: 'ready', items: page.items.filter(item => item.state === 'active' && item.canSend) });
    }, () => { if (!controller.signal.aborted) setChats({ status: 'error', items: [] }); });
    return () => controller.abort();
  }, [visible, port, attempt]);
  return <StorySheet visible={visible} title="Share journey" onClose={onClose}>
    <View style={s.section}>
      <Text accessibilityRole="header" style={s.heading}>Send in a chat</Text>
      {chats.status === 'loading' && <View style={s.row}><ActivityIndicator color={colors.ink} /><Text style={s.note}>Loading your chats…</Text></View>}
      {chats.status === 'error' && <Pressable accessibilityRole="button" onPress={() => { setChats({ status: 'loading', items: [] }); setAttempt(n => n + 1); }} style={s.option}>
        <Text style={s.note}>Couldn’t load your chats. Tap to retry.</Text></Pressable>}
      {chats.status === 'ready' && !chats.items.length && <Text style={s.note}>No chats yet. Message a traveler from their profile first.</Text>}
      {chats.items.map(chat => <Pressable key={chat.id} accessibilityRole="button" accessibilityLabel={'Send this journey to ' + chat.peer.displayName}
        onPress={() => onPick(chat)} style={({ pressed }) => [s.option, s.chat, pressed && s.pressed]}>
        <View accessible={false} style={s.avatar}><Text style={s.initial}>{(chat.peer.displayName[0] || '?').toUpperCase()}</Text></View>
        <Text numberOfLines={1} style={s.name}>{chat.peer.displayName}</Text>
        <Text style={s.arrow}>➤</Text>
      </Pressable>)}
    </View>
    <View style={s.divider} />
    <Pressable accessibilityRole="button" accessibilityLabel="Share outside the app" onPress={onOutside} style={({ pressed }) => [s.option, pressed && s.pressed]}>
      <Text style={s.outside}>Share outside the app ↗</Text>
    </Pressable>
  </StorySheet>;
}

const styles = darkPilotStyles(StyleSheet.create({
  section: { gap: 10 },
  heading: { fontSize: 13, fontWeight: '700', letterSpacing: 0.6, color: colors.muted },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  note: { fontSize: 14, lineHeight: 20, color: colors.muted },
  option: { minHeight: 52, paddingHorizontal: 14, justifyContent: 'center', borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.pale },
  chat: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  pressed: { opacity: 0.7 },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#30264B', alignItems: 'center', justifyContent: 'center' },
  initial: { fontSize: 16, fontWeight: '700', color: colors.ink },
  name: { flex: 1, fontSize: 15, fontWeight: '600', color: colors.ink },
  arrow: { fontSize: 16, color: '#C1ADFF' },
  outside: { fontSize: 15, fontWeight: '600', color: colors.ink },
  divider: { height: 1, backgroundColor: colors.line },
}));
