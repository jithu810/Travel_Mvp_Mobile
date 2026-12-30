import { useFocusEffect } from 'expo-router';
import { useCallback, useSyncExternalStore } from 'react';
import { connectionPort } from '@/lib/connections/queries';
import { useSessionState } from './session-context';

// Unread notifications for the bottom bar. Read-only and fail-soft: any error or
// signed-out state shows no count. One shared value, because Home and the other screens each mount their own bar.
let current: { userId: string; count: number } | null = null, version = 0;
const listeners = new Set<() => void>(), reading = new Set<string>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const snapshot = () => current;

/** The Notifications screen reports the count it just read, so the badge follows its actions at once. */
export function setInboxUnread(userId: string, count: number) {
  version++;
  if (current?.userId === userId && current.count === count) return;
  current = { userId, count };
  listeners.forEach(listener => listener());
}

function refresh(userId: string, token: string) {
  const key = userId + ':' + token;
  if (reading.has(key)) return;
  let port: ReturnType<typeof connectionPort>;
  try { port = connectionPort(userId, userId, token); } catch { return; }
  const controller = new AbortController(), started = version, timer = setTimeout(() => { controller.abort(); reading.delete(key); }, 15000);
  reading.add(key);
  port.read(controller.signal)
    // A newer count (an action, or another account) wins over this read.
    .then(summary => { if (!controller.signal.aborted && started === version) setInboxUnread(userId, summary.unreadCount); })
    .catch(() => { /* No count when it is unavailable. */ })
    .finally(() => { clearTimeout(timer); reading.delete(key); });
}

/** `refreshKey`: the bottom bar outlives screens, so it passes the path to read again on navigation. */
export function useInboxUnread(refreshKey = '') {
  const auth = useSessionState();
  const userId = auth.session?.user.id ?? null;
  const token = auth.session?.access_token ?? null;
  const ready = !auth.loading && !auth.error && !!userId && !!token;
  const result = useSyncExternalStore(subscribe, snapshot, snapshot);
  useFocusEffect(useCallback(() => {
    void refreshKey; // A new key means a new read.
    if (ready && userId && token) refresh(userId, token);
  }, [ready, userId, token, refreshKey]));
  // A result from a previous account is never shown.
  return { signedIn: ready, unread: ready && result?.userId === userId ? result.count : 0 };
}
