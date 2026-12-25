// Content safety v1 client contract (report, block list, terms). Mirrors report_content,
// list_blocked_users, get_terms_status, accept_terms and mutate_chat block/unblock.
export type ReportKind = 'journey' | 'profile';
export type ReportReason = 'spam' | 'harassment' | 'inappropriate' | 'other';
export type BlockedUser = { id: string; username: string | null; displayName: string | null; blockedAt: string | null };
export type TermsVersion = string | number;
export type TermsStatus = { requiredVersion: TermsVersion; accepted: boolean };

export type SafetyPort = {
  report(kind: ReportKind, targetId: string, reason: ReportReason, details: string | null, signal: AbortSignal): Promise<void>;
  blocked(signal: AbortSignal): Promise<BlockedUser[]>;
  setBlocked(targetId: string, blocked: boolean, signal: AbortSignal): Promise<void>;
  termsStatus(signal: AbortSignal): Promise<TermsStatus>;
  acceptTerms(version: TermsVersion, signal: AbortSignal): Promise<TermsStatus>;
};
