import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { connectionPort } from '@/lib/connections/queries';
import { useSessionState } from './session-context';

// Unread Inbox count for the Home bell. Read-only (the same summary Account's Inbox stamp uses),
// refreshed on focus, fail-soft: any error or signed-out state shows no dot.
export function useInboxUnread() {
  const auth = useSessionState();
  const userId = auth.session?.user.id ?? null;
  const token = auth.session?.access_token ?? null;
  const ready = !auth.loading && !auth.error && !!userId && !!token;
  const [result, setResult] = useState<{ userId: string; count: number } | null>(null);
  useFocusEffect(useCallback(() => {
    if (!ready || !userId) return;
    const controller = new AbortController();
    let port: ReturnType<typeof connectionPort>;
    try { port = connectionPort(userId, userId, token ?? undefined); } catch { return; }
    port.read(controller.signal)
      .then(summary => { if (!controller.signal.aborted) setResult({ userId, count: summary.unreadCount }); })
      .catch(() => { /* No dot when the count is unavailable. */ });
    return () => controller.abort();
  }, [ready, userId, token]));
  // A result from a previous account is never shown.
  const count = ready && result?.userId === userId ? result.count : 0;
  return { signedIn: ready, unread: count };
}
