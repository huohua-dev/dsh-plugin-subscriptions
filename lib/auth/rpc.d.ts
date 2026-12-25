/**
 * The `subscriptions-auth` host RPC endpoints the web Settings page drives.
 * They are mounted as exact POST Fetch routes on the shared `/api` channel
 * (`/api/subscriptions-auth.<endpoint>`) and registered only when a host
 * `connection` service exists (the web profile); headless compositions load
 * the plugin without it. All business outcomes are returned as RpcResult
 * values; handlers never throw.
 */
import type { Context } from '@deepseek-ai/cordis';
import type { RpcResult } from '../compat.js';
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment';
import { type ProviderId } from './store.js';
import type { ProviderUsage } from '../providers/common.js';
import type { ResetConsumeOutcome } from '../providers/reset-redemption.js';
import type { GoogleAiUltraCredentials } from '../providers/google-ai-ultra-oauth.js';
import { type ProxyConfigView, type ProxyDraft, type ProxyInput, type ProxyTestResult } from '../http.js';
import type { CliVersion } from '../providers/npm-cli-version.js';
import { type UsageHistoryController } from '../usage/usage-rpc.js';
/** Internal endpoint dispatcher used after the host authenticates an exact Fetch route. */
export type SubscriptionsRpcHandler = (endpoint: string, payload: unknown, signal: AbortSignal) => Promise<RpcResult<unknown>>;
/**
 * Endpoint-name prefix under the shared `/api` channel: endpoint `status`
 * is served at `/api/subscriptions-auth.status`. The browser half calls
 * `rpc.call('/api', 'subscriptions-auth.status', payload)`.
 */
export declare const SUBSCRIPTIONS_AUTH_PREFIX = "subscriptions-auth.";
/**
 * Every endpoint {@link dispatch} answers; each gets one exact Fetch route.
 * Kept in one place so the route table and the switch cannot drift apart.
 */
export declare const SUBSCRIPTIONS_AUTH_ENDPOINTS: readonly ["providerSettings", "setProviderSettings", "setGoogleOAuth", "status", "login", "saveKey", "manual", "importToken", "cancel", "logout", "setDefault", "usage", "image", "video", "prepareReset", "consumeReset", "speed", "setSpeed", "setPoolCooldown", "proxyGet", "proxySet", "proxyTest", "accountModelsTest", "modelDefaults", "setModelDefault", "usageDashboard", "accountUsage", "clearUsageHistory"];
/**
 * The Settings page's pool-cooldown switch: the effective value and the write
 * path behind it. The plugin owns persistence, so a profile that only edits
 * YAML keeps working; headless compositions get no controller and the
 * endpoint is simply not answered.
 */
export interface PoolCooldownController {
    /** Whether failures are currently remembered and skipped. */
    get(): boolean;
    /** Persist the choice and apply it to the live pools. */
    set(enabled: boolean): Promise<void>;
}
/** Decoded image bytes returned by the `image` endpoint. */
export interface ImageBytesResult {
    mediaType: string;
    dataBase64: string;
}
/** Decoded video bytes returned by the `video` endpoint. */
export interface VideoBytesResult {
    mediaType: string;
    dataBase64: string;
}
/** One session's speed choice: standard routing or the fast (priority) tier. */
export type SpeedTier = 'standard' | 'fast';
/** `speed` endpoint value: the session's choice plus the visibility list. */
export interface SpeedState {
    /** Explicit session speed, or the subagent's model default when supplied. */
    tier: SpeedTier;
    /** Model ids with fast mode: Codex models whose catalog advertises the fast tier, and Claude fast mode models. */
    fastModels: string[];
}
/** Session overrides plus persisted subagent model defaults. */
export interface SpeedController {
    /** Pass the current Codex or Claude model to resolve its remembered speed or a subagent default. */
    speed(sessionId: string, model?: string): Promise<SpeedState>;
    /** Set the session override and remember it for this model across restarts when supplied. */
    setSpeed(sessionId: string, tier: SpeedTier, model?: string): Promise<void>;
}
/** One logged-in account, as rendered by the Settings page. */
export interface AccountStatus {
    /** Stable account key (store identity). */
    key: string;
    /** Display identity (email / login), when known. */
    account?: string;
    /** Epoch milliseconds at which the stored access token expires; absent for a pasted token, whose expiry is unknown. */
    expiresAt?: number;
    /** Plan name the session carries (codex planType / claude subscriptionType), when known. */
    plan?: string;
    /** True for a Claude account made from a pasted token: it cannot refresh and may not read usage. */
    staticToken?: true;
    /** True for a Codex account imported from an OpenAI API key: billed per token, no expiry, no quota. */
    apiKey?: true;
    /** Whether direct (non-pool) routes serve this account. */
    isDefault: boolean;
    /** Qwen only: whether a live console session for quota reads is linked. */
    quotaLinked?: boolean;
}
/** Login state of one provider, as rendered by the Settings page. */
export interface ProviderStatus {
    /** Saved picker visibility, attached by the status RPC from local preferences. */
    visibleModels?: string[];
    displayName?: string;
    /** Saved Settings override fields. The secret itself is write-only. */
    oauthClientId?: string;
    oauthClientSecretSet?: boolean;
    oauthConfigured?: boolean;
    oauthSource?: GoogleAiUltraCredentials['source'];
    oauthError?: string;
    /** Whether a login attempt is currently waiting for its code. */
    busy: boolean;
    /** Logged-in accounts, default first. */
    accounts: AccountStatus[];
    /**
     * The device-flow code the live attempt is waiting on (Copilot, Muse Code).
     * The page learns it from its own `login` answer, but that answer is lost on
     * a reload; reporting it here lets the card come back with the attempt.
     */
    pendingLogin?: {
        userCode: string;
        verificationUrl: string;
    };
    /** The last login error, shown until the next success. */
    detail?: string;
    /** Qwen only: whether a console session for quota reads is linked. */
    quotaLinked?: boolean;
    /** The CLI version this route presents (Codex, Claude), and where it came from. */
    clientVersion?: CliVersion;
}
/** How a Claude login should acquire credentials (other providers ignore it). */
export type LoginMethod = 'oauth' | 'keychain';
/** Proxy config operations behind the `proxyGet/proxySet/proxyTest` endpoints. */
export interface ProxyConfigController {
    /** Current proxy configuration (secrets omitted). */
    get(): Promise<ProxyConfigView>;
    /** Validate, persist, and apply one config. */
    set(input: ProxyInput): Promise<ProxyConfigView>;
    /** Probe one destination through the draft (unsaved) or stored proxy. */
    test(payload: {
        url?: string;
        proxy?: ProxyDraft;
    }): Promise<ProxyTestResult>;
}
/** One model's default-effort picker state, as rendered by the Settings page. */
export interface ModelDefaultView {
    /** Wire model id. */
    id: string;
    /** Human-readable display name. */
    name: string;
    /** Advertised effort levels, in catalog order (empty when the model has no reasoning). */
    efforts: {
        id: string;
        name: string;
    }[];
    /** The user-configured default effort, when set. */
    configured?: string;
}
/** One provider's default-effort picker state. */
export interface ModelDefaultsCatalog {
    /** The subscription provider route. */
    provider: ProviderId;
    /** Models the picker can configure, in catalog order. */
    models: ModelDefaultView[];
}
/** Per-account catalog returned by providerSettings, including providers without usage APIs. */
export interface ProviderAccountCatalog {
    key: string;
    /** Original identity; the editable alias lives in settings.accounts[key].alias. */
    label: string;
    models: {
        id: string;
        name: string;
    }[];
    unavailable?: boolean;
}
/** Provider and account preference operations behind providerSettings/setProviderSettings. */
export type GoogleOAuthView = Pick<ProviderStatus, 'oauthClientId' | 'oauthClientSecretSet' | 'oauthConfigured' | 'oauthSource' | 'oauthError'>;
export interface ProviderSettingsController {
    /** Local preferences only: status must not fetch a model catalog. */
    displayName?(provider: ProviderId): string | undefined;
    /** Local picker selection, without triggering model discovery. */
    visibleModels?(provider: ProviderId): string[] | undefined;
    googleOAuth?(): GoogleOAuthView;
    setGoogleOAuth?(input: {
        clientId?: string;
        clientSecret?: string;
        clear?: boolean;
    }): Promise<void>;
    get(provider: ProviderId, force: boolean): Promise<unknown>;
    set(provider: ProviderId, settings: unknown): Promise<void>;
    /**
     * Fetch one account's model list live, through that account's own proxy.
     * @param provider - the subscription the account belongs to.
     * @param account - the account key.
     * @param options - `proxy` is the Settings card's proxy field as typed, which
     *   the probe must use even though it is not saved: a blank field means no
     *   account proxy, an absent one means the account's saved proxy.
     * @param signal - caller cancellation from the RPC transport.
     * @returns what the live fetch returned, or why it failed. A failed probe is
     *   a normal answer here, not an exception: that is what the button shows.
     */
    testAccountModels?(provider: ProviderId, account: string, options: {
        proxy?: string;
    }, signal: AbortSignal): Promise<AccountModelsTestResult>;
}
/** `accountModelsTest` endpoint value: one account's live model-list probe. */
export interface AccountModelsTestResult {
    /** Whether the provider answered through the probed route. */
    ok: boolean;
    /** Whether the probe left through an account proxy (the typed one, or the saved one). */
    viaProxy: boolean;
    /** Model ids the live request returned, in provider order. */
    models: string[];
    /** Round-trip latency in milliseconds. */
    latencyMs: number;
    /** Failure message, when nothing could be fetched. */
    error?: string;
}
export interface ModelDefaultsController {
    /** Per-provider picker state for the Settings page. */
    catalog(force?: boolean): Promise<ModelDefaultsCatalog[]>;
    /** Set one model's configured default effort; undefined clears the override. */
    set(provider: ProviderId, model: string, effort: string | undefined): Promise<void>;
}
/** Provider-agnostic auth operations the RPC handler delegates to. */
export interface AuthController {
    prepareReset?(account: string, signal: AbortSignal): Promise<unknown>;
    consumeReset?(account: string, ticket: string, signal: AbortSignal): Promise<ResetConsumeOutcome>;
    /** Current status of one provider. */
    status(provider: ProviderId): Promise<ProviderStatus>;
    /**
     * Start a background login attempt.
     * @param provider - the provider route.
     * @param method - Claude only: force the OAuth browser flow or the Claude
     *   Code credential import; omitted keeps the auto behavior (import when
     *   available, else OAuth).
     * @returns the authorize URL for the user's browser; device-flow providers
     *   (copilot) also return the `userCode` the user types at that URL.
     * @throws when an attempt is already running for this provider.
     */
    login(provider: ProviderId, method?: LoginMethod, account?: string): Promise<{
        authorizeUrl: string;
        userCode?: string;
    }>;
    /**
     * Store one provider API key (Qwen 千问AI平台 has no OAuth). Other providers
     * reject the call: their credentials come from the browser flow.
     * @throws when the provider or key is not accepted.
     */
    saveKey(provider: ProviderId, key: string): Promise<void>;
    /**
     * Feed a pasted callback URL or bare code into the pending attempt. A Claude
     * paste that holds an `sk-ant-…` token, or a Codex paste that holds an
     * OpenAI API key, is imported instead (see {@link AuthController.importToken}),
     * attempt or not.
     * @throws when no attempt is pending or the input is unusable.
     */
    manual(provider: ProviderId, input: string): Promise<void>;
    /**
     * Store a pasted credential as an account, no browser attempt involved:
     * for Claude the `sk-ant-oat…` token `claude setup-token` prints, for Codex
     * an OpenAI API key (`sk-proj-…`, `sk-svcacct-…`).
     * @returns the stored account's key.
     * @throws when the paste holds no usable credential or the provider refuses it.
     */
    importToken?(provider: ProviderId, input: string): Promise<{
        account: string;
    }>;
    /** Abort the pending attempt; a no-op when none is pending. */
    cancel(provider: ProviderId): Promise<void>;
    /** Delete one account's stored session. */
    logout(provider: ProviderId, account: string, revoke?: boolean): Promise<void | string>;
    /** Pin the account direct (non-pool) routes serve. */
    setDefault(provider: ProviderId, account: string): Promise<void>;
    /**
     * Current subscription usage of one account.
     * @param signal - caller cancellation from the RPC transport.
     * @param force - bypass a fresh cached snapshot for an honest re-check
     *   (the manual Refresh button); a live failure cooldown still applies.
     * @param resetPoolHealth - clear inference cooldowns on force (defaults to
     *   true for existing Settings callers); quota-only badge refreshes pass false.
     * @returns `{ supported: false }` when the provider has no usage endpoint.
     * @throws when logged out or the usage lookup fails.
     */
    usage(provider: ProviderId, account: string, signal: AbortSignal, force?: boolean, resetPoolHealth?: boolean): Promise<ProviderUsage>;
    /**
     * Read one image attachment's bytes for inline display.
     * @param ref - the full durable reference (`readImage` verifies against it).
     * @param signal - caller cancellation from the RPC transport.
     * @returns the media type and base64-encoded bytes.
     * @throws when no attachment service is mounted or the read fails.
     */
    readImage(ref: ImageAttachmentRef, signal: AbortSignal): Promise<ImageBytesResult>;
    /**
     * Read one generated video's bytes for inline playback.
     * @param name - bare MP4 file name inside the plugin's videos directory
     *   (validated against {@link VIDEO_NAME_PATTERN}; never a path).
     * @param signal - caller cancellation from the RPC transport.
     * @returns the media type and base64-encoded bytes.
     * @throws when the file does not exist or cannot be read.
     */
    readVideo(name: string, signal: AbortSignal): Promise<VideoBytesResult>;
}
/** Payload carried no usable provider id — an RPC client bug, not a server failure. */
export declare class BadRequest extends Error {
}
/** A provider the endpoint does not serve: usage statistics for Copilot. */
export declare class Unsupported extends Error {
}
/**
 * Register the `/subscriptions-auth` RPC channel when a host connection exists.
 * @param ctx - the plugin context (headless profiles have no `connection`).
 * @param controller - the auth operations backing the endpoints.
 * @param speed - the per-session speed-tier state backing the Speed toggle.
 * @param proxy - optional proxy-config controller backing `proxyGet`/`proxySet`/`proxyTest`.
 * @param modelDefaults - optional per-model default-effort state backing `modelDefaults`/`setModelDefault`.
 * @param usageHistory - optional usage reader backing `accountUsage`/`clearUsageHistory`.
 * @param poolCooldown - optional pool-cooldown switch backing `setPoolCooldown`.
 */
export declare function registerAuthRpc(ctx: Context, controller: AuthController, speed: SpeedController, proxy?: ProxyConfigController | undefined, modelDefaults?: ModelDefaultsController | undefined, providerSettings?: ProviderSettingsController | undefined, usageHistory?: UsageHistoryController | undefined, poolCooldown?: PoolCooldownController | undefined): void;
