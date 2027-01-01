import { SettingsRow } from '@/components/profile/settings-list';
import { pushAdapter } from '@/lib/notifications/push';

/** Opens the phone's own notification settings for the app, where the number on the app icon is switched on. */
export function NotificationSettingsRow() {
  if (!pushAdapter.available) return null;
  return <SettingsRow icon="bell" label="Notification settings" hint="Sounds, banners and the number on the app icon" onPress={() => { void pushAdapter.openSettings().catch(() => {}); }} />;
}
