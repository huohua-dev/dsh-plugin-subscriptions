import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots';
import type { ConnectionHandle } from '@deepseek-ai/dsh-api-remotes/client';
import type { SubscriptionsKey } from './locales.js';
/** One session's speed choice: standard routing or the fast (priority) tier. */
export type SpeedTier = 'standard' | 'fast';
/** `speed` endpoint value, mirrored from the node half. */
export interface SpeedState {
    tier: SpeedTier;
    fastModels: string[];
}
/** Providers whose models can run in fast mode. */
export declare const SPEED_PROVIDERS: readonly string[];
/** What {@link SpeedSelect} renders from: visibility plus the current tier. */
export interface SpeedSelectState {
    visible: boolean;
    model?: string;
    /** Provider of the visible model; picks the fast tier's description. */
    provider?: string;
    tier: SpeedTier;
}
/**
 * Minimal structural face of ui-model-selection's `ctx.modelDirectories`
 * service (the sanctioned cross-plugin channel: cordis services, not value
 * imports — same mirroring discipline as ToolCallOwnerProps). Both dsh lines
 * ship it with this shape; it replaces rc.2's `connection.api.sessions.models`
 * read, which the 0.1.2-alpha removed along with the whole `.api` face.
 */
export interface ModelDirectoriesLike {
    /** Resolve one session's shared model directory (throws for unknown sessions). */
    directoryFor(sessionId: string): {
        /** Load the directory; `current` is the session's effective model selection. */
        load(): Promise<{
            current: {
                provider: string;
                model: string;
            } | null;
        }>;
    };
}
/** Injected dependencies of {@link SpeedSelect} (slot `inject`, session-bound). */
export interface SpeedSelectInjected {
    /** Load the session's speed state; `visible` false keeps the control hidden. */
    loadSpeed: () => Promise<SpeedSelectState>;
    /** Set the session's speed tier; resolves false when the write failed. */
    setSpeed: (tier: SpeedTier, displayedModel?: string) => Promise<boolean>;
}
/**
 * Props delivered by the slot outlet: the framework session kit and InputZone
 * owner share (unused — everything arrives session-bound through the inject
 * face), the injected callbacks, and the locale seat.
 */
export type SpeedSelectProps = PropsRuntime<'conversation.input.right'> & Partial<SpeedSelectInjected> & Partial<PropsLocale<'settings.subscriptions'>>;
type Translate = (key: SubscriptionsKey, params?: Record<string, unknown>) => string;
/**
 * The `loadSpeed` half of the inject face: the plugin's own speed state plus
 * the host's current model selection (the visibility gate). A model-RPC
 * failure throws rather than answering "hidden" — the caller keeps its last
 * known state, so a transient failure never locks the toggle away.
 *
 * `sessionId` is a plain string: slot and command contexts brand it through
 * different dsh-session copies, and only the service boundary needs one.
 *
 * `models` resolves lazily per call: the ui-model-selection service may
 * register after this plugin applies, and a shell without it (no model seat
 * at all) simply keeps the toggle hidden.
 */
export declare function createSpeedLoader(connection: ConnectionHandle, models: () => ModelDirectoriesLike | undefined, sessionId: string): SpeedSelectInjected['loadSpeed'];
/** The `setSpeed` half of the inject face: boolean outcome for the component's busy state. */
export declare function createSpeedSetter(connection: ConnectionHandle, sessionId: string, models?: () => ModelDirectoriesLike | undefined): SpeedSelectInjected['setSpeed'];
/** Locale key describing one tier; Claude fast mode bills usage credits, so it says so. */
export declare function fastDescriptionKey(tier: SpeedTier, provider: string | undefined): SubscriptionsKey;
/** Localized name of one speed tier. */
export declare function speedTierName(tier: SpeedTier, translate: Translate): string;
/**
 * Hover/focus tooltip for the lightning toggle: "Current speed: Standard"
 * / "当前速度：标准". Updates with the tier immediately after a click.
 */
export declare function speedCurrentLabel(tier: SpeedTier, translate: Translate): string;
/** The opposite of the current tier — one click flips Standard ↔ Fast. */
export declare function nextSpeedTier(tier: SpeedTier): SpeedTier;
/**
 * Compact lightning-bolt Speed toggle: hollow = Standard, filled = Fast.
 * One click flips the tier directly (no menu). Hover and keyboard focus show
 * the current speed via `title` / `aria-label`. The host pushes nothing on a
 * model switch, so the control re-reads on a slow poll with a single-flight
 * guard; a failed read keeps the last known state.
 */
export declare function SpeedSelect({ loadSpeed, setSpeed, t }: SpeedSelectProps): import("react").JSX.Element | null;
/** Props for the lightning Speed control once a fast-capable model is known. */
export interface SpeedToggleButtonProps {
    tier: SpeedTier;
    busy?: boolean;
    onToggle: () => void;
    t: Translate;
}
/**
 * Compact lightning-bolt control: hollow = Standard, filled = Fast. One click
 * calls `onToggle`; hover/focus expose the localized current-speed tooltip.
 */
export declare function SpeedToggleButton({ tier, busy, onToggle, t }: SpeedToggleButtonProps): import("react").JSX.Element;
export {};
