import type { QwenSession } from './store.js';
/** Token Plan (monthly credits) OpenAI-compatible base. */
export declare const QWEN_TOKEN_PLAN_BASE = "https://token-plan.maas.qianwenaiapi.com/compatible-mode/v1";
/** Pay-as-you-go OpenAI-compatible base. */
export declare const QWEN_STANDARD_BASE = "https://maas.qianwenaiapi.com/compatible-mode/v1";
/** Refresh window used by the shared token manager; the key itself does not expire. */
export declare const QWEN_PREEMPT_MS: number;
/**
 * User agent the Qwen gateway expects. A non-browser, non-QwenCode agent is
 * WAF-blocked before it reaches the endpoint.
 */
export declare const QWEN_USER_AGENT: string;
/** A validated platform key and the facts that follow from its product type. */
export interface QwenApiKey {
    key: string;
    /** OpenAI-compatible base URL (no trailing slash). */
    baseURL: string;
    /** Display plan name. */
    plan: string;
}
/**
 * Validate a 千问AI平台 API key and classify its product type.
 *
 * `sk-sp-` is shared by Token Plan and Alibaba ModelStudio keys, but this
 * route is explicitly the 千问AI平台; a key that is not one of these prefixes
 * would fail at the first request, so reject it before storing it.
 * @throws when the value is not a platform API key.
 */
export declare function parseQwenApiKey(value: unknown): QwenApiKey;
/**
 * Build the stored session for one platform key. The key never expires; the
 * far-future timestamp only satisfies the shared token-store shape, and the
 * status card omits it for this route.
 */
export declare function qwenSessionFromKey(value: unknown): QwenSession;
/** A static key cannot be refreshed; serving it unchanged is the refresh. */
export declare function refreshQwen(session: QwenSession): Promise<QwenSession>;
/** A static key never becomes permanently invalid through a refresh grant. */
export declare function isQwenPermanentRefreshError(): boolean;
