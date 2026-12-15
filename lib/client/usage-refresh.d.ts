/** Feature constants for click-to-refresh. */
export declare const USAGE_REFRESH: {
    /**
     * Least time between two forced (cache-bypassing) rounds, measured from
     * the start of the previous forced round. A forced round asks every
     * logged-in account's provider for a fresh snapshot, so repeated clicks
     * inside this interval re-read the shared cache that the previous forced
     * round just refreshed instead of hitting the providers again. Claude's
     * usage endpoint rate-limits progressively (each hit in the window pushes
     * `retry-after` further out, see pool-usage.ts), so the floor stays well
     * above a double-click; it is far below the server's 5-minute TTL, which
     * keeps a click useful. Revisit if a provider documents its own limit.
     */
    readonly MIN_FORCED_INTERVAL_MS: 60000;
};
/** One refresh round; `force` true bypasses the server's fresh cache. */
export type UsageRefreshRun = (force: boolean) => Promise<void>;
/**
 * Serializes refresh rounds. At most one round runs; requests made while it
 * runs join it, except that a click arriving during a plain (poll) round,
 * when forcing is allowed, queues exactly one forced round after it, which
 * later clicks join. A rejected round rejects only its own callers.
 */
export declare class UsageRefreshGate {
    private readonly run;
    private readonly now;
    private readonly minForcedIntervalMs;
    private current;
    private queued;
    private lastForcedAt;
    /**
     * @param run - performs one round.
     * @param now - clock in epoch ms (injected for tests).
     * @param minForcedIntervalMs - least time between forced round starts.
     */
    constructor(run: UsageRefreshRun, now?: () => number, minForcedIntervalMs?: number);
    /**
     * Request a refresh.
     * @param wantForce - true for a user click, false for polls and reads.
     * @returns resolves when the round this request started or joined completes.
     */
    request(wantForce: boolean): Promise<void>;
    /** Whether a forced round is queued behind the currently running plain round. */
    get hasQueued(): boolean;
    private forceAllowed;
    private start;
}
/** Subscriber notified of shared RPC refresh lifecycle events without retaining unmounted closures. */
export interface SharedRefreshListener<Outcome> {
    onStart: () => void;
    onOutcome: (outcome: Outcome) => void;
    onSettled: () => void;
}
/**
 * Coordinates badge refreshes across all mounted and remounted badges sharing
 * one RPC connection. Wraps a single {@link UsageRefreshGate} so concurrent
 * mounts join one round and clicks across sibling or remounted badges share
 * the 60 s forced-refresh floor, while listeners attach/detach with component
 * lifecycle so unmounted closures are never retained.
 */
export declare class SharedUsageRefresh<Outcome> {
    private readonly gate;
    private readonly listeners;
    private running;
    constructor(run: (force: boolean) => Promise<Outcome>, now?: () => number, minForcedIntervalMs?: number);
    subscribe(listener: SharedRefreshListener<Outcome>): () => void;
    /** True while a round is in flight or a forced round is queued behind it. */
    isBusy(): boolean;
    request(wantForce: boolean): Promise<void>;
}
/** One per-account failure recorded by a badge refresh or cache reconciliation. */
export type UsageAccountFailure = {
    kind: 'message';
    message: string;
} | {
    kind: 'unavailable';
};
/** Complete error state of one badge across network rounds and cache-only updates. */
export interface UsageRefreshErrorState {
    statusError: string | undefined;
    /** Keyed by `${provider}:${accountKey}`, in roster order. */
    accountErrors: Map<string, UsageAccountFailure>;
}
/** Empty initial error state. */
export declare function emptyUsageRefreshErrors(): UsageRefreshErrorState;
/** Record a failed `status` RPC: replaces prior round failures with the latest status failure. */
export declare function recordStatusRefreshError(error: unknown): UsageRefreshErrorState;
/** Record settled per-account usage results after a successful `status` RPC. */
export declare function recordAccountRefreshResults(keys: readonly string[], results: readonly PromiseSettledResult<{
    usage: {
        refreshFailed?: boolean;
    };
}>[]): UsageRefreshErrorState;
/**
 * Reconcile existing per-account errors against the client usage cache
 * without issuing any RPC. Preserves `statusError` and any account whose
 * cache entry is absent or still marked `refreshFailed: true`; clears an
 * account's error only when the cache holds a recovered snapshot or the
 * account is no longer in `liveKeys`.
 */
export declare function reconcileUsageRefreshErrors(state: UsageRefreshErrorState, liveKeys: ReadonlySet<string>, readCached: (key: string) => {
    refreshFailed?: boolean;
} | undefined): UsageRefreshErrorState;
/** Resolve the highest-priority failure to display on the badge pill and dialog. */
export declare function resolveUsageRefreshFailure(state: UsageRefreshErrorState): UsageAccountFailure | undefined;
