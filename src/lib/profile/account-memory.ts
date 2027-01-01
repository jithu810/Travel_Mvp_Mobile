import type { PublicJourney } from '../../types/journey';
import { photoIdentity } from '../media/image-cache-key';
import type { OwnProfile } from './edit-model';

// The signed-in person's own page as last loaded, so Account opens with the right details and refreshes behind them.
// App memory only, one account at a time. Cleared on sign-out.
export type AccountProfile = { id: string; username: string | null; displayName: string | null; bio: string | null; avatar: string | null; hasPhoto: boolean };
export type AccountStats = { friends: number | null; followers: number | null };
type Memory = { profile?: AccountProfile; journeys?: PublicJourney[]; stats?: AccountStats };
// Photo links last an hour; older details are loaded again instead.
const maxAge = 50 * 60 * 1000;
let memory: { userId: string; at: number; value: Memory } | null = null;

export function accountProfile(own: OwnProfile): AccountProfile {
  return { id: own.id, username: own.username, displayName: own.displayName, bio: own.bio, avatar: own.avatarPreview, hasPhoto: Boolean(own.avatarPath) };
}
export function recallAccount(userId: string | undefined): Memory {
  return memory && memory.userId === userId && Date.now() - memory.at < maxAge ? memory.value : {};
}
export function rememberAccount(userId: string, patch: Memory) {
  const old = recallAccount(userId), known = old.profile?.avatar, next = patch.profile?.avatar;
  // Every load signs a new link. For the same photo keep the link on screen, so the picture does not load again.
  const samePhoto = Boolean(known && next && photoIdentity(known) === photoIdentity(next));
  const profile = patch.profile && samePhoto ? { ...patch.profile, avatar: known! } : patch.profile ?? old.profile;
  // The age is that of the photo link: new counts or a kept link do not make it younger.
  const at = memory && memory.userId === userId && old.profile && (samePhoto || !patch.profile) ? memory.at : Date.now();
  memory = { userId, at, value: { ...old, ...patch, profile } };
}
export function forgetAccount() { memory = null; }
