/**
 * Recognising an OpenAI Platform API key someone pasted for the Codex route.
 *
 * OpenAI's current secret keys name their kind in the prefix:
 *
 * - `sk-proj-…` project key.
 * - `sk-svcacct-…` service-account key.
 * - `sk-admin-…` organization admin key: manages the organization, cannot
 *   call models.
 *
 * Only project and service-account keys are imported. Such an account is
 * billed per token by the OpenAI Platform and is served by the public API
 * (`api.openai.com/v1`) instead of the ChatGPT subscription backend.
 *
 * Pure parsing, no I/O: the controller decides what to do with the result.
 */
import type { CodexSession } from './store.js';
/** Key prefixes this route imports. */
export declare const OPENAI_API_KEY_PREFIXES: readonly ["sk-proj-", "sk-svcacct-"];
/** What a paste turned out to hold. `undefined` from {@link parseOpenAiKeyInput} means "not an OpenAI key at all". */
export type OpenAiKeyInput = {
    kind: 'api-key';
    key: string;
} | {
    kind: 'unsupported';
    message: string;
};
/**
 * Classify pasted text that may hold an OpenAI API key.
 * @param input - whatever the user pasted: the bare key, a quoted one,
 *   `export OPENAI_API_KEY=…`, or a `.env` line.
 * @returns the key to import, why the paste cannot be used, or `undefined`
 *   when it holds no `sk-proj-` / `sk-svcacct-` / `sk-admin-` key (a callback
 *   URL, an authorization code, or noise).
 */
export declare function parseOpenAiKeyInput(input: string): OpenAiKeyInput | undefined;
/**
 * A short, non-secret handle for a key: its prefix and last four characters.
 * Shown where an API-key account needs a name in the Settings page.
 * @param key - the API key.
 * @returns for example `sk-proj-…Ab9Z`.
 */
export declare function openAiKeyLabel(key: string): string;
/**
 * Build the stored Codex session for one OpenAI API key.
 *
 * The key is both the bearer and the "refresh token" (it renews nothing; the
 * field only satisfies the shared session shape, as for Qwen keys), and
 * `apiKey` marks the session so every request goes to the public API. The
 * account id is a short digest of the key: the session carries no ChatGPT
 * workspace, and the digest keeps the field non-empty without exposing the
 * secret.
 * @param key - a key accepted by {@link parseOpenAiKeyInput}.
 * @returns the session to store.
 */
export declare function codexSessionFromApiKey(key: string): CodexSession;
/**
 * Whether a stored Codex session is an OpenAI API key rather than a ChatGPT login.
 * @param session - a stored Codex session, when one is at hand.
 */
export declare function isCodexApiKeySession(session: Pick<CodexSession, 'apiKey'> | undefined): boolean;
