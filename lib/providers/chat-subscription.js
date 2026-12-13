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
import { LlmAdapter, LlmError, ReasoningEffortId } from '@deepseek-ai/dsh-llm';
import { proxiedFetch } from '../http.js';
import { streamChatCompletions, toChatMessages, toChatTools } from '../translate/chat-completions.js';
import { resolveImages } from '../translate/resolved.js';
import { AccountTokenManager, DISCOVERY_TIMEOUT_MS, unionAccountCatalogs } from './accounts.js';
import { discoverAcrossAccounts, idleWatchdog, httpLlmError, mapFetchFailure, mergeReasoning, ModelCatalogCache } from './common.js';
import { DEFAULT_RATE_LIMIT_WAIT, DEFAULT_RETRY, subscriptionRetryPolicy, } from './rate-limit.js';
const ownedErrors = new WeakSet();
function failure(message, code) {
    const error = new LlmError(message, code);
    ownedErrors.add(error);
    return error;
}
/**
 * Attach each assistant turn's reasoning to the wire message the shared
 * translator produced. The shared translator intentionally drops reasoning
 * (Responses parity); thinking-only models need it replayed verbatim.
 */
export function withAssistantReasoning(messages, system) {
    const result = toChatMessages(messages, system);
    const assistants = messages.filter(message => message.role === 'assistant'
        && message.content.some(block => block.type === 'text' || block.type === 'tool-call'));
    let index = 0;
    for (const wire of result) {
        if (wire.role !== 'assistant')
            continue;
        const source = assistants[index++];
        const reasoning = source?.content
            .filter(block => block.type === 'reasoning')
            .map(block => block.text)
            .join('');
        if (reasoning !== undefined && reasoning.length > 0)
            wire.reasoning_content = reasoning;
    }
    return result;
}
/** Map a discovered entry onto the harness model info. */
function toModelInfo(provider, entry) {
    return {
        provider,
        id: entry.id,
        name: entry.name,
        ...entry.inputModalities === undefined ? {} : { inputModalities: entry.inputModalities },
    };
}
function reasoningMetadata(efforts, defaultEffort) {
    if (efforts.length === 0)
        return undefined;
    return {
        efforts: efforts.map(effort => ({ id: ReasoningEffortId(effort.id), name: effort.name })),
        ...defaultEffort !== undefined && efforts.some(effort => effort.id === defaultEffort)
            ? { defaultEffort: ReasoningEffortId(defaultEffort) } : {},
    };
}
export class ChatSubscriptionAdapter extends LlmAdapter {
    options;
    catalog;
    catalogOwner;
    accountCatalogs = new Map();
    accountCatalogsInvalidated = false;
    invalidatedAccounts = new Set();
    discover;
    fetchFn;
    constructor(options) {
        super();
        this.options = options;
        this.fetchFn = options.fetchFn ?? proxiedFetch;
        this.discover = options.discovery === false ? undefined : options.definition.discover;
        this.catalog = new ModelCatalogCache(options.catalogStore, undefined, options.onCatalogChanged);
    }
    providerInfo(provider) {
        return { id: provider, name: this.options.definition.name };
    }
    providerRetryPolicy(provider) {
        return subscriptionRetryPolicy(DEFAULT_RETRY, this.options.rateLimit ?? DEFAULT_RATE_LIMIT_WAIT, `${this.options.definition.id}: provider "${provider}" retryPolicy`);
    }
    checkRoute(provider) {
        if (provider !== this.options.definition.id) {
            throw failure(`${this.options.definition.name} provider route mismatch`, 'INVALID_REQUEST');
        }
    }
    /** Static catalog entries, mapped to model info. */
    staticModels(provider) {
        return this.options.models.map(model => ({
            provider,
            id: model.id,
            name: model.name ?? model.id,
            ...model.inputModalities === undefined ? {} : { inputModalities: model.inputModalities },
        }));
    }
    async catalogFor(account) {
        const defaultAccount = await this.options.tokens.defaultAccount();
        if (account === defaultAccount) {
            const invalidated = this.invalidatedAccounts.delete(account);
            if ((this.catalogOwner !== undefined && this.catalogOwner !== account) || invalidated) {
                this.catalog.invalidate();
            }
            this.catalogOwner = account;
            return this.catalog;
        }
        let cache = this.accountCatalogs.get(account);
        if (cache === undefined) {
            cache = new ModelCatalogCache(this.options.accountCatalogStore?.(account), undefined, this.options.onCatalogChanged);
            const invalidated = this.invalidatedAccounts.delete(account);
            if (this.accountCatalogsInvalidated || invalidated)
                cache.invalidate();
            this.accountCatalogs.set(account, cache);
        }
        return cache;
    }
    canDiscover(session) {
        return this.discover !== undefined && (this.options.definition.canDiscover?.(session) ?? true);
    }
    async discoverableCatalog(account) {
        const session = await this.options.tokens.peek(account);
        return session !== undefined && this.canDiscover(session) ? this.catalogFor(account) : undefined;
    }
    async fetchCatalog(account, signal = AbortSignal.timeout(DISCOVERY_TIMEOUT_MS)) {
        const session = await this.options.tokens.session(account);
        const entries = await this.discover(session, this.fetchFn, signal, account);
        if (entries === undefined)
            return undefined;
        if (entries.length === 0)
            throw new Error('No models reported for this account');
        return entries.map(({ maxTokens, efforts, defaultEffort, ...entry }) => {
            const reasoning = efforts === undefined ? undefined : reasoningMetadata(efforts, defaultEffort);
            return {
                ...entry,
                ...maxTokens === undefined ? {} : { maxOutputTokens: maxTokens },
                ...reasoning === undefined ? {} : { reasoning },
            };
        });
    }
    /** One account's live catalog, with last-known and built-in fallbacks. */
    async ownCatalog(provider, account, signal, preferCached = false) {
        const session = await this.options.tokens.peek(account);
        if (session === undefined)
            return [];
        if (!this.canDiscover(session))
            return this.staticModels(provider);
        const catalog = await this.catalogFor(account);
        try {
            const models = await catalog.get(() => this.fetchCatalog(account, signal), preferCached);
            return models?.map(entry => toModelInfo(provider, entry)) ?? this.staticModels(provider);
        }
        catch (error) {
            signal?.throwIfAborted();
            const known = catalog.lastKnown();
            if (known !== undefined)
                return known.map(entry => toModelInfo(provider, entry));
            this.options.onWarn?.(`${this.options.definition.name} model discovery failed; using the built-in catalog (${String(error)})`);
            return this.staticModels(provider);
        }
    }
    async listModels(provider) {
        const own = await this.listOwnModels(provider, undefined, undefined, true);
        const pool = this.options.pool?.();
        if (pool === undefined)
            return own;
        const extra = await pool.modelsForProvider(provider);
        const seen = new Set(own.map(model => model.id));
        return [...own, ...extra.filter(model => !seen.has(model.id))];
    }
    async listOwnModels(provider, account, signal, preferCached = false) {
        this.checkRoute(provider);
        if (account !== undefined)
            return this.ownCatalog(provider, await this.options.tokens.resolveAccount(account), signal, preferCached);
        const accounts = (await this.options.tokens.list()).map(entry => entry.key);
        if (accounts.length === 0)
            return [];
        return unionAccountCatalogs(accounts, (key, accountSignal) => this.ownCatalog(provider, key, accountSignal, preferCached), { timeoutMs: DISCOVERY_TIMEOUT_MS, ...signal === undefined ? {} : { signal } });
    }
    async lastKnownOwnModels(provider, account) {
        if (this.discover === undefined)
            return undefined;
        const catalog = await this.discoverableCatalog(account);
        return (await catalog?.restoreLastKnown())?.map(entry => toModelInfo(provider, entry));
    }
    clearAccountCatalog(account) {
        if (this.discover === undefined)
            return;
        if (account === undefined) {
            this.accountCatalogsInvalidated = true;
            this.invalidatedAccounts.clear();
            for (const cache of this.accountCatalogs.values())
                cache.invalidate();
            this.accountCatalogs.clear();
        }
        else {
            this.invalidatedAccounts.add(account);
            this.accountCatalogs.get(account)?.invalidate();
            this.accountCatalogs.delete(account);
        }
        if (account === undefined || this.catalogOwner === account || this.catalogOwner === undefined) {
            this.catalogOwner = undefined;
            this.catalog.invalidate();
        }
    }
    staticEntry(model) {
        const entry = this.options.models.find(candidate => candidate.id === model);
        return entry === undefined ? undefined : {
            id: entry.id,
            name: entry.name ?? entry.id,
            ...entry.contextWindow === undefined ? {} : { contextWindow: entry.contextWindow },
            ...entry.maxTokens === undefined ? {} : { maxOutputTokens: entry.maxTokens },
            ...entry.inputModalities === undefined ? {} : { inputModalities: entry.inputModalities },
        };
    }
    async resolveOwnModel(provider, model, account) {
        this.checkRoute(provider);
        const accounts = this.discover === undefined ? [] : account !== undefined
            ? [await this.options.tokens.resolveAccount(account)]
            : (await this.options.tokens.list()).map(entry => entry.key);
        const knownModel = await discoverAcrossAccounts(accounts, async (key) => {
            const catalog = await this.discoverableCatalog(key);
            return (await catalog?.restoreLastKnown())?.find(entry => entry.id === model);
        });
        const found = knownModel ?? this.staticEntry(model) ?? await discoverAcrossAccounts(accounts, async (key) => {
            const catalog = await this.discoverableCatalog(key);
            const models = await catalog?.resolve(() => this.fetchCatalog(key));
            return models?.find(entry => entry.id === model);
        });
        if (found === undefined) {
            throw failure(`${this.options.definition.name} has no model "${model}"; configure a supported model in this route catalog`, 'MODEL_UNSUPPORTED');
        }
        const reasoning = this.reasoningOf(model, found.reasoning);
        return {
            provider,
            id: model,
            name: found.name ?? model,
            inputModalities: found.inputModalities ?? ['text'],
            ...found.contextWindow === undefined ? {} : { context: { contextWindow: found.contextWindow } },
            ...found.maxOutputTokens === undefined ? {} : { defaultMaxTokens: found.maxOutputTokens },
            ...reasoning === undefined ? {} : { reasoning },
        };
    }
    /** Advertised efforts plus the user's configured default, when either exists. */
    reasoningOf(model, discovered) {
        const config = this.options.definition.reasoning?.(model);
        const base = discovered ?? (config === undefined ? undefined : reasoningMetadata(config.efforts, config.defaultEffort));
        return mergeReasoning(this.options.defaultEffortOf?.(model), base);
    }
    resolveModel(provider, model) {
        return this.resolveOwnModel(provider, model);
    }
    stream(options) {
        return this.streamCore(options, undefined);
    }
    streamAccount(options, account) {
        return this.streamCore(options, account);
    }
    async *streamCore(options, account) {
        this.checkRoute(options.provider);
        const definition = this.options.definition;
        account ??= await this.options.tokens.defaultAccount();
        const resolved = await this.resolveOwnModel(options.provider, options.model, account);
        const signal = options.signal;
        const watchdog = idleWatchdog(signal, this.options.streamIdleTimeoutMs);
        let response;
        try {
            let session = await this.options.tokens.session(account);
            const messages = await resolveImages(options.messages, this.options.resolveAttachments(), watchdog.signal);
            // The harness normally passes the selected effort; when it does not,
            // the model's advertised default (including a user-configured default
            // from the model editor) is applied here so the choice is not lost.
            const selectedEffort = options.reasoningEffort ?? resolved.reasoning?.defaultEffort;
            let effortBody = {};
            if (selectedEffort !== undefined) {
                const effortFields = definition.reasoning?.(options.model)?.body ?? definition.discoveredReasoningBody;
                if (effortFields === undefined || !resolved.reasoning?.efforts.some(entry => entry.id === selectedEffort)) {
                    throw failure(`${definition.label} model ${options.model} does not support reasoning effort ${String(selectedEffort)}`, 'UNSUPPORTED_REASONING_EFFORT');
                }
                effortBody = effortFields(selectedEffort);
            }
            const body = {
                model: options.model,
                ...effortBody,
                messages: definition.replayReasoning === true
                    ? withAssistantReasoning(messages, options.system)
                    : toChatMessages(messages, options.system),
                stream: true,
                stream_options: { include_usage: true },
                ...options.tools === undefined || options.tools.length === 0 ? {} : { tools: toChatTools(options.tools) },
                ...options.temperature === undefined ? {} : { temperature: options.temperature },
                ...options.maxTokens === undefined && resolved.defaultMaxTokens === undefined
                    ? {} : { max_tokens: options.maxTokens ?? resolved.defaultMaxTokens },
                ...options.stop === undefined ? {} : { stop: options.stop },
            };
            const endpoint = typeof definition.endpoint === 'function'
                ? definition.endpoint(session) : definition.endpoint;
            const request = async (token) => {
                const headers = {
                    'authorization': `Bearer ${token}`,
                    'content-type': 'application/json',
                    'accept': 'text/event-stream',
                    ...await definition.headers?.(session) ?? {},
                };
                return this.fetchFn(endpoint, {
                    method: 'POST',
                    redirect: 'error',
                    signal: watchdog.signal,
                    headers,
                    body: JSON.stringify(body),
                });
            };
            response = await request(session.accessToken);
            if (response.status === 401) {
                // The access token was revoked earlier than its stored expiry claimed:
                // refresh once and replay the request, the way the official clients do.
                void response.body?.cancel().catch(() => { });
                session = await this.options.tokens.session(account, true);
                response = await request(session.accessToken);
            }
            if (response.redirected || (response.status >= 300 && response.status < 400)) {
                throw failure(`${definition.label} redirects are forbidden; the token is sent only to the fixed subscription endpoint`, 'INVALID_RESPONSE');
            }
            if (!response.ok) {
                throw await httpLlmError(response, `${definition.label} request rejected`, this.options.onWarn === undefined ? {} : { onWarn: this.options.onWarn });
            }
            const bodyStream = response.body;
            if (bodyStream === null)
                throw failure(`${definition.label} returned no response body`, 'EMPTY_RESPONSE');
            for await (const chunk of streamChatCompletions(bodyStream, watchdog.pulse)) {
                yield chunk;
            }
        }
        catch (error) {
            if (error instanceof Error && ownedErrors.has(error))
                throw error;
            throw mapFetchFailure(definition.label, error, watchdog, signal);
        }
        finally {
            watchdog.stop();
            const leftover = response?.body;
            if (leftover !== undefined && leftover !== null && !leftover.locked)
                void leftover.cancel().catch(() => { });
        }
    }
}
