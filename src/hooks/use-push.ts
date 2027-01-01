import { useFocusEffect, useRootNavigationState, useRouter } from 'expo-router';
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { connectionPort } from '@/lib/connections/queries';
import { tapTarget } from '@/lib/notifications/links';
import { createTapHandler, foregroundBehaviour } from '@/lib/notifications/model';
import { push, pushAdapter } from '@/lib/notifications/push';
import { onInboxAllRead, refreshInboxUnread } from './use-inbox-unread';
import { useSessionState } from './session-context';

export function usePushState() { return useSyncExternalStore(push.subscribe, push.getSnapshot, push.getSnapshot); }

// Set while the Notifications screen is in front: it then reloads itself and no banner is shown.
let inFront: (() => void) | null = null;
export function useNotificationsInFront(reload: () => void) {
  useFocusEffect(useCallback(() => { inFront = reload; return () => { if (inFront === reload) inFront = null; }; }, [reload]));
}

// Kept outside React, so a remount does not open an already handled tap again.
let openTap: (data: unknown) => void = () => {};
const handleTap = createTapHandler(data => openTap(data), { read: () => push.memory.lastTap(), save: id => push.memory.saveTap(id) });

// A tap that opened a journey has been seen. The app may start from that tap, before the session is known.
let account: string | null | undefined, toRead: string | null = null;
function markTapped() {
  if (!toRead || account === undefined) return;
  const userId = account, id = toRead;
  toRead = null;
  if (!userId) return;
  // The server ignores an id that belongs to another account. A failure leaves it unread.
  try {
    void connectionPort(userId, userId).write(userId, { action: 'read', notificationIds: [id] }, new AbortController().signal)
      .then(() => refreshInboxUnread(), () => {});
  } catch { /* No backend in this build. */ }
}

/** Mounted once, beside the screens. */
export function PushRuntime() {
  const auth = useSessionState(), router = useRouter();
  const navigationReady = !!useRootNavigationState()?.['key'];
  const userId = auth.session?.user.id ?? null, settled = !auth.loading && !auth.error;
  useEffect(() => {
    void push.start();
    const listener = AppState.addEventListener('change', next => { if (next === 'active') void push.resume(); });
    const stopTokens = pushAdapter.onTokenChange(() => { void push.tokenChanged(); });
    const stopReceived = pushAdapter.onReceived(() => foregroundBehaviour(!!inFront), () => { refreshInboxUnread(); inFront?.(); });
    // Android counts the waiting notifications on the app icon. Once all are read they go, and the number with them.
    // setBadgeCountAsync is not used: on Android its 0 never resets a number set before, so it could stay for good.
    const stopAllRead = onInboxAllRead(() => { if (pushAdapter.available) void pushAdapter.dismiss().catch(() => {}); });
    return () => { listener.remove(); stopTokens(); stopReceived(); stopAllRead(); };
  }, []);
  // A session still loading or in error is not a sign-out.
  useEffect(() => { if (settled) void push.setUser(userId); }, [settled, userId]);
  useEffect(() => { account = settled ? userId : undefined; markTapped(); }, [settled, userId]);
  useEffect(() => {
    if (!navigationReady) return;
    openTap = data => {
      const target = tapTarget(data);
      if (!target) { router.navigate('/notifications'); return; }
      router.navigate(target.route);
      if (target.notificationId) { toRead = target.notificationId; markTapped(); }
    };
    return pushAdapter.onTap(handleTap);
  }, [navigationReady, router]);
  return null;
}
