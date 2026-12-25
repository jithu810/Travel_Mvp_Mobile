import AsyncStorage from '@react-native-async-storage/async-storage';
import { createBlockedStore } from './blocked-store';
import { safetyPort } from './queries';
import type { BlockedUser } from './types';

export const blockedStore = createBlockedStore((userId, signal) => safetyPort(userId).blocked(signal), AsyncStorage);
export const blockedIds = (userId: string) => blockedStore.get(userId).ids;

// The server may have applied a change that could not be confirmed: read the list again.
const reread = (userId: string) => { if (blockedStore.get(userId).userId === userId) void blockedStore.refresh(userId); };

export async function setUserBlocked(userId: string, user: BlockedUser, blocked: boolean) {
  try { await safetyPort(userId).setBlocked(user.id, blocked, new AbortController().signal); }
  catch (reason) { reread(userId); throw reason; }
  blockedStore.activate(userId);
  blockedStore.apply(userId, user, blocked);
}
// For the chat menu, which only knows the conversation: `findPerson` looks up who it is with while
// `change` runs, so a confirmed change applies without waiting for the list to reload.
export async function changeChatBlock<T>(userId: string, blocked: boolean, findPerson: () => Promise<BlockedUser | null>, change: () => Promise<T>): Promise<T> {
  const person = Promise.resolve().then(findPerson).catch(() => null);
  let result: T;
  try { result = await change(); }
  catch (reason) { reread(userId); throw reason; }
  void person.then(user => { if (user) blockedStore.apply(userId, user, blocked); else reread(userId); });
  return result;
}
// Sign-out cleanup: removes the copy saved on this phone.
export const forgetBlocked = (userId: string) => blockedStore.clearUser(userId);
