import { type FetchFn, type ProviderUsage } from './common.js';
/** Quota RPC URL from the same baseURL Interactions uses (strip trailing / and API version). */
export declare function googleUsageQuotaUrl(baseURL?: string): string;
export declare function fetchGoogleAiUltraUsage(session: (force: boolean) => Promise<{
    accessToken: string;
}>, signal: AbortSignal, fetchFn?: FetchFn, baseURL?: string): Promise<ProviderUsage>;
