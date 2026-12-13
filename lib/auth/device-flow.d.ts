/** Static per-provider device-flow facts. */
export interface DeviceFlowSpec {
    /** Public client id the device code is requested for. */
    clientId: string;
    /** Scope string requested at device-code time (omitted when empty). */
    scope?: string;
    /** Device-code endpoint (e.g. `https://github.com/login/device/code`). */
    deviceCodeUrl: string;
    /** Token polling endpoint (e.g. `https://github.com/login/oauth/access_token`). */
    tokenUrl: string;
    /** Extra headers sent on both requests (device identity, user agent). */
    headers?: Readonly<Record<string, string>>;
    /** Open `verification_uri_complete` when the provider returns it. */
    preferCompleteUri?: boolean;
    /** Brand named in the access-denied message (default: the provider route). */
    brand?: string;
    /** Fetch implementation (injectable for tests). */
    fetchFn?: typeof fetch;
}
/** The tokens a successful device grant released. */
export interface DeviceTokenSet {
    accessToken: string;
    /** Present when the grant issued a refresh token (Kimi). */
    refreshToken?: string;
    /** Access-token lifetime in seconds, when reported. */
    expiresIn?: number;
    scope?: string;
    tokenType?: string;
}
/** One in-flight device-flow login attempt. */
export interface DeviceAttempt {
    /**
     * URL the user opens to authorize (e.g. `https://github.com/login/device`).
     * With `preferCompleteUri`, the server's `verification_uri_complete` wins
     * when it sent one: that page already carries the code, so the user only
     * confirms it.
     */
    readonly verificationUrl: string;
    /** Short code the user types at the verification URL. */
    readonly userCode: string;
    /**
     * Poll until the provider releases the access token.
     * @returns the OAuth access token; rejects on timeout, denial, or cancel.
     */
    waitToken(): Promise<string>;
    /**
     * Poll until the provider releases the full token set (refresh token
     * included). Providers whose login mints a session from more than the
     * access token use this instead of {@link waitToken}.
     */
    waitTokens(): Promise<DeviceTokenSet>;
    /** Abort the attempt; `waitToken` rejects with a cancellation error. */
    cancel(): void;
}
/**
 * Own the set of in-flight device-flow attempts, keyed by provider. One
 * attempt per provider at a time; an attempt removes itself when it settles.
 */
export declare class DeviceFlowManager {
    private attempts;
    /** Hold the provider slot during the initial request and its retries. */
    private starting;
    /**
     * Whether a device-flow attempt is running for one provider.
     * @param provider - the provider route.
     * @returns true while an attempt is polling.
     */
    isBusy(provider: string): boolean;
    /**
     * The pending attempt for one provider, when any.
     * @param provider - the provider route.
     * @returns the in-flight attempt, or `undefined`.
     */
    pending(provider: string): DeviceAttempt | undefined;
    /**
     * Start a device-flow attempt: request a device code, then poll the token
     * endpoint in the background of `waitToken`.
     * @param provider - the provider route (one attempt at a time).
     * @param spec - static flow facts for this provider.
     * @returns the live attempt; its `waitToken()` settles the login.
     * @throws when an attempt is already running or the device-code request fails.
     */
    start(provider: string, spec: DeviceFlowSpec): Promise<DeviceAttempt>;
    private startAttempt;
}
