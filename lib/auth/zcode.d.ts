import type { GlmSession } from './store.js';
/** Which ZCode station (identity provider) the user signs in with. */
export type GlmStation = 'bigmodel' | 'zai';
/** ZCode CLI flow host (same for both stations). */
export declare const ZCODE_HOST = "https://zcode.z.ai";
/** One in-flight ZCode login. */
export interface GlmLoginAttempt {
    /** URL the user opens to authorize; use it verbatim. */
    readonly authorizeUrl: string;
    /** Settle when the browser login and key provisioning finish. */
    wait(): Promise<GlmSession>;
    /** Abort the attempt; `wait` rejects with a cancellation error. */
    cancel(): void;
}
/** Injectable transport + clock, for tests. */
export interface ZcodeOptions {
    fetchFn?: typeof fetch;
    now?: () => number;
    signal?: AbortSignal;
    /** Test seam: poll cadence floor (defaults to the server-friendly 2s). */
    minPollMs?: number;
}
/** Start the server-mediated login: create a flow and return its attempt. */
export declare function startGlmLogin(station: GlmStation, options?: ZcodeOptions): Promise<GlmLoginAttempt>;
/**
 * Mint (or reuse) the coding-plan key on the station's business API.
 *
 * bigmodel's accepted Authorization form is not documented; two working
 * implementations send the token raw, so that is tried first and a `Bearer`
 * retry covers the other side of an API drift.
 */
export declare function mintKey(station: GlmStation, businessToken: string, fetchFn?: typeof fetch, signal?: AbortSignal): Promise<string>;
/**
 * Re-mint a stored GLM key from its business token. The chain has no refresh
 * grant; the business token is long-lived and re-running provisioning reuses
 * the same `zcode-api-key`.
 */
export declare function refreshGlm(session: GlmSession, fetchFn?: typeof fetch): Promise<GlmSession>;
/** Permanent rejection (401/403) means the business token itself is gone. */
export declare function isGlmPermanentRefreshError(error: unknown): boolean;
/** An HTTP failure carrying the status the chain rejected with. */
export declare class ZcodeError extends Error {
    readonly status?: number | undefined;
    constructor(message: string, status?: number | undefined);
}
