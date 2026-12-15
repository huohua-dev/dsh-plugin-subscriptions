import type { ProviderUsage } from './common.js';
import { type ResetEligibilityBasis, type ResetPlanGroup } from '../reset-eligibility.js';
import type { CodexResetConsumeOutcome } from './codex.js';
import type { WindowKind } from '../usage/constants.js';
export type ResetConsumeOutcome = CodexResetConsumeOutcome;
export interface ResetConfirmation {
    ticket: string;
    expiresAt: number;
    creditExpiresAt?: number;
    /** Verified plan coverage group for this confirmation. */
    planGroup: Exclude<ResetPlanGroup, 'unknown'>;
    /** Which rule permitted the reset. */
    basis: ResetEligibilityBasis;
    weeklyUsedPercent?: number;
    sessionUsedPercent?: number;
    monthlyUsedPercent?: number;
}
/** Manual-only redemption. Tickets are single-use; uncertain submissions park the account. */
export declare class ResetRedemption {
    private readonly read;
    private readonly consume;
    private readonly invalidate;
    /**
     * Told the exact instant a redemption is confirmed, so the usage window
     * tracker can split the account's windows there. Never
     * called for a rejected, no-op, or uncertain outcome: those are left to the
     * tracker's early-reset detection. The caller reports its own
     * errors; any that escape are swallowed, since the credit is already
     * spent and the redemption must still succeed.
     */
    private readonly onRedeemed?;
    private tickets;
    private busy;
    private uncertain;
    constructor(read: (account: string, signal: AbortSignal) => Promise<ProviderUsage>, consume: (account: string, creditId: string, requestId: string, signal: AbortSignal) => Promise<ResetConsumeOutcome>, invalidate: (account: string) => void, 
    /**
     * Told the exact instant a redemption is confirmed, so the usage window
     * tracker can split the account's windows there. Never
     * called for a rejected, no-op, or uncertain outcome: those are left to the
     * tracker's early-reset detection. The caller reports its own
     * errors; any that escape are swallowed, since the credit is already
     * spent and the redemption must still succeed.
     */
    onRedeemed?: ((account: string, at: number, kinds: readonly WindowKind[]) => void) | undefined);
    private eligible;
    prepare(account: string, signal: AbortSignal): Promise<ResetConfirmation>;
    redeem(account: string, ticket: string, signal: AbortSignal): Promise<ResetConsumeOutcome>;
}
