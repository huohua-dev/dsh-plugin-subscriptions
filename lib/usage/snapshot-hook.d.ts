/**
 * The single snapshot hook of the usage window tracker.
 *
 * Settings, the usage badge and pool routing use the same fetcher table.
 * Observe each completed fetch once, regardless of how many callers joined it.
 */
import type { ProviderId } from '../auth/store.js';
import type { ProviderUsage } from '../providers/common.js';
export type UsageFetcher = (account: string, signal: AbortSignal) => Promise<ProviderUsage>;
/** Per-provider per-account usage lookup; providers without a usage endpoint (copilot) are absent. */
export type UsageFetchers = Partial<Record<ProviderId, UsageFetcher>>;
export type SnapshotObserver = (provider: ProviderId, account: string, snapshot: ProviderUsage, completedAt: number) => void;
/**
 * Wrap every present fetcher of `fetchers` in place so each successful fetch
 * is reported to `observe` after it completes. A failed fetch is not
 * reported. An observer exception goes to `onWarn` and never reaches the
 * fetch caller, which always receives the fetcher's own snapshot.
 * Call it once per table: a second call wraps the wrappers, and every fetch
 * would then be observed twice.
 * @returns the same `fetchers` object.
 */
export declare function observeUsageFetchers(fetchers: UsageFetchers, observe: SnapshotObserver, onWarn?: (message: string) => void, now?: () => number): UsageFetchers;
