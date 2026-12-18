/**
 * Importing a pasted Claude token through the controller and the RPC channel:
 * the `importToken` endpoint, the paste box of a browser login (`manual`),
 * and what each does to the accounts, the status page and an attempt that is
 * already under way.
 *
 * Anthropic is stood in for by overriding `claudeTokenSession` (the one hook
 * that talks to it), so nothing here touches the network. Every test runs in
 * its own temporary `$DSH_HOME`.
 */

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import './keep-alive.js'
import { createFakeConnection } from './fake-connection.js'
import * as plugin from '../src/index.js'
import { SubscriptionsAuthController } from '../src/index.js'
import { OAuthFlowManager } from '../src/auth/oauth-flow.js'
import { DeviceFlowManager } from '../src/auth/device-flow.js'
import type { OAuthAttempt } from '../src/auth/oauth-flow.js'
import { BadRequest } from '../src/auth/rpc.js'
import type { SubscriptionsRpcHandler as ConnectionRpcHandler } from '../src/auth/rpc.js'
import type { RpcResult } from '../src/compat.js'
import { accountKeyOf, authFilePath, listAccounts, saveAccountSession } from '../src/auth/store.js'
import type { ClaudeSession, ProviderId, StoredSession } from '../src/auth/store.js'
import { claudeTokenLabel } from '../src/auth/claude-token.js'
import { CLAUDE_STATIC_TOKEN_TTL_MS } from '../src/providers/claude.js'

const BODY = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-AbCdEfGhIjKlMnOpQrSt'
const TOKEN = `sk-ant-oat01-${BODY}`
const OTHER_TOKEN = `sk-ant-oat01-Zz${BODY.slice(2)}`

const TEMP_DIRS: string[] = []
after(() => {
  for (const dir of TEMP_DIRS) rmSync(dir, { recursive: true, force: true })
})

/** Run inside a private harness home, scoped to the call rather than the process. */
async function inIsolatedHome<T>(run: () => Promise<T>): Promise<T> {
  const home = mkdtempSync(join(tmpdir(), 'claude-token-login-'))
  TEMP_DIRS.push(home)
  const saved = process.env.DSH_HOME
  process.env.DSH_HOME = home
  try {
    assert.ok(authFilePath().startsWith(home), 'the session store resolves inside the temp home')
    return await run()
  } finally {
    if (saved === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = saved
  }
}

/** What Anthropic's answer becomes: the session of a setup-token token, by default. */
function pastedSession(token: string, extra: Partial<ClaudeSession> = {}): ClaudeSession {
  return {
    accessToken: token,
    refreshToken: '',
    expiresAt: Date.now() + CLAUDE_STATIC_TOKEN_TTL_MS,
    scopes: 'user:inference',
    staticToken: true,
    ...extra,
  }
}

type Verdict = ClaudeSession | Error | (() => Promise<ClaudeSession>)

/** A controller whose "ask Anthropic about this token" step is scripted. */
class Scripted extends SubscriptionsAuthController {
  /** Every token the controller asked about, in order. */
  readonly asked: string[] = []
  /** The code each browser attempt was finished with, when its exchange ran. */
  readonly exchanged: string[] = []
  verdict: (token: string) => Verdict = token => pastedSession(token)
  /** Account changes announced to the rest of the plugin. */
  readonly changes: [string, string | undefined][] = []

  protected override async claudeTokenSession(token: string): Promise<ClaudeSession> {
    this.asked.push(token)
    const verdict = this.verdict(token)
    if (verdict instanceof Error) throw verdict
    return typeof verdict === 'function' ? verdict() : verdict
  }

  protected override exchange(_provider: ProviderId, code: string): Promise<StoredSession> {
    this.exchanged.push(code)
    return Promise.resolve({
      accessToken: 'exchanged-at', refreshToken: 'exchanged-rt', expiresAt: Date.now() + 3_600_000,
      scopes: 'user:inference', emailAddress: 'browser@example.com',
    } satisfies ClaudeSession)
  }
}

function makeController(flows = new OAuthFlowManager()): Scripted {
  const holder: { controller?: Scripted } = {}
  const controller = new Scripted(
    flows, new DeviceFlowManager(),
    (provider, account) => { holder.controller?.changes.push([provider, account]) },
    () => undefined, {}, () => undefined,
  )
  holder.controller = controller
  return controller
}

// ---------------------------------------------------------------------------
// importToken
// ---------------------------------------------------------------------------

test('importToken stores a pasted token as an account the page can recognise, and announces it', () => inIsolatedHome(async () => {
  const controller = makeController()
  const { account } = await controller.importToken('claude', `export CLAUDE_CODE_OAUTH_TOKEN=${TOKEN}\n`)
  assert.deepEqual(controller.asked, [TOKEN], 'the token itself is what Anthropic is asked about, not the shell line')
  assert.equal(account, accountKeyOf('claude', pastedSession(TOKEN)))
  assert.deepEqual(controller.changes, [['claude', account]])

  const [stored] = await listAccounts('claude')
  assert.equal(stored.key, account)
  assert.equal(stored.session.staticToken, true)
  assert.equal(stored.session.refreshToken, '')

  const status = await controller.status('claude')
  assert.equal(status.busy, false)
  assert.equal(status.detail, undefined)
  assert.deepEqual(status.accounts, [{
    key: account,
    isDefault: true,
    staticToken: true,
    account: claudeTokenLabel(TOKEN),
  }], 'a masked handle instead of an e-mail, and no expiry that nobody knows')
  assert.equal(JSON.stringify(status).includes(BODY.slice(0, 30)), false, 'the status never carries the secret')
}))

test('a token whose profile could be read shows the e-mail and the plan, but keeps its own key', () => inIsolatedHome(async () => {
  const controller = makeController()
  controller.verdict = token => pastedSession(token, {
    emailAddress: 'alice@example.com', subscriptionType: 'max', scopes: 'user:profile user:inference',
  })
  const { account } = await controller.importToken('claude', TOKEN)
  assert.match(account, /^token-[0-9a-f]{16}$/)
  const [shown] = (await controller.status('claude')).accounts
  assert.equal(shown.account, 'alice@example.com')
  assert.equal(shown.plan, 'max')
  assert.equal(shown.staticToken, true)
  assert.equal(shown.expiresAt, undefined)
}))

test('a token whose scopes are unknown is still a pasted token on the page', () => inIsolatedHome(async () => {
  const controller = makeController()
  controller.verdict = token => pastedSession(token, { scopes: '' })
  await controller.importToken('claude', TOKEN)
  const [shown] = (await controller.status('claude')).accounts
  assert.equal(shown.staticToken, true)
  assert.equal(shown.expiresAt, undefined)
  assert.equal(shown.account, claudeTokenLabel(TOKEN))
}))

test('the same token again updates in place; another token is another account', () => inIsolatedHome(async () => {
  const controller = makeController()
  const first = await controller.importToken('claude', TOKEN)
  const again = await controller.importToken('claude', `  "${TOKEN}"  `)
  assert.equal(again.account, first.account)
  assert.equal((await listAccounts('claude')).length, 1)
  const other = await controller.importToken('claude', OTHER_TOKEN)
  assert.notEqual(other.account, first.account)
  const accounts = await listAccounts('claude')
  assert.equal(accounts.length, 2)
  assert.equal(accounts[0].key, first.account, 'the first account stays the default')
}))

test('a pasted token never replaces the refreshable login of the person it belongs to', () => inIsolatedHome(async () => {
  const login: ClaudeSession = {
    accessToken: 'login-at', refreshToken: 'login-rt', expiresAt: Date.now() + 3_600_000,
    scopes: 'user:profile user:inference', emailAddress: 'alice@example.com', subscriptionType: 'max',
  }
  await saveAccountSession('claude', accountKeyOf('claude', login), login)
  const controller = makeController()
  controller.verdict = token => pastedSession(token, { emailAddress: 'alice@example.com', scopes: 'user:profile user:inference' })
  await controller.importToken('claude', TOKEN)
  const accounts = await listAccounts('claude')
  assert.equal(accounts.length, 2)
  assert.equal(accounts[0].key, 'alice@example.com')
  assert.equal(accounts[0].session.refreshToken, 'login-rt', 'the login keeps its refresh token')
}))

test('a token Anthropic refuses stores nothing and costs the person no browser login in progress', () => inIsolatedHome(async () => {
  const flows = new OAuthFlowManager()
  const controller = makeController(flows)
  controller.verdict = () => new Error('Anthropic rejected this token (HTTP 401: Invalid bearer token). …')
  await controller.login('claude')
  assert.equal(flows.isBusy('claude'), true, 'a browser attempt is waiting for its code')
  try {
    await assert.rejects(controller.importToken('claude', TOKEN), /Anthropic rejected this token/)
    assert.equal(flows.isBusy('claude'), true, 'the attempt survives a refused paste')
    assert.equal((await listAccounts('claude')).length, 0)
    assert.deepEqual(controller.changes, [])
  } finally {
    await controller.cancel('claude')
  }
}))

test('a paste that is not a usable token is turned away before Anthropic is asked anything', () => inIsolatedHome(async () => {
  const controller = makeController()
  const refused: [string, RegExp][] = [
    ['sk-ant-api03-AbCdEfGhIjKlMnOpQrStUv', /API key.*not a Claude subscription/s],
    ['sk-ant-ort01-AbCdEfGhIjKlMnOpQrStUv', /refresh token/],
    [`${TOKEN} ${OTHER_TOKEN}`, /paste one at a time/],
    ['not a token at all', /no Claude token found/],
    ['', /no Claude token found/],
  ]
  for (const [input, message] of refused) {
    await assert.rejects(controller.importToken('claude', input), (error: unknown) => {
      assert.ok(error instanceof BadRequest, input)
      assert.match(error.message, message)
      return true
    })
  }
  // Codex imports OpenAI API keys now (codex-api-key.spec); a provider with no import at all refuses.
  await assert.rejects(controller.importToken('grok', TOKEN), /only supported for claude and codex/)
  await assert.rejects(controller.importToken('codex', TOKEN), /no OpenAI API key found/)
  assert.deepEqual(controller.asked, [], 'no request left for any of them')
  assert.equal((await listAccounts('claude')).length, 0)
}))

test('imports that overlap each run one after the other, and none is dropped as stale', () => inIsolatedHome(async () => {
  const controller = makeController()
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  controller.verdict = token => async () => { await gate; return pastedSession(token) }
  // The same token twice (a double click), and a different one behind them.
  const first = controller.importToken('claude', TOKEN)
  const second = controller.importToken('claude', TOKEN)
  const third = controller.importToken('claude', OTHER_TOKEN)
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(controller.asked, [TOKEN], 'the second waits for the first instead of racing it')
  release()
  const results = await Promise.all([first, second, third])
  assert.equal(results[0].account, results[1].account)
  assert.notEqual(results[0].account, results[2].account)
  assert.deepEqual(controller.asked, [TOKEN, TOKEN, OTHER_TOKEN])
  assert.equal((await listAccounts('claude')).length, 2)
}))

test('a refused import does not stop the ones queued behind it', () => inIsolatedHome(async () => {
  const controller = makeController()
  controller.verdict = token => token === TOKEN ? new Error('Anthropic rejected this token') : pastedSession(token)
  const refused = controller.importToken('claude', TOKEN)
  const accepted = controller.importToken('claude', OTHER_TOKEN)
  await assert.rejects(refused, /rejected/)
  await accepted
  assert.deepEqual((await listAccounts('claude')).map(entry => entry.session.accessToken), [OTHER_TOKEN])
}))

test('a token that cannot be written leaves the browser attempt under way, and says so', () => inIsolatedHome(async () => {
  const flows = new OAuthFlowManager()
  const controller = makeController(flows)
  await controller.login('claude')
  // A directory where the store file belongs: reading it fails, so the write does.
  mkdirSync(authFilePath(), { recursive: true })
  try {
    await assert.rejects(controller.importToken('claude', TOKEN), /EISDIR|illegal operation on a directory/)
    assert.equal(flows.isBusy('claude'), true, 'the person did not lose the login they had under way for a disk error')
    assert.deepEqual(controller.changes, [])
  } finally {
    await controller.cancel('claude')
  }
}))

test('a login action landing while the token is being checked supersedes the import', () => inIsolatedHome(async () => {
  const controller = makeController()
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  controller.verdict = token => async () => { await gate; return pastedSession(token) }
  const importing = controller.importToken('claude', TOKEN)
  await new Promise(resolve => setImmediate(resolve))
  await controller.cancel('claude')
  release()
  await assert.rejects(importing, /another login action/)
  assert.equal((await listAccounts('claude')).length, 0, 'the stale result is dropped, not stored')
  assert.deepEqual(controller.changes, [])
}))

test('a token that checks out clears the error the last failed login left on the card', () => inIsolatedHome(async () => {
  // A failed browser exchange leaves its message on the card until a login succeeds.
  const flows = new OAuthFlowManager()
  class Failing extends Scripted {
    protected override exchange(): Promise<StoredSession> { return Promise.reject(new Error('exchange exploded')) }
  }
  const controller = new Failing(flows, new DeviceFlowManager(), () => {}, () => undefined, {}, () => undefined)
  await controller.login('claude')
  const attempt = flows.pending('claude') as OAuthAttempt
  attempt.manual(`${attempt.redirectUri}?code=abc&state=${attempt.state}`)
  await controller.settled('claude')
  assert.match((await controller.status('claude')).detail ?? '', /exchange exploded/)
  await controller.importToken('claude', TOKEN)
  assert.equal((await controller.status('claude')).detail, undefined)
}))

// ---------------------------------------------------------------------------
// The paste box of a browser login
// ---------------------------------------------------------------------------

test('pasting a token into the browser login\'s paste box imports it, with no attempt pending at all', () => inIsolatedHome(async () => {
  const controller = makeController()
  await controller.manual('claude', TOKEN)
  assert.equal((await listAccounts('claude')).length, 1)
  assert.deepEqual(controller.exchanged, [], 'it was never treated as an authorization code')
}))

test('the paste box reads a token out of the line it was copied from', () => inIsolatedHome(async () => {
  const controller = makeController()
  await controller.manual('claude', `export CLAUDE_CODE_OAUTH_TOKEN="${TOKEN}"\n`)
  assert.deepEqual(controller.asked, [TOKEN])
  assert.equal((await listAccounts('claude')).length, 1)
}))

test('pasting a token while a browser attempt waits for its code ends that attempt and imports the token', () => inIsolatedHome(async () => {
  const flows = new OAuthFlowManager()
  const controller = makeController(flows)
  await controller.login('claude')
  assert.equal((await controller.status('claude')).busy, true)

  await controller.manual('claude', TOKEN)
  await controller.settled('claude')

  assert.equal(flows.isBusy('claude'), false, 'the listener of the abandoned attempt is closed')
  const status = await controller.status('claude')
  assert.equal(status.busy, false, 'the card leaves its busy state')
  assert.equal(status.detail, undefined, 'and does not report the cancelled attempt as a failure')
  assert.equal(status.accounts.length, 1)
  assert.equal(status.accounts[0].staticToken, true)
  assert.deepEqual(controller.exchanged, [])
}))

test('anything else pasted into that box still finishes the attempt as an authorization code', () => inIsolatedHome(async () => {
  const flows = new OAuthFlowManager()
  const controller = makeController(flows)
  await controller.login('claude')
  const attempt = flows.pending('claude') as OAuthAttempt

  await controller.manual('claude', `${attempt.redirectUri}?code=the-code&state=${attempt.state}`)
  await controller.settled('claude')

  assert.deepEqual(controller.exchanged, ['the-code'])
  assert.deepEqual(controller.asked, [], 'no token check for a code')
  assert.equal((await listAccounts('claude'))[0]?.session.emailAddress, 'browser@example.com')
}))

test('the paste box of another provider is not a token door', () => inIsolatedHome(async () => {
  const controller = makeController()
  await assert.rejects(controller.manual('codex', TOKEN), /no codex login attempt is in progress/)
  assert.deepEqual(controller.asked, [])
}))

// ---------------------------------------------------------------------------
// The same endpoints through the plugin's RPC channel
// ---------------------------------------------------------------------------

async function mountPlugin(): Promise<ConnectionRpcHandler> {
  const ctx = new Context()
  ctx.provide('llm', { registerAdapter: () => Object.assign(() => {}, { replace: () => {} }) })
  const fake = createFakeConnection()
  ctx.provide('connection', fake.connection)
  ctx.plugin(plugin, { providers: ['codex'] })
  await new Promise(resolve => setTimeout(resolve, 50))
  assert.ok(fake.registered(), 'the subscriptions-auth routes were registered')
  return fake.handler
}

function failureOf(result: RpcResult<unknown>): { code: string; message: string } {
  if (result.ok) assert.fail(`expected a failure, got ${JSON.stringify(result.value)}`)
  return result.error
}

test('auth RPC: importToken validates its payload and names what it cannot use', () => inIsolatedHome(async () => {
  const handler = await mountPlugin()
  const signal = new AbortController().signal

  const unknownProvider = failureOf(await handler('importToken', { provider: 'gemini', token: TOKEN }, signal))
  assert.equal(unknownProvider.code, 'bad-request')
  const missing = failureOf(await handler('importToken', { provider: 'claude' }, signal))
  assert.equal(missing.code, 'bad-request')
  assert.match(missing.message, /payload\.token/)
  const empty = failureOf(await handler('importToken', { provider: 'claude', token: '' }, signal))
  assert.match(empty.message, /payload\.token/)

  const apiKey = failureOf(await handler('importToken', { provider: 'claude', token: 'sk-ant-api03-AbCdEfGhIjKlMnOpQrStUv' }, signal))
  assert.equal(apiKey.code, 'bad-request')
  assert.match(apiKey.message, /API key/)
  const notClaude = failureOf(await handler('importToken', { provider: 'grok', token: TOKEN }, signal))
  assert.match(notClaude.message, /only supported for claude and codex/)
  const claudeTokenForCodex = failureOf(await handler('importToken', { provider: 'codex', token: TOKEN }, signal))
  assert.equal(claudeTokenForCodex.code, 'bad-request')
  assert.match(claudeTokenForCodex.message, /no OpenAI API key found/)
  const noToken = failureOf(await handler('importToken', { provider: 'claude', token: 'hello' }, signal))
  assert.match(noToken.message, /no Claude token found/)

  // The paste box reaches the same door, so a refresh token is named there too
  // instead of failing the OAuth exchange with an opaque error.
  const viaManual = failureOf(await handler('manual', { provider: 'claude', input: 'sk-ant-ort01-AbCdEfGhIjKlMnOpQrStUv' }, signal))
  assert.equal(viaManual.code, 'bad-request')
  assert.match(viaManual.message, /refresh token/)
  assert.equal((await listAccounts('claude')).length, 0)
}))
