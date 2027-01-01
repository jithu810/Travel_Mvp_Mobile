import type { PushAdapter } from './types';

// Web has no push here. The native adapter is adapter.native.ts.
const unavailable = async (): Promise<never> => { throw new Error('Notifications are unavailable.'); };
const nothing = () => () => {};

export const pushAdapter: PushAdapter = {
  available: false, iconNumberStartsOff: false,
  permission: unavailable, request: unavailable, openSettings: async () => {}, setChannels: async () => {},
  token: unavailable, unregister: async () => {}, dismiss: async () => {},
  onTokenChange: nothing, onReceived: nothing, onTap: nothing,
};
