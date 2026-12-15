import type { SubscriptionsKey } from './locales.js';
type Translate = (key: SubscriptionsKey, params?: Record<string, unknown>) => string;
/** The checkbox reflects the last setting confirmed by the server. */
export declare function PoolCooldownSetting({ t, enabled, busy, failed, onChange }: {
    t: Translate;
    /** The effective value reported by the status endpoint. */
    enabled: boolean;
    busy: boolean;
    /** A previous save failed; the checkbox still shows the applied value. */
    failed: boolean;
    onChange: (enabled: boolean) => void;
}): import("react").JSX.Element;
export {};
