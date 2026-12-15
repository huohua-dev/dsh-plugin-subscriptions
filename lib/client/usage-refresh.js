/**
 * Refresh scheduling for the composer usage badge: decides whether a request
 * starts a round, joins the one in flight, or queues one forced round, and
 * whether a click may bypass the server's shared usage cache.
 *
 * Kept free of React and RPC so the policy is testable with a fake clock; the
 * badge owns the round itself (what a "refresh" fetches and renders).
 */
import { BADGE_FORCE_MIN_INTERVAL_MS } from '../usage/refresh-policy.js';
import { messageOf } from './subscriptions-rpc.js';
/** Feature constants for click-to-refresh. */
export const USAGE_REFRESH = {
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
    MIN_FORCED_INTERVAL_MS: BADGE_FORCE_MIN_INTERVAL_MS,
};
/** Swallow a settled round's outcome when only its completion matters. */
const ignore = () => { };
/**
 * Serializes refresh rounds. At most one round runs; requests made while it
 * runs join it, except that a click arriving during a plain (poll) round,
 * when forcing is allowed, queues exactly one forced round after it, which
 * later clicks join. A rejected round rejects only its own callers.
 */
export class UsageRefreshGate {
    run;
    now;
    minForcedIntervalMs;
    current;
    queued;
    lastForcedAt;
    /**
     * @param run - performs one round.
     * @param now - clock in epoch ms (injected for tests).
     * @param minForcedIntervalMs - least time between forced round starts.
     */
    constructor(run, now = Date.now, minForcedIntervalMs = USAGE_REFRESH.MIN_FORCED_INTERVAL_MS) {
        this.run = run;
        this.now = now;
        this.minForcedIntervalMs = minForcedIntervalMs;
    }
    /**
     * Request a refresh.
     * @param wantForce - true for a user click, false for polls and reads.
     * @returns resolves when the round this request started or joined completes.
     */
    request(wantForce) {
        if (this.queued !== undefined)
            return this.queued;
        const force = wantForce && this.forceAllowed();
        if (this.current === undefined)
            return this.start(force);
        if (!force || this.current.force)
            return this.current.promise;
        this.queued = this.current.promise.then(ignore, ignore).then(() => {
            this.queued = undefined;
            return this.start(true);
        });
        return this.queued;
    }
    /** Whether a forced round is queued behind the currently running plain round. */
    get hasQueued() {
        return this.queued !== undefined;
    }
    forceAllowed() {
        return this.lastForcedAt === undefined || this.now() - this.lastForcedAt >= this.minForcedIntervalMs;
    }
    start(force) {
        if (force)
            this.lastForcedAt = this.now();
        const promise = this.run(force).finally(() => { this.current = undefined; });
        this.current = { force, promise };
        return promise;
    }
}
/**
 * Coordinates badge refreshes across all mounted and remounted badges sharing
 * one RPC connection. Wraps a single {@link UsageRefreshGate} so concurrent
 * mounts join one round and clicks across sibling or remounted badges share
 * the 60 s forced-refresh floor, while listeners attach/detach with component
 * lifecycle so unmounted closures are never retained.
 */
export class SharedUsageRefresh {
    gate;
    listeners = new Set();
    running = false;
    constructor(run, now = Date.now, minForcedIntervalMs = USAGE_REFRESH.MIN_FORCED_INTERVAL_MS) {
        this.gate = new UsageRefreshGate(async (force) => {
            this.running = true;
            for (const listener of [...this.listeners])
                listener.onStart();
            try {
                const outcome = await run(force);
                for (const listener of [...this.listeners])
                    listener.onOutcome(outcome);
            }
            finally {
                this.running = false;
                if (!this.gate.hasQueued) {
                    for (const listener of [...this.listeners])
                        listener.onSettled();
                }
            }
        }, now, minForcedIntervalMs);
    }
    subscribe(listener) {
        this.listeners.add(listener);
        return () => { this.listeners.delete(listener); };
    }
    /** True while a round is in flight or a forced round is queued behind it. */
    isBusy() {
        return this.running || this.gate.hasQueued;
    }
    request(wantForce) {
        return this.gate.request(wantForce);
    }
}
/** Empty initial error state. */
export function emptyUsageRefreshErrors() {
    return { statusError: undefined, accountErrors: new Map() };
}
/** Record a failed `status` RPC: replaces prior round failures with the latest status failure. */
export function recordStatusRefreshError(error) {
    return { statusError: messageOf(error), accountErrors: new Map() };
}
/** Record settled per-account usage results after a successful `status` RPC. */
export function recordAccountRefreshResults(keys, results) {
    const accountErrors = new Map();
    for (let i = 0; i < results.length; i++) {
        const key = keys[i];
        const result = results[i];
        if (key === undefined)
            continue;
        if (result.status === 'rejected') {
            accountErrors.set(key, { kind: 'message', message: messageOf(result.reason) });
        }
        else if (result.value.usage.refreshFailed === true) {
            accountErrors.set(key, { kind: 'unavailable' });
        }
    }
    return { statusError: undefined, accountErrors };
}
/**
 * Reconcile existing per-account errors against the client usage cache
 * without issuing any RPC. Preserves `statusError` and any account whose
 * cache entry is absent or still marked `refreshFailed: true`; clears an
 * account's error only when the cache holds a recovered snapshot or the
 * account is no longer in `liveKeys`.
 */
export function reconcileUsageRefreshErrors(state, liveKeys, readCached) {
    const accountErrors = new Map();
    for (const [key, failure] of state.accountErrors) {
        if (!liveKeys.has(key))
            continue;
        const cached = readCached(key);
        if (cached !== undefined && cached.refreshFailed !== true)
            continue;
        accountErrors.set(key, failure);
    }
    return { statusError: state.statusError, accountErrors };
}
/** Resolve the highest-priority failure to display on the badge pill and dialog. */
export function resolveUsageRefreshFailure(state) {
    if (state.statusError !== undefined)
        return { kind: 'message', message: state.statusError };
    let unavailable;
    for (const failure of state.accountErrors.values()) {
        if (failure.kind === 'message')
            return failure;
        unavailable ??= failure;
    }
    return unavailable;
}
