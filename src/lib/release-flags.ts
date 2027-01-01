// Release flags: features hidden until they are ready (Play v1: Messages off).
// Off everywhere, Metro dev builds included, unless the env says 'true'. Read
// process.env.EXPO_PUBLIC_* literally so Expo inlines the value at build time.
declare const __DEV__: boolean | undefined;
const devBuild = () => typeof __DEV__ !== 'undefined' && __DEV__ === true;

/** Messages tab, profile Message button, Share -> chat sheet and the /messages + /chat routes. */
export const messagesEnabled = () => process.env.EXPO_PUBLIC_MESSAGES_ENABLED === 'true';

/** Buddy AI chat panel (dev-only prototype; never in a release build). */
export const buddyAiEnabled = () => devBuild();
