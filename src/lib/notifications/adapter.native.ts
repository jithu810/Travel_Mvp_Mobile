import { requireOptionalNativeModule } from 'expo';
import Constants from 'expo-constants';
import { Linking, Platform } from 'react-native';
import type { PushAdapter, PushPermission } from './types';

// A development build made before expo-notifications was added has no native module, and loading the
// package there fails. So the package is loaded only after the module is found. Android only.
const available = Platform.OS === 'android' && ['ExpoPushTokenManager', 'ExpoNotificationPermissionsModule', 'ExpoNotificationChannelManager',
  'ExpoNotificationsEmitter', 'ExpoNotificationsHandlerModule'].every(name => !!requireOptionalNativeModule(name));

// Only brands where this was seen on a real phone.
const ICON_NUMBER_OFF_BRANDS = ['oppo'];
function iconNumberStartsOff() {
  if (!available || Platform.OS !== 'android') return false;
  const { Brand, Manufacturer } = Platform.constants;
  return [Brand, Manufacturer].some(name => ICON_NUMBER_OFF_BRANDS.includes(String(name).toLowerCase()));
}

function load() {
  if (!available) throw new Error('Notifications are unavailable.');
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- only after the native module is found
  return require('expo-notifications') as typeof import('expo-notifications');
}
// `status` also covers notifications switched off for the app while the permission itself is still held.
const read = (value: { status: string; canAskAgain: boolean }): PushPermission => ({ granted: value.status === 'granted', canAskAgain: value.canAskAgain });
// The phone's own (FCM) token last seen; only a different one is a change.
let device: string | undefined;

export const pushAdapter: PushAdapter = {
  available,
  iconNumberStartsOff: iconNumberStartsOff(),
  permission: async () => read(await load().getPermissionsAsync()),
  request: async () => read(await load().requestPermissionsAsync()),
  async openSettings() {
    const appId = Constants.expoConfig?.android?.package;
    try {
      if (!appId) throw new Error('No package.');
      await Linking.sendIntent('android.settings.APP_NOTIFICATION_SETTINGS', [{ 'key': 'android.provider.extra.APP_PACKAGE', value: appId }]);
    } catch { await Linking.openSettings(); }
  },
  // The ids are part of the sender's contract. Both types drop down as a banner (high importance). The app cannot raise a
  // channel that is already on the phone, so a new importance needs a new id: 'news' replaced 'news-updates'.
  async setChannels() {
    const Notifications = load();
    await Notifications.setNotificationChannelAsync('buddy-requests', { name: 'Buddy requests', importance: Notifications.AndroidImportance.HIGH });
    await Notifications.setNotificationChannelAsync('news', { name: 'News and updates', importance: Notifications.AndroidImportance.HIGH });
    await Notifications.deleteNotificationChannelAsync('news-updates');
  },
  async token() {
    const Notifications = load();
    const projectId: unknown = Constants.expoConfig?.extra?.eas?.projectId;
    if (typeof projectId !== 'string') throw new Error('No Expo project.');
    const devicePushToken = await Notifications.getDevicePushTokenAsync();
    device = String(devicePushToken.data);
    return (await Notifications.getExpoPushTokenAsync({ projectId, devicePushToken })).data;
  },
  async unregister() {
    const Notifications = load();
    device = undefined;
    await Notifications.setAutoServerRegistrationEnabledAsync(false);
    await Notifications.unregisterForNotificationsAsync();
  },
  dismiss: async () => { await load().dismissAllNotificationsAsync(); },
  onTokenChange(listener) {
    if (!available) return () => {};
    const subscription = load().addPushTokenListener(next => {
      // Reading the token also reports it here: that is not a change.
      if (device === undefined || String(next.data) === device) return;
      device = String(next.data);
      listener();
    });
    return () => subscription.remove();
  },
  onReceived(behaviour, listener) {
    if (!available) return () => {};
    const Notifications = load();
    Notifications.setNotificationHandler({ handleNotification: async () => behaviour() });
    const subscription = Notifications.addNotificationReceivedListener(() => listener());
    return () => { subscription.remove(); Notifications.setNotificationHandler(null); };
  },
  onTap(listener) {
    if (!available) return () => {};
    const Notifications = load();
    // Cleared once handled, so a reload of the app does not open the same tap again.
    const handle = (tap: Parameters<typeof listener>[0], coldStart = false) => { listener(tap, coldStart); Notifications.clearLastNotificationResponse(); };
    const subscription = Notifications.addNotificationResponseReceivedListener(tap => handle(tap));
    // The tap that started the app arrived before this listener.
    const last = Notifications.getLastNotificationResponse();
    if (last) handle(last, true);
    return () => subscription.remove();
  },
};
