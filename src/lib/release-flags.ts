// Release flags: features hidden from store builds until they are ready (Play v1: Messages off).
// Set per EAS profile in eas.json. Release builds are off unless the profile says 'true';
// Metro dev builds are on unless the env says 'false'. Read process.env.EXPO_PUBLIC_* literally so
// Expo inlines the value at build time.
declare const __DEV__: boolean | undefined;
const devBuild = () => typeof __DEV__ !== 'undefined' && __DEV__ === true;

function flag(value: string | undefined): boolean {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return devBuild();
}

/** Messages tab, profile Message button, Share -> chat sheet and the /messages + /chat routes. */
export const messagesEnabled = () => flag(process.env.EXPO_PUBLIC_MESSAGES_ENABLED);

/** Buddy AI chat panel (dev-only prototype; never in a release build). */
export const buddyAiEnabled = () => devBuild();
