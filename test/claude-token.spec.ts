/**
 * A Claude access token pasted by hand — the `sk-ant-oat01-…` token
 * `claude setup-token` prints. It used to be fed to the OAuth code exchange
 * as if it were an authorization code and came back as an opaque
 * `invalid_grant`.
 *
 * Covered here, with no network and no host: reading the token out of
 * whatever was pasted, vetting it against the profile endpoint, the session
 * it becomes (no refresh token, no profile scope), how the store keys and
 * validates that session, and that the token manager and the request path
 * never try to refresh it.
 */

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import './keep-alive.js'
import { LlmError, MessageId } from '@deepseek-ai/dsh-llm'
import type { Message } from '@deepseek-ai/dsh-llm'
import { claudeTokenLabel, parseClaudeKeyInput } from '../src/auth/claude-token.js'
import {
  CLAUDE_API_URL,
  CLAUDE_PREEMPT_MS,
  CLAUDE_PROFILE_URL,
  CLAUDE_TOKEN_URL,
  CLAUDE_STATIC_TOKEN_TTL_MS,
  ClaudeAdapter,
  checkClaudeToken,
  claudeSessionFromToken,
  claudeUsageReadable,
  fetchClaudeUsage,
  isClaudePermanentRefreshError,
  refreshClaude,
} from '../src/providers/claude.js'
import { AccountTokenManager } from '../src/providers/accounts.js'
import type { FetchFn } from '../src/providers/common.js'
import {
  accountKeyOf,
  getAccountSession,
  listAccounts,
  loadStore,
  saveAccountSession,
} from '../src/auth/store.js'
import type { ClaudeSession } from '../src/auth/store.js'

/** A token shaped like the real thing: prefix, version, a long base64url body. */
const BODY = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-AbCdEfGhIjKlMnOpQrSt'
const TOKEN = `sk-ant-oat01-${BODY}`
const OTHER_TOKEN = `sk-ant-oat01-Zz${BODY.slice(2)}`

const TEMP_DIRS: string[] = []
after(() => {
  for (const dir of TEMP_DIRS) rmSync(dir, { recursive: true, force: true })
})
function storePath(): string {
  const dir = mkdtempSync(join(tmpdir(), 'claude-token-spec-'))
  TEMP_DIRS.push(dir)
  return join(dir, 'auth.json')
}

// ---------------------------------------------------------------------------
// Reading the token out of a paste
// ---------------------------------------------------------------------------

/** The access token a paste yields; fails the test when it yields anything else. */
function tokenOf(input: string): string {
  const parsed = parseClaudeKeyInput(input)
  if (parsed?.kind !== 'access-token') assert.fail(`expected a token in ${JSON.stringify(input)}, got ${JSON.stringify(parsed)}`)
  return parsed.token
}

/** The reason a paste is refused; fails the test when it is accepted. */
function refusalOf(input: string): string {
  const parsed = parseClaudeKeyInput(input)
  if (parsed?.kind !== 'unsupported') assert.fail(`expected a refusal for ${JSON.stringify(input)}, got ${JSON.stringify(parsed)}`)
  return parsed.message
}

test('a bare token is read as it is, whatever whitespace or quoting surrounds it', () => {
  assert.equal(tokenOf(TOKEN), TOKEN)
  assert.equal(tokenOf(`  ${TOKEN}\n`), TOKEN)
  assert.equal(tokenOf(`"${TOKEN}"`), TOKEN)
  assert.equal(tokenOf(`'${TOKEN}',`), TOKEN)
  assert.equal(tokenOf(`\`${TOKEN}\``), TOKEN)
  assert.equal(tokenOf(`\u200b${TOKEN}\ufeff`), TOKEN, 'zero-width characters from a rich-text copy are dropped')
  assert.equal(tokenOf(`${TOKEN.slice(0, 30)}\u00ad${TOKEN.slice(30, 60)}\u200e${TOKEN.slice(60)}`), TOKEN, 'so are soft hyphens and direction marks inside it')
})

test('a run too long to be a token is refused, never truncated or stored', () => {
  const long = `${TOKEN}${'A'.repeat(300)}`
  assert.equal(tokenOf(long), long, 'a long but plausible run is still one token')
  assert.match(refusalOf(`sk-ant-oat01-${'A'.repeat(600)}`), /does not look like a complete Claude token/)
  assert.match(refusalOf(`sk-ant-oat01-${'A'.repeat(5_000_000)}`), /does not look like a complete Claude token/)
})

test('the token is found inside the shell line or output it was copied from', () => {
  assert.equal(tokenOf(`export CLAUDE_CODE_OAUTH_TOKEN=${TOKEN}`), TOKEN)
  assert.equal(tokenOf(`CLAUDE_CODE_OAUTH_TOKEN="${TOKEN}"`), TOKEN)
  assert.equal(tokenOf(`Authorization: Bearer ${TOKEN}`), TOKEN)
  assert.equal(tokenOf(`{"CLAUDE_CODE_OAUTH_TOKEN":"${TOKEN}"}`), TOKEN)
  assert.equal(tokenOf([
    '✓ Long-lived authentication token created successfully!',
    '',
    'Your OAuth token (valid for 1 year):',
    '',
    TOKEN,
    '',
    "Store this token securely. You won't be able to see it again.",
    '',
    'Use this token by setting: export CLAUDE_CODE_OAUTH_TOKEN=<token>',
  ].join('\n')), TOKEN)
})

test('words next to a token are never glued onto it', () => {
  assert.equal(tokenOf(`export CLAUDE_CODE_OAUTH_TOKEN=${TOKEN}\nclaude`), TOKEN)
  assert.equal(tokenOf(`${TOKEN}\n\nStore this token securely`), TOKEN)
  assert.equal(tokenOf(`${TOKEN}\nStore this token securely`), TOKEN)
  assert.equal(tokenOf(`${TOKEN} Store this token securely`), TOKEN)
  assert.equal(tokenOf(`token: ${TOKEN}.`), TOKEN, 'a closing full stop is not part of the token')
})

test('a token cut by a line break is read up to the cut, for the profile check to refuse', () => {
  const cut = 40
  assert.equal(tokenOf(`${TOKEN.slice(0, cut)}\n${TOKEN.slice(cut)}`), TOKEN.slice(0, cut))
  assert.equal(tokenOf(`${TOKEN.slice(0, cut)} ${TOKEN.slice(cut)}`), TOKEN.slice(0, cut))
})

test('the same token twice is one token; two different tokens are refused', () => {
  assert.equal(tokenOf(`${TOKEN}\n${TOKEN}`), TOKEN)
  assert.match(refusalOf(`${TOKEN}\n${OTHER_TOKEN}`), /2 different access tokens; paste one at a time/)
  assert.match(refusalOf(`${TOKEN} ${OTHER_TOKEN}`), /paste one at a time/, 'spaces never fuse two tokens into one')
})

test('other Anthropic credentials are named, with what to paste instead', () => {
  assert.match(refusalOf('sk-ant-ort01-AbCdEfGhIjKlMnOp'), /refresh token.*setup-token/s)
  assert.match(refusalOf('sk-ant-api03-AbCdEfGhIjKlMnOp'), /API key.*not a Claude subscription.*setup-token/s)
  assert.match(refusalOf('sk-ant-sid01-AbCdEfGhIjKlMnOp'), /session key.*setup-token/s)
  assert.match(refusalOf('sk-ant-xyz99-AbCdEfGhIjKlMnOp'), /Unrecognised.*sk-ant-xyz/s)
  assert.match(refusalOf('sk-ant-oat01-'), /does not look like a complete Claude token/)
  assert.match(refusalOf('sk-ant-'), /does not look like a complete Claude token/)
})

test('an access token pasted with its refresh token is a regular login, and is pointed at the buttons for it', () => {
  const message = refusalOf(JSON.stringify({ claudeAiOauth: { accessToken: TOKEN, refreshToken: 'sk-ant-ort01-AbCdEfGhIjKlMnOp' } }))
  assert.match(message, /regular Claude login/)
  assert.match(message, /Import Claude Code/)
  // An API key beside the access token is no such signal: the access token wins.
  assert.equal(tokenOf(`ANTHROPIC_API_KEY=sk-ant-api03-AbCdEfGhIjKlMnOp\nCLAUDE_CODE_OAUTH_TOKEN=${TOKEN}`), TOKEN)
})

test('a refusal never repeats the secret that was pasted', () => {
  for (const key of [`sk-ant-api03-${BODY}`, `sk-ant-ort01-${BODY}`, `sk-ant-sid01-${BODY}`, `sk-ant-xyz99-${BODY}`]) {
    assert.equal(refusalOf(key).includes(BODY.slice(0, 20)), false, key.slice(0, 14))
  }
})

test('text without an sk-ant- key is left to the authorization-code path', () => {
  for (const input of [
    '',
    '   ',
    'abc123',
    'abc123#state456',
    'https://platform.claude.com/oauth/code/callback?code=abc&state=xyz',
    'http://localhost:54321/callback?code=abc&state=xyz',
    'code=abc&state=xyz',
  ]) {
    assert.equal(parseClaudeKeyInput(input), undefined, JSON.stringify(input))
  }
})

test('claudeTokenLabel shows the kind and the last four characters, never the body', () => {
  assert.equal(claudeTokenLabel(TOKEN), `sk-ant-oat01-…${TOKEN.slice(-4)}`)
  assert.equal(claudeTokenLabel(TOKEN).includes(BODY.slice(4, 30)), false)
  assert.equal(claudeTokenLabel('abcdefgh'), '…efgh', 'a token without the prefix still keeps its middle out of the label')
})

// ---------------------------------------------------------------------------
// Vetting the token and building its session
// ---------------------------------------------------------------------------

interface Seen { url: string; headers: Headers }

/** A fetch answering the profile request with one response, recording what was sent. */
function profileFetch(respond: () => Response | Promise<Response>): { fetchFn: FetchFn; seen: Seen[] } {
  const seen: Seen[] = []
  const fetchFn: FetchFn = ((url: string | URL | Request, init?: RequestInit) => {
    seen.push({ url: String(url), headers: new Headers(init?.headers) })
    return Promise.resolve(respond())
  }) as FetchFn
  return { fetchFn, seen }
}

const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const AUTH_ERROR = { type: 'error', error: { type: 'authentication_error', message: 'Invalid bearer token' } }
const SCOPE_ERROR = { type: 'error', error: { type: 'permission_error', message: 'OAuth token does not meet scope requirement user:profile' } }

test('a token that can read its profile is a full login: e-mail and plan come with it', async () => {
  const { fetchFn, seen } = profileFetch(() => json({ account: { email: 'alice@example.com' }, subscriptionType: 'max' }))
  const check = await checkClaudeToken(TOKEN, fetchFn)
  assert.deepEqual(check, { state: 'full', profile: { emailAddress: 'alice@example.com', subscriptionType: 'max' } })
  assert.equal(seen.length, 1)
  assert.equal(seen[0].url, CLAUDE_PROFILE_URL)
  assert.equal(seen[0].headers.get('authorization'), `Bearer ${TOKEN}`)
})

test('a permission_error 403 is the shape of a setup-token token: valid, but not allowed to read its profile', async () => {
  const { fetchFn } = profileFetch(() => json(SCOPE_ERROR, 403))
  assert.deepEqual(await checkClaudeToken(TOKEN, fetchFn), { state: 'inference-only' })
  // A 403 that does not say so (a proxy's page, a region block) tells nothing about scopes.
  for (const answer of [() => new Response('<html>blocked</html>', { status: 403 }), () => json({ error: { type: 'forbidden' } }, 403), () => json({}, 403)]) {
    assert.deepEqual(await checkClaudeToken(TOKEN, profileFetch(answer).fetchFn), { state: 'unverified', reason: 'HTTP 403' })
  }
})

test('only an authentication_error 401 is a rejection; any other answer keeps the token', async () => {
  const rejected = await checkClaudeToken(TOKEN, profileFetch(() => json(AUTH_ERROR, 401)).fetchFn)
  assert.deepEqual(rejected, { state: 'rejected', status: 401, detail: 'Invalid bearer token' })
  // An unfamiliar 401 must never turn a working token away.
  for (const answer of [
    () => json({ error: { type: 'something_else' } }, 401),
    () => new Response('<html>nope</html>', { status: 401 }),
    () => json({}, 401),
    () => json({}, 404),
    () => json({}, 429),
    () => json({}, 500),
  ]) {
    const check = await checkClaudeToken(TOKEN, profileFetch(answer).fetchFn)
    assert.equal(check.state, 'unverified', String(answer))
  }
})

test('a request that never completes is no verdict either', async () => {
  const failing: FetchFn = (() => Promise.reject(new TypeError('fetch failed'))) as FetchFn
  assert.deepEqual(await checkClaudeToken(TOKEN, failing), { state: 'unverified', reason: 'fetch failed' })
  // The request carries an abort signal (its own ten-second deadline), so a hung endpoint cannot hold the import open.
  const { fetchFn } = profileFetch(() => json({}))
  let deadline: AbortSignal | undefined
  const spying: FetchFn = ((url: string | URL | Request, init?: RequestInit) => {
    deadline = init?.signal ?? undefined
    return fetchFn(url, init)
  }) as FetchFn
  await checkClaudeToken(TOKEN, spying)
  assert.ok(deadline instanceof AbortSignal && !deadline.aborted)
})

test('the session of a token with a readable profile carries the profile and its scopes', async () => {
  const before = Date.now()
  const session = await claudeSessionFromToken(TOKEN, profileFetch(() => json({ emailAddress: 'alice@example.com', subscriptionType: 'pro' })).fetchFn)
  assert.equal(session.accessToken, TOKEN)
  assert.equal(session.refreshToken, '', 'nothing issued a refresh token for it')
  assert.equal(session.staticToken, true)
  assert.equal(session.emailAddress, 'alice@example.com')
  assert.equal(session.subscriptionType, 'pro')
  assert.equal(session.scopes, 'user:profile user:inference')
  assert.ok(session.expiresAt >= before + CLAUDE_STATIC_TOKEN_TTL_MS && session.expiresAt <= Date.now() + CLAUDE_STATIC_TOKEN_TTL_MS)
  assert.equal(claudeUsageReadable(session), true)
})

test('the session of a setup-token token is inference-only, with no identity to show', async () => {
  const session = await claudeSessionFromToken(TOKEN, profileFetch(() => json(SCOPE_ERROR, 403)).fetchFn)
  assert.equal(session.staticToken, true)
  assert.equal(session.scopes, 'user:inference')
  assert.equal(session.emailAddress, undefined)
  assert.equal(session.subscriptionType, undefined)
  assert.equal(claudeUsageReadable(session), false)
})

test('a token whose check never got an answer is kept with its scopes unknown, and usage is tried on it', async () => {
  const offline = await claudeSessionFromToken(TOKEN, (() => Promise.reject(new TypeError('fetch failed'))) as FetchFn)
  assert.equal(offline.staticToken, true)
  assert.equal(offline.scopes, '', 'unknown stays unknown: a guess would switch usage off for good on a token that may allow it')
  assert.equal(claudeUsageReadable(offline), true)
  const blocked = await claudeSessionFromToken(TOKEN, profileFetch(() => new Response('<html>blocked</html>', { status: 403 })).fetchFn)
  assert.equal(blocked.scopes, '')
  // The endpoint's own 403 then settles it, without an error or a failure cooldown.
  const { fetchFn, seen } = profileFetch(() => json(SCOPE_ERROR, 403))
  assert.deepEqual(await fetchClaudeUsage(offline, fetchFn, undefined, () => Promise.resolve('2.1.999')), { supported: false })
  assert.equal(seen.length, 1)
  // And a regular login's usage failing with 403 is still a failure.
  const regular: ClaudeSession = { accessToken: 'at', refreshToken: 'rt', expiresAt: Date.now() + 3_600_000, scopes: 'user:profile' }
  await assert.rejects(fetchClaudeUsage(regular, fetchFn, undefined, () => Promise.resolve('2.1.999')), /claude usage/)
})

test('a rejected token is not turned into a session, and the secret stays out of the message', async () => {
  await assert.rejects(
    claudeSessionFromToken(TOKEN, profileFetch(() => json(AUTH_ERROR, 401)).fetchFn),
    (error: unknown) => {
      assert.ok(error instanceof Error)
      assert.match(error.message, /Anthropic rejected this token \(HTTP 401: Invalid bearer token\)/)
      assert.match(error.message, /setup-token/)
      assert.equal(error.message.includes(BODY.slice(0, 20)), false)
      return true
    },
  )
})

// ---------------------------------------------------------------------------
// What a session without a refresh token does and does not do
// ---------------------------------------------------------------------------

const STATIC: ClaudeSession = {
  accessToken: TOKEN,
  refreshToken: '',
  expiresAt: Date.now() + CLAUDE_STATIC_TOKEN_TTL_MS,
  scopes: 'user:inference',
  staticToken: true,
}

/** The same session without its pasted-token flag: a login that lost its refresh token. */
function withoutStaticFlag(session: ClaudeSession): ClaudeSession {
  const { staticToken: _flag, ...rest } = session
  return rest
}

test('usage is not asked of a token that may not read it', async () => {
  const { fetchFn, seen } = profileFetch(() => json({ five_hour: { utilization: 1, resets_at: null } }))
  assert.deepEqual(await fetchClaudeUsage(STATIC, fetchFn, undefined, () => Promise.resolve('2.1.999')), { supported: false })
  assert.equal(seen.length, 0, 'no request, so no 403 to park the account behind a failure cooldown')
  // Every other login still asks.
  const normal: ClaudeSession = { accessToken: 'at', refreshToken: 'rt', expiresAt: Date.now() + 3_600_000, scopes: 'user:inference' }
  const usage = await fetchClaudeUsage(normal, fetchFn, undefined, () => Promise.resolve('2.1.999'))
  assert.equal(usage.supported, true)
  assert.equal(seen.length, 1)
  // A pasted token that can read its profile can read its usage too.
  assert.equal(claudeUsageReadable({ ...STATIC, scopes: 'user:profile user:inference' }), true)
})

/** A fetch the test fails on: the token endpoint must not be reached. */
const FORBIDDEN: { calls: string[]; fetchFn: FetchFn } = {
  calls: [],
  fetchFn: ((url: string | URL | Request) => {
    FORBIDDEN.calls.push(String(url))
    return Promise.reject(new Error(`unexpected request to ${String(url)}`))
  }) as FetchFn,
}

test('refreshing a pasted token hands it back untouched: it has no refresh token to spend', async () => {
  FORBIDDEN.calls.length = 0
  assert.equal(await refreshClaude(STATIC, FORBIDDEN.fetchFn), STATIC)
  assert.deepEqual(FORBIDDEN.calls, [])
})

test('a refreshable login still refreshes through the token endpoint', async () => {
  const sent: Record<string, unknown>[] = []
  const fetchFn = ((url: string | URL | Request, init?: RequestInit) => {
    assert.equal(String(url), CLAUDE_TOKEN_URL)
    sent.push(JSON.parse(String(init?.body)) as Record<string, unknown>)
    return Promise.resolve(json({ access_token: 'new-at', refresh_token: 'new-rt', expires_in: 3600, scope: 'user:inference' }))
  }) as FetchFn
  const login: ClaudeSession = { accessToken: 'at', refreshToken: 'rt', expiresAt: 0, scopes: 'user:inference', emailAddress: 'alice@example.com' }
  const next = await refreshClaude(login, fetchFn)
  assert.equal(next.accessToken, 'new-at')
  assert.equal(next.refreshToken, 'new-rt')
  assert.equal(next.emailAddress, 'alice@example.com')
  assert.equal(sent[0].grant_type, 'refresh_token')
  assert.equal(sent[0].refresh_token, 'rt')
})

/** Token manager wired exactly like the plugin wires Claude, over memory. */
function managerOver(initial: ClaudeSession): { tokens: AccountTokenManager<ClaudeSession>; removed: string[]; saves: ClaudeSession[] } {
  let stored: ClaudeSession | undefined = initial
  const removed: string[] = []
  const saves: ClaudeSession[] = []
  const tokens = new AccountTokenManager<ClaudeSession>({
    provider: 'claude',
    displayName: 'Claude (Subscription)',
    makeOptions: () => ({
      preemptMs: CLAUDE_PREEMPT_MS,
      refresh: session => refreshClaude(session, FORBIDDEN.fetchFn),
      isPermanent: isClaudePermanentRefreshError,
    }),
    io: {
      list: () => Promise.resolve(stored === undefined ? [] : [{ key: 'acct', session: stored }]),
      get: () => Promise.resolve(stored),
      save: (_account, value) => { stored = value; saves.push(value); return Promise.resolve() },
      remove: (account) => { removed.push(account); stored = undefined; return Promise.resolve() },
    },
  })
  return { tokens, removed, saves }
}

test('a pasted token is served as it is; a forced refresh after a 401 neither deletes, rewrites nor reaches the network', async () => {
  FORBIDDEN.calls.length = 0
  const { tokens, removed, saves } = managerOver(STATIC)
  assert.equal((await tokens.session('acct')).accessToken, TOKEN)
  // The request path asks for a forced refresh when the API answers 401. For a
  // pasted token that must not log the account out: discovery treats a 403 on
  // an inference-only token the same way, and would otherwise delete it.
  const forced = await tokens.session('acct', true)
  assert.equal(forced.accessToken, TOKEN)
  assert.deepEqual(removed, [])
  assert.deepEqual(saves, [], 'nothing changed, so the credential file is not rewritten')
  assert.deepEqual(FORBIDDEN.calls, [])
  assert.equal(await tokens.hasSession('acct'), true)
})

test('a year after the import the token is still served, and the API has the last word', async () => {
  FORBIDDEN.calls.length = 0
  const { tokens, removed, saves } = managerOver({ ...STATIC, expiresAt: Date.now() - 1000 })
  assert.equal((await tokens.session('acct')).accessToken, TOKEN)
  assert.deepEqual(removed, [])
  assert.deepEqual(saves, [])
  assert.deepEqual(FORBIDDEN.calls, [])
})

test('a refresh that does produce a new session is still saved', async () => {
  let stored: ClaudeSession = { accessToken: 'old', refreshToken: 'rt', expiresAt: 0, scopes: 'user:inference' }
  const saves: ClaudeSession[] = []
  const tokens = new AccountTokenManager<ClaudeSession>({
    provider: 'claude',
    displayName: 'Claude (Subscription)',
    makeOptions: () => ({ preemptMs: CLAUDE_PREEMPT_MS, refresh: session => Promise.resolve({ ...session, accessToken: 'new', expiresAt: Date.now() + 3_600_000 }), isPermanent: () => false }),
    io: {
      list: () => Promise.resolve([{ key: 'acct', session: stored }]),
      get: () => Promise.resolve(stored),
      save: (_account, value) => { stored = value; saves.push(value); return Promise.resolve() },
      remove: () => Promise.resolve(),
    },
  })
  assert.equal((await tokens.session('acct')).accessToken, 'new')
  assert.equal(saves.length, 1)
  assert.equal(stored.accessToken, 'new')
})

test('requests carry the token as an OAuth bearer, present as Claude Code, and never touch the token endpoint', async () => {
  FORBIDDEN.calls.length = 0
  const { tokens } = managerOver(STATIC)
  const calls: { url: string; headers: Headers; body: Record<string, unknown> }[] = []
  const events = [
    { type: 'message_start', message: { usage: { input_tokens: 1, output_tokens: 0 } } },
    { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 1 } },
    { type: 'message_stop' },
  ].map(event => `data: ${JSON.stringify(event)}\n\n`).join('')
  const adapter = new ClaudeAdapter({
    models: [],
    streamIdleTimeoutMs: 5_000,
    tokens,
    discovery: false,
    resolveCliVersion: () => Promise.resolve('2.1.999'),
    fetchFn: ((url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), headers: new Headers(init?.headers), body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown> })
      return Promise.resolve(new Response(events, { status: 200, headers: { 'content-type': 'text/event-stream' } }))
    }) as FetchFn,
  })
  const message: Message = { id: MessageId('u0'), role: 'user', content: [{ type: 'text', text: 'hi' }], source: { kind: 'user' } }
  for await (const _chunk of adapter.stream({ provider: 'claude', model: 'claude-sonnet-4-5', messages: [message] })) { /* drain */ }
  assert.equal(calls.length, 1)
  assert.deepEqual(FORBIDDEN.calls, [], 'the token endpoint was never asked for anything')
  assert.equal(calls[0].url, CLAUDE_API_URL)
  assert.equal(calls[0].headers.get('authorization'), `Bearer ${TOKEN}`)
  assert.match(calls[0].headers.get('anthropic-beta') ?? '', /oauth-2025-04-20/)
  const system = calls[0].body.system as { text?: string }[]
  assert.match(system[0].text ?? '', /^x-anthropic-billing-header:/, 'the OAuth lane: subscription billing attribution')
})

test('a 401 on a pasted token surfaces as the API\'s own error, after one retry with the same token', async () => {
  FORBIDDEN.calls.length = 0
  const { tokens, removed } = managerOver(STATIC)
  let calls = 0
  const adapter = new ClaudeAdapter({
    models: [],
    streamIdleTimeoutMs: 5_000,
    tokens,
    discovery: false,
    resolveCliVersion: () => Promise.resolve('2.1.999'),
    fetchFn: (() => {
      calls += 1
      return Promise.resolve(json({ type: 'error', error: { type: 'authentication_error', message: 'OAuth token has expired.' } }, 401))
    }) as FetchFn,
  })
  const message: Message = { id: MessageId('u0'), role: 'user', content: [{ type: 'text', text: 'hi' }], source: { kind: 'user' } }
  await assert.rejects(
    (async () => { for await (const _chunk of adapter.stream({ provider: 'claude', model: 'claude-sonnet-4-5', messages: [message] })) { /* drain */ } })(),
    (error: unknown) => {
      assert.ok(error instanceof LlmError)
      assert.equal(error.code, 'AUTH')
      assert.match(error.message, /OAuth token has expired/)
      return true
    },
  )
  assert.equal(calls, 2)
  assert.deepEqual(removed, [], 'the account stays; the person decides when to drop it')
  assert.deepEqual(FORBIDDEN.calls, [], 'and the empty refresh token is never sent anywhere')
})

// ---------------------------------------------------------------------------
// The store: key, shape, round trip
// ---------------------------------------------------------------------------

test('a pasted token is keyed by the token itself, never by the e-mail its profile reports', () => {
  const key = accountKeyOf('claude', STATIC)
  assert.match(key, /^token-[0-9a-f]{16}$/)
  assert.equal(accountKeyOf('claude', { ...STATIC, emailAddress: 'alice@example.com' }), key, 'the same token lands on the same entry')
  assert.notEqual(accountKeyOf('claude', { ...STATIC, accessToken: OTHER_TOKEN }), key)
  // A refreshable login of the same person keeps its own, e-mail keyed, entry.
  assert.equal(accountKeyOf('claude', { ...withoutStaticFlag(STATIC), refreshToken: 'rt', emailAddress: 'alice@example.com' }), 'alice@example.com')
})

test('the store keeps a session without a refresh token only when it says it is a pasted token', async () => {
  const path = storePath()
  const key = accountKeyOf('claude', STATIC)
  await saveAccountSession('claude', key, STATIC, path)
  assert.deepEqual((await getAccountSession('claude', key, path)), STATIC)
  assert.equal((await listAccounts('claude', path)).length, 1)
  assert.ok(JSON.parse(readFileSync(path, 'utf8')).claude.accounts[key].staticToken === true)

  // Everything else still needs its refresh token, so the old corruption guard holds.
  await assert.rejects(
    saveAccountSession('claude', 'broken', withoutStaticFlag(STATIC), path),
    /missing accessToken\/refreshToken\/expiresAt/,
  )
  await assert.rejects(
    saveAccountSession('claude', 'broken', { ...STATIC, staticToken: false }, path),
    /missing accessToken\/refreshToken\/expiresAt/,
  )
  await assert.rejects(
    saveAccountSession('claude', 'broken', { ...STATIC, accessToken: '' }, path),
    /missing accessToken\/refreshToken\/expiresAt/,
  )
  await assert.rejects(
    saveAccountSession('codex', 'broken', { accessToken: 'a', refreshToken: '', expiresAt: Date.now() + 1000, accountId: 'x', ...{ staticToken: true } }, path),
    /missing accessToken\/refreshToken\/expiresAt/,
    'only Claude has pasted tokens',
  )
})

test('an entry written by hand with the flag and no refresh token loads; the same entry without the flag is skipped', async () => {
  const path = storePath()
  const key = accountKeyOf('claude', STATIC)
  const entry = { accessToken: TOKEN, refreshToken: '', expiresAt: Date.now() + 1000, scopes: 'user:inference' }
  writeFileSync(path, JSON.stringify({ claude: { default: key, accounts: { [key]: { ...entry, staticToken: true } } } }))
  assert.deepEqual((await listAccounts('claude', path)).map(account => account.key), [key])
  writeFileSync(path, JSON.stringify({ claude: { default: key, accounts: { [key]: entry } } }))
  assert.deepEqual(await listAccounts('claude', path), [], 'without the flag it is the corruption the store has always dropped')
  // The single-account layout of old versions takes the same rule.
  writeFileSync(path, JSON.stringify({ claude: { ...entry, staticToken: true } }))
  assert.equal((await listAccounts('claude', path)).length, 1)
})

test('a pasted token survives a reload next to the refreshable login it never replaces', async () => {
  const path = storePath()
  const login: ClaudeSession = {
    accessToken: 'at', refreshToken: 'rt', expiresAt: Date.now() + 3_600_000, scopes: 'user:inference', emailAddress: 'alice@example.com',
  }
  await saveAccountSession('claude', accountKeyOf('claude', login), login, path)
  // The pasted token's profile names the same person: a second entry, not a replacement.
  const pasted: ClaudeSession = { ...STATIC, emailAddress: 'alice@example.com', scopes: 'user:profile user:inference' }
  await saveAccountSession('claude', accountKeyOf('claude', pasted), pasted, path)
  const accounts = await listAccounts('claude', path)
  assert.equal(accounts.length, 2)
  assert.equal(accounts[0].key, 'alice@example.com', 'the first login stays the default')
  assert.equal(accounts[0].session.refreshToken, 'rt')
  // Pasting the same token again updates in place.
  await saveAccountSession('claude', accountKeyOf('claude', pasted), { ...pasted, subscriptionType: 'max' }, path)
  assert.equal((await listAccounts('claude', path)).length, 2)
  assert.equal((await loadStore(path)).claude?.accounts[accountKeyOf('claude', pasted)]?.subscriptionType, 'max')
})
