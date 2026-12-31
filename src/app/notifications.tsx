import { useEffect } from 'react';
import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BrandedLoading } from '@/components/branded-loading';
import { Action, colors, ScreenHeader, ui } from '@/components/discovery/ui';
import { NotificationList } from '@/components/notifications/notification-list';
import { PushCard } from '@/components/notifications/push-cards';
import { useSessionState } from '@/hooks/session-context';
import { setInboxUnread } from '@/hooks/use-inbox-unread';
import { useBuddyScreen } from '@/hooks/use-journey-buddy';
import { useProfileConnections } from '@/hooks/use-profile-connections';
import { useNotificationsInFront } from '@/hooks/use-push';
import { darkPilotStyles } from '@/theme/dark-pilot';

// Buddy and app notifications. Opened from the bottom bar.
export default function NotificationsScreen() {
  const s = styles;
  const auth = useSessionState(), router = useRouter();
  const userId = auth.session?.user.id;
  useBuddyScreen({ floating: true, suppressed: true });
  if (auth.loading) return <BrandedLoading message="Opening notifications…" />;
  return <SafeAreaView style={ui.safe}><View style={ui.page}>
    <ScreenHeader title="Notifications" />
    {userId && !auth.error ? <Notifications key={userId} userId={userId} /> : <View style={s.signedOut}>
      <Text style={s.title}>Sign in to see your notifications</Text>
      <Text style={s.body}>Buddy requests from other travelers and news appear here.</Text>
      <Action label="Sign in or register" onPress={() => router.push('/auth')} />
    </View>}
  </View></SafeAreaView>;
}

function Notifications({ userId }: { userId: string }) {
  const connections = useProfileConnections(userId);
  const { controller, summary } = connections;
  useEffect(() => { controller.select('inbox'); }, [controller]);
  // A push received while this screen is in front updates the list without a loading state.
  useNotificationsInFront(controller.refresh);
  // A partial count would replace a correct badge with a lower one.
  useEffect(() => { if (summary && !summary.unreadPartial) setInboxUnread(userId, summary.unreadCount); }, [summary, userId]);
  return <View style={styles.list}><NotificationList connections={connections} header={<PushCard userId={userId} />} act={(peerId, command) => { void controller.act(peerId, command); }} /></View>;
}

const styles = darkPilotStyles(StyleSheet.create({
  list: { flex: 1, minHeight: 0 },
  signedOut: { padding: 24, gap: 12 },
  title: { fontSize: 20, fontWeight: '700', color: colors.ink },
  body: { fontSize: 15, lineHeight: 21, color: colors.muted },
}));
