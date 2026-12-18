/**
 * Codex accounts imported from an OpenAI API key (`sk-proj-…`, `sk-svcacct-…`):
 * recognising the paste, storing it as a Codex account, and serving it from
 * the public API (`api.openai.com/v1`) instead of the ChatGPT backend.
 *
 * OpenAI is stood in for by injected fetch functions, a mocked global fetch,
 * and an override of the controller's one key-vetting hook, so nothing here
 * touches the network. Controller tests run in their own temporary `$DSH_HOME`.
 */

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { GenerateOptions } from '@deepseek-ai/dsh-llm'
import { LlmError, MessageId } from '@deepseek-ai/dsh-llm'
import './keep-alive.js'
import { SubscriptionsAuthController } from '../src/index.js'
import { OAuthFlowManager } from '../src/auth/oauth-flow.js'
import { DeviceFlowManager } from '../src/auth/device-flow.js'
import { BadRequest } from '../src/auth/rpc.js'
import { accountKeyOf, authFilePath, listAccounts, saveAccountSession } from '../src/auth/store.js'
import type { CodexSession } from '../src/auth/store.js'
import {
  codexSessionFromApiKey,
  isCodexApiKeySession,
  openAiKeyLabel,
  parseOpenAiKeyInput,
} from '../src/auth/openai-key.js'
import {
  checkOpenAiApiKey,
  fetchOpenAiApiModels,
  isOpenAiAgentModel,
  isReasoningSummaryRefusal,
  OPENAI_IMAGE_GENERATE_URL,
  OPENAI_MODELS_URL,
  OPENAI_RESPONSES_URL,
} from '../src/providers/openai-api.js'
import { CODEX_MODELS_URL, CodexAdapter } from '../src/providers/codex.js'
import { CodexWebSearchProvider } from '../src/providers/codex-search.js'
import { ImageAccountPool } from '../src/providers/image-pool.js'
import { AccountTokenManager } from '../src/providers/accounts.js'
import type { FetchFn } from '../src/providers/common.js'
import { codexRateLimitReset } from '../src/providers/codex.js'

/** Synthetic key body: no OpenAI key marker, so secret scanners do not take the test keys for real ones. */
const BODY = 'synthetic_test_key_not_a_secret_0123456789-abcdefghijklmnopqrstuvwxyz_ABCDEFGH'
const PROJECT_KEY = `sk-proj-${BODY}`
const SERVICE_KEY = `sk-svcacct-${BODY}`
const OTHER_KEY = `sk-proj-Zz${BODY.slice(2)}`

const TEMP_DIRS: string[] = []
after(() => {
  for (const dir of TEMP_DIRS) rmSync(dir, { recursive: true, force: true })
})

/** Run inside a private harness home, scoped to the call rather than the process. */
async function inIsolatedHome<T>(run: () => Promise<T>): Promise<T> {
  const home = mkdtempSync(join(tmpdir(), 'codex-api-key-'))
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

// ---------------------------------------------------------------------------
// Recognising the paste
// ---------------------------------------------------------------------------

test('project and service-account keys are recognised inside whatever was pasted', () => {
  for (const [input, key] of [
    [PROJECT_KEY, PROJECT_KEY],
    [`  ${SERVICE_KEY}\n`, SERVICE_KEY],
    [`export OPENAI_API_KEY="${PROJECT_KEY}"`, PROJECT_KEY],
    [`OPENAI_API_KEY=${SERVICE_KEY}`, SERVICE_KEY],
    [`Bearer ${PROJECT_KEY}.`, PROJECT_KEY],
    [`sk-proj-\u200b${BODY}`, PROJECT_KEY],
    [`${PROJECT_KEY} ${PROJECT_KEY}`, PROJECT_KEY],
  ] as const) {
    assert.deepEqual(parseOpenAiKeyInput(input), { kind: 'api-key', key }, input)
  }
})

test('pastes that hold no OpenAI key are left alone; unusable keys are named', () => {
  for (const input of ['', 'https://localhost:1455/auth/callback?code=abc&state=x', 'ac_abcdef', `sk-ant-oat01-${BODY}`, 'sk-abcdef']) {
    assert.equal(parseOpenAiKeyInput(input), undefined, input)
  }
  const admin = parseOpenAiKeyInput(`sk-admin-${BODY}`)
  assert.equal(admin?.kind, 'unsupported')
  assert.match((admin as { message: string }).message, /admin key/)
  const two = parseOpenAiKeyInput(`${PROJECT_KEY}\n${OTHER_KEY}`)
  assert.deepEqual(two, { kind: 'unsupported', message: 'Found 2 different API keys; paste one at a time.' })
  const truncated = parseOpenAiKeyInput('sk-proj-abc')
  assert.equal(truncated?.kind, 'unsupported')
  assert.match((truncated as { message: string }).message, /complete/)
  assert.deepEqual(parseOpenAiKeyInput(`sk-admin-${BODY} ${PROJECT_KEY}`), { kind: 'api-key', key: PROJECT_KEY },
    'an admin key next to a usable key does not hide the usable one')
})

test('an API-key session is keyed by a digest and labelled by a masked handle', () => {
  const session = codexSessionFromApiKey(PROJECT_KEY)
  assert.equal(session.apiKey, true)
  assert.equal(session.accessToken, PROJECT_KEY)
  assert.equal(session.refreshToken, PROJECT_KEY, 'the key mirrors into the refresh slot so the shared session shape holds')
  assert.ok(session.expiresAt > Date.now() + 50 * 365 * 24 * 60 * 60_000)
  assert.match(session.accountId, /^api-key-[0-9a-f]{16}$/)
  assert.equal(session.accountId.includes(BODY.slice(0, 8)), false, 'the digest does not expose the key')
  assert.equal(accountKeyOf('codex', session), session.accountId)
  assert.equal(accountKeyOf('codex', codexSessionFromApiKey(PROJECT_KEY)), session.accountId, 'the same key lands on the same entry')
  assert.notEqual(accountKeyOf('codex', codexSessionFromApiKey(OTHER_KEY)), session.accountId)
  assert.equal(openAiKeyLabel(PROJECT_KEY), `sk-proj-…${BODY.slice(-4)}`)
  assert.equal(openAiKeyLabel(SERVICE_KEY), `sk-svcacct-…${BODY.slice(-4)}`)
  assert.equal(isCodexApiKeySession(session), true)
  assert.equal(isCodexApiKeySession({}), false)
})

// ---------------------------------------------------------------------------
// The public API: model list, key check, summary refusal
// ---------------------------------------------------------------------------

test('only reasoning models a coding agent can drive are listed', () => {
  for (const id of ['gpt-5', 'gpt-5.1-codex', 'gpt-5.5', 'gpt-5-pro', 'gpt-5-nano', 'gpt-6', 'o3', 'o4-mini', 'o3-pro', 'codex-mini-latest']) {
    assert.equal(isOpenAiAgentModel(id), true, id)
  }
  for (const id of [
    'gpt-4o', 'gpt-4.1', 'o1', 'o1-mini', 'gpt-5-2025-08-07', 'gpt-5-chat-latest', 'gpt-5-search-api',
    'gpt-realtime', 'gpt-audio', 'gpt-image-1', 'gpt-4o-mini-tts', 'o3-deep-research', 'text-embedding-3-large',
    'omni-moderation-latest', 'whisper-1', 'dall-e-3', 'computer-use-preview',
  ]) {
    assert.equal(isOpenAiAgentModel(id), false, id)
  }
})

test('fetchOpenAiApiModels sends the key, filters, and orders newest first', async () => {
  let seen: { url: string; authorization: string | null; accountHeader: string | null } | undefined
  const fetchFn: FetchFn = async (url, init) => {
    const headers = new Headers(init?.headers)
    seen = { url: String(url), authorization: headers.get('authorization'), accountHeader: headers.get('chatgpt-account-id') }
    return new Response(JSON.stringify({ object: 'list', data: [
      { id: 'gpt-4o', created: 5 },
      { id: 'o3', created: 2 },
      { id: 'gpt-5.5', created: 9 },
      { id: 'gpt-5.5-2026-01-01', created: 9 },
      { id: 'gpt-5.1-codex', created: 4 },
    ] }))
  }
  const models = await fetchOpenAiApiModels(PROJECT_KEY, fetchFn)
  assert.deepEqual(seen, { url: OPENAI_MODELS_URL, authorization: `Bearer ${PROJECT_KEY}`, accountHeader: null })
  assert.deepEqual(models, [
    { id: 'gpt-5.5', name: 'gpt-5.5' },
    { id: 'gpt-5.1-codex', name: 'gpt-5.1-codex' },
    { id: 'o3', name: 'o3' },
  ])
  await assert.rejects(fetchOpenAiApiModels(PROJECT_KEY, async () => new Response(JSON.stringify({ data: [{ id: 'gpt-4o' }] }))),
    /no Responses reasoning models/)
})

test('checkOpenAiApiKey refuses only what OpenAI refuses outright', async () => {
  const answer = (status: number, body: unknown = {}): FetchFn => async () => new Response(JSON.stringify(body), { status })
  await assert.rejects(
    checkOpenAiApiKey(PROJECT_KEY, answer(401, { error: { message: 'Incorrect API key provided: sk-proj-***abcd.', code: 'invalid_api_key' } })),
    /OpenAI rejected this API key \(HTTP 401\): Incorrect API key provided/,
  )
  await checkOpenAiApiKey(PROJECT_KEY, answer(200, { data: [{ id: 'gpt-5.5' }] }))
  await checkOpenAiApiKey(PROJECT_KEY, answer(403, { error: { message: 'Missing scopes: api.model.read' } }))
  await checkOpenAiApiKey(PROJECT_KEY, answer(429))
  await checkOpenAiApiKey(PROJECT_KEY, answer(503))
  await checkOpenAiApiKey(PROJECT_KEY, async () => { throw new TypeError('fetch failed') })
})

test('the unverified-organization refusal of reasoning summaries is recognised', () => {
  assert.equal(isReasoningSummaryRefusal(JSON.stringify({ error: {
    message: 'Your organization must be verified to generate reasoning summaries. Please go to: https://platform.openai.com/settings/organization/general and click on Verify Organization.',
    type: 'invalid_request_error', param: 'reasoning.summary', code: 'unsupported_value',
  } })), true)
  assert.equal(isReasoningSummaryRefusal('Your organization must be verified to stream this model.'), false)
  assert.equal(isReasoningSummaryRefusal('Unsupported parameter: reasoning.effort'), false)
})

// ---------------------------------------------------------------------------
// The adapter
// ---------------------------------------------------------------------------

/** In-memory accounts, insertion order = default first; refresh hands the session back. */
function memoryAccounts(accounts: Record<string, CodexSession>): AccountTokenManager<CodexSession> {
  const stored = new Map(Object.entries(accounts))
  return new AccountTokenManager<CodexSession>({
    provider: 'codex',
    displayName: 'Test',
    makeOptions: () => ({ preemptMs: 0, refresh: session => Promise.resolve(session), isPermanent: () => false }),
    io: {
      list: async () => [...stored.entries()].map(([key, session]) => ({ key, session })),
      get: async account => account === undefined ? stored.values().next().value : stored.get(account),
      save: async (account, session) => { stored.set(account, session) },
      remove: async (account) => { stored.delete(account) },
    },
  })
}

const chatgptSession: CodexSession = {
  accessToken: 'chatgpt-at', refreshToken: 'chatgpt-rt', expiresAt: Date.now() + 3_600_000, accountId: 'ws-1',
}
const apiSession = codexSessionFromApiKey(PROJECT_KEY)

const STATIC_CODEX = [{ id: 'gpt-5.1-codex', name: 'GPT-5.1 Codex' }, { id: 'gpt-5.1', name: 'GPT-5.1' }]

function request(extra: Partial<GenerateOptions> = {}): GenerateOptions {
  return {
    provider: 'codex',
    model: 'gpt-5.5',
    system: 'judge',
    maxTokens: 32,
    reasoningEffort: 'high' as NonNullable<GenerateOptions['reasoningEffort']>,
    sessionId: 'session-1' as NonNullable<GenerateOptions['sessionId']>,
    messages: [{ id: MessageId('user'), role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'hello' }] }],
    ...extra,
  }
}

const COMPLETED = 'data: {"type":"response.completed","response":{"usage":{"input_tokens":1,"output_tokens":1}}}\n\ndata: [DONE]\n\n'

async function drain(adapter: CodexAdapter, options: GenerateOptions): Promise<void> {
  for await (const chunk of adapter.stream(options)) void chunk
}

test('an API-key account streams from the public Responses API without workspace or fast tier', async (t) => {
  const adapter = new CodexAdapter({
    models: STATIC_CODEX, streamIdleTimeoutMs: 1000, discovery: false,
    tokens: memoryAccounts({ key: apiSession }),
    // The composer asks for fast mode: an API key must not turn it into billed priority processing.
    speedFor: () => true,
  })
  const sent: { url: string; headers: Headers; body: Record<string, unknown> }[] = []
  t.mock.method(globalThis, 'fetch', async (url: RequestInfo | URL, init?: RequestInit) => {
    sent.push({ url: String(url), headers: new Headers(init?.headers), body: JSON.parse(String(init?.body)) as Record<string, unknown> })
    return new Response(COMPLETED)
  })
  await drain(adapter, request())
  assert.equal(sent.length, 1)
  const [{ url, headers, body }] = sent
  assert.equal(url, OPENAI_RESPONSES_URL)
  assert.equal(headers.get('authorization'), `Bearer ${PROJECT_KEY}`)
  assert.equal(headers.get('chatgpt-account-id'), null)
  assert.equal(body.service_tier, undefined)
  assert.deepEqual(body.reasoning, { effort: 'high', summary: 'auto' })
  assert.equal(body.store, false)
  assert.equal(body.stream, true)
  assert.equal(body.prompt_cache_key, 'session-1')
})

test('a ChatGPT account on the same adapter still streams from the ChatGPT backend with its fast tier', async (t) => {
  const adapter = new CodexAdapter({
    models: STATIC_CODEX, streamIdleTimeoutMs: 1000, discovery: false,
    tokens: memoryAccounts({ chatgpt: chatgptSession, key: apiSession }),
    speedFor: () => true,
  })
  const sent: { url: string; headers: Headers; body: Record<string, unknown> }[] = []
  t.mock.method(globalThis, 'fetch', async (url: RequestInfo | URL, init?: RequestInit) => {
    sent.push({ url: String(url), headers: new Headers(init?.headers), body: JSON.parse(String(init?.body)) as Record<string, unknown> })
    return new Response(COMPLETED)
  })
  for await (const chunk of adapter.streamAccount(request(), 'chatgpt')) void chunk
  for await (const chunk of adapter.streamAccount(request(), 'key')) void chunk
  assert.equal(sent[0].url, 'https://chatgpt.com/backend-api/codex/responses')
  assert.equal(sent[0].headers.get('chatgpt-account-id'), 'ws-1')
  assert.equal(sent[0].body.service_tier, 'priority')
  assert.equal(sent[1].url, OPENAI_RESPONSES_URL)
  assert.equal(sent[1].body.service_tier, undefined)
})

test('a refused API key is not resent: there is nothing to refresh', async (t) => {
  const adapter = new CodexAdapter({
    models: STATIC_CODEX, streamIdleTimeoutMs: 1000, discovery: false, tokens: memoryAccounts({ key: apiSession }),
  })
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => {
    calls += 1
    return new Response(JSON.stringify({ error: { message: 'Incorrect API key provided', code: 'invalid_api_key' } }), { status: 401 })
  })
  await assert.rejects(drain(adapter, request()), (error: unknown) => error instanceof LlmError && error.code === 'AUTH')
  assert.equal(calls, 1)
})

test('an unverified organization is retried without the reasoning summary, and remembered', async (t) => {
  const adapter = new CodexAdapter({
    models: STATIC_CODEX, streamIdleTimeoutMs: 1000, discovery: false, tokens: memoryAccounts({ key: apiSession }),
  })
  const bodies: Record<string, unknown>[] = []
  t.mock.method(globalThis, 'fetch', async (_url: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { reasoning?: { summary?: string } }
    bodies.push(body)
    if (body.reasoning?.summary !== undefined) {
      return new Response(JSON.stringify({ error: {
        message: 'Your organization must be verified to generate reasoning summaries.',
        type: 'invalid_request_error', param: 'reasoning.summary', code: 'unsupported_value',
      } }), { status: 400 })
    }
    return new Response(COMPLETED)
  })
  await drain(adapter, request())
  assert.deepEqual(bodies.map(body => body.reasoning), [{ effort: 'high', summary: 'auto' }, { effort: 'high' }])
  await drain(adapter, request())
  assert.deepEqual(bodies.slice(2).map(body => body.reasoning), [{ effort: 'high' }], 'the next request leaves the summary out from the start')
})

test('other 400s of an API key are not retried', async (t) => {
  const adapter = new CodexAdapter({
    models: STATIC_CODEX, streamIdleTimeoutMs: 1000, discovery: false, tokens: memoryAccounts({ key: apiSession }),
  })
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => {
    calls += 1
    return new Response(JSON.stringify({ error: { message: 'Unsupported value: reasoning.effort', param: 'reasoning.effort' } }), { status: 400 })
  })
  await assert.rejects(drain(adapter, request()), /HTTP 400/)
  assert.equal(calls, 1)
})

/** A fetch answering the ChatGPT catalog and the public model list by URL. */
function catalogFetch(publicAnswer: () => Response): { fetchFn: FetchFn; urls: string[] } {
  const urls: string[] = []
  const fetchFn: FetchFn = async (url) => {
    urls.push(String(url))
    if (String(url).startsWith(CODEX_MODELS_URL)) {
      return new Response(JSON.stringify({ models: [{
        slug: 'gpt-5.5', display_name: 'GPT-5.5', context_window: 272_000, priority: 1,
        supported_reasoning_levels: [{ effort: 'low' }, { effort: 'high' }], default_reasoning_level: 'high',
        service_tiers: [{ id: 'priority' }],
      }, {
        slug: 'gpt-5.5-mini', display_name: 'GPT-5.5 Mini', priority: 2,
      }] }))
    }
    return publicAnswer()
  }
  return { fetchFn, urls }
}

test('an API-key catalog comes from /v1/models and borrows the ChatGPT metadata, but not the fast tier', async () => {
  const { fetchFn, urls } = catalogFetch(() => new Response(JSON.stringify({ data: [
    { id: 'o3', created: 1 },
    { id: 'gpt-6', created: 20 },
    { id: 'gpt-5.5', created: 10 },
    { id: 'gpt-4o', created: 30 },
  ] })))
  const adapter = new CodexAdapter({
    models: STATIC_CODEX, streamIdleTimeoutMs: 1000, discovery: true, fetchFn, clientVersion: '0.153.4',
    tokens: memoryAccounts({ chatgpt: chatgptSession, key: apiSession }),
  })
  assert.deepEqual((await adapter.listOwnModels('codex', 'chatgpt')).map(model => model.id), ['gpt-5.5', 'gpt-5.5-mini'])
  const own = await adapter.listOwnModels('codex', 'key')
  assert.deepEqual(own.map(model => [model.id, model.name]), [['gpt-5.5', 'GPT-5.5'], ['gpt-6', 'gpt-6'], ['o3', 'o3']],
    'the ChatGPT-known model leads with its display name; unknown ones follow newest first')
  assert.ok(urls.includes(OPENAI_MODELS_URL))
  const resolved = await adapter.resolveOwnModel('codex', 'gpt-5.5', 'key')
  assert.deepEqual(resolved.reasoning?.efforts.map(effort => effort.id), ['low', 'high'])
  assert.equal(await adapter.supportsFastTier('gpt-5.5', 'chatgpt'), true)
  assert.equal(await adapter.supportsFastTier('gpt-5.5', 'key'), false)
  assert.equal(await adapter.supportsFastTier('gpt-5.5'), true, 'an unscoped lookup asks the ChatGPT catalog first')
  const unknown = await adapter.resolveOwnModel('codex', 'gpt-6', 'key')
  assert.ok((unknown.reasoning?.efforts.length ?? 0) > 0, 'an unknown model keeps the built-in efforts')
})

test('a restricted key that may not list models serves the built-in catalog quietly; the probe still reports the 403', async () => {
  const warnings: string[] = []
  const { fetchFn } = catalogFetch(() => new Response(JSON.stringify({ error: {
    message: 'You have insufficient permissions for this operation. Missing scopes: api.model.read.',
  } }), { status: 403 }))
  const adapter = new CodexAdapter({
    models: STATIC_CODEX, streamIdleTimeoutMs: 1000, discovery: true, fetchFn, clientVersion: '0.153.4',
    tokens: memoryAccounts({ key: apiSession }),
    onWarn: message => { warnings.push(message) },
  })
  assert.deepEqual((await adapter.listOwnModels('codex', 'key')).map(model => model.id), ['gpt-5.1-codex', 'gpt-5.1'])
  assert.deepEqual(warnings, [])
  await assert.rejects(adapter.probeOwnModels('codex', 'key'), /HTTP 403/)
})

test('a revoked API key hides its models with a warning that names the masked key', async () => {
  const warnings: string[] = []
  const { fetchFn } = catalogFetch(() => new Response(JSON.stringify({ error: { message: 'Incorrect API key provided' } }), { status: 401 }))
  const adapter = new CodexAdapter({
    models: STATIC_CODEX, streamIdleTimeoutMs: 1000, discovery: true, fetchFn, clientVersion: '0.153.4',
    tokens: memoryAccounts({ key: apiSession }),
    onWarn: message => { warnings.push(message) },
  })
  assert.deepEqual(await adapter.listOwnModels('codex', 'key'), [])
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], new RegExp(`OpenAI rejected the API key sk-proj-…${BODY.slice(-4)}`))
  assert.equal(warnings[0].includes(BODY.slice(0, 20)), false, 'the warning never carries the key')
})

// ---------------------------------------------------------------------------
// Tools
// ---------------------------------------------------------------------------

test('Codex Web Search refuses an API-key account instead of sending the key to the ChatGPT backend', async () => {
  let calls = 0
  const search = new CodexWebSearchProvider({
    tokens: { session: async () => apiSession },
    fetchFn: async () => { calls += 1; return new Response('{}') },
  })
  await assert.rejects(search.search({ query: 'q' }),
    (error: unknown) => (error as { code?: string }).code === 'CODEX_AUTH_REQUIRED' && /API key/.test((error as Error).message))
  assert.equal(calls, 0)
})

test('the image pool tries subscription accounts before an API key, and sends the key to the public API', async () => {
  const pool = new ImageAccountPool()
  const tokens = memoryAccounts({ key: apiSession, chatgpt: chatgptSession })
  const tried: string[] = []
  await pool.request({
    provider: 'codex', tokens, signal: new AbortController().signal, rateLimitReset: codexRateLimitReset,
    send: async (session) => {
      tried.push(session.apiKey === true ? 'key' : 'chatgpt')
      return new Response(JSON.stringify({ error: { message: 'usage limit reached' } }), { status: 429 })
    },
  }).catch(() => undefined)
  assert.deepEqual(tried, ['chatgpt', 'key'])
  assert.equal(OPENAI_IMAGE_GENERATE_URL, 'https://api.openai.com/v1/images/generations')
})

// ---------------------------------------------------------------------------
// The controller
// ---------------------------------------------------------------------------

/** A controller whose "ask OpenAI about this key" step is scripted. */
class Scripted extends SubscriptionsAuthController {
  readonly asked: string[] = []
  readonly changes: [string, string | undefined][] = []
  verdict: (key: string) => CodexSession | Error = key => codexSessionFromApiKey(key)

  protected override async codexKeySession(key: string): Promise<CodexSession> {
    this.asked.push(key)
    const verdict = this.verdict(key)
    if (verdict instanceof Error) throw verdict
    return verdict
  }
}

function makeController(): Scripted {
  const holder: { controller?: Scripted } = {}
  const controller = new Scripted(
    new OAuthFlowManager(), new DeviceFlowManager(),
    (provider, account) => { holder.controller?.changes.push([provider, account]) },
    () => undefined, {}, () => undefined,
  )
  holder.controller = controller
  return controller
}

test('importToken stores an API key as a Codex account the page recognises, and announces it', () => inIsolatedHome(async () => {
  const controller = makeController()
  const { account } = await controller.importToken('codex', `export OPENAI_API_KEY="${PROJECT_KEY}"\n`)
  assert.deepEqual(controller.asked, [PROJECT_KEY], 'the key itself is vetted, not the shell line')
  assert.equal(account, codexSessionFromApiKey(PROJECT_KEY).accountId)
  assert.deepEqual(controller.changes, [['codex', account]])

  const [stored] = await listAccounts('codex')
  assert.equal(stored.key, account)
  assert.equal(stored.session.apiKey, true)
  assert.equal(stored.session.accessToken, PROJECT_KEY)

  const status = await controller.status('codex')
  assert.equal(status.busy, false)
  assert.deepEqual(status.accounts, [{
    key: account, isDefault: true, apiKey: true, account: `sk-proj-…${BODY.slice(-4)}`,
  }], 'a masked handle, an API-key marker, and no expiry')
  assert.equal(JSON.stringify(status).includes(BODY.slice(0, 30)), false, 'the status never carries the secret')
}))

test('importing the same key again updates its entry; another key and a ChatGPT login live beside it', () => inIsolatedHome(async () => {
  const chatgptKey = accountKeyOf('codex', chatgptSession)
  await saveAccountSession('codex', chatgptKey, chatgptSession)
  const controller = makeController()
  const first = await controller.importToken('codex', PROJECT_KEY)
  const again = await controller.importToken('codex', ` ${PROJECT_KEY} `)
  assert.equal(again.account, first.account)
  await controller.importToken('codex', SERVICE_KEY)
  const accounts = await listAccounts('codex')
  assert.equal(accounts.length, 3)
  assert.equal(accounts[0].key, chatgptKey, 'the ChatGPT login stays the default')
  assert.deepEqual(accounts.slice(1).map(entry => entry.session.apiKey), [true, true])
}))

test('pastes without a usable key are refused before OpenAI is asked; a refused key stores nothing', () => inIsolatedHome(async () => {
  const controller = makeController()
  await assert.rejects(controller.importToken('codex', 'not a key'),
    (error: unknown) => error instanceof BadRequest && /sk-proj-/.test(error.message))
  await assert.rejects(controller.importToken('codex', `sk-admin-${BODY}`),
    (error: unknown) => error instanceof BadRequest && /admin key/.test(error.message))
  await assert.rejects(controller.importToken('codex', `${PROJECT_KEY} ${OTHER_KEY}`),
    (error: unknown) => error instanceof BadRequest && /one at a time/.test(error.message))
  await assert.rejects(controller.importToken('grok', PROJECT_KEY), (error: unknown) => error instanceof BadRequest)
  assert.deepEqual(controller.asked, [])

  controller.verdict = () => new Error('OpenAI rejected this API key (HTTP 401): Incorrect API key provided.')
  await assert.rejects(controller.importToken('codex', PROJECT_KEY), /HTTP 401/)
  assert.deepEqual(await listAccounts('codex'), [])
  assert.deepEqual(controller.changes, [])
}))

test('a key pasted into the Codex login box is imported; an ordinary code still needs an attempt', () => inIsolatedHome(async () => {
  const controller = makeController()
  await controller.manual('codex', PROJECT_KEY)
  const accounts = await listAccounts('codex')
  assert.equal(accounts.length, 1)
  assert.equal(accounts[0].session.apiKey, true)
  await assert.rejects(controller.manual('codex', 'ac_some-authorization-code'), /no codex login attempt/)
}))
