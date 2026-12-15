/**
 * Health bookkeeping for pool members: which `(provider, account, model)`
 * member is cooling down after a failure, and for how long. Purely in-memory
 * — a restart re-probes members naturally, so nothing here is persisted.
 *
 * The failure classifier maps the adapters' stable `LlmError` codes (see
 * `httpLlmError`/`mapFetchFailure` in `common.ts`) to one of three actions:
 * switch to another member with a cooldown, switch without recording a
 * cooldown (transport blips and empty completions say nothing about the
 * account), or rethrow
 * (the request itself is at fault and another account would fail alike).
 */
import { LlmError } from '@deepseek-ai/dsh-llm';
import type { ProviderId } from '../auth/store.js';
/** Registry key for one pool member. */
export declare function memberKey(provider: ProviderId, account: string, model: string): string;
/** Registry key parking EVERY member of one account (account-level failures). */
export declare function accountKey(provider: ProviderId, account: string): string;
/** Default cooldown when a quota/rate failure carries no `retry-after`. */
export declare const DEFAULT_QUOTA_COOLDOWN_MS: number;
/**
 * Ceiling on a quota park, whatever `retry-after` the provider disclosed.
 *
 * A subscription window that reopens hours out is not something one request's
 * cooldown can represent: the authoritative usage snapshot already models
 * exhaustion (`QUOTA_EXHAUSTED_PERCENT`) and its TTL, and `select()` consults
 * it on every call. Trusting a single 429 for the whole window instead turns
 * one response into a multi-day outage for every model on the account — the
 * reported case parked all Codex accounts for 40–56 h on a weekly rollover
 * while the usage endpoint still showed 0–35 % used. Past this ceiling the
 * pool re-probes; a still-exhausted account is caught by the usage snapshot
 * before any request goes out, and a stale one recovers immediately.
 */
export declare const MAX_QUOTA_COOLDOWN_MS: number;
/** Auth failures recheck after a day; a re-login clears the record immediately. */
export declare const AUTH_COOLDOWN_MS: number;
/** Transient server-side failures cool down briefly. */
export declare const TRANSIENT_COOLDOWN_MS = 60000;
/** Whether a failure parks one member or the account's whole quota. */
export type PoolFailureScope = 'member' | 'account';
/** What the pool should do with a member that just failed. */
export type PoolFailureAction = {
    action: 'switch';
    cooldownMs: number;
    /** Genuine upstream retry delay when longer than the capped internal cooldown. */
    retryAfterMs?: number;
    reason: string;
    scope: PoolFailureScope;
} | {
    action: 'switch';
} | {
    action: 'throw';
};
/** Whether a provider's quota cooldowns are model-scoped rather than account-wide. */
export declare function isModelScopedQuotaProvider(provider: ProviderId): boolean;
/**
 * Failure codes that describe an exhausted quota WINDOW rather than a broken
 * account. A window reopens on the provider's own schedule, so a park derived
 * from one is a retry hint that the authoritative usage snapshot may overrule;
 * every other code (auth, plan availability, transport) says something about
 * the account or the login that a usage lookup cannot contradict.
 */
export declare function isQuotaCooldownReason(reason: string): boolean;
/**
 * Classify a member failure. Quota and rate-limit failures cool down (using
 * the provider's own `retry-after` when sent, which is more accurate than
 * any fixed guess) — account-wide for account-metered providers, per-member
 * for model-scoped ones; auth failures park the account until re-login
 * (credentials are account-level); transient request failures switch without
 * a shared health record, so auxiliary requests cannot park healthy accounts;
 * everything else — most importantly CONTEXT_WINDOW_EXCEEDED and ABORTED —
 * is the request's own fault and is rethrown untouched.
 * @param error - the failure thrown by a member adapter's stream.
 * @param provider - the failing member's provider (decides the quota scope).
 * @returns the action the pool should take.
 */
export declare function classifyPoolFailure(error: unknown, provider: ProviderId): PoolFailureAction;
export interface HealthRecord {
    id: number;
    recordedAt: number;
    unavailableUntil: number;
    retryUntil: number;
    /** Concurrent short rate limits still apply even if a longer quota hint is disproved. */
    backoffUntil: number;
    reason: string;
    failure?: LlmError;
}
/** Options for {@link PoolHealthRegistry.markUnavailable}. */
export interface MarkUnavailableOptions {
    /** Genuine upstream retry delay when longer than the capped internal cooldown. */
    retryAfterMs?: number;
    /** The failure that parked the member, so an exhausted pool can report it as thrown. */
    failure?: LlmError;
}
/** One cooling record, named by its registry key (feeds the exhausted-pool diagnosis). */
export interface CoolingRecord {
    key: string;
    unavailableUntil: number;
    /** Genuine upstream retry instant when longer than `unavailableUntil`. */
    retryUntil?: number;
    /** The failure code that parked the member (`RATE_LIMIT`, `AUTH`, `SERVER`, …). */
    reason: string;
}
/** A captured long account-wide quota park eligible for usage reconciliation. */
export interface ReconcilableQuotaRecord {
    key: string;
    id: number;
    recordedAt: number;
}
/** The recovery instant an exhausted pool should advertise upstream. */
export declare function recoveryHintUntil(record: Pick<CoolingRecord, 'unavailableUntil' | 'retryUntil'>): number;
/** Options for {@link PoolHealthRegistry}. */
export interface PoolHealthOptions {
    /** Remember cooldowns across requests (default true). */
    enabled?: boolean;
}
/**
 * Cooldown registry keyed by {@link memberKey}. A member whose cooldown has
 * expired is simply available again — recovery is proven by the next real
 * request, not by a background probe.
 */
export declare class PoolHealthRegistry {
    private readonly records;
    private nextId;
    private enabled;
    constructor(options?: PoolHealthOptions);
    /**
     * Turn recording on or off at runtime (the Settings toggle). Disabling
     * clears what was already parked, so the switch takes effect for the very
     * next request instead of waiting out the longest existing cooldown.
     */
    setEnabled(enabled: boolean): void;
    /** Whether a member may serve: neither it nor its whole account is cooling. */
    isMemberAvailable(provider: ProviderId, account: string, model: string, now?: number): boolean;
    /**
     * The records currently blocking one member — the account-wide one and the
     * member-level one, whichever exist and have not expired.
     *
     * Lets a caller distinguish "parked because a request was rejected" from
     * "parked because the provider says this account cannot serve", which is the
     * difference between a hint an authoritative snapshot may overrule and a
     * verdict it cannot.
     * @param provider - the member's provider.
     * @param account - the member's account key.
     * @param model - the member's model.
     * @param now - the instant to evaluate at.
     * @returns every live blocking record, oldest expiry first; empty when clear.
     */
    blockingRecords(provider: ProviderId, account: string, model: string, now?: number): CoolingRecord[];
    /**
     * Return the captured long account-wide quota park blocking this member, if
     * and only if it is eligible for usage reconciliation:
     * - not a model-scoped quota provider (Claude per-model resets stay respected)
     * - no member-level blocker (transient, availability, or model-scoped)
     * - the account-wide blocker is a quota/rate-limit park whose genuine wait
     *   exceeded {@link MAX_QUOTA_COOLDOWN_MS} (short Retry-After and default
     *   burst backoffs are never defeated by remaining weekly quota)
     */
    reconcilableQuotaRecord(provider: ProviderId, account: string, model: string, now?: number): ReconcilableQuotaRecord | undefined;
    /** Latest `recordedAt` across live blocking records for one member, if any. */
    latestBlockingRecordedAt(provider: ProviderId, account: string, model: string, now?: number): number | undefined;
    /** Whether one registry key is clear right now. */
    isAvailable(key: string, now?: number): boolean;
    /** The reason and recovery time for one key, while its cooldown is active. */
    coolingRecord(key: string, now?: number): CoolingRecord | undefined;
    private activeRecord;
    /** Park a member for `cooldownMs`; a longer existing cooldown wins. */
    markUnavailable(key: string, cooldownMs: number, reason: string, now?: number, options?: MarkUnavailableOptions): void;
    /**
     * The effective blocker, named by its registry key: both account and member
     * must recover before a call, so the later-recovering record wins (by the
     * provider's genuine reset when that outlasts the capped internal cooldown).
     */
    memberBlocker(provider: ProviderId, account: string, model: string, now?: number): (HealthRecord & {
        key: string;
    }) | undefined;
    /**
     * Epoch ms at which the earliest cooling record among `keys` recovers;
     * `undefined` when none of them is cooling. The registry is shared by
     * every pool, so the caller passes the keys of ITS members (member and
     * account keys alike) — an unrelated pool's cooldown must not shape this
     * pool's retry hint. Feeds the pool-exhausted error's
     * `providerRetryAfterMs`.
     */
    earliestRecovery(keys: ReadonlySet<string>, now?: number): number | undefined;
    /**
     * The earliest-recovering cooling record among `keys` (with the failure
     * code that parked it), or `undefined` when none of them is cooling. Lets
     * an exhausted pool say WHY its members are parked, instead of assuming a
     * rate limit.
     */
    earliestRecoveryRecord(keys: ReadonlySet<string>, now?: number): CoolingRecord | undefined;
    /** Drop records of one provider, or of a single account when given (auth changes). */
    clear(provider: ProviderId, account?: string): void;
    /**
     * Release one specific quota-cooldown record only if it is still the exact
     * record captured earlier. Prevents a slow usage check from erasing a newer
     * block written during an await.
     */
    releaseQuotaRecord(key: string, id: number): boolean;
    /**
     * Drop only quota-derived parks for an account (and, when given, one specific
     * model), keeping every non-quota record (auth, suspension, allowance limit,
     * server) and never touching sibling models on the same account.
     *
     * When `model` is omitted, only the account-wide quota record is considered;
     * per-model lanes (such as Claude Opus/Sonnet) remain isolated.
     * @param provider - the account's provider.
     * @param account - the account key.
     * @param model - optional model whose member-scoped quota record may also be cleared.
     * @returns how many records were released.
     */
    clearQuotaCooldowns(provider: ProviderId, account: string, model?: string): number;
}
