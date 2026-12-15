import type { ProviderUsage, ResetCredit, UsageWindow } from './providers/common.js';
/** On Plus/Business Standard, an exhausted 5-hour window permits a reset when the selected credit expires within this horizon (inclusive). */
export declare const RESET_EXPIRING_CREDIT_HORIZON_MS: number;
type EligibilityWindow = Omit<UsageWindow, 'kind'> & {
    kind: string;
};
export type EligibilityUsage = Pick<ProviderUsage, 'plan' | 'stale' | 'refreshFailed' | 'staleAt' | 'resetCredits' | 'resetCreditsError'> & {
    windows?: EligibilityWindow[];
};
export type ResetPlanGroup = 'plusBusiness' | 'pro' | 'go' | 'unknown';
export type ResetEligibilityBasis = 'weekly' | 'sessionExhausted' | 'monthly';
export type ResetEligibilityResult = ResetEligibilityBasis | 'guard' | 'stale' | 'unknownPlan';
/** Map a `usage.plan` wire value to its reset coverage group; unknown plans fail closed. */
export declare function classifyResetPlan(plan: string | undefined): ResetPlanGroup;
/** Whether a credit carries a valid nonblank id. */
export declare function hasValidCreditId(credit: ResetCredit): credit is ResetCredit & {
    id: string;
};
/** Whether a credit has not expired (`expiresAt` absent or strictly in the future). */
export declare function isCreditUnexpired(credit: ResetCredit, now?: number): boolean;
/** Select the earliest-expiring usable credit (valid nonblank id and unexpired expiry). */
export declare function selectResetCredit<T extends ResetCredit>(credits: readonly T[] | undefined, now?: number): (T & {
    id: string;
}) | undefined;
/** Use the same fresh readings for the eligibility check, confirmation and tracking. */
export declare function freshCoveredPercents(usage: EligibilityUsage, planGroup: Exclude<ResetPlanGroup, 'unknown'>, now?: number): {
    weeklyUsedPercent?: number;
    sessionUsedPercent?: number;
    monthlyUsedPercent?: number;
};
/**
 * The local 80% guard is deliberately stricter than Codex's >20% minimum.
 * The 5-hour exception applies only to the exact credit selected for spending.
 */
export declare function resetEligibility(usage: EligibilityUsage, now?: number, credit?: ResetCredit | undefined): ResetEligibilityResult;
export {};
