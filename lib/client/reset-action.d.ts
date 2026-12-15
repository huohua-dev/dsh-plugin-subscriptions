import type { ResetCredit } from '../providers/common.js';
import type { ResetConfirmation } from '../providers/reset-redemption.js';
import { type EligibilityUsage } from '../reset-eligibility.js';
type ResetActionBlockKey = 'resetUseGuard' | 'resetUseGuardPro' | 'resetUseGuardGo' | 'resetUsePlanUnknown' | 'resetUseRefresh' | 'resetUseRestart';
export type ResetConfirmationDetails = Partial<Omit<ResetConfirmation, 'ticket' | 'expiresAt' | 'creditExpiresAt'>>;
/** Pick the credit row that carries the manual-reset button, matching server selection. */
export declare function resetActionTarget<T extends ResetCredit>(credits: readonly T[] | undefined, now?: number): T | undefined;
/** Explain client-side gating; the server independently revalidates before spending. */
export declare function resetActionBlock(usage: EligibilityUsage, now?: number): ResetActionBlockKey | undefined;
/** Plan-specific warning key for the confirmation dialog. */
export declare function resetConfirmationWarningKey(confirmation: Pick<ResetConfirmationDetails, 'planGroup' | 'basis'>): 'resetUseWarning' | 'resetUseWarningPro' | 'resetUseWarningGo';
interface ConfirmationRow {
    labelKey: 'usageWeekly' | 'usageSession' | 'usageMonthly';
    usedPercent: number;
}
export declare function resetConfirmationPercents(confirmation: ResetConfirmationDetails): ConfirmationRow[];
/** Map a `consumeReset` RPC outcome to its localized status message key. */
export declare function resetConsumeMessageKey(result: {
    ok?: boolean;
    outcome?: string;
} | undefined): 'resetUseSuccess' | 'resetUseNoop' | 'resetUseUnconfirmed';
export {};
