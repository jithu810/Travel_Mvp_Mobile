import { useFocusEffect, useRootNavigationState, useRouter } from 'expo-router';
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { createTapHandler, foregroundBehaviour } from '@/lib/notifications/model';
import { push, pushAdapter } from '@/lib/notifications/push';
import { refreshInboxUnread } from './use-inbox-unread';
import { useSessionState } from './session-context';

export function usePushState() { return useSyncExternalStore(push.subscribe, push.getSnapshot, push.getSnapshot); }

// Set while the Notifications screen is in front: it then reloads itself and no banner is shown.
let inFront: (() => void) | null = null;
export function useNotificationsInFront(reload: () => void) {
  useFocusEffect(useCallback(() => { inFront = reload; return () => { if (inFront === reload) inFront = null; }; }, [reload]));
}

// Kept outside React, so a remount does not open an already handled tap again.
let openNotifications = () => {};
const handleTap = createTapHandler(() => openNotifications(), { read: () => push.memory.lastTap(), save: id => push.memory.saveTap(id) });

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
    return () => { listener.remove(); stopTokens(); stopReceived(); };
  }, []);
  // A session still loading or in error is not a sign-out.
  useEffect(() => { if (settled) void push.setUser(userId); }, [settled, userId]);
  useEffect(() => {
    if (!navigationReady) return;
    openNotifications = () => router.navigate('/notifications');
    return pushAdapter.onTap(handleTap);
  }, [navigationReady, router]);
  return null;
}
