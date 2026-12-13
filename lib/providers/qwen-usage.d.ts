/**
 * Qwen 千问AI平台 quota, reset instant and balance.
 *
 * An inference API key cannot read quota. This module therefore uses the
 * console credentials stored by the device login (see `auth/qwen-console.ts`)
 * to call the same Token Plan management APIs as the official CLI:
 *
 * - `usage` reports the monthly (or legacy weekly) used ratio and reset time;
 * - `subscription` reports the plan code and term;
 * - `quota-config` (public) supplies the tier's credit allotment, so the
 *   remaining credits can be derived without guessing;
 * - pay-as-you-go accounts instead report their cash balance through
 *   `GetFundAccountAvailableAmount`.
 */
import type { QwenSession } from '../auth/store.js';
import type { FetchFn, ProviderUsage } from './common.js';
/** Result of one quota read, plus a session update worth persisting. */
export interface QwenUsageResult {
    usage: ProviderUsage;
    updated?: QwenSession;
}
/**
 * Read one Qwen account's quota, reset instants and remaining balance.
 * @param session - the stored platform-key session; console credentials are required.
 * @param fetchFn - transport (injectable for tests).
 * @param signal - caller cancellation.
 * @returns the usage snapshot and, when a gateway token was refreshed, the session to persist.
 */
export declare function fetchQwenUsage(session: QwenSession, fetchFn?: FetchFn, signal?: AbortSignal): Promise<QwenUsageResult>;
