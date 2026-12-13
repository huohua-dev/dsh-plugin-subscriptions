import type { DeviceFlowSpec, DeviceTokenSet } from './device-flow.js';
import type { KimiSession } from './store.js';
/** Registered public client id of the Kimi Code CLI (no client secret). */
export declare const KIMI_CLIENT_ID = "17e5f671-d194-4dfb-9706-5516cb48c098";
export declare const KIMI_OAUTH_HOST = "https://auth.kimi.com";
export declare const KIMI_API_BASE = "https://api.kimi.com/coding/v1";
/** Refresh when the access token has less than this much life left. */
export declare const KIMI_PREEMPT_MS: number;
/**
 * Device identity + client headers the OAuth backend expects. The same set is
 * sent on inference requests, where the official clients include it too.
 */
export declare function kimiHeaders(): Promise<Record<string, string>>;
/** Device-flow facts for the auth controller's DeviceFlowManager. */
export declare function kimiDeviceFlow(): Promise<DeviceFlowSpec>;
/**
 * Build a stored session from a completed device grant.
 * @throws when the provider did not issue a refresh token (the session would
 *   silently die at the access token's expiry).
 */
export declare function completeKimiLogin(tokens: DeviceTokenSet): KimiSession;
/** Best-effort stable identity lookup for an access token without an identity claim. */
export declare function fetchKimiIdentity(session: KimiSession, fetchFn?: typeof fetch, signal?: AbortSignal): Promise<string | undefined>;
/**
 * Refresh a Kimi session. Kimi rotates the refresh token on every grant, so
 * the returned session must be persisted immediately.
 */
export declare function refreshKimi(session: KimiSession, fetchFn?: typeof fetch): Promise<KimiSession>;
/** Whether a refresh failure means the login is permanently gone. */
export declare function isKimiPermanentRefreshError(error: unknown): boolean;
/** An OAuth endpoint rejection carrying the HTTP status. */
export declare class KimiAuthError extends Error {
    readonly status?: number | undefined;
    constructor(message: string, status?: number | undefined);
}
/** One discovered model, reduced to what the adapter needs. */
export interface KimiModel {
    id: string;
    name: string;
    contextWindow?: number;
    maxTokens?: number;
    inputModalities: ('text' | 'image')[];
    /** Advertised reasoning efforts, when the catalog reports them. */
    efforts?: {
        id: string;
        name: string;
    }[];
    /** Default effort the catalog reports, when any. */
    defaultEffort?: string;
}
/** Fetch the live model catalog with the logged-in account's token. */
export declare function fetchKimiModels(session: KimiSession, fetchFn?: typeof fetch, signal?: AbortSignal): Promise<KimiModel[]>;
