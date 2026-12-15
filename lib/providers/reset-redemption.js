import { randomUUID } from 'node:crypto';
import { classifyResetPlan, freshCoveredPercents, isCreditUnexpired, resetEligibility, selectResetCredit, } from '../reset-eligibility.js';
/** Manual-only redemption. Tickets are single-use; uncertain submissions park the account. */
export class ResetRedemption {
    read;
    consume;
    invalidate;
    onRedeemed;
    tickets = new Map();
    busy = new Set();
    uncertain = new Set();
    constructor(read, consume, invalidate, 
    /**
     * Told the exact instant a redemption is confirmed, so the usage window
     * tracker can split the account's windows there. Never
     * called for a rejected, no-op, or uncertain outcome: those are left to the
     * tracker's early-reset detection. The caller reports its own
     * errors; any that escape are swallowed, since the credit is already
     * spent and the redemption must still succeed.
     */
    onRedeemed) {
        this.read = read;
        this.consume = consume;
        this.invalidate = invalidate;
        this.onRedeemed = onRedeemed;
    }
    eligible(usage, now, credit, reconfirm = false) {
        if (usage.resetCreditsError)
            throw new Error('Reset credits could not be verified.');
        const basis = resetEligibility(usage, now, credit);
        const planGroup = classifyResetPlan(usage.plan);
        const suffix = reconfirm ? ' Start again to reconfirm.' : '';
        if (basis === 'unknownPlan' || planGroup === 'unknown') {
            throw new Error(`Reset blocked: account plan is missing or unsupported for manual reset coverage.${suffix}`);
        }
        if (basis !== 'weekly' && basis !== 'sessionExhausted' && basis !== 'monthly') {
            if (planGroup === 'pro') {
                throw new Error(`Reset blocked: on Pro plans, fresh weekly usage must be at least 80%.${suffix}`);
            }
            if (planGroup === 'go') {
                throw new Error(`Reset blocked: on Go plans, fresh monthly usage must be at least 80%.${suffix}`);
            }
            throw new Error(`Reset blocked: fresh weekly usage must be at least 80%, or the 5-hour window must be exhausted with the selected reset credit expiring within 3 days.${suffix}`);
        }
        return {
            planGroup,
            basis,
            ...freshCoveredPercents(usage, planGroup, now),
        };
    }
    async prepare(account, signal) {
        if (this.busy.has(account) || this.uncertain.has(account))
            throw new Error('Reset blocked: an operation is pending or its outcome is uncertain. Check Codex before retrying.');
        const usage = await this.read(account, signal);
        const now = Date.now();
        if (this.busy.has(account) || this.uncertain.has(account))
            throw new Error('Reset blocked: operation pending or uncertain.');
        const credit = selectResetCredit(usage.resetCredits, now);
        const eligibility = this.eligible(usage, now, credit);
        if (!credit)
            throw new Error('No available reset credit.');
        for (const [key, value] of this.tickets)
            if (value.account === account || value.expiresAt <= now)
                this.tickets.delete(key);
        const ticket = randomUUID();
        const expiresAt = now + 60_000;
        this.tickets.set(ticket, { account, creditId: credit.id, expiresAt, planGroup: eligibility.planGroup });
        return { ticket, expiresAt, ...eligibility, ...(credit.expiresAt === undefined ? {} : { creditExpiresAt: credit.expiresAt }) };
    }
    async redeem(account, ticket, signal) {
        const pending = this.tickets.get(ticket);
        this.tickets.delete(ticket);
        if (!pending || pending.account !== account || pending.expiresAt <= Date.now())
            throw new Error('Confirmation expired. Start again.');
        if (this.busy.has(account) || this.uncertain.has(account))
            throw new Error('Reset blocked: operation pending or uncertain.');
        this.busy.add(account);
        try {
            const usage = await this.read(account, signal);
            const now = Date.now();
            if (pending.expiresAt <= now)
                throw new Error('Confirmation expired. Start again.');
            if (usage.resetCreditsError)
                throw new Error('Reset credits could not be verified.');
            const credit = usage.resetCredits?.find(c => c.id === pending.creditId && isCreditUnexpired(c, now));
            if (!credit)
                throw new Error('The selected reset is no longer available. Start again to reconfirm.');
            const checked = this.eligible(usage, now, credit, true);
            if (checked.planGroup !== pending.planGroup)
                throw new Error('Reset coverage changed. Start again to reconfirm.');
            // Mark before submission: no blind retry after transport or response ambiguity.
            this.uncertain.add(account);
            let outcome;
            try {
                const raw = await this.consume(account, pending.creditId, randomUUID(), signal);
                if (raw !== 'reset' && raw !== 'nothing_to_reset') {
                    throw new Error('Unexpected reset consume outcome.');
                }
                outcome = raw;
            }
            catch {
                throw new Error('Reset outcome could not be confirmed. Do not retry or restart to bypass this block; verify credits and limits in Codex first.');
            }
            this.uncertain.delete(account);
            if (outcome === 'reset') {
                try {
                    // A full allowance keeps its existing reset schedule.
                    const kinds = [];
                    if (checked.weeklyUsedPercent)
                        kinds.push('weekly');
                    if (checked.sessionUsedPercent)
                        kinds.push('5h');
                    if (checked.monthlyUsedPercent)
                        kinds.push('monthly');
                    this.onRedeemed?.(account, Date.now(), kinds);
                }
                catch {
                    // Tracking is best effort; see the constructor.
                }
            }
            return outcome;
        }
        finally {
            this.busy.delete(account);
            this.invalidate(account);
        }
    }
}
