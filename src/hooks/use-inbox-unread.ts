import { useFocusEffect } from 'expo-router';
import { useCallback, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { connectionPort } from '@/lib/connections/queries';
import { useSessionState } from './session-context';

// Unread notifications for the bottom bar. Read-only and fail-soft: any error or
// signed-out state shows no count. One shared value, because Home and the other screens each mount their own bar.
let current: { userId: string; count: number } | null = null, version = 0;
// How often the count is read again while the app is open and untouched.
const EVERY_MS = 30000;
const listeners = new Set<() => void>(), reading = new Set<string>();
// The mounted bars' reads, and reads asked for while one was already running.
const readers = new Set<(now: boolean) => void>(), again = new Set<string>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const snapshot = () => current;

const allRead = new Set<() => void>();
/** Called when nothing is unread any more, also at the first read after a start. */
export function onInboxAllRead(listener: () => void) { allRead.add(listener); return () => { allRead.delete(listener); }; }

/** The Notifications screen reports the count it just read, so the badge follows its actions at once. */
export function setInboxUnread(userId: string, count: number) {
  version++;
  if (current?.userId === userId && current.count === count) return;
  current = { userId, count };
  listeners.forEach(listener => listener());
  if (count === 0) allRead.forEach(listener => listener());
}

/** A push arrived: read the count at once. */
export function refreshInboxUnread() { readers.forEach(read => read(true)); }

function refresh(userId: string, token: string, now = false) {
  const key = userId + ':' + token;
  // A read already running may have started before the new notification: read once more after it.
  if (reading.has(key)) { if (now) again.add(key); return; }
  let port: ReturnType<typeof connectionPort>;
  try { port = connectionPort(userId, userId, token); } catch { return; }
  const controller = new AbortController(), started = version, timer = setTimeout(() => { controller.abort(); reading.delete(key); }, 15000);
  reading.add(key);
  port.unread(controller.signal)
    // A newer count (an action, or another account) wins over this read.
    .then(count => { if (!controller.signal.aborted && started === version) setInboxUnread(userId, count); })
    .catch(() => { /* No count when it is unavailable. */ })
    .finally(() => { clearTimeout(timer); reading.delete(key); if (again.delete(key)) refresh(userId, token); });
}

/**
 * Read on focus, on return to the app and every 30 seconds while the app is in front; never in the background.
 * `refreshKey`: the bottom bar outlives screens, so it passes the path to read again on navigation.
 */
export function useInboxUnread(refreshKey = '') {
  const auth = useSessionState();
  const userId = auth.session?.user.id ?? null;
  const token = auth.session?.access_token ?? null;
  const ready = !auth.loading && !auth.error && !!userId && !!token;
  const result = useSyncExternalStore(subscribe, snapshot, snapshot);
  useFocusEffect(useCallback(() => {
    void refreshKey; // A new key means a new read.
    if (!ready || !userId || !token) return;
    const read = (now = false) => { if (AppState.currentState === 'active') refresh(userId, token, now); };
    const tick = () => read();
    tick();
    readers.add(read);
    const timer = setInterval(tick, EVERY_MS);
    const listener = AppState.addEventListener('change', tick);
    return () => { readers.delete(read); clearInterval(timer); listener.remove(); };
  }, [ready, userId, token, refreshKey]));
  // A result from a previous account is never shown.
  return { signedIn: ready, unread: ready && result?.userId === userId ? result.count : 0 };
}
