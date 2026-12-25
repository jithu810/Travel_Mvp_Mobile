import { isJourneyId } from '../discovery/model';
import { normalizeBlockedList } from './model';
import type { BlockedUser } from './types';

export type BlockedState = {
  userId: string | null; users: readonly BlockedUser[]; ids: ReadonlySet<string>;
  // ready = a list (saved on this phone or from the server) is known, or the first load has failed.
  ready: boolean; loading: boolean; error: string | null;
};
type Storage = { getItem(name: string): Promise<string | null>; setItem(name: string, value: string): Promise<unknown>; removeItem(name: string): Promise<unknown> };

export const emptyBlocked: BlockedState = Object.freeze({ userId: null, users: [], ids: new Set<string>(), ready: false, loading: false, error: null });
export const blockedStorageName = (userId: string) => 'safety.blocked.v1.' + userId;

// One signed-in user's block list at a time. Only ids and names are kept on the phone.
export function createBlockedStore(load: (userId: string, signal: AbortSignal) => Promise<BlockedUser[]>, storage: Storage) {
  let state = emptyBlocked;
  let request: AbortController | null = null;
  // Changes whenever a newer list replaces the one a pending cache read would restore.
  let revision = 0;
  const listeners = new Set<() => void>();
  // Device writes run in order, and none follows a sign-out, so a removed copy stays removed.
  let writes: Promise<unknown> = Promise.resolve();
  const signedOut = new Set<string>();
  const write = (task: () => unknown) => writes = writes.then(task).catch(() => { /* The in-memory list still applies. */ });
  function set(patch: Partial<BlockedState>) { state = { ...state, ...patch }; listeners.forEach(listener => listener()); }
  // The ids set keeps its identity while the members stay the same, so lists don't reload for nothing.
  function withUsers(users: readonly BlockedUser[]) {
    const same = users.length === state.ids.size && users.every(user => state.ids.has(user.id));
    return { users, ids: same ? state.ids : new Set(users.map(user => user.id)) };
  }
  function persist(userId: string, users: readonly BlockedUser[]) {
    const value = JSON.stringify(users.map(({ id, username, displayName }) => ({ id, username, displayName })));
    void write(() => signedOut.has(userId) ? undefined : storage.setItem(blockedStorageName(userId), value));
  }
  async function refresh(userId: string) {
    if (state.userId !== userId) return;
    request?.abort();
    const controller = new AbortController();
    request = controller;
    set({ loading: true, error: null });
    try {
      const users = await load(userId, controller.signal);
      if (controller.signal.aborted || state.userId !== userId) return;
      revision++;
      set({ ...withUsers(users), ready: true, loading: false, error: null });
      persist(userId, users);
    } catch (reason) {
      if (controller.signal.aborted || state.userId !== userId) return;
      // Keep the last known list.
      set({ ready: true, loading: false, error: reason instanceof Error ? reason.message : 'Couldn’t load that. Please retry.' });
    }
  }
  async function restore(userId: string, expected: number) {
    try {
      const saved = await storage.getItem(blockedStorageName(userId));
      if (!saved || state.userId !== userId || revision !== expected) return;
      const rows: unknown = JSON.parse(saved);
      const users = Array.isArray(rows) ? normalizeBlockedList(rows.map(row => ({ ...row, blockedAt: null }))) : null;
      if (users) set({ ...withUsers(users), ready: true });
    } catch { /* An unreadable copy is replaced by the next server load. */ }
  }
  function activate(userId: string | null) {
    const next = userId && isJourneyId(userId) ? userId : null;
    if (next === state.userId) { if (next && state.error && !state.loading) void refresh(next); return; }
    request?.abort(); request = null; revision++;
    state = emptyBlocked;
    set({ userId: next });
    if (!next) return;
    signedOut.delete(next);
    void restore(next, revision);
    void refresh(next);
  }
  // After a confirmed block or unblock: update at once, then reconcile with the server.
  function apply(userId: string, user: BlockedUser, blocked: boolean) {
    if (state.userId !== userId) return;
    const id = user.id.toLowerCase();
    const rest = state.users.filter(item => item.id !== id);
    const users = blocked ? [{ ...user, id }, ...rest] : rest;
    revision++;
    set({ ...withUsers(users), ready: true });
    persist(userId, users);
    void refresh(userId);
  }
  function clearUser(userId: string) {
    signedOut.add(userId);
    if (state.userId === userId) activate(null);
    return write(() => storage.removeItem(blockedStorageName(userId)));
  }
  return {
    activate, apply, refresh, clearUser,
    // Another account never sees this list.
    get: (userId: string | null) => userId && state.userId === userId ? state : emptyBlocked,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}
