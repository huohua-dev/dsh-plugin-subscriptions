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

import { createHash } from 'node:crypto'
import type { CodexSession } from './store.js'

/** Key prefixes this route imports. */
export const OPENAI_API_KEY_PREFIXES = ['sk-proj-', 'sk-svcacct-'] as const

/** One key-shaped run: `sk-` plus a kind word, then the base64url body. */
const KEY_PATTERN = /sk-(?:proj|svcacct|admin)-[A-Za-z0-9_-]+/g

/** Zero-width and soft-hyphen characters a rich-text copy leaves in and around a key. */
const INVISIBLE = /[\u00ad\u200b-\u200f\u2060\ufeff]/g

/** Real keys are a few hundred characters at most; a longer run is a blob, not a key. */
const MAX_KEY_LENGTH = 512

/** Shortest body accepted: anything shorter is a truncated paste, not a key. */
const MIN_BODY_LENGTH = 20

/** What to paste instead, appended to every refusal. */
const WHAT_TO_PASTE = 'Paste an OpenAI project key (sk-proj-…) or service-account key (sk-svcacct-…) from platform.openai.com/api-keys.'

/** What a paste turned out to hold. `undefined` from {@link parseOpenAiKeyInput} means "not an OpenAI key at all". */
export type OpenAiKeyInput =
  | { kind: 'api-key'; key: string }
  | { kind: 'unsupported'; message: string }

/** The prefix (`sk-proj-`, `sk-svcacct-`, `sk-admin-`) of one key, or '' when it has none of them. */
function prefixOf(key: string): string {
  return /^sk-(?:proj|svcacct|admin)-/.exec(key)?.[0] ?? ''
}

/**
 * Classify pasted text that may hold an OpenAI API key.
 * @param input - whatever the user pasted: the bare key, a quoted one,
 *   `export OPENAI_API_KEY=…`, or a `.env` line.
 * @returns the key to import, why the paste cannot be used, or `undefined`
 *   when it holds no `sk-proj-` / `sk-svcacct-` / `sk-admin-` key (a callback
 *   URL, an authorization code, or noise).
 */
export function parseOpenAiKeyInput(input: string): OpenAiKeyInput | undefined {
  const text = input.replace(INVISIBLE, '')
  const keys = [...new Set(Array.from(text.matchAll(KEY_PATTERN), match => match[0]))]
  if (keys.length === 0) return undefined
  const usable = keys.filter(key => prefixOf(key) !== 'sk-admin-')
  if (usable.length > 1) {
    return { kind: 'unsupported', message: `Found ${String(usable.length)} different API keys; paste one at a time.` }
  }
  if (usable.length === 0) {
    return {
      kind: 'unsupported',
      message: `That is an OpenAI admin key (sk-admin-…), which manages an organization and cannot call models. ${WHAT_TO_PASTE}`,
    }
  }
  const key = usable[0]
  if (key.length > MAX_KEY_LENGTH || key.length - prefixOf(key).length < MIN_BODY_LENGTH) {
    return { kind: 'unsupported', message: `That does not look like a complete OpenAI API key. ${WHAT_TO_PASTE}` }
  }
  return { kind: 'api-key', key }
}

/**
 * A short, non-secret handle for a key: its prefix and last four characters.
 * Shown where an API-key account needs a name in the Settings page.
 * @param key - the API key.
 * @returns for example `sk-proj-…Ab9Z`.
 */
export function openAiKeyLabel(key: string): string {
  return `${prefixOf(key)}…${key.slice(-4)}`
}

/** A static key never expires on its own; the far-future stamp only satisfies the session shape. */
const STATIC_KEY_LIFETIME_MS = 100 * 365 * 24 * 60 * 60_000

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
export function codexSessionFromApiKey(key: string): CodexSession {
  return {
    accessToken: key,
    refreshToken: key,
    expiresAt: Date.now() + STATIC_KEY_LIFETIME_MS,
    accountId: `api-key-${createHash('sha256').update(key).digest('hex').slice(0, 16)}`,
    apiKey: true,
  }
}

/**
 * Whether a stored Codex session is an OpenAI API key rather than a ChatGPT login.
 * @param session - a stored Codex session, when one is at hand.
 */
export function isCodexApiKeySession(session: Pick<CodexSession, 'apiKey'> | undefined): boolean {
  return session?.apiKey === true
}
