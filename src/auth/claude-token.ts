/**
 * Recognising a Claude credential someone pasted by hand.
 *
 * Anthropic's OAuth server issues opaque bearer tokens whose prefix names the
 * kind:
 *
 * - `sk-ant-oat01-…` access token. `claude setup-token` mints one that lasts
 *   about a year and carries `user:inference` only; the access token of a
 *   normal login has the same shape but expires within hours.
 * - `sk-ant-ort01-…` refresh token.
 * - `sk-ant-api03-…` Console API key (pay-as-you-go, not a subscription).
 * - `sk-ant-sid01-…` claude.ai web session key.
 *
 * Only the access token can be served by this route. The others are named in
 * the answer so the person pasting learns what to paste instead; they used to
 * fall into the OAuth code exchange and come back as an opaque `invalid_grant`.
 *
 * Pure parsing, no I/O: the controller decides what to do with the result.
 */

/** A token-shaped run: prefix, kind letters, two-digit version, then the base64url body. */
const KEY_PATTERN = /sk-ant-([a-z]{3,4})\d{2}-[A-Za-z0-9_-]+/g

/** Zero-width and soft-hyphen characters a rich-text copy leaves in and around a token. */
const INVISIBLE = /[\u00ad\u200b-\u200f\u2060\ufeff]/g

/** Real tokens are about a hundred characters; a longer run is a blob, not a token to truncate or store. */
const MAX_KEY_LENGTH = 512

/** The `setup-token` hint every message ends with, so the next step is never a guess. */
const WHAT_TO_PASTE = 'Run `claude setup-token` and paste the sk-ant-oat… token it prints.'

/** What a paste turned out to hold. `undefined` from {@link parseClaudeKeyInput} means "not an Anthropic key at all". */
export type ClaudeKeyInput =
  | { kind: 'access-token'; token: string }
  | { kind: 'unsupported'; message: string }

/** The kind letters of one key (`oat`, `ort`, `api`, `sid`, …). */
function kindOf(key: string): string {
  return /^sk-ant-([a-z]{3,4})/.exec(key)?.[1] ?? ''
}

/**
 * Every distinct key in the paste, in order of appearance. Each is one
 * unbroken run of token characters: quotes, `export NAME=`, `Bearer `, a full
 * stop or the words around it are never part of it, and a token a terminal cut
 * in two reads as its first half (the profile check then refuses it, naming
 * the cut as one possible cause). Guessing at the second half would glue
 * whatever text follows onto a good token.
 */
function keysIn(text: string): string[] {
  const keys = Array.from(text.matchAll(KEY_PATTERN), match => match[0])
  return [...new Set(keys.filter(key => key.length <= MAX_KEY_LENGTH))]
}

/**
 * Classify pasted text that may hold an Anthropic key.
 * @param input - whatever the user pasted: the bare token, a quoted one,
 *   `export CLAUDE_CODE_OAUTH_TOKEN=…`, or the whole `setup-token` output.
 * @returns the access token to import, why the paste cannot be used, or
 *   `undefined` when it holds no `sk-ant-` key (a callback URL, an
 *   authorization code, or noise).
 */
export function parseClaudeKeyInput(input: string): ClaudeKeyInput | undefined {
  const text = input.replace(INVISIBLE, '')
  if (!text.includes('sk-ant-')) return undefined
  const keys = keysIn(text)
  const access = keys.filter(key => kindOf(key) === 'oat')
  const others = keys.filter(key => kindOf(key) !== 'oat')
  if (access.length > 1) {
    return { kind: 'unsupported', message: `Found ${String(access.length)} different access tokens; paste one at a time.` }
  }
  if (access.length === 1) {
    if (others.some(key => kindOf(key) === 'ort')) {
      // An access token next to its refresh token is a regular login. Imported
      // alone it would expire within hours with nothing to renew it.
      return {
        kind: 'unsupported',
        message: 'That is a regular Claude login (access and refresh token); the access token alone expires within hours. '
          + 'Use "Import Claude Code" or "Browser authorization" instead, or paste only a long-lived token. ' + WHAT_TO_PASTE,
      }
    }
    return { kind: 'access-token', token: access[0] }
  }
  switch (others.length === 0 ? '' : kindOf(others[0])) {
    case 'ort':
      return { kind: 'unsupported', message: `That is a Claude refresh token (sk-ant-ort…), which cannot be used on its own. ${WHAT_TO_PASTE}` }
    case 'api':
      return {
        kind: 'unsupported',
        message: 'That is an Anthropic API key (sk-ant-api…), which is billed per token and is not a Claude subscription. ' + WHAT_TO_PASTE,
      }
    case 'sid':
      return { kind: 'unsupported', message: `That is a claude.ai session key (sk-ant-sid…), not an OAuth token. ${WHAT_TO_PASTE}` }
    case '':
      return { kind: 'unsupported', message: `That does not look like a complete Claude token. ${WHAT_TO_PASTE}` }
    default:
      return { kind: 'unsupported', message: `Unrecognised Anthropic credential (sk-ant-${kindOf(others[0])}…). ${WHAT_TO_PASTE}` }
  }
}

/**
 * A short, non-secret handle for a token: its prefix and last four characters.
 * Shown where an account without an e-mail needs a name in the Settings page.
 * @param token - the access token.
 * @returns for example `sk-ant-oat01-…Ab9Z`.
 */
export function claudeTokenLabel(token: string): string {
  const prefix = /^sk-ant-[a-z]{3,4}\d{2}-/.exec(token)?.[0] ?? ''
  return `${prefix}…${token.slice(-4)}`
}
