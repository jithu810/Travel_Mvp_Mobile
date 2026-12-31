// Which account this phone's push token is registered for. One registration runs at a time, an answer for a
// previous account is ignored, and every failure is silent: the next start or return to the app tries again.
import type { PushAdapter, PushPort, PushStorage } from './types';

export const TOKEN_ITEM = 'push:token';
/** Set by Sign out until the phone's token is deleted: the session is then known to have ended. */
export const SIGNED_OUT_ITEM = 'push:signed-out';
// Stored before the phone creates a token, so one that is left over is still known.
const PENDING = 'pending';

function within<T>(ms: number, operation: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_resolve, reject) => { timer = setTimeout(() => reject(new Error('Timed out.')), ms); });
  return Promise.race([operation, late]).finally(() => clearTimeout(timer));
}

export function createRegistration({ adapter, port, storage, granted, now = Date.now, retryMs = 60000, runMs = 30000, serverMs = 3000, localMs = 2000 }: {
  adapter: Pick<PushAdapter, 'available' | 'setChannels' | 'token' | 'unregister' | 'dismiss'>; port: PushPort; storage: PushStorage;
  granted: () => boolean; now?: () => number; retryMs?: number; runMs?: number; serverMs?: number; localMs?: number;
}) {
  // `undefined` until the session is known; `released` from sign-out until the account changes.
  let user: string | null | undefined, registeredFor: string | null = null, released = false, failedAt: number | null = null;
  let running: Promise<void> | null = null, cleaning: Promise<void> | null = null, again = false;
  // A deletion of the phone's token still under way, and whether a registration went ahead of it.
  let deleting: Promise<void> | null = null, overtaken = false;
  const paused = () => failedAt !== null && now() - failedAt < retryMs;
  // Unknown counts as not ended: nothing is removed on a guess.
  const ended = async () => { try { return await within(serverMs, port.sessionEnded()); } catch { return false; } };
  async function markToken() { if (!await storage.getItem(TOKEN_ITEM)) await storage.setItem(TOKEN_ITEM, PENDING); }

  async function dropPhoneToken() {
    const operation = Promise.resolve().then(() => adapter.unregister());
    const settled: Promise<void> = operation.catch(() => {}).then(() => {
      if (deleting !== settled) return;
      deleting = null;
      // It finished after a newer registration started and may have removed that token: register once more.
      if (overtaken) { overtaken = false; void sync(true); }
    });
    deleting = settled;
    await within(localMs, operation);
    await storage.removeItem(TOKEN_ITEM);
    await storage.removeItem(SIGNED_OUT_ITEM);
  }

  // Signed out with a token left over (offline sign-out, ended session): stop pushes to this phone.
  function clean(): Promise<void> {
    if (!adapter.available || cleaning) return cleaning ?? Promise.resolve();
    cleaning = (async () => {
      try {
        if (running) await within(serverMs, running).catch(() => {});
        if (user || !await storage.getItem(TOKEN_ITEM)) return;
        if (!await storage.getItem(SIGNED_OUT_ITEM) && !await ended()) return;
        await dropPhoneToken();
      } catch { failedAt = now(); }
    })().finally(() => { cleaning = null; });
    return cleaning;
  }

  async function dismissShown(signedOut: boolean) {
    if (!adapter.available) return;
    try { if (signedOut || await ended()) await adapter.dismiss(); }
    catch { /* They stay until the user clears them. */ }
  }

  async function register(owner: string, stale: () => boolean) {
    await cleaning;
    if (deleting) await within(localMs, deleting).catch(() => {});
    if (deleting) overtaken = true;
    if (released) return;
    await storage.removeItem(SIGNED_OUT_ITEM);
    await markToken();
    await adapter.setChannels();
    const token = await adapter.token();
    // Signed out while the token was being made: keep a trace, so it is deleted later.
    if (released || user === null) { await markToken(); return; }
    if (stale() || user !== owner) return;
    await storage.setItem(TOKEN_ITEM, token);
    await port.register(token);
    if (!stale() && user === owner && !released) { registeredFor = owner; failedAt = null; }
  }

  /** `force` registers again (new token, permission just given) and skips the pause after a failure. */
  function sync(force = false): Promise<void> {
    if (!adapter.available || released || !user || !granted()) return Promise.resolve();
    if (running) { again ||= force; return running; }
    if (!force && (registeredFor === user || paused())) return Promise.resolve();
    const owner = user;
    let abandoned = false;
    running = within(runMs, register(owner, () => abandoned))
      .catch(() => { abandoned = true; if (user === owner) failedAt = now(); })
      .finally(() => {
        running = null;
        const forced = again; again = false;
        // A sign-in during this run still needs its own registration.
        if (forced || user !== owner) void sync(forced);
      });
    return running;
  }

  return {
    sync,
    /** Permission came back: what was registered before it went off may have been dropped. */
    forget() { registeredFor = null; failedAt = null; },
    setUser(next: string | null) {
      if (next === user) return Promise.resolve();
      const previous = user, signedOut = released;
      user = next; registeredFor = null; released = false; failedAt = null;
      if (next) return sync();
      if (previous) void dismissShown(signedOut);
      return clean();
    },
    /** Return to the app. */
    resume() { return user ? sync() : user === null && !paused() ? clean() : Promise.resolve(); },
    /** Before the session ends. Never rejects; each step has a short limit. */
    async release() {
      released = true; registeredFor = null; again = false;
      if (!adapter.available) return;
      try { await storage.setItem(SIGNED_OUT_ITEM, '1'); } catch { /* The session check covers it. */ }
      try {
        await within(serverMs, (async () => {
          // A registration still being sent must not land after the removal.
          await running;
          const token = await storage.getItem(TOKEN_ITEM);
          if (token && token !== PENDING) await port.unregister(token);
        })());
      } catch { /* The phone is unregistered below. */ }
      try { await dropPhoneToken(); }
      catch { /* The stored token stays, so this is tried again while signed out. */ }
    },
    /** The sign-out did not happen. Registers again only if the session is still there. */
    async restore() {
      if (await ended()) return;
      released = false;
      try { await storage.removeItem(SIGNED_OUT_ITEM); } catch { /* Registration removes it too. */ }
      return sync(true);
    },
  };
}
