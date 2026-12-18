/**
 * The public OpenAI API behind Codex accounts imported from an API key
 * (`sk-proj-…`, `sk-svcacct-…`).
 *
 * A ChatGPT login talks to the private `chatgpt.com/backend-api/codex`
 * backend; an API key is refused there and is served by `api.openai.com/v1`
 * instead, the same split the Codex CLI makes between its two auth modes. The
 * request body is the same Responses request, so only the endpoint, the
 * headers and the model list differ. Usage is billed per token: there is no
 * subscription quota to read.
 */

import { attributionHeaders } from '@deepseek-ai/dsh-llm'
import { proxiedFetch } from '../http.js'
import { oauthEndpointError, OAuthEndpointError } from './common.js'
import type { DiscoveredModel, FetchFn } from './common.js'

export const OPENAI_API_BASE = 'https://api.openai.com/v1'
export const OPENAI_RESPONSES_URL = `${OPENAI_API_BASE}/responses`
export const OPENAI_MODELS_URL = `${OPENAI_API_BASE}/models`
export const OPENAI_IMAGE_GENERATE_URL = `${OPENAI_API_BASE}/images/generations`
export const OPENAI_IMAGE_EDIT_URL = `${OPENAI_API_BASE}/images/edits`

/** Bound on the one models request that vets a pasted key. */
export const OPENAI_KEY_CHECK_TIMEOUT_MS = 10_000

/** Variants that do not take a text-in, text-out Responses request with reasoning. */
const NON_AGENT_VARIANT = /(?:^|-)(?:audio|realtime|tts|transcribe|search|image|chat|deep-research|embedding|moderation|instruct)(?:-|$)/

/**
 * Whether a `/v1/models` id is a reasoning model a coding agent can drive
 * through the Responses API: the GPT-5 generation onwards, the o3/o4 series,
 * and the `codex-` models. Dated snapshots duplicate their alias, and audio,
 * realtime, search, image and chat variants take other requests, so the
 * picker does not list them. The model list itself is the account's truth
 * about what exists; this only keeps the picker to what this route can send.
 * @param id - a model id from `GET /v1/models`.
 */
export function isOpenAiAgentModel(id: string): boolean {
  const lower = id.toLowerCase()
  if (/-\d{4}-\d{2}-\d{2}$/.test(lower) || NON_AGENT_VARIANT.test(lower)) return false
  const gpt = /^gpt-(\d+)(?:[.-]|$)/.exec(lower)
  if (gpt !== null) return Number(gpt[1]) >= 5
  const reasoning = /^o(\d+)(?:-|$)/.exec(lower)
  if (reasoning !== null) return Number(reasoning[1]) >= 3
  return lower.startsWith('codex-')
}

/** The `GET /v1/models` entry shape this route reads. */
interface OpenAiWireModel {
  id?: unknown
  created?: unknown
}

/**
 * The headers of one public-API request authorized by an API key. No
 * `chatgpt-account-id`: an API key has no ChatGPT workspace.
 * @param key - the API key.
 */
export function openAiApiHeaders(key: string): Record<string, string> {
  return {
    'authorization': `Bearer ${key}`,
    ...attributionHeaders(),
  }
}

/**
 * Fetch the models an API key can use, keeping the ones this route can send
 * (see {@link isOpenAiAgentModel}), newest first. The endpoint lists ids
 * only: no context window, efforts or display name; the adapter fills those
 * in from the ChatGPT catalogs it knows, or from its built-in defaults.
 * @param key - the API key.
 * @param fetchFn - fetch implementation (injectable for tests).
 * @param signal - caller cancellation.
 * @returns the discovered models.
 * @throws OAuthEndpointError on a non-2xx answer (401: the key is refused;
 *   403: a restricted key without the model-read permission).
 */
export async function fetchOpenAiApiModels(
  key: string,
  fetchFn: FetchFn = proxiedFetch,
  signal?: AbortSignal,
): Promise<DiscoveredModel[]> {
  const response = await fetchFn(OPENAI_MODELS_URL, {
    headers: { ...openAiApiHeaders(key), accept: 'application/json' },
    ...signal === undefined ? {} : { signal },
  })
  if (!response.ok) throw await oauthEndpointError(response, 'openai models')
  const payload = await response.json() as { data?: unknown }
  if (!Array.isArray(payload.data)) throw new Error('openai models endpoint returned no data array')
  const entries = (payload.data as OpenAiWireModel[])
    .filter((entry): entry is { id: string; created?: unknown } =>
      typeof entry === 'object' && entry !== null && typeof entry.id === 'string' && isOpenAiAgentModel(entry.id))
  entries.sort((a, b) => {
    const created = (typeof b.created === 'number' ? b.created : 0) - (typeof a.created === 'number' ? a.created : 0)
    return created !== 0 ? created : a.id.localeCompare(b.id)
  })
  const seen = new Set<string>()
  const models: DiscoveredModel[] = []
  for (const { id } of entries) {
    if (seen.has(id)) continue
    seen.add(id)
    models.push({ id, name: id })
  }
  if (models.length === 0) throw new Error('openai models endpoint listed no Responses reasoning models for this key')
  return models
}

/**
 * Vet a pasted API key with one `GET /v1/models`. Only a definite refusal
 * (401: unknown, revoked or mistyped key) rejects it. A 403 (a restricted key
 * without the model-read permission, or a region refusal a proxy may fix),
 * a 429, a 5xx, no network or a timeout keep the key: the first request
 * tells.
 * @param key - the API key.
 * @param fetchFn - fetch implementation (injectable for tests).
 * @throws Error naming OpenAI's reason when the key is refused.
 */
export async function checkOpenAiApiKey(key: string, fetchFn: FetchFn = proxiedFetch): Promise<void> {
  try {
    await fetchOpenAiApiModels(key, fetchFn, AbortSignal.timeout(OPENAI_KEY_CHECK_TIMEOUT_MS))
  } catch (error) {
    if (error instanceof OAuthEndpointError && error.status === 401) {
      const detail = error.message.replace(/^openai models token endpoint error \(HTTP 401\):?\s*/, '')
      throw new Error(`OpenAI rejected this API key (HTTP 401)${detail.length > 0 ? `: ${detail}` : ''}. `
        + 'Check that it is complete and not revoked, then paste it again.')
    }
  }
}

/**
 * Whether a 400 refuses the `reasoning.summary` field because the key's
 * organization is not verified. OpenAI answers `param: "reasoning.summary"`
 * with "Your organization must be verified to generate reasoning summaries";
 * the same request without a summary is accepted.
 * @param body - the response body.
 */
export function isReasoningSummaryRefusal(body: string): boolean {
  return /reasoning\.summary|reasoning summar/i.test(body) && /verif/i.test(body)
}
