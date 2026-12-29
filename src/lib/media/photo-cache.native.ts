import { requireOptionalNativeModule } from 'expo';

// Photos are kept on the phone under a key that never expires, private draft photos included, so sign-out
// removes them. Best effort: a failure must never block signing out. Older builds have no such cache.
export async function clearPhotoCache(): Promise<void> {
  if (!requireOptionalNativeModule('ExpoImage')) return;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Image } = require('expo-image') as typeof import('expo-image');
  await Promise.allSettled([Image.clearMemoryCache(), Image.clearDiskCache()]);
}
