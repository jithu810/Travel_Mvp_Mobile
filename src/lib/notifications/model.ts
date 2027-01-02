// Rules for asking, the card, the reminder, taps and pushes received while the app is open.
import type { ForegroundBehaviour, NotificationTap, PushStorage } from './types';

export type PushState = { available: boolean; loaded: boolean; granted: boolean; canAskAgain: boolean };
export const CARD_PAUSE_MS = 30 * 24 * 60 * 60 * 1000;

export const isOff = (state: PushState) => state.available && state.loaded && !state.granted;

/** The first-sign-in screen: only where Android can still show its own box, and never above an intro. */
export const canAsk = (state: PushState, view: { userId: string | null; homeReady: boolean; introPending: boolean }) =>
  isOff(state) && state.canAskAgain && !!view.userId && view.homeReady && !view.introPending;

/** Pages other than Home that may show these pop-ups. Home has its own; never over sign-in or a running trip. */
export const asksOffHome = (path: string) => !['/', '/index', '/discover', '/auth'].includes(path) && !path.startsWith('/travel/');

/** The icon number tip: after notifications are allowed, only on phones where that number starts switched off. */
export const canTipIconNumber = (state: PushState, startsOff: boolean, view: { userId: string | null; homeReady: boolean; introPending: boolean }) =>
  startsOff && state.available && state.loaded && state.granted && !!view.userId && view.homeReady && !view.introPending;

export function cardPaused(closedAt: string | null, now: number) {
  const value = Number(closedAt);
  // A time in the future (a changed clock) does not hide the card for good.
  return !!closedAt && Number.isFinite(value) && value <= now && now - value < CARD_PAUSE_MS;
}

/** What each account has already seen on this phone. A failed read shows nothing. */
export function createPromptMemory(storage: PushStorage, now: () => number = Date.now) {
  const claimed = new Set<string>();
  // True only the first time for this account.
  async function claim(name: string) {
    if (claimed.has(name)) return false;
    claimed.add(name);
    try {
      if (await storage.getItem(name)) return false;
      await storage.setItem(name, String(now()));
      return true;
    } catch { claimed.delete(name); return false; }
  }
  return {
    /** The last handled tap (its id only), so the next start does not open it again. */
    async lastTap() { try { return await storage.getItem('push:tap'); } catch { return null; } },
    async saveTap(id: string) { try { await storage.setItem('push:tap', id); } catch { /* It may open once more. */ } },
    claimAsk: (userId: string) => claim('push:ask:' + userId),
    /** Once per phone, not per account: the switch belongs to the phone. */
    claimIconNumber: () => claim('push:icon-number'),
    claimReminder: (userId: string) => claim('push:reminder:' + userId),
    async cardHidden(userId: string) {
      try { return cardPaused(await storage.getItem('push:card:' + userId), now()); }
      catch { return true; }
    },
    async closeCard(userId: string) {
      try { await storage.setItem('push:card:' + userId, String(now())); }
      catch { /* It stays closed until the screen is opened again. */ }
    },
  };
}

/** Each tap opens once. Its data is handed on unread: the caller decides what it may open. */
export function createTapHandler(open: (data: unknown) => void, last?: { read: () => Promise<string | null>; save: (id: string) => Promise<void> }) {
  const seen = new Set<string>();
  return (tap: NotificationTap | null | undefined, coldStart = false) => {
    if (!tap) return;
    const id = tap.notification?.request?.identifier;
    const data = tap.notification?.request?.content?.data;
    if (!id) { open(data); return; }
    if (seen.has(id)) return;
    seen.add(id);
    const go = () => { void last?.save(id); open(data); };
    // The system can hand over an old tap again when the app starts.
    if (coldStart && last) void last.read().then(previous => { if (previous !== id) go(); });
    else go();
  };
}

/** With Notifications in front, the list updates itself and no banner is shown. */
export function foregroundBehaviour(notificationsInFront: boolean): ForegroundBehaviour {
  const show = !notificationsInFront;
  return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
}
