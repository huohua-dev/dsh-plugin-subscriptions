/**
 * GLM Coding Plan usage and banked reset cards.
 *
 * The official ZCode client reads the Coding Plan windows from the same
 * `monitor` plane an API key can call: `GET {root}/api/monitor/usage/quota/limit`
 * with the minted `<id>.<secret>` key as a bare `authorization` header. The
 * minted key can also list the account's banked 5-hour/week reset cards.
 *
 * The response carries the 5-hour and weekly credit windows, the plan tier,
 * and one reset instant per window; there is no cash balance on this plane.
 */
import type { GlmSession } from '../auth/store.js';
import type { FetchFn, ProviderUsage } from './common.js';
/**
 * Fetch one GLM account's Coding Plan usage and banked reset cards.
 * @param session - the minted-key session.
 * @param fetchFn - transport (injectable for tests).
 * @param signal - caller cancellation.
 * @returns windows, plan tier, and the available reset cards.
 */
export declare function fetchGlmUsage(session: GlmSession, fetchFn?: FetchFn, signal?: AbortSignal): Promise<ProviderUsage>;
