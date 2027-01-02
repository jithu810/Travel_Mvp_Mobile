import { theme } from '@/theme/mobile-theme';
import { MainNavigationFrame, screenContentStyle } from '@/components/floating-navigation';
import { StartupLoading } from '@/components/startup-loading';
import { View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActionIntentProvider } from '@/hooks/action-intent';
import { SessionProvider } from '@/hooks/session-context';
import { BlockedListSync } from '@/hooks/use-blocked-creators';
import { BuddyTouchBoundary, JourneyBuddyProvider } from '@/hooks/use-journey-buddy';
import { JourneyBuddyHost } from '@/components/buddy/journey-buddy-host';
import { PushPromptOffHome } from '@/components/notifications/push-prompt';
import { PushRuntime } from '@/hooks/use-push';

// The launch route renders public Discovery directly; keep the root back-stack anchor.
export const unstable_settings = { initialRouteName: 'index' };
export default function RootLayout() {
  return (
    <SessionProvider><ActionIntentProvider><BlockedListSync /><PushRuntime /><JourneyBuddyProvider>
      <StatusBar style="light" />
      <View style={{ flex: 1 }}><BuddyTouchBoundary><MainNavigationFrame><Stack screenOptions={({ route }) => ({ headerShown: false, statusBarStyle: 'light', contentStyle: screenContentStyle(route.name) })}>
        <Stack.Screen name="index" options={{ freezeOnBlur: true }} />
        <Stack.Screen name="discover" options={{ freezeOnBlur: true }} />
        <Stack.Screen name="create" /><Stack.Screen name="search" /><Stack.Screen name="auth" options={{ contentStyle: { backgroundColor: theme.background } }} /><Stack.Screen name="account" /><Stack.Screen name="notifications" /><Stack.Screen name="messages" /><Stack.Screen name="chat/[id]" /><Stack.Screen name="draft/[id]" />
        <Stack.Screen name="journey/[id]" />
        <Stack.Screen name="travel/[id]" />
        <Stack.Screen name="profile/edit" /><Stack.Screen name="profile/[username]" />
      </Stack></MainNavigationFrame><JourneyBuddyHost /><PushPromptOffHome /><StartupLoading /></BuddyTouchBoundary></View>
    </JourneyBuddyProvider></ActionIntentProvider></SessionProvider>
  );
}
