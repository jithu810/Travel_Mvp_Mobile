import Feather from '@expo/vector-icons/Feather';
import { darkPilotStyles } from '@/theme/dark-pilot';
import { theme } from '@/theme/mobile-theme';
import type { ReactNode } from 'react';
import { useCallback, useRef, useState } from 'react';
import { useFocusEffect, useGlobalSearchParams, useNavigation, usePathname } from 'expo-router';
import { Animated, Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSessionState } from '@/hooks/session-context';
import { useLoad } from '@/hooks/use-load';
import { loadOwnProfileCached } from '@/lib/profile/edit-queries';
import { safePhoto } from '@/lib/discovery/model';
import { useBuddyProtectedBounds } from '@/hooks/use-buddy-geometry';
import { useChatSummary } from '@/hooks/use-chat';
import { useOpenTab } from '@/hooks/use-tab-navigation';
import { useInboxUnread } from '@/hooks/use-inbox-unread';
import { messagesEnabled } from '@/lib/release-flags';

import { NavigationCompactContext, NavigationControlContext, useNavigationAnimation } from '@/hooks/use-navigation-scroll';

type Destination = 'explore' | 'search' | 'create' | 'messages' | 'notifications' | 'account' | null;
// Unread chats + waiting requests; shown as a small count on the Messages tab.
function MessagesBadge() {
  const styles = lightStyles_styles;
  const summary = useChatSummary();
  const count = summary ? summary.unreadChats + summary.pendingRequests : 0;
  if (!count) return null;
  return <View accessible={false} style={styles.badge}><Text style={styles.badgeText}>{count > 9 ? '9+' : count}</Text></View>;
}
// Unread buddy notifications, read again as the traveler moves between screens.
function NotificationsBadge() {
  const styles = lightStyles_styles;
  const { unread } = useInboxUnread(usePathname());
  if (!unread) return null;
  return <View accessible={false} testID="navigation-notifications-badge" style={styles.badge}><Text style={styles.badgeText}>{unread > 9 ? '9+' : unread}</Text></View>;
}
function AccountAvatar() {
  const styles = lightStyles_styles;
  const { session } = useSessionState();
  const userId = session?.user.id;
  const loader = useCallback((signal: AbortSignal) => userId ? loadOwnProfileCached(userId, signal) : Promise.resolve(null), [userId]);
  const profile = useLoad(loader);
  const refresh = profile.refresh;
  // useLoad fetches on mount; skip the first focus only when already focused at mount (else it must load).
  const navigation = useNavigation();
  const skipFirstFocus = useRef(navigation.isFocused());
  useFocusEffect(useCallback(() => { if (skipFirstFocus.current) { skipFirstFocus.current = false; return; } refresh(); }, [refresh]));
  const [failed, setFailed] = useState<string | null>(null);
  const metadataAvatar = safePhoto(session?.user.user_metadata?.avatar_url);
  // The login photo can be older than the profile: use it only when the loaded profile has no photo of its own.
  const avatar = profile.data?.avatarPreview || (!profile.loading && !profile.data?.avatarPath && metadataAvatar?.startsWith('https:') ? metadataAvatar : null);
  return avatar && avatar !== failed ? <Image source={{ uri: avatar }} accessible={false} style={styles.avatar} onError={() => setFailed(avatar)} />
    : <View style={styles.accountIcon}><View style={styles.accountHead} /><View style={styles.accountBody} /></View>;
}
function NavigationIcon({ name, selected }: { name: Exclude<Destination, null>; selected: boolean }) {
  const styles = lightStyles_styles;
  if (name === 'account') return <AccountAvatar />;
  if (name === 'create') return <View style={styles.createIcon}><View style={styles.plusHorizontal} /><View style={styles.plusVertical} /></View>;
  if (name === 'search') return <View style={styles.searchIcon}><View style={styles.searchHandle} /></View>;
  if (name === 'messages') return <View><View style={styles.bubble}><View style={styles.bubbleLine} /><View style={[styles.bubbleLine, styles.bubbleLineShort]} /></View><View style={styles.bubbleTail} /><MessagesBadge /></View>;
  if (name === 'notifications') return <View><Feather name="bell" size={21} accessible={false} style={styles.bell} /><NotificationsBadge /></View>;
  return <View style={[styles.globe, !selected && styles.globeIdle]}><View style={[styles.meridian, !selected && styles.globeIdle]} /><View style={[styles.equator, !selected && styles.equatorIdle]} /></View>;
}
// The bar's slot never changes height, so screens can reserve room for it without measuring.
export const navigationHeight = 58;
export function FloatingNavigation({ active }: { active: Destination }) {
  const styles = lightStyles_styles;
  const protection = useBuddyProtectedBounds();
  const openTab = useOpenTab();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { compact, progress } = useNavigationAnimation();
  const left = Math.max(16, insets.left + 8), right = Math.max(16, insets.right + 8);
  const [measuredWidth, setMeasuredWidth] = useState<number | null>(null);
  const available = measuredWidth ?? width - left - right;
  const inset = progress.interpolate({ inputRange: [0, 1], outputRange: [0, Math.max(0, (available - 262) / 2)] });
  const allItems = [
    { key: 'explore', label: 'Explore', accessible: 'Explore', icon: '◎', route: '/discover' },
    { key: 'search', label: 'Search', accessible: 'Search journeys and creators', route: '/search?view=search' },
    { key: 'create', label: 'Create', accessible: 'Create Journey', route: '/create' },
    { key: 'messages', label: 'Messages', accessible: 'Open messages', route: '/messages' },
    { key: 'notifications', label: 'Notifications', accessible: 'Open notifications', route: '/notifications' },
    { key: 'account', label: 'Account', accessible: 'Open account', route: '/account' },
  ] as const;
  // Release flag: store builds without Messages show five tabs (the badge's chat reads never start).
  const items = messagesEnabled() ? allItems : allItems.filter(item => item.key !== 'messages');
  return <View {...protection} pointerEvents="box-none" style={[styles.slot, { bottom: Math.max(0, insets.bottom) + 8, left, right }]}
    onLayout={event => { protection.onLayout(); setMeasuredWidth(event.nativeEvent.layout.width); }}>
    <Animated.View testID={compact ? 'navigation-compact' : 'navigation-expanded'} style={[styles.bar, { left: inset, right: inset }]} onStartShouldSetResponder={() => true} onResponderTerminationRequest={() => false}>
    {items.map(item => <Pressable key={item.key} accessibilityRole="button" accessibilityLabel={item.accessible}
      accessibilityState={{ selected: active === item.key }} onPress={() => { if (active !== item.key) openTab(item.route); }}
      style={({ pressed }) => [styles.item, active === item.key && styles.selected, pressed && styles.pressed]}>
      <View accessible={false} importantForAccessibility="no-hide-descendants" style={styles.iconSlot}><NavigationIcon name={item.key} selected={active === item.key} /></View>
      <Animated.View style={{ height: progress.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }), opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }), overflow: 'hidden' }}><Text numberOfLines={1} maxFontSizeMultiplier={1.2} adjustsFontSizeToFit minimumFontScale={0.85} style={[styles.label, active === item.key && styles.active]}>{item.label}</Text></Animated.View>
    </Pressable>)}
    </Animated.View>
  </View>;
}

// Room for the bar belongs to each screen, not to the frame around the stack: changing the frame
// resized the screen that was still leaving, so Home visibly stretched on every tab change.
// Home draws behind the bar and owns its sheet clearance.
const reservedRoutes = new Set(['search', 'create', 'account', 'messages', 'notifications', 'journey/[id]', 'journey-feed', 'customized/[id]', 'profile/edit', 'profile/[username]']);
export function screenContentStyle(route: string) {
  return { backgroundColor: theme.background, experimental_backgroundImage: theme.backgroundGradient, ...(reservedRoutes.has(route) ? { paddingBottom: navigationHeight + 16 } : {}) };
}

// One bar for every main page, Home included, so it stays still while screens change.
// Native Story modals remain above this shell. Travel/auth/private editing stay unchanged.
export function MainNavigationFrame({ children }: { children: ReactNode }) {
  const styles = lightStyles_styles;
  const path = usePathname();
  const { view } = useGlobalSearchParams<{ view?: string }>();
  const home = path === '/' || path === '/discover';
  const visible = home || path === '/search' || path === '/create' || path === '/account' || path === '/messages' || path === '/notifications' || (path.startsWith('/journey/') || path === '/journey-feed') || path.startsWith('/customized/') || path.startsWith('/profile/');
  // Journey pages highlight no tab (owner decision 2026-11-28: Story tab became Messages).
  const active: Destination = home ? 'explore' : path === '/search' ? 'search' : path === '/create' ? 'create' : path === '/account' ? 'account' : path === '/messages' ? 'messages' : path === '/notifications' ? 'notifications' : null;
  const routeKey = path + ':' + (view || '');
  const [navigation, setNavigation] = useState({ routeKey, compact: false });
  const setCompact = useCallback((compact: boolean) => setNavigation(previous => previous.routeKey === routeKey && previous.compact === compact ? previous : { routeKey, compact }), [routeKey]);
  return <NavigationControlContext.Provider value={setCompact}><NavigationCompactContext.Provider value={navigation.routeKey === routeKey && navigation.compact}><View style={[styles.frame, styles.backdrop]}>
    <View style={styles.frame}>{children}</View>
    {visible && <FloatingNavigation active={active} />}
  </View></NavigationCompactContext.Provider></NavigationControlContext.Provider>;
}
const lightStyles_styles = darkPilotStyles(StyleSheet.create({
  frame: { flex: 1 },
  backdrop: { backgroundColor: theme.background, experimental_backgroundImage: theme.backgroundGradient },
  slot: { position: 'absolute', height: navigationHeight, zIndex: 20 },
  bar: { position: 'absolute', bottom: 0, zIndex: 20, elevation: 5, alignSelf: 'center',
    flexDirection: 'row', alignItems: 'stretch', gap: 3, padding: 4, borderRadius: 32,
    backgroundColor: 'rgba(242, 246, 255, 0.97)', borderWidth: 1, borderColor: '#DCE6F5',
    shadowColor: '#14251F', shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
  item: { flex: 1, minWidth: 0, minHeight: 44, borderRadius: 26, paddingHorizontal: 4, paddingVertical: 4,
    alignItems: 'center', justifyContent: 'center', gap: 0 },
  selected: { backgroundColor: '#C9DFFF' }, pressed: { opacity: 0.65 },
  iconSlot: { height: 26, width: 28, alignItems: 'center', justifyContent: 'center' },
  avatar: { width: 24, height: 24, borderRadius: 12 },
  globe: { width: 21, height: 21, borderRadius: 11, borderWidth: 1.7, borderColor: '#245DA7', alignItems: 'center', justifyContent: 'center' },
  meridian: { width: 10, height: 18, borderRadius: 9, borderWidth: 1, borderColor: '#245DA7' },
  equator: { position: 'absolute', width: 18, height: 1, backgroundColor: '#245DA7' },
  globeIdle: { borderColor: '#283B56' }, equatorIdle: { backgroundColor: '#283B56' },
  searchIcon: { width: 18, height: 18, borderRadius: 10, borderWidth: 1.7, borderColor: '#283B56', marginRight: 3, marginBottom: 3 },
  searchHandle: { position: 'absolute', width: 8, height: 2, backgroundColor: '#283B56', right: -6, bottom: -3, transform: [{ rotate: '48deg' }] },
  createIcon: { width: 26, height: 26, borderRadius: 13, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  plusHorizontal: { width: 17, height: 2, backgroundColor: '#283B56' },
  plusVertical: { position: 'absolute', width: 2, height: 17, backgroundColor: '#283B56' },
  bubble: { width: 22, height: 17, borderRadius: 7, borderWidth: 1.5, borderColor: '#283B56', justifyContent: 'center', paddingHorizontal: 4, gap: 2 },
  bubbleLine: { height: 1.5, backgroundColor: '#283B56', borderRadius: 1 },
  bubbleLineShort: { width: 7 },
  bubbleTail: { position: 'absolute', left: 4, bottom: -3, width: 6, height: 6, borderLeftWidth: 1.5, borderBottomWidth: 1.5, borderColor: '#283B56', transform: [{ skewY: '-30deg' }] },
  bell: { color: '#283B56' },
  badge: { position: 'absolute', top: -6, right: -10, minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 3, backgroundColor: '#D6453D', alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#FFFFFF', fontSize: 9, lineHeight: 11, fontWeight: '700' },
  accountIcon: { width: 23, height: 23, borderWidth: 1.5, borderColor: '#283B56', borderRadius: 12, alignItems: 'center', overflow: 'hidden' },
  accountHead: { width: 7, height: 7, borderRadius: 4, borderWidth: 1.2, borderColor: '#283B56', marginTop: 3 },
  accountBody: { width: 17, height: 12, borderRadius: 9, borderWidth: 1.2, borderColor: '#283B56', marginTop: 1 },
  icon: { fontSize: 21, lineHeight: 23, color: '#48554F' },
  label: { fontSize: 10, lineHeight: 14, color: '#48554F', textAlign: 'center', fontWeight: '500' },
  active: { color: '#276392', fontWeight: '700' },
}));
