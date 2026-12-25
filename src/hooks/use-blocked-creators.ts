import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { blockedStore } from '@/lib/safety/blocked-list';
import { useSessionState } from './session-context';

// The signed-in user's block list; screens re-render when it changes.
export function useBlockedCreators(userId: string | null) {
  const get = useCallback(() => blockedStore.get(userId), [userId]);
  const state = useSyncExternalStore(blockedStore.subscribe, get, get);
  useEffect(() => { if (userId) blockedStore.activate(userId); }, [userId]);
  return state;
}

// Mounted once at the root: loads after sign-in and clears memory on sign-out or account change.
export function BlockedListSync() {
  const { session, loading } = useSessionState();
  const userId = session?.user.id ?? null;
  useEffect(() => { if (!loading) blockedStore.activate(userId); }, [userId, loading]);
  return null;
}

// Holds a signed-in list until the block list is known, for 4 s at most (as public results do).
export function useBlockedHold(userId: string | null, ready: boolean) {
  const waiting = Boolean(userId && !ready);
  const [expired, setExpired] = useState<string | null>(null);
  if (!waiting && expired !== null) setExpired(null);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setExpired(userId), 4000);
    return () => clearTimeout(timer);
  }, [waiting, userId]);
  return waiting && expired !== userId;
}
