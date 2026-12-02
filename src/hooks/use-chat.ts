import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { supabase } from '@/lib/supabase/client';
import { chatPort } from '@/lib/chat/queries';
import { subscribeChatSignals } from '@/lib/chat/realtime';
import type { ChatChannelStatus, ChatPort, ChatSignal } from '@/lib/chat/types';
import { useSessionState } from './session-context';
import { useLoad } from './use-load';

// One shared user:<id> subscription for the whole app, fanned out to every screen that listens.
type Hub = { userId: string; listeners: Set<(signal: ChatSignal) => void>; statuses: Set<(status: ChatChannelStatus) => void>; status: ChatChannelStatus; close?: () => void; closed: boolean };
let hub: Hub | null = null;

function join(userId: string, onSignal: (signal: ChatSignal) => void, onStatus: (status: ChatChannelStatus) => void) {
  if (!supabase) return () => {};
  if (hub && hub.userId !== userId) { hub.closed = true; hub.close?.(); hub = null; }
  if (!hub) {
    const next: Hub = { userId, listeners: new Set(), statuses: new Set(), status: 'connecting', closed: false };
    hub = next;
    subscribeChatSignals(supabase, userId, signal => next.listeners.forEach(fn => fn(signal)),
      status => { next.status = status; next.statuses.forEach(fn => fn(status)); })
      .then(close => { if (next.closed) close(); else next.close = close; })
      .catch(() => { next.status = 'offline'; next.statuses.forEach(fn => fn('offline')); });
  }
  const current = hub;
  current.listeners.add(onSignal); current.statuses.add(onStatus); onStatus(current.status);
  return () => {
    current.listeners.delete(onSignal); current.statuses.delete(onStatus);
    if (!current.listeners.size && hub === current) { current.closed = true; current.close?.(); hub = null; }
  };
}

export function useChatUser() {
  const { session, loading } = useSessionState();
  return { userId: session?.user.id ?? null, loading };
}

export function useChatPort(): ChatPort | null {
  const { userId } = useChatUser();
  return useMemo(() => { try { return userId ? chatPort(userId) : null; } catch { return null; } }, [userId]);
}

// Calls onSignal for every live chat signal while signed in. Returns the live status.
export function useChatSignals(onSignal: (signal: ChatSignal) => void) {
  const { userId } = useChatUser();
  const latest = useRef(onSignal);
  useEffect(() => { latest.current = onSignal; });
  const [status, setStatus] = useState<ChatChannelStatus>('offline');
  useEffect(() => {
    if (!userId) return;
    return join(userId, signal => latest.current(signal), setStatus);
  }, [userId]);
  return userId ? status : 'offline';
}

// Unread chats + pending requests for the tab badge. Refreshes on focus and on live signals.
export function useChatSummary() {
  const port = useChatPort();
  const loader = useCallback((signal: AbortSignal) => port ? port.summary(signal) : Promise.resolve(null), [port]);
  const summary = useLoad(loader);
  const refresh = summary.refresh;
  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));
  useChatSignals(useCallback(() => { refresh(); }, [refresh]));
  return summary.data;
}
