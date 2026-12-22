import { isJourneyId } from '../discovery/model';
import { publicSupabase } from '../supabase/public';
import { resolvePhotos } from '../discovery/queries';
import { normalizeProfileJourneys, normalizePublicProfile, validHandle } from './model';

export async function loadPublicProfile(handle: string, signal: AbortSignal) {
  if (!validHandle(handle)) return null;
  const client = publicSupabase;
  if (!client) throw new Error('Public profiles are not configured yet.');
  const { data, error } = await client.rpc('get_public_profile', { handle }).abortSignal(signal);
  if (error) throw new Error('We couldn’t load this creator. Check your connection and retry.');
  if (!data) return null;
  const profile = normalizePublicProfile(data, handle);
  if (!profile) throw new Error('This creator profile is temporarily unavailable.');
  const { data: rows, error: journeyError } = await client.rpc('get_account_journeys', { owner_id: profile.id, collection: 'published' }).abortSignal(signal);
  if (journeyError) throw new Error('We couldn’t load this creator’s public journeys. Please try again.');
  // The avatar is signed at the same time as the journey photos, with the same fail-soft result.
  const avatarPath = profile.avatar;
  const signAvatar = async () => {
    if (!avatarPath?.startsWith('profile-avatars/')) return avatarPath;
    try {
      const { data: media } = await client.storage.from('profile-avatars')
        .createSignedUrls([avatarPath.slice('profile-avatars/'.length)], 3600);
      return media?.[0]?.signedUrl && !media[0].error ? media[0].signedUrl : null;
    } catch { return null; }
  };
  const [journeys, avatar] = await Promise.all([resolvePhotos(normalizeProfileJourneys(rows, profile.id), signal), signAvatar()]);
  profile.avatar = avatar;
  if (signal.aborted) throw new Error('Request cancelled.');
  return { profile, journeys };
}

// Same anonymous published collection contract used by public creator profiles.
export async function loadPublishedProfileJourneys(ownerId: string, signal: AbortSignal) {
  if (!isJourneyId(ownerId)) return [];
  const client = publicSupabase;
  if (!client) throw new Error('Public profiles are not configured yet.');
  const { data, error } = await client.rpc('get_account_journeys', { owner_id: ownerId, collection: 'published' }).abortSignal(signal);
  if (error) throw new Error('We couldn’t load your published journeys. Please try again.');
  return resolvePhotos(normalizeProfileJourneys(data, ownerId), signal);
}

// Each count is null when the backend omits it or sends something that is not a safe non-negative integer.
export type ProfileStats = { friends: number | null; followers: number | null; following: number | null };
const count = (value: unknown): number | null => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;

// Fail-soft PER KEY: the counts are decoration. An error, abort or non-object gives null; a missing or invalid key gives
// null for that number only (shown as "—") so one bad key never hides the others. Never throws.
export async function loadProfileStats(targetId: string, signal: AbortSignal): Promise<ProfileStats | null> {
  try {
    const client = publicSupabase;
    if (!isJourneyId(targetId) || !client) return null;
    const { data, error } = await client.rpc('get_profile_stats', { target_id: targetId }).abortSignal(signal);
    if (error || !data || typeof data !== 'object' || Array.isArray(data)) return null;
    const { friends, followers, following } = data as Record<string, unknown>;
    return { friends: count(friends), followers: count(followers), following: count(following) };
  } catch { return null; }
}
