import type { KimiSession } from '../auth/store.js';
import type { FetchFn, ProviderUsage } from './common.js';
/**
 * Fetch one Kimi Code account's subscription usage.
 * @param session - the logged-in OAuth session.
 * @param fetchFn - transport (injectable for tests).
 * @param signal - caller cancellation.
 * @returns windows, Extra Usage balance, and the plan tier when disclosed.
 */
export declare function fetchKimiUsage(session: KimiSession, fetchFn?: FetchFn, signal?: AbortSignal): Promise<ProviderUsage>;
