/**
 * Generic OAuth-subscription provider speaking the OpenAI Chat Completions
 * wire protocol. Kimi Code, GLM Coding Plan (ZCode) and Qwen Code all expose
 * an OpenAI-compatible endpoint backed by a member subscription rather than a
 * metered API key, so one adapter serves all three: the differences are the
 * endpoint, the static/discovered catalog, and the device headers the
 * official clients send.
 *
 * The adapter owns no credentials of its own: tokens come from the shared
 * {@link AccountTokenManager}, so multi-account login, proactive refresh and
 * account pools behave exactly like the upstream providers.
 */
import { LlmAdapter } from '@deepseek-ai/dsh-llm';
import type { GenerateOptions, LlmModelInfo, LlmProviderInfo, LlmResolvedModelInfo, StreamChunk } from '@deepseek-ai/dsh-llm';
import type { AttachmentStore } from '@deepseek-ai/dsh-attachment';
import type { TranslatableMessage } from '../translate/resolved.js';
import { AccountTokenManager } from './accounts.js';
import type { AccountAwareAdapter } from './accounts.js';
import type { CatalogPersistence, ModelEntry } from './common.js';
import type { ProviderId } from '../auth/store.js';
import type { RateLimitWait } from './rate-limit.js';
import type { PoolAdapter } from './pool.js';
/** The session fields every chat-subscription provider stores. */
export interface ChatSubscriptionSession {
    accessToken: string;
    refreshToken: string;
    expiresAt: number;
    account?: string;
}
/** One discovered model, reduced to what the adapter advertises. */
export interface ChatSubscriptionDiscovered {
    id: string;
    name: string;
    contextWindow?: number;
    maxTokens?: number;
    inputModalities?: ('text' | 'image')[];
    efforts?: readonly {
        id: string;
        name: string;
    }[];
    defaultEffort?: string;
}
/** Selectable reasoning depth of one model and the request fields it maps to. */
export interface ChatSubscriptionReasoning {
    efforts: readonly {
        id: string;
        name: string;
    }[];
    defaultEffort?: string;
    /** Body fields to merge for one selected effort. */
    body: (effort: string) => Record<string, unknown>;
}
/** Static facts of one provider route. */
export interface ChatSubscriptionDefinition {
    /** Provider route id. */
    id: ProviderId;
    /** Human-readable provider name. */
    name: string;
    /** Full Chat Completions URL, or one resolved per session (platform keys). */
    endpoint: string | ((session: ChatSubscriptionSession) => string);
    /** Diagnostic label used in errors. */
    label: string;
    /** Whether the stored session can use live discovery, before reading the cache. */
    canDiscover?: (session: ChatSubscriptionSession) => boolean;
    /** Optional live catalog. Return undefined when discovery does not apply to the session. */
    discover?: (session: ChatSubscriptionSession, fetchFn: typeof fetch, signal: AbortSignal, account: string) => Promise<ChatSubscriptionDiscovered[] | undefined>;
    /**
     * Re-send an assistant turn's `reasoning_content` on tool rounds. GLM and
     * Kimi thinking models require their own thinking back on the next turn.
     */
    replayReasoning?: boolean;
    /** Extra request headers (device identity), per session. */
    headers?: (session: ChatSubscriptionSession) => Promise<Record<string, string>> | Record<string, string>;
    /**
     * Built-in reasoning metadata and wire fields for a known model.
     */
    reasoning?: (model: string) => ChatSubscriptionReasoning | undefined;
    /** Wire fields for an effort advertised by a model beyond the built-in catalog. */
    discoveredReasoningBody?: ChatSubscriptionReasoning['body'];
}
export interface ChatSubscriptionAdapterOptions {
    definition: ChatSubscriptionDefinition;
    tokens: AccountTokenManager<ChatSubscriptionSession>;
    models: readonly ModelEntry[];
    discovery?: boolean;
    catalogStore?: CatalogPersistence;
    accountCatalogStore?: (account: string) => CatalogPersistence;
    onCatalogChanged?: () => void;
    streamIdleTimeoutMs: number;
    rateLimit?: RateLimitWait;
    onWarn?: (message: string) => void;
    resolveAttachments: () => AttachmentStore | undefined;
    /** User-configured default effort, merged into the advertised defaults. */
    defaultEffortOf?: (model: string) => string | undefined;
    pool?: () => PoolAdapter | undefined;
    fetchFn?: typeof fetch;
}
/**
 * Attach each assistant turn's reasoning to the wire message the shared
 * translator produced. The shared translator intentionally drops reasoning
 * (Responses parity); thinking-only models need it replayed verbatim.
 */
export declare function withAssistantReasoning(messages: readonly TranslatableMessage[], system?: string): Record<string, unknown>[];
export declare class ChatSubscriptionAdapter extends LlmAdapter implements AccountAwareAdapter {
    private readonly options;
    private readonly catalog;
    private catalogOwner;
    private readonly accountCatalogs;
    private accountCatalogsInvalidated;
    private readonly invalidatedAccounts;
    private readonly discover;
    private readonly fetchFn;
    constructor(options: ChatSubscriptionAdapterOptions);
    providerInfo(provider: string): LlmProviderInfo;
    providerRetryPolicy(provider: string): import("@deepseek-ai/dsh-llm").ResolvedRetryPolicy;
    private checkRoute;
    /** Static catalog entries, mapped to model info. */
    private staticModels;
    private catalogFor;
    private canDiscover;
    private discoverableCatalog;
    private fetchCatalog;
    /** One account's live catalog, with last-known and built-in fallbacks. */
    private ownCatalog;
    listModels(provider: string): Promise<readonly LlmModelInfo[]>;
    listOwnModels(provider: string, account?: string, signal?: AbortSignal, preferCached?: boolean): Promise<readonly LlmModelInfo[]>;
    lastKnownOwnModels(provider: string, account: string): Promise<readonly LlmModelInfo[] | undefined>;
    clearAccountCatalog(account?: string): void;
    private staticEntry;
    resolveOwnModel(provider: string, model: string, account?: string): Promise<LlmResolvedModelInfo>;
    /** Advertised efforts plus the user's configured default, when either exists. */
    private reasoningOf;
    resolveModel(provider: string, model: string): Promise<LlmResolvedModelInfo>;
    stream(options: GenerateOptions): AsyncIterable<StreamChunk>;
    streamAccount(options: GenerateOptions, account: string): AsyncIterable<StreamChunk>;
    private streamCore;
}
