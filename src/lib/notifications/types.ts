// What the app needs from the phone and the backend for push. The native and web adapters implement it.
export type PushPermission = { granted: boolean; canAskAgain: boolean };
export type NotificationTap = { actionIdentifier?: string; notification?: { request?: { identifier?: string; content?: { data?: unknown } } } };
export type ForegroundBehaviour = { shouldShowBanner: boolean; shouldShowList: boolean; shouldPlaySound: boolean; shouldSetBadge: boolean };

export type PushAdapter = {
  /** False on web, iOS and on builds without the native module: every other call then does nothing or rejects. */
  available: boolean;
  /** This phone brand starts with the number on the app icon switched off. Apps cannot read or change that switch. */
  iconNumberStartsOff: boolean;
  permission: () => Promise<PushPermission>;
  request: () => Promise<PushPermission>;
  openSettings: () => Promise<void>;
  setChannels: () => Promise<void>;
  token: () => Promise<string>;
  /** Stops pushes to this phone without the server. */
  unregister: () => Promise<void>;
  /** Removes notifications already shown, so names do not stay on a signed-out phone. */
  dismiss: () => Promise<void>;
  onTokenChange: (listener: () => void) => () => void;
  onReceived: (behaviour: () => ForegroundBehaviour, listener: () => void) => () => void;
  /** `coldStart` marks the tap that started the app. */
  onTap: (listener: (tap: NotificationTap, coldStart?: boolean) => void) => () => void;
};
export type PushPort = {
  register: (token: string) => Promise<void>; unregister: (token: string) => Promise<void>;
  /** True only when there is certainly no session: none, and no error reading it. */
  sessionEnded: () => Promise<boolean>;
};
export type PushStorage = { getItem: (name: string) => Promise<string | null>; setItem: (name: string, value: string) => Promise<void>; removeItem: (name: string) => Promise<void> };
