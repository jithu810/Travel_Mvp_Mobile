import { termsChanged } from './queries';
import type { SafetyPort, TermsVersion } from './types';

type Storage = { getItem(name: string): Promise<string | null>; setItem(name: string, value: string): Promise<unknown>; removeItem(name: string): Promise<unknown> };
export type TermsResult =
  | { kind: 'accepted' }
  | { kind: 'required'; version: TermsVersion; message: string | null }
  | { kind: 'error'; message: string };

export const termsStorageName = (userId: string) => 'safety.terms.v1.' + userId;
const changed = 'The terms have changed. Please review them and accept again.';
const message = (reason: unknown) => reason instanceof Error ? reason.message : 'Couldn’t load that. Please retry.';

// The saved value is the version this user accepted on this phone. It is only used when the
// server status can't be loaded.
export function createTermsCheck(userId: string, port: Pick<SafetyPort, 'termsStatus' | 'acceptTerms'>, storage: Storage) {
  const name = termsStorageName(userId);
  const cached = () => storage.getItem(name).then(value => Boolean(value), () => false);
  async function remember(version: TermsVersion) { try { await storage.setItem(name, String(version)); } catch { /* Asked again next time. */ } }
  async function check(signal: AbortSignal): Promise<TermsResult> {
    try {
      const status = await port.termsStatus(signal);
      if (status.accepted) { await remember(status.requiredVersion); return { kind: 'accepted' }; }
      try { await storage.removeItem(name); } catch { /* Overwritten on the next accept. */ }
      return { kind: 'required', version: status.requiredVersion, message: null };
    } catch (reason) {
      return await cached() ? { kind: 'accepted' } : { kind: 'error', message: message(reason) };
    }
  }
  async function accept(version: TermsVersion, signal: AbortSignal): Promise<TermsResult> {
    try {
      const status = await port.acceptTerms(version, signal);
      if (status.accepted) { await remember(status.requiredVersion); return { kind: 'accepted' }; }
      return { kind: 'required', version: status.requiredVersion, message: changed };
    } catch (reason) {
      if (message(reason) !== termsChanged) return { kind: 'required', version, message: message(reason) };
      const next = await check(signal);
      return next.kind === 'required' ? { ...next, message: changed } : next;
    }
  }
  return { cached, check, accept };
}
