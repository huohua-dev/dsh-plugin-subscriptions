import { type EcPrivateJwk } from '../providers/google-ai-ultra-dpop.js';
/** Provider routes this plugin can serve. */
export type ProviderId = 'codex' | 'claude' | 'grok' | 'copilot' | 'google-ai-ultra' | 'kimi' | 'glm' | 'qwen' | 'muse';
/** Every provider route, in display order. */
export declare const PROVIDER_IDS: readonly ProviderId[];
/**
 * Stored ChatGPT/Codex session: a ChatGPT subscription login, or (with
 * `apiKey`) an imported OpenAI Platform API key.
 */
export interface CodexSession {
    accessToken: string;
    refreshToken: string;
    /** Epoch milliseconds at which the access token expires. */
    expiresAt: number;
    /**
     * `chatgpt_account_id` claim from the id token; sent as the `chatgpt-account-id`
     * header. An API-key session has no workspace and carries a key digest
     * (`api-key-…`) here instead, which is never sent.
     */
    accountId: string;
    idToken?: string;
    /** User email from the id token, when the token carried it. */
    emailAddress?: string;
    /** `chatgpt_plan_type` claim from the id token (e.g. `plus`, `pro`), when present. */
    planType?: string;
    /**
     * True for an imported OpenAI Platform API key (`sk-proj-…`, `sk-svcacct-…`).
     * `accessToken` is the key and `refreshToken` mirrors it; nothing refreshes,
     * requests go to `api.openai.com/v1` instead of the ChatGPT backend, and the
     * account has no subscription quota to read.
     */
    apiKey?: true;
}
/** Stored Claude Pro/Max subscription session. */
export interface ClaudeSession {
    accessToken: string;
    refreshToken: string;
    /** Epoch milliseconds at which the access token expires. */
    expiresAt: number;
    /** Scope string the tokens were issued with; echoed on refresh. Empty for a pasted token whose scopes are not known. */
    scopes: string;
    emailAddress?: string;
    subscriptionType?: string;
    /**
     * True when this account was imported from Claude Code's own credential
     * store (Keychain/file): only bound accounts sync refreshes back to it.
     */
    keychainBound?: boolean;
    /**
     * True for an access token pasted in by hand (`claude setup-token`, about a
     * year of inference-only access). Nothing issued a refresh token for it, so
     * `refreshToken` is empty and `expiresAt` is only an upper bound; the
     * session is used as-is until the API rejects it.
     */
    staticToken?: boolean;
}
/** Stored Grok (X Premium / xAI) subscription session. */
export interface GrokSession {
    accessToken: string;
    refreshToken: string;
    /** Epoch milliseconds at which the access token expires. */
    expiresAt: number;
    /** Token endpoint from OIDC discovery; retained for refreshes. */
    tokenEndpoint: string;
    scopes?: string;
    /** Display account: email, username, or subject claim from the id token. */
    account?: string;
}
/**
 * Stored GitHub Copilot subscription session. Two token generations are at
 * play: the long-lived GitHub OAuth token from the device flow is kept in
 * `refreshToken`, and `accessToken` carries the short-lived (~30 minutes)
 * Copilot API token exchanged from it. A "refresh" is therefore a fresh
 * exchange against `copilot_internal/v2/token`, not an OAuth grant.
 */
export interface CopilotSession {
    /** Copilot API token; sent as the bearer on api.githubcopilot.com. */
    accessToken: string;
    /** Long-lived GitHub OAuth token from the device flow. */
    refreshToken: string;
    /** Epoch milliseconds at which the Copilot API token expires. */
    expiresAt: number;
    /** GitHub login name, for the status display. */
    account?: string;
}
/**
 * Stored Kimi Code session. The device-code grant returns both tokens in one
 * step; the access token is the Bearer credential for `api.kimi.com/coding/v1`
 * and the refresh token rotates on every refresh.
 */
export interface KimiSession {
    accessToken: string;
    refreshToken: string;
    /** Epoch milliseconds at which the access token expires. */
    expiresAt: number;
    /** Kimi account identity from the token or account profile. */
    account?: string;
}
/**
 * Stored Qwen 千问AI平台 credential. The platform has no OAuth for model
 * calls, so `accessToken` is the paste-once API key and `refreshToken` mirrors
 * it to satisfy the shared session shape; `expiresAt` is far in the future and
 * the Settings card hides it.
 */
export interface QwenSession {
    accessToken: string;
    refreshToken: string;
    /** Epoch milliseconds; a static key has no real expiry. */
    expiresAt: number;
    /** Product label ("Token Plan" / "按量计费"). */
    account?: string;
    /** Product label, shown as the plan. */
    plan?: string;
    /** OpenAI-compatible base URL the key belongs to. */
    baseURL?: string;
    /**
     * Optional console login used ONLY to read quota. The platform exposes
     * account quota to a signed-in console session, never to an inference key.
     */
    console?: {
        accessToken: string;
        refreshToken?: string;
        expiresAt: number;
        /** Cached gateway token exchanged from `accessToken`. */
        cliAccessToken?: string;
        user?: string;
    };
}
/**
 * Stored GLM Coding Plan session. Login mints a long-lived coding-plan key
 * (`<id>.<secret>`) through the official ZCode authorization chain; the
 * business token that minted it is kept so a refresh can re-mint the key
 * without another browser round trip.
 */
export interface GlmSession {
    /** The minted `<apiKey>.<secretKey>` plan credential. */
    accessToken: string;
    /** Business token (zai) or account access token (bigmodel) used to re-mint. */
    refreshToken: string;
    /** Epoch milliseconds at which the stored key is re-minted or re-login is required. */
    expiresAt: number;
    /** Which ZCode station minted the key. */
    station: 'bigmodel' | 'zai';
    /** Account email / display name, when the login response carried it. */
    account?: string;
}
/** OAuth session for Google AI Ultra's Interactions API. */
export interface GoogleAiUltraSession {
    accessToken: string;
    refreshToken: string;
    expiresAt: number;
    /** Advisory grant expiry reported by Google, in epoch milliseconds. */
    refreshTokenExpiresAt?: number;
    dpopKey: EcPrivateJwk;
    dpopNonce?: string;
    sub: string;
    account?: string;
    name?: string;
    scopes?: string;
}
/**
 * Stored Meta Muse Code subscription session. Like Copilot, two credentials
 * are at play: the Meta OIDC identity token from the device flow is kept in
 * `refreshToken`, and `accessToken` carries the Model API key (`LLM|…`)
 * minted from it at `api.meta.ai/muse-code/key`. Minting is idempotent (the
 * same key comes back while it is valid), so a "refresh" is a re-mint.
 */
export interface MuseSession {
    /** Model API key; sent as the bearer on api.meta.ai/v1. */
    accessToken: string;
    /** Meta OIDC identity token (`dca:…`) from the device flow. */
    refreshToken: string;
    /** Epoch milliseconds after which the key is re-minted. */
    expiresAt: number;
    /** Meta account email, for the status display. */
    account?: string;
    /** Subscription tier name the mint response reported. */
    plan?: string;
}
/** One provider's accounts: account key → session, plus the default account. */
export interface ProviderAccounts<S> {
    /** Key of the account direct (non-pool) routes serve; the first login wins. */
    default?: string;
    accounts: Record<string, S>;
    /** Old keys remain bound to their migrated account, never a workspace sibling. */
    aliases?: Record<string, string>;
}
/** The durable store shape: per provider, its accounts. */
export interface SessionMap {
    codex?: ProviderAccounts<CodexSession>;
    claude?: ProviderAccounts<ClaudeSession>;
    grok?: ProviderAccounts<GrokSession>;
    copilot?: ProviderAccounts<CopilotSession>;
    'google-ai-ultra'?: ProviderAccounts<GoogleAiUltraSession>;
    kimi?: ProviderAccounts<KimiSession>;
    glm?: ProviderAccounts<GlmSession>;
    qwen?: ProviderAccounts<QwenSession>;
    muse?: ProviderAccounts<MuseSession>;
}
/** Any stored session, for provider-agnostic plumbing. */
export type StoredSession = CodexSession | ClaudeSession | GrokSession | CopilotSession | GoogleAiUltraSession | KimiSession | GlmSession | QwenSession | MuseSession;
/** The session type one provider stores. */
export type SessionOf<K extends ProviderId> = NonNullable<SessionMap[K]>['accounts'][string];
/** One account entry as returned by {@link listAccounts} (default first). */
export interface AccountEntry<S> {
    key: string;
    session: S;
}
/**
 * The stable identity of one session's account: Codex keys on workspace AND
 * user (email fallback, workspace-only for unidentified legacy sessions),
 * the others on their display identity, falling
 * back to a refresh-token hash for sessions stored before identity fields
 * existed (a pasted Claude token, which has no refresh token, hashes the
 * token itself). Logging the same account in again lands on the same key, so a
 * re-login updates in place instead of duplicating. (The hash fallback can
 * miss that dedup once for a legacy session re-logged with a now-known
 * identity — the duplicate is visible on the Settings page and can simply
 * be logged out.)
 * @param provider - the provider route.
 * @param session - the session to key.
 * @returns the account map key.
 */
export declare function accountKeyOf(provider: ProviderId, session: StoredSession): string;
/**
 * Resolve a persisted legacy account key to its canonical account identity.
 * For Codex, a reference that matches no key or alias also resolves through
 * a unique login email or workspace ID (see {@link resolveCodexReference}).
 */
export declare function resolveAccountKey(provider: ProviderId, account: string, path?: string): Promise<string>;
/**
 * Absolute path of the auth store file.
 * @returns `dshHomePath('plugins', 'subscriptions', 'auth.json')`.
 */
export declare function authFilePath(): string;
/**
 * Read the whole store. A missing file is an empty store; malformed JSON or a
 * malformed entry throws, because silently discarding tokens would strand the
 * user without a diagnosis. Single-account entries are migrated in memory;
 * the next write persists the new shape.
 * @param path - store file path; defaults to {@link authFilePath}.
 * @returns the parsed session map.
 */
export declare function loadStore(path?: string): Promise<SessionMap>;
/**
 * List one provider's accounts, default first.
 * @param provider - the provider route.
 * @param path - store file path; defaults to {@link authFilePath}.
 * @returns the account entries in stable order (empty when logged out).
 */
export declare function listAccounts<K extends ProviderId>(provider: K, path?: string): Promise<AccountEntry<SessionOf<K>>[]>;
/**
 * Read one account's session.
 * @param provider - the provider route.
 * @param account - the account key; defaults to the provider's default account.
 * @param path - store file path; defaults to {@link authFilePath}.
 * @returns the stored session, or `undefined` when absent.
 */
export declare function getAccountSession<K extends ProviderId>(provider: K, account?: string, path?: string): Promise<SessionOf<K> | undefined>;
/**
 * Write one account's session, preserving the others. The first account of a
 * provider becomes its default.
 *
 * The session is validated before it lands: a corrupt entry written here
 * would fail every later read of the whole store (one bad entry breaks all
 * providers' status), so the write path must be as strict as the read path.
 * @param provider - the provider route.
 * @param account - the account key (see {@link accountKeyOf}).
 * @param session - the fresh session from a login or refresh.
 * @param path - store file path; defaults to {@link authFilePath}.
 * @throws when the session is missing accessToken/refreshToken/expiresAt.
 */
export declare function saveAccountSession<K extends ProviderId>(provider: K, account: string, session: SessionOf<K>, path?: string, expected?: {
    accessToken: string;
    refreshToken: string;
}): Promise<void>;
/**
 * Conditionally rewrite one account's session inside the store's write lock.
 *
 * A background refresh (quota reads, token refresh) holds a session snapshot
 * across an await. Writing that snapshot back unconditionally would recreate a
 * removed account or overwrite a replacement key. The mutator runs against the
 * CURRENT stored session under the same lock as logout and save: returning
 * `undefined` cancels the write, which is how a stale read is discarded.
 * @param provider - the provider route.
 * @param account - the account key.
 * @param mutate - builds the next session from the current one, or undefined to skip.
 * @param path - store file path; defaults to {@link authFilePath}.
 * @returns true when a session was written.
 */
export declare function updateAccountSession<K extends ProviderId>(provider: K, account: string, mutate: (current: SessionOf<K>) => SessionOf<K> | undefined, path?: string): Promise<boolean>;
/**
 * Delete one account's session (logout). Deleting the default moves the badge
 * to the next remaining account.
 * @param provider - the provider route.
 * @param account - the account key.
 * @param path - store file path; defaults to {@link authFilePath}.
 */
export declare function deleteAccountSession(provider: ProviderId, account: string, path?: string, matches?: (session: StoredSession) => boolean): Promise<void>;
/**
 * Pin the account direct (non-pool) routes serve.
 * @param provider - the provider route.
 * @param account - the account key; must exist.
 * @param path - store file path; defaults to {@link authFilePath}.
 */
export declare function setDefaultAccount(provider: ProviderId, account: string, path?: string): Promise<void>;
