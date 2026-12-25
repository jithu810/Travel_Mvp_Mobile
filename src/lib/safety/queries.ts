import { supabase } from '../supabase/client';
import { isJourneyId, object } from '../discovery/model';
import { maxReportDetails, normalizeBlockedList, normalizeReportResult, normalizeTermsStatus, termsVersion } from './model';
import type { SafetyPort } from './types';

export const safetyUnavailable = 'This is not available yet.';
export const termsChanged = 'Terms version changed';
const signIn = 'Sign in to continue.';
const loadFailed = 'Couldn’t load that. Please retry.';
const unconfirmed = 'Couldn’t confirm that. Please retry.';
const invalid = 'Invalid safety action.';
// Fixed server texts that are safe to show as-is (they never contain report text).
const serverMessages = ['Invalid report', 'Details are too long', 'Cannot report yourself', termsChanged, 'Content unavailable', 'Too many reports. Please try later.'];
const safeMessages = [safetyUnavailable, signIn, loadFailed, unconfirmed, invalid, ...serverMessages];
const reasons = ['spam', 'harassment', 'inappropriate', 'other'];
const chatStates = ['active', 'request', 'pending', 'blocked', 'declined', 'none'];

// Bound to one signed-in user. Report text is never logged here.
export function safetyPort(userId: string): SafetyPort {
  const client = supabase;
  if (!client || !isJourneyId(userId)) throw new Error(signIn);
  async function request<T>(signal: AbortSignal, write: boolean, operation: (inner: AbortSignal) => Promise<T>) {
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal.addEventListener('abort', cancel, { once: true });
    if (signal.aborted) cancel();
    // A different account signing in mid-request cancels it.
    const { data: { subscription } } = client!.auth.onAuthStateChange((_event, session) => { if (session?.user.id !== userId) cancel(); });
    let timer: ReturnType<typeof setTimeout> | undefined;
    let rejectAbort: (() => void) | undefined;
    const failed = write ? unconfirmed : loadFailed;
    const deadline = new Promise<never>((_resolve, reject) => {
      rejectAbort = () => reject(new Error(failed));
      controller.signal.addEventListener('abort', rejectAbort, { once: true });
      timer = setTimeout(cancel, 15000);
      if (controller.signal.aborted) rejectAbort();
    });
    const check = () => { if (controller.signal.aborted) throw new Error(failed); };
    async function verify() {
      check();
      const { data, error } = await client!.auth.getUser();
      check();
      if (error || data.user?.id !== userId) throw new Error(signIn);
    }
    try {
      return await Promise.race([(async () => { await verify(); const result = await operation(controller.signal); check(); return result; })(), deadline]);
    } catch (reason) {
      throw new Error(reason instanceof Error && safeMessages.includes(reason.message) ? reason.message : failed);
    } finally {
      clearTimeout(timer); subscription.unsubscribe(); signal.removeEventListener('abort', cancel);
      if (rejectAbort) controller.signal.removeEventListener('abort', rejectAbort);
      cancel();
    }
  }
  async function rpc(name: string, args: Record<string, unknown>, signal: AbortSignal, write: boolean) {
    const call = () => client!.rpc(name, args).abortSignal(signal);
    let { data, error } = await call();
    // A block can lose a database lock race (deadlock or lock timeout): try once more.
    if (args.action === 'block' && (error?.code === '40P01' || error?.code === '55P03') && !signal.aborted) ({ data, error } = await call());
    if (error) {
      if (error.code === 'PGRST202' || error.code === '42883') throw new Error(safetyUnavailable);
      if (error.code === '28000') throw new Error(signIn);
      if (serverMessages.includes(error.message)) throw new Error(error.message);
      throw new Error(write ? unconfirmed : loadFailed);
    }
    return data;
  }
  return {
    report: (kind, targetId, reason, details, signal) => request(signal, true, async inner => {
      if ((kind !== 'journey' && kind !== 'profile') || !isJourneyId(targetId) || !reasons.includes(reason)
        || !(details === null || (typeof details === 'string' && details.length <= maxReportDetails))) throw new Error(invalid);
      if (!normalizeReportResult(await rpc('report_content', { kind, target_id: targetId, reason, details }, inner, true))) throw new Error(unconfirmed);
    }),
    blocked: signal => request(signal, false, async inner => {
      const users = normalizeBlockedList(await rpc('list_blocked_users', {}, inner, false));
      if (!users) throw new Error(loadFailed);
      return users;
    }),
    setBlocked: (targetId, blocked, signal) => request(signal, true, async inner => {
      if (!isJourneyId(targetId) || targetId.toLowerCase() === userId.toLowerCase()) throw new Error(invalid);
      // The existing chat RPC; it needs no conversation and returns conversationId null without one.
      const value = object(await rpc('mutate_chat', { action: blocked ? 'block' : 'unblock', target_id: targetId }, inner, true));
      // A block counts only as 'blocked'; an unblock must not leave it (chat_v1 returns the view state).
      if (!value || !chatStates.includes(value.state as string) || (value.state === 'blocked') !== blocked) throw new Error(unconfirmed);
    }),
    termsStatus: signal => request(signal, false, async inner => {
      const status = normalizeTermsStatus(await rpc('get_terms_status', {}, inner, false));
      if (!status) throw new Error(loadFailed);
      return status;
    }),
    acceptTerms: (version, signal) => request(signal, true, async inner => {
      if (!termsVersion(version)) throw new Error(invalid);
      const status = normalizeTermsStatus(await rpc('accept_terms', { version }, inner, true));
      if (!status) throw new Error(unconfirmed);
      return status;
    }),
  };
}
