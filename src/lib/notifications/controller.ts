// The permission state shown by the screens, together with registration and what each account has seen.
import { createPromptMemory, type PushState } from './model';
import { createRegistration } from './registration';
import type { PushAdapter, PushPermission, PushPort, PushStorage } from './types';

export function createPushController({ adapter, port, storage, now }: { adapter: PushAdapter; port: PushPort; storage: PushStorage; now?: () => number }) {
  let state: PushState = { available: adapter.available, loaded: false, granted: false, canAskAgain: true };
  const listeners = new Set<() => void>();
  const registration = createRegistration({ adapter, port, storage, now, granted: () => state.granted });
  function apply(permission: PushPermission) {
    if (state.loaded && state.granted === permission.granted && state.canAskAgain === permission.canAskAgain) return;
    if (state.loaded && !state.granted && permission.granted) registration.forget();
    state = { ...state, loaded: true, ...permission };
    listeners.forEach(listener => listener());
  }
  async function refresh() {
    if (!adapter.available) return;
    try { apply(await adapter.permission()); } catch { /* Read again on the next return to the app. */ }
  }
  // Channels first: a push to a missing channel is not shown.
  let sessions = 0;
  async function channels() { try { await adapter.setChannels(); } catch { /* Registration tries again. */ } }
  return {
    memory: createPromptMemory(storage, now),
    getSnapshot: () => state,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    async start() {
      if (!adapter.available) return;
      await channels(); await refresh(); await registration.sync();
    },
    async resume() { await refresh(); await registration.resume(); },
    async setUser(userId: string | null) {
      // Calls apply in order: one that waited for the permission must not overtake a later one.
      const call = ++sessions;
      if (userId && !state.loaded) await refresh();
      if (call !== sessions) return;
      await registration.setUser(userId);
    },
    tokenChanged: () => registration.sync(true),
    /** Opens Android's own box, or the app's notification settings once Android no longer shows it. */
    async turnOn() {
      if (!adapter.available) return;
      try {
        if (state.loaded && !state.granted && !state.canAskAgain) { await adapter.openSettings(); return; }
        await channels();
        apply(await adapter.request());
        if (state.granted) await registration.sync(true);
      } catch { /* The button stays, to try again. */ }
    },
    release: () => registration.release(),
    restore: () => { void registration.restore(); },
  };
}
