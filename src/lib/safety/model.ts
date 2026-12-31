import { isJourneyId, object } from '../discovery/model';
import type { BlockedUser, TermsStatus, TermsVersion } from './types';

export const maxBlocked = 500;
export const maxReportDetails = 500;

export const termsVersion = (value: unknown): value is TermsVersion =>
  (typeof value === 'string' && value.length > 0 && value.length <= 64) || (typeof value === 'number' && Number.isSafeInteger(value) && value > 0);

export function normalizeReportResult(value: unknown): boolean {
  return object(value)?.reported === true;
}

export function normalizeBlockedUser(value: unknown): BlockedUser | null {
  const row = object(value);
  if (!row || typeof row.id !== 'string' || !isJourneyId(row.id)
    || !(row.username === null || (typeof row.username === 'string' && /^[a-zA-Z0-9_]{3,30}$/.test(row.username)))
    // Counted in characters, as the database does: most emoji have a length of 2.
    || !(row.displayName === null || (typeof row.displayName === 'string' && Array.from(row.displayName).length <= 100))
    || !(row.blockedAt === null || (typeof row.blockedAt === 'string' && row.blockedAt.length <= 64 && Number.isFinite(Date.parse(row.blockedAt))))) return null;
  return { id: row.id.toLowerCase(), username: row.username as string | null, displayName: (row.displayName as string | null)?.trim() || null, blockedAt: row.blockedAt as string | null };
}

// One bad row rejects the whole list: a partial list would silently show someone who is blocked.
export function normalizeBlockedList(value: unknown): BlockedUser[] | null {
  if (!Array.isArray(value) || value.length > maxBlocked) return null;
  const users = value.map(normalizeBlockedUser);
  if (users.some(user => !user) || new Set(users.map(user => user?.id)).size !== users.length) return null;
  return users as BlockedUser[];
}

export function normalizeTermsStatus(value: unknown): TermsStatus | null {
  const row = object(value);
  return row && termsVersion(row.requiredVersion) && typeof row.accepted === 'boolean'
    ? { requiredVersion: row.requiredVersion, accepted: row.accepted } : null;
}

export const blockedName = (user: { username: string | null; displayName: string | null }) =>
  user.displayName || (user.username ? '@' + user.username : 'Traveler');
