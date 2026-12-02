import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { isJourneyId } from '../discovery/model';
import { normalizeChatSignal } from './model';
import type { ChatChannelStatus, ChatSignal } from './types';

// Private channels only: the server's Realtime policies decide who may join.
const signalEvents = ['chat.message', 'chat.read', 'chat.state'] as const;
const typingEvent = 'typing';
const typingSendGap = 3000; // at most one typing ping per 3 s
export const typingVisibleFor = 5000; // hide "typing…" 5 s after the last ping

type Client = Pick<SupabaseClient, 'channel' | 'removeChannel'> & { realtime: { setAuth(token?: string | null): Promise<void> } };

function statusOf(status: string): ChatChannelStatus {
  return status === 'SUBSCRIBED' ? 'live' : status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED' ? 'offline' : 'connecting';
}

// Listens on my own user:<id> topic. Signals carry ids + seq only; screens refetch to get text.
export async function subscribeChatSignals(client: Client, userId: string, onSignal: (signal: ChatSignal) => void,
  onStatus: (status: ChatChannelStatus) => void = () => {}) {
  if (!isJourneyId(userId)) throw new Error('Sign in to use chat.');
  await client.realtime.setAuth();
  let closed = false;
  const channel: RealtimeChannel = client.channel('user:' + userId, { config: { private: true } });
  for (const event of signalEvents) {
    channel.on('broadcast', { event }, message => {
      if (closed) return;
      const signal = normalizeChatSignal(message.event, message.payload);
      if (signal) onSignal(signal);
    });
  }
  onStatus('connecting');
  channel.subscribe(status => { if (!closed) onStatus(statusOf(status)); });
  return () => { closed = true; void client.removeChannel(channel); };
}

// Typing for one active chat. Join only while the chat state is 'active'; a failed join means "peer offline".
// Leave on any state change and immediately on my own block action.
export async function joinTyping(client: Client, conversationId: string, onPeerTyping: (typing: boolean) => void,
  timers: { setTimeout: typeof setTimeout; clearTimeout: typeof clearTimeout; now: () => number } = { setTimeout, clearTimeout, now: Date.now }) {
  if (!isJourneyId(conversationId)) throw new Error('Chat unavailable');
  await client.realtime.setAuth();
  let closed = false, live = false, lastSent = -Infinity;
  let hide: ReturnType<typeof setTimeout> | undefined;
  const stop = () => { if (hide !== undefined) timers.clearTimeout(hide); hide = undefined; };
  const channel: RealtimeChannel = client.channel('chat-typing:' + conversationId, { config: { private: true, broadcast: { self: false } } });
  channel.on('broadcast', { event: typingEvent }, () => {
    if (closed) return;
    onPeerTyping(true);
    stop();
    hide = timers.setTimeout(() => { hide = undefined; if (!closed) onPeerTyping(false); }, typingVisibleFor);
  });
  channel.subscribe(status => {
    live = status === 'SUBSCRIBED';
    if (!live && !closed) { stop(); onPeerTyping(false); }
  });
  return {
    // Call on each keystroke; pings are throttled. Payload is empty: no text, no ids.
    typing() {
      if (closed || !live) return;
      const now = timers.now();
      if (now - lastSent < typingSendGap) return;
      lastSent = now;
      void channel.send({ type: 'broadcast', event: typingEvent, payload: {} });
    },
    leave() { if (closed) return; closed = true; stop(); onPeerTyping(false); void client.removeChannel(channel); },
  };
}
