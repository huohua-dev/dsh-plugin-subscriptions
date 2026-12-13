/** Stored console credentials (quota reads only). */
export interface QwenConsoleCredentials {
    accessToken: string;
    refreshToken?: string;
    /** Epoch milliseconds at which the console access token expires. */
    expiresAt: number;
    /** Short-lived gateway token exchanged from `accessToken`, cached. */
    cliAccessToken?: string;
    /** Display identity the flow returned, when any. */
    user?: string;
}
/** One in-flight console login. */
export interface QwenConsoleAttempt {
    /** URL the user opens to authorize. */
    readonly authorizeUrl: string;
    wait(): Promise<QwenConsoleCredentials>;
    cancel(): void;
}
/** Injectable transport for tests. */
export interface QwenConsoleOptions {
    fetchFn?: typeof fetch;
    signal?: AbortSignal;
    /** Test seam: poll cadence floor. */
    minPollMs?: number;
}
export declare class QwenConsoleError extends Error {
    readonly status?: number | undefined;
    constructor(message: string, status?: number | undefined);
    get unauthorized(): boolean;
}
/** Start the PKCE device login the official CLI performs. */
export declare function startQwenConsoleLogin(options?: QwenConsoleOptions): Promise<QwenConsoleAttempt>;
/**
 * Exchange the device-flow token for the short-lived gateway credential the
 * console API accepts.
 */
export declare function exchangeQwenCliToken(accessToken: string, fetchFn?: typeof fetch, signal?: AbortSignal): Promise<string>;
/**
 * List the account's platform models through the console catalog
 * (`ListModelSeries`). This is the only source that reflects preview models
 * the console shows before they appear in public documentation.
 * @returns chat-model IDs, or an empty array when the payload has no catalog.
 */
export declare function listQwenConsoleModels(credentials: QwenConsoleCredentials, fetchFn?: typeof fetch, signal?: AbortSignal, onTokenRefreshed?: (token: string) => Promise<void>): Promise<string[]>;
/**
 * Call one Token Plan management API on the console gateway.
 * @param api - the inner `zeldaHttp.apikeyMgr....` path.
 * @param data - the inner request payload.
 */
export declare function qwenConsoleApi(api: string, data: Record<string, unknown>, cliAccessToken: string, fetchFn?: typeof fetch, signal?: AbortSignal): Promise<Record<string, unknown>>;
