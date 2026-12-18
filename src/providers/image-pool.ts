/** Account scheduling shared by image generation and editing, independent of chat catalogs/quota. */
import { LlmError, QUOTA_EXCEEDED_CODE } from '@deepseek-ai/dsh-llm'
import type { AccountTokenManager } from './accounts.js'
import { ACCOUNT_SUSPENDED_CODE, httpLlmError, llmErrorFromFailure } from './common.js'
import type { RateLimitResetReader } from './rate-limit.js'
import { AUTH_COOLDOWN_MS, DEFAULT_QUOTA_COOLDOWN_MS, TRANSIENT_COOLDOWN_MS, PoolHealthRegistry, memberKey } from './pool-health.js'
import { accountScoped } from './account-proxy.js'

type ImageProvider = 'codex' | 'grok'
interface ImageSession {
  accessToken: string
  refreshToken: string
  expiresAt: number
  /** A Codex account imported from an OpenAI API key: billed per image, so tried after subscriptions. */
  apiKey?: true
}

export interface ImageAccountRequest<S extends ImageSession> {
  provider: ImageProvider
  tokens: AccountTokenManager<S>
  signal: AbortSignal
  /** Session object identity provides bounded-lifetime affinity, also across generate/edit. */
  owner?: object | undefined
  rateLimitReset: RateLimitResetReader
  send: (session: S) => Promise<Response>
}

export class ImageAccountPool {
  // Deliberately separate from chat health: image quotas/entitlements need not match chat.
  private readonly health: PoolHealthRegistry
  private sticky = new WeakMap<object, Map<ImageProvider, string>>()

  constructor(private readonly options: { enabled?: boolean; cooldown?: boolean; onWarn?: (message: string) => void } = {}) {
    this.health = new PoolHealthRegistry({ enabled: options.cooldown !== false })
  }

  /** Apply the Settings toggle to image accounts as well as chat accounts. */
  setCooldown(enabled: boolean): void {
    this.health.setEnabled(enabled)
  }

  /** Login/logout clears cooling image members and stale session affinity. */
  clear(provider: ImageProvider, account?: string): void {
    this.health.clear(provider, account)
    this.sticky = new WeakMap()
  }

  async request<S extends ImageSession>(request: ImageAccountRequest<S>): Promise<Response> {
    const { provider, tokens, signal, owner, send, rateLimitReset } = request
    signal.throwIfAborted()
    const accounts = await tokens.list()
    if (accounts.length === 0) {
      await tokens.session() // standard provider-specific login hint
      throw new LlmError('image_generate: no image account is logged in', 'MISSING_CREDENTIAL')
    }
    const pooling = this.options.enabled !== false
    // Subscription accounts generate within their plan; an API key pays per
    // image, so a pool reaches it only after every subscription account.
    const members = (pooling
      ? [...accounts].sort((a, b) => Number(a.session.apiKey === true) - Number(b.session.apiKey === true))
      : accounts.slice(0, 1)).map(entry => entry.key)
    const sticky = pooling && owner !== undefined ? this.sticky.get(owner)?.get(provider) : undefined
    const ordered = sticky !== undefined && members.includes(sticky)
      ? [sticky, ...members.filter(key => key !== sticky)] : members
    const failures: LlmError[] = []
    for (const account of ordered) {
      signal.throwIfAborted()
      const key = memberKey(provider, account, 'images')
      if (pooling && !this.health.isAvailable(key)) {
        const blocker = this.health.memberBlocker(provider, account, 'images')
        if (blocker !== undefined) failures.push(llmErrorFromFailure({
          message: blocker.failure?.message ?? `image_generate: account unavailable (${blocker.reason})`,
          code: blocker.reason,
          providerRetryAfterMs: Math.max(1, blocker.unavailableUntil - Date.now()),
        }))
        continue
      }
      let failure: LlmError
      try {
        // The image request leaves through the chosen account's own proxy.
        let session = await accountScoped(provider, account, () => tokens.session(account))
        signal.throwIfAborted()
        let response = await accountScoped(provider, account, () => send(session))
        // Only a definitive unauthorized rejection permits retrying this account.
        if (response.status === 401) {
          await response.body?.cancel()
          session = await accountScoped(provider, account, () => tokens.session(account, true))
          signal.throwIfAborted()
          response = await accountScoped(provider, account, () => send(session))
        }
        signal.throwIfAborted()
        if (response.ok) {
          if (pooling && owner !== undefined) {
            let affinity = this.sticky.get(owner)
            if (affinity === undefined) { affinity = new Map(); this.sticky.set(owner, affinity) }
            affinity.set(provider, account)
          }
          return response
        }
        // Images can be produced despite timeouts/server failures. Switch only on
        // explicit auth/quota/entitlement rejection, never ambiguous transport/5xx.
        failure = await httpLlmError(response, 'image_generate', { rateLimitReset })
        if (![401, 402, 403, 404, 429].includes(response.status)) throw failure
      } catch (error) {
        signal.throwIfAborted()
        if (!(error instanceof LlmError)
          || (error.failure.status !== undefined && ![401, 402, 403, 404, 429].includes(error.failure.status))
          || ![ACCOUNT_SUSPENDED_CODE, 'AUTH', 'INVALID_CREDENTIAL', 'MISSING_CREDENTIAL', QUOTA_EXCEEDED_CODE, 'RATE_LIMIT', 'HTTP_402', 'HTTP_404'].includes(error.code)) throw error
        failure = error
      }
      if (!pooling) throw failure
      const delay = failure.failure.providerRetryAfterMs ?? (['RATE_LIMIT', QUOTA_EXCEEDED_CODE].includes(failure.code)
        ? DEFAULT_QUOTA_COOLDOWN_MS
        : [ACCOUNT_SUSPENDED_CODE, 'AUTH', 'INVALID_CREDENTIAL', 'MISSING_CREDENTIAL'].includes(failure.code) ? AUTH_COOLDOWN_MS : TRANSIENT_COOLDOWN_MS)
      this.health.markUnavailable(key, delay, failure.code, Date.now(), { failure })
      this.options.onWarn?.(`image pool ${provider}: account ${members.indexOf(account) + 1}/${members.length} rejected (${failure.code}); checking remaining accounts`)
      failures.push(failure)
    }
    const retryable = failures.filter(failure => failure.code === 'RATE_LIMIT')
    const choices = retryable.length > 0 ? retryable : failures
    choices.sort((a, b) => (a.failure.providerRetryAfterMs ?? 0) - (b.failure.providerRetryAfterMs ?? 0))
    if (choices[0] !== undefined) throw choices[0]
    const recovery = this.health.earliestRecovery(new Set(members.map(account => memberKey(provider, account, 'images'))))
    throw new LlmError(`image_generate: all ${provider} image accounts are cooling down`, 'RATE_LIMIT', {
      ...recovery === undefined ? {} : { providerRetryAfterMs: Math.max(0, recovery - Date.now()) },
    })
  }
}
