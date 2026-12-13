/**
 * GLM Coding Plan model discovery.
 *
 * The Coding Plan endpoint is OpenAI-compatible and the minted plan key can
 * list the account's models through `GET {station}/api/paas/v4/models`. That
 * list tracks new releases (for example glm-5.4) before the public ZCode
 * client config does, so the picker follows it instead of a static catalog.
 * Only the current `glm-5*` generation is offered; the account-wide list also
 * contains older and domain-specific variants that the plan does not serve.
 */
import type { GlmSession } from '../auth/store.js';
import type { FetchFn } from './common.js';
/**
 * List the account's Coding Plan models.
 * @param session - the minted-key session.
 * @param fetchFn - transport (injectable for tests).
 * @param signal - caller cancellation.
 * @returns model IDs in server order; throws when the endpoint fails or is empty.
 */
export declare function fetchGlmModels(session: GlmSession, fetchFn?: FetchFn, signal?: AbortSignal): Promise<string[]>;
