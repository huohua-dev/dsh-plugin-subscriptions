/**
 * Claude Pro/Max subscription provider: OAuth against claude.ai /
 * platform.claude.com with the Claude Code client id, and streaming against
 * the Anthropic Messages API with the Claude Code identity headers.
 */
import { LlmAdapter, LlmError } from '@deepseek-ai/dsh-llm';
import type { GenerateOptions, LlmModelInfo, LlmProviderInfo, LlmResolvedModelInfo, StreamChunk } from '@deepseek-ai/dsh-llm';
import type { FlowSpec } from '../auth/oauth-flow.js';
import type { ClaudeSession } from '../auth/store.js';
import type { PoolAdapter } from './pool.js';
import type { AttachmentStore } from '@deepseek-ai/dsh-attachment';
import type { HostPathMapper, ImageRequestLimit, TranslatableMessage } from '../translate/resolved.js';
import type { PromptCacheTtl, ThinkingBinding } from '../translate/anthropic.js';
export { CLAUDE_ENTRYPOINT, applyClaudeCodeIdentity, claudeBetaFlags, claudeBillingHeader, claudeCliUserAgent, claudeFakeUserId, claudeRequestHeaders, claudeStainlessHeaders, } from './claude-identity.js';
import { AccountTokenManager } from './accounts.js';
import type { CatalogPersistence, DiscoveredModel, FetchFn, ModelEntry, ProviderUsage } from './common.js';
import type { CliVersion } from './npm-cli-version.js';
import type { RateLimitResetReader, RateLimitWait } from './rate-limit.js';
export declare const CLAUDE_CLIENT_ID = "9d1c250a-e61b-44d9-88ed-5944d1962f5e";
export declare const CLAUDE_AUTHORIZE_URL = "https://claude.ai/oauth/authorize";
export declare const CLAUDE_TOKEN_URL = "https://claude.ai/v1/oauth/token";
export declare const CLAUDE_API_URL = "https://api.anthropic.com/v1/messages?beta=true";
export declare const CLAUDE_PROFILE_URL = "https://api.anthropic.com/api/oauth/profile";
export declare const CLAUDE_MODELS_URL = "https://api.anthropic.com/v1/models?beta=true";
export declare const CLAUDE_SCOPE = "org:create_api_key user:profile user:inference user:sessions:claude_code user:mcp_servers user:file_upload";
export declare const CLAUDE_CALLBACK_PATH = "/callback";
/** Refresh when the access token has less than this much life left. */
export declare const CLAUDE_PREEMPT_MS: number;
/**
 * Reads the reset instant of the Anthropic window that rejected a request.
 *
 * `anthropic-ratelimit-unified-*` is the subscription-plan family — the one
 * Claude Code renders as "resets 3pm" — and is the only header that names the
 * window which actually rejected this request. The per-bucket
 * `anthropic-ratelimit-{requests,tokens,input-tokens,output-tokens}-reset`
 * headers are deliberately not read: they are rollover snapshots attached to
 * every response, so on a 429 they cannot say which bucket refused, and the
 * earliest of them is typically the bucket that still had room — a wait that
 * lands straight back in the closed window. They reach the operator through
 * `rateLimitDiagnostics` instead.
 */
export declare const claudeRateLimitReset: RateLimitResetReader;
/**
 * The subscription endpoint only serves requests presenting as Claude Code,
 * so these headers impersonate the CLI; the harness attribution user-agent
 * cannot be sent here (one user-agent slot, and the CLI's wins). The endpoint
 * also gates new models on the CLI version, so the version normally comes
 * from npm (`ClaudeCliVersionCache`); this is only the offline floor.
 */
export declare const CLAUDE_CLI_FALLBACK_VERSION = "2.1.283";
export declare function detectClaudeVersion(): string;
/**
 * The lowest version to present: the local CLI or the bundled fallback,
 * whichever is newer. An outdated local install must not pin requests to a
 * version the endpoint already rejects for new models.
 * @param detect - local CLI probe (injectable for tests).
 */
export declare function claudeCliVersionFloor(detect?: () => string): CliVersion;
/**
 * Beta that some models need before the API accepts `speed`. Claude Code sends
 * it with every fast request, and it is harmless on models that do not need it.
 * https://platform.claude.com/docs/en/build-with-claude/fast-mode
 */
export declare const CLAUDE_FAST_MODE_BETA = "fast-mode-2026-02-01";
/**
 * Models that accept `speed: "fast"` on the Anthropic API. `/v1/models` does
 * not advertise the capability, so the list follows the fast mode docs.
 * https://platform.claude.com/docs/en/build-with-claude/fast-mode#feature-availability
 */
export declare const CLAUDE_FAST_MODELS: readonly string[];
/** Whether a concrete Claude model accepts fast mode (bare alias or `-YYYYMMDD` snapshot). */
export declare function claudeSupportsFastMode(model: string): boolean;
/**
 * Whether a failed fast request should be sent again at standard speed. The
 * API answers fast rate limits and capacity limits with 429 or 529, and
 * refuses fast mode itself (no usage credits, disabled by the organization,
 * unsupported model) with a 4xx error that names it. A standard retry is what
 * Claude Code does in both cases.
 */
export declare function isFastModeRefusal(error: LlmError): boolean;
/** Static claude flow facts for the OAuth flow engine. */
export declare const claudeFlow: FlowSpec;
/**
 * Upper bound on how long a pasted token stays usable. `claude setup-token`
 * says "valid for 1 year"; the mint date is unknown, so counting from the
 * import can only overshoot, and the API's own 401 settles the rest.
 */
export declare const CLAUDE_STATIC_TOKEN_TTL_MS: number;
/**
 * What the profile endpoint said about a token pasted in by hand.
 *
 * - `full`: it answered, so the token also holds `user:profile` (a normal
 *   login's access token); the e-mail and plan came with it.
 * - `inference-only`: a `permission_error` 403, the shape of a
 *   `claude setup-token` token — valid, but not allowed to read its profile
 *   or usage.
 * - `rejected`: an `authentication_error` 401 — Anthropic named the token
 *   itself invalid.
 * - `unverified`: no verdict (offline, a proxy in the way, a 5xx, a 403 or 401
 *   of a kind this code does not recognize). The token is kept and its scopes
 *   stay unknown; the first request tells.
 */
export type ClaudeTokenCheck = {
    state: 'full';
    profile: Pick<ClaudeSession, 'emailAddress' | 'subscriptionType'>;
} | {
    state: 'inference-only';
} | {
    state: 'rejected';
    status: number;
    detail: string;
} | {
    state: 'unverified';
    reason: string;
};
/**
 * Ask the profile endpoint what to make of a pasted access token. A refusal
 * only counts when its body names the kind of error — `authentication_error`
 * for a bad credential, `permission_error` for a missing scope — so an
 * unfamiliar 401 or 403 (a proxy's page, a changed API) can never turn a
 * working token away.
 * @param accessToken - the pasted `sk-ant-oat…` token.
 * @param fetchFn - fetch implementation (injectable for tests).
 * @returns the verdict; never throws.
 */
export declare function checkClaudeToken(accessToken: string, fetchFn?: FetchFn): Promise<ClaudeTokenCheck>;
/**
 * Build the session for an access token pasted in by hand.
 *
 * There is no refresh token and no expiry to read, so the session is marked
 * `staticToken` and kept until the API refuses it. A token the profile
 * endpoint turns away is not stored at all.
 * @param accessToken - the pasted `sk-ant-oat…` token.
 * @param fetchFn - fetch implementation (injectable for tests).
 * @returns the session to store.
 * @throws when Anthropic reports the token invalid.
 */
export declare function claudeSessionFromToken(accessToken: string, fetchFn?: FetchFn): Promise<ClaudeSession>;
/**
 * Exchange an authorization code for a claude session (JSON grant).
 * @param code - the authorization code from the callback.
 * @param verifier - the PKCE verifier minted for the attempt.
 * @param redirectUri - the attempt's redirect URI.
 * @param state - the attempt's state (echoed to the token endpoint).
 * @returns the session to store.
 */
export declare function exchangeClaudeCode(code: string, verifier: string, redirectUri: string, state: string): Promise<ClaudeSession>;
/**
 * Refresh a claude session (JSON grant echoing the issued scope). A pasted
 * token has nothing to refresh with and comes back as it is: the request that
 * follows is what finds out whether it still works.
 * @param session - the stored session.
 * @param fetchFn - fetch implementation (injectable for tests).
 * @returns the fresh session to store.
 */
export declare function refreshClaude(session: ClaudeSession, fetchFn?: FetchFn): Promise<ClaudeSession>;
/**
 * Whether a claude refresh failure means the login is permanently gone.
 * @param error - the thrown refresh error.
 * @returns true when re-login is the only fix.
 */
export declare function isClaudePermanentRefreshError(error: unknown): boolean;
export declare const CLAUDE_USAGE_URL = "https://api.anthropic.com/api/oauth/usage";
/**
 * Whether the session's token may call the usage endpoint, which wants
 * `user:profile`. Only a pasted token can lack it; every other login asked
 * for the full scope set. A pasted token whose scopes are unknown (its check
 * never got an answer) is tried: the endpoint's own 403 settles it.
 */
export declare function claudeUsageReadable(session: Pick<ClaudeSession, 'scopes' | 'staticToken'>): boolean;
/**
 * Fetch the claude subscription usage from the OAuth usage endpoint (the
 * source of Claude Code's `/usage` screen). Newer responses carry a
 * structured `limits` array; older ones the flat `five_hour`/`seven_day*`
 * buckets — both shapes are read, the array winning when it has entries.
 * @param session - the stored session (used as-is; never refreshed here).
 * @param fetchFn - fetch implementation (injectable for tests).
 * @param signal - caller cancellation from the RPC transport.
 * @param cliVersion - resolves the Claude Code version to present; defaults to the local floor.
 * @returns the mapped usage snapshot.
 */
export declare function fetchClaudeUsage(session: ClaudeSession, fetchFn?: FetchFn, signal?: AbortSignal, cliVersion?: () => Promise<string>): Promise<ProviderUsage>;
/** The `capabilities` object of one `/v1/models` entry (subset). */
export interface ClaudeModelCapabilities {
    thinking?: {
        types?: {
            enabled?: {
                supported?: boolean;
            };
            adaptive?: {
                supported?: boolean;
            };
        };
    };
    effort?: {
        supported?: boolean;
        low?: {
            supported?: boolean;
        };
        medium?: {
            supported?: boolean;
        };
        high?: {
            supported?: boolean;
        };
        xhigh?: {
            supported?: boolean;
        };
        max?: {
            supported?: boolean;
        };
    };
}
/**
 * The thinking mode to request. Adaptive wins wherever it is offered: manual
 * `enabled` + `budget_tokens` is deprecated on the 4.6 models (which accept
 * both) and rejected from 4.7 on, and adaptive is what Claude Code sends —
 * depth is then steered by `output_config.effort` rather than a fixed budget.
 * The 4.5-and-earlier models advertise `enabled` only and keep it.
 */
export declare function claudeThinkingType(capabilities: ClaudeModelCapabilities | undefined): 'enabled' | 'adaptive' | undefined;
/**
 * The effort level to send for one request, fitted to the model's advertised
 * levels. A session's effort survives a model switch, and Anthropic rejects a
 * level the model lacks with HTTP 400 (`xhigh` on the 4.6 models, say), so an
 * unsupported level falls to the highest advertised one below it — or the
 * lowest advertised one when nothing is below. A value outside the Claude
 * scale is not sent at all.
 * @param requested - the harness's reasoning effort.
 * @param reasoning - the model's discovered reasoning capability.
 * @returns the level to put in `output_config.effort`, or undefined to omit it.
 */
export declare function claudeEffort(requested: string | undefined, reasoning: DiscoveredModel['reasoning']): string | undefined;
/**
 * Fetch the live model catalog from the subscription endpoint. `signal`
 * cancels the request; `cliVersion` resolves the Claude Code version to
 * present (defaults to the local floor).
 */
export declare function fetchClaudeModels(session: ClaudeSession, fetchFn?: FetchFn, signal?: AbortSignal, cliVersion?: () => Promise<string>): Promise<DiscoveredModel[]>;
/** Constructor dependencies for {@link ClaudeAdapter}. */
export interface ClaudeAdapterOptions {
    models: readonly ModelEntry[];
    streamIdleTimeoutMs: number;
    tokens: AccountTokenManager<ClaudeSession>;
    /** Late-bound pool facade (wired after adapter construction); pools list under their first member's provider. */
    pool?: () => PoolAdapter | undefined;
    /** Whether to fetch the live catalog when logged in (false when config `models` overrides). */
    discovery: boolean;
    /** Fetch implementation (injectable for tests); defaults to the proxied fetch. */
    fetchFn?: FetchFn;
    onWarn?: (message: string) => void;
    /** How long this route may hold a turn open waiting for a rate-limit window; defaults to waiting on, six-hour ceiling. */
    rateLimit?: RateLimitWait;
    /** Resolve the attachment service per request; absent means image requests fail loudly. */
    resolveAttachments?: () => AttachmentStore | undefined;
    /** Resolve the filesystem's host-path mapping per request, so offloaded images keep a readable path. */
    resolveHostPathMapper?: () => HostPathMapper | undefined;
    /** Durable catalog store seeding capability metadata across restarts. */
    catalogStore?: CatalogPersistence;
    onCatalogChanged?: () => void;
    accountCatalogStore?: (account: string) => CatalogPersistence;
    /**
     * Per-model default reasoning effort override (the Settings page's picker).
     * Returns the user-configured default for one model, or undefined to follow
     * the provider's own default.
     */
    defaultEffortOf?: (model: string) => string | undefined;
    /** Resolves the Claude Code version to present (npm-backed); absent means the local floor. */
    resolveCliVersion?: () => Promise<string>;
    /** Lifetime of the request's cache breakpoints; absent means Anthropic's five-minute default. */
    promptCacheTtl?: PromptCacheTtl;
    /**
     * The user's Settings-page choice, read per request so a save applies to
     * the next turn without a restart; undefined falls back to `promptCacheTtl`.
     */
    promptCacheTtlOverride?: () => PromptCacheTtl | undefined;
    /**
     * Tool-name patterns sent with `defer_loading: true`, with the server-side
     * tool search tool added. Empty or absent keeps the request body exactly as
     * it was before this option existed. A function so a caller may supply a live
     * value; `apply` passes the configured list, which changes with a config reload.
     */
    deferToolPatterns?: () => readonly string[];
    /**
     * Whether this request runs in fast mode (`speed: "fast"`), read per request
     * so a composer change applies to the next turn. Only models in
     * {@link CLAUDE_FAST_MODELS} are ever sent fast, and requests with a
     * `purpose` never are; absent means standard speed.
     */
    speedFor?: (sessionId: string | undefined, model: string) => Promise<boolean> | boolean;
}
/**
 * Anthropic rejects any image edge over 2000px once a request carries many
 * images, and every later turn resends the history, so one oversized
 * screenshot would fail the session for good (#110). Images are sent within
 * this cap; 3.75MB encoded stays under the 5MB base64 per-image limit.
 * Images over 1MB are re-encoded at their own size too: a lossless 2–4MB
 * screenshot would otherwise let only five or six images fit the request
 * image budget below before older ones are offloaded.
 */
export declare const CLAUDE_IMAGE_LIMIT: ImageRequestLimit;
/**
 * Inline image data a Claude request may carry, in base64 bytes. Every turn
 * resends the history, so screenshots accumulate until the request passes the
 * API's 32MB body limit and every later turn and compaction fails with HTTP
 * 413 `request_too_large`. Past this budget the host offloads the oldest
 * images to text and retries; the remaining 12MB holds prompts, tools, and text.
 */
export declare const CLAUDE_REQUEST_IMAGE_BUDGET: number;
/**
 * Beta that lets a request choose what happens to a replayed thinking block
 * whose prefix no longer matches, and makes the API report every dropped
 * block in `input_transformations`. Claude Code sends it.
 * https://platform.claude.com/docs/en/build-with-claude/preserved-thinking#preserved-thinking-controls
 */
export declare const CLAUDE_THINKING_BINDING_BETA = "thinking-binding-controls-2026-08-01";
/**
 * Whether a model checks a replayed thinking block's prefix: Claude 5.1 and
 * later. Ids spell the version as `-<major>-<minor>` (`claude-opus-5-5`,
 * `claude-fable-5-1`); a bare major (`claude-opus-5`) or a date suffix is x.0.
 */
export declare function checksThinkingPrefix(model: string): boolean;
/**
 * The request's `thinking` parameter with `block_binding` set to drop, not
 * reject, a replayed block that no longer matches its prefix.
 *
 * The plugin only replays blocks whose recorded prefix still matches, so this
 * is a backstop for a mismatch it cannot see. Accounts created on or after
 * 2026-08-31 otherwise get an HTTP 400 for it. It is sent only to models that
 * run the check ({@link checksThinkingPrefix}), only alongside
 * {@link CLAUDE_THINKING_BINDING_BETA} (without which the API rejects the
 * field), and only on adaptive thinking, which Sonnet and Haiku 5.5 require
 * for it.
 * @param model - the concrete model.
 * @param thinking - the thinking parameter the model takes, if any.
 * @returns the parameter to send.
 */
export declare function withThinkingBinding(model: string, thinking: Record<string, unknown> | undefined): Record<string, unknown> | undefined;
/**
 * Assemble the Anthropic request body.
 *
 * Extracted from the adapter so the wire shape — cache breakpoints above all —
 * is testable without a network round trip. The message array is marked before
 * it is placed so the breakpoints land on the blocks the body ships: a 1h
 * anchor on the last `system` block and on the last tool (together caching the
 * `tools` + `system` prefix), and the rest of Anthropic's four-slot budget
 * across the history on the 5m default. The client identity (`metadata`,
 * billing block) is applied afterwards by {@link applyClaudeCodeIdentity}.
 * @param options - the generate request.
 * @param messages - conversation messages with images already resolved.
 * @param maxTokens - the resolved output cap.
 * @param thinking - the thinking parameter, when the model takes one.
 * @param effort - the reasoning effort, when the model advertises efforts.
 * @param cacheTtl - lifetime of the conversation cache breakpoints; defaults to
 * five minutes. The tools+system anchor is always 1h, as Claude Code sends it.
 * @param deferToolPatterns - tool-name patterns to send deferred.
 * Requests that carry a `purpose` (compaction, session titles) always use five
 * minutes to preserve their existing auxiliary-request behavior. A five-minute
 * mark can still read an entry a one-hour mark wrote.
 * @returns the JSON body to POST.
 */
export declare function claudeRequestBody(options: GenerateOptions<string>, messages: readonly TranslatableMessage[], maxTokens: number, thinking?: Record<string, unknown>, effort?: string, cacheTtl?: PromptCacheTtl, deferToolPatterns?: readonly string[]): Record<string, unknown>;
/**
 * {@link claudeRequestBody} plus the binding the response to it must record.
 * @param replayThinking - false sends no replayed thinking (the fallback after
 * the API refused a replayed block).
 * @param deferToolPatterns - tool-name patterns to send deferred (see {@link toAnthropicToolsDeferred}); empty keeps the body unchanged.
 */
export declare function claudeRequest(options: GenerateOptions<string>, messages: readonly TranslatableMessage[], maxTokens: number, thinking?: Record<string, unknown>, effort?: string, cacheTtl?: PromptCacheTtl, replayThinking?: boolean, deferToolPatterns?: readonly string[]): {
    body: Record<string, unknown>;
    binding: ThinkingBinding;
    replayedThinking: number;
};
/** Claude wire adapter: one instance serves the `claude` provider route. */
export declare class ClaudeAdapter extends LlmAdapter {
    private readonly options;
    private readonly catalog;
    /** In-memory catalogs for non-default accounts (the persisted cache is the default's). */
    private readonly accountCatalogs;
    private accountCatalogsInvalidated;
    private readonly invalidatedAccounts;
    /** Account whose snapshot currently lives in {@link catalog}; cleared on default change. */
    private catalogOwner;
    /** Per-(account, model) fast-mode refusal cooldowns (`${account}\0${model}` -> epoch ms). */
    private readonly fastCooldowns;
    constructor(options: ClaudeAdapterOptions);
    private fetchCatalog;
    /** Drop cached catalogs after login/logout so the next list does not reuse a stale plan. */
    clearAccountCatalog(account?: string): void;
    /** Clear temporary fast-mode refusal cooldowns (on auth change or explicit re-enable). */
    clearFastCooldown(account?: string, model?: string): void;
    private fastCoolingDown;
    private noteFastRefusal;
    /** Default and secondary accounts each seed their own persisted catalog. */
    private catalogFor;
    private discovered;
    private staticModels;
    providerInfo(provider: string): LlmProviderInfo;
    providerRetryPolicy(provider: string): import("@deepseek-ai/dsh-llm").ResolvedRetryPolicy;
    listModels(provider: string): Promise<readonly LlmModelInfo[]>;
    /** Picker rows for discovered entries (the wire id doubles as the route id). */
    private listed;
    /** The provider's own catalog: union of every account, or one account when named. */
    listOwnModels(provider: string, account?: string, signal?: AbortSignal, preferCached?: boolean): Promise<readonly LlmModelInfo[]>;
    /**
     * One live model-list request for this account, bypassing every cache and
     * every fallback: the Settings probe must report what this account's own
     * proxy reached, and a cached or built-in catalog would say nothing.
     */
    probeOwnModels(provider: string, account: string, signal?: AbortSignal): Promise<readonly LlmModelInfo[]>;
    /**
     * Catalog ids that accept fast mode (the Speed toggle's visibility list):
     * the union of every account, or one account when named. Logged out means
     * none, so the toggle hides after logout. Uses silent cache resolution so
     * the composer's 3s Speed poll never spams discovery warnings when offline.
     */
    fastCapableModels(account?: string): Promise<string[]>;
    resolveModel(provider: string, model: string): Promise<LlmResolvedModelInfo>;
    /** Capability resolution of the provider's own models (the pool resolves members here). */
    resolveOwnModel(provider: string, model: string): Promise<LlmResolvedModelInfo>;
    stream(options: GenerateOptions): AsyncIterable<StreamChunk>;
    /** Pool seam: the caller binds replay to the concrete account before streaming. */
    streamAccount(options: GenerateOptions, account: string): AsyncIterable<StreamChunk>;
    private streamCore;
    /**
     * `display: 'summarized'` is set explicitly on both shapes: `adaptive`-type
     * models default to `display: 'omitted'`, which returns thinking blocks with
     * an empty `thinking` field — without this override the "Think" panel would
     * always render empty even though real reasoning (and billed thinking_tokens)
     * ran.
     */
    private thinkingParam;
    private failure;
    private request;
}
