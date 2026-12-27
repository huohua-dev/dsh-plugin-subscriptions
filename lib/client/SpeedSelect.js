import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * Speed toggle: one small control in the composer's right tool row
 * (`conversation.input.right`), switching the session between standard routing
 * and fast mode: the Codex fast (priority) service tier, or Claude fast mode
 * (`speed: "fast"`), the same switch as Claude Code's `/fast`.
 * The choice is per session and lives in the node half (in-memory); this
 * component holds only viewing state. The control renders nothing until the
 * first load proves the session's current model is a codex or claude model that
 * supports fast mode.
 *
 * Every color resolves through a `--dsw-alias-*` design token and every
 * user-visible string goes through the locale `t` of the
 * 'settings.subscriptions' namespace, same as the settings section.
 */
import { useEffect, useRef, useState } from 'react';
import { callSubscriptionsAuth } from './SubscriptionsSection.js';
import { subscriptionChromeCss } from './provider-settings-styles.js';
import { en } from './locales.js';
/** Providers whose models can run in fast mode. */
export const SPEED_PROVIDERS = ['codex', 'claude'];
/** Whether a provider has a Speed toggle at all. */
function hasSpeed(provider) {
    return provider !== undefined && SPEED_PROVIDERS.includes(provider);
}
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
export function createSpeedLoader(connection, models, sessionId) {
    return async () => {
        const directories = models();
        const directory = directories?.directoryFor(sessionId);
        const current = (await directory?.load())?.current ?? null;
        const state = await callSubscriptionsAuth(connection.rpc, 'speed', {
            sessionId, ...(hasSpeed(current?.provider) ? { model: current.model } : {}),
        });
        const visible = current !== null && hasSpeed(current.provider)
            && state.fastModels.includes(current.model);
        // Selection may change while the speed RPC is pending.
        const latest = (await directory?.load())?.current ?? null;
        if (latest?.provider !== current?.provider || latest?.model !== current?.model) {
            throw new Error('Model changed while loading speed');
        }
        return { visible, tier: state.tier, ...(visible && current ? { model: current.model, provider: current.provider } : {}) };
    };
}
/** The `setSpeed` half of the inject face: boolean outcome for the component's busy state. */
export function createSpeedSetter(connection, sessionId, models) {
    return async (tier, displayedModel) => {
        try {
            const directories = models?.();
            const current = directories === undefined ? null : (await directories.directoryFor(sessionId).load()).current;
            if (models !== undefined && !hasSpeed(current?.provider))
                return false;
            if (displayedModel !== undefined && current?.model !== displayedModel)
                return false;
            await callSubscriptionsAuth(connection.rpc, 'setSpeed', {
                sessionId, tier, ...(hasSpeed(current?.provider) ? { model: current.model } : {}),
            });
            return true;
        }
        catch {
            return false; // The control keeps its last confirmed value on load or save failure.
        }
    };
}
/** English-dictionary fallback for a missing inject `t` (standalone renders). */
function fallbackTranslate(key, params) {
    return en[key].replace(/\{(\w+)\}/g, (_, name) => String(params?.[name] ?? `{${name}}`));
}
/** Locale key describing one tier; Claude fast mode bills usage credits, so it says so. */
export function fastDescriptionKey(tier, provider) {
    if (tier !== 'fast')
        return 'speedStandardDescription';
    return provider === 'claude' ? 'speedFastDescriptionClaude' : 'speedFastDescription';
}
/** Localized name of one speed tier. */
export function speedTierName(tier, translate) {
    return translate(tier === 'fast' ? 'speedFast' : 'speedStandard');
}
/**
 * Hover/focus tooltip for the lightning toggle: "Current speed: Standard"
 * / "当前速度：标准". Updates with the tier immediately after a click.
 */
export function speedCurrentLabel(tier, translate) {
    return translate('speedCurrent', { tier: speedTierName(tier, translate) });
}
/** The opposite of the current tier — one click flips Standard ↔ Fast. */
export function nextSpeedTier(tier) {
    return tier === 'fast' ? 'standard' : 'fast';
}
/** How often the control re-reads the host state (model switches arrive only by asking). */
const POLL_INTERVAL_MS = 3000;
/**
 * Compact lightning-bolt Speed toggle: hollow = Standard, filled = Fast.
 * One click flips the tier directly (no menu). Hover and keyboard focus show
 * the current speed via `title` / `aria-label`. The host pushes nothing on a
 * model switch, so the control re-reads on a slow poll with a single-flight
 * guard; a failed read keeps the last known state.
 */
export function SpeedSelect({ loadSpeed, setSpeed, t }) {
    const translate = t ?? fallbackTranslate;
    const [state, setState] = useState(null);
    const [busy, setBusy] = useState(false);
    // The inject face may be re-evaluated (new callback identities) on re-render;
    // the poll effect mounts once and reads through this ref, so identity churn
    // neither resets the interval nor multiplies in-flight loads.
    const loadRef = useRef(loadSpeed);
    loadRef.current = loadSpeed;
    const generation = useRef(0);
    const mounted = useRef(false);
    const refresh = async () => {
        if (!mounted.current)
            return;
        const id = ++generation.current;
        try {
            const loaded = await loadRef.current?.();
            if (loaded && id === generation.current)
                setState(loaded);
        }
        catch { /* preserve the last confirmed state; a later poll can retry */ }
    };
    useEffect(() => {
        if (loadRef.current === undefined)
            return;
        mounted.current = true;
        let cancelled = false;
        let inflight = false;
        const reload = () => {
            const load = loadRef.current;
            if (load === undefined || inflight || cancelled)
                return;
            inflight = true;
            void refresh().finally(() => { inflight = false; });
        };
        reload();
        const timer = setInterval(reload, POLL_INTERVAL_MS);
        return () => {
            mounted.current = false;
            ++generation.current;
            cancelled = true;
            clearInterval(timer);
        };
    }, []);
    if (loadSpeed === undefined || setSpeed === undefined || state === null || !state.visible) {
        return null;
    }
    const toggle = () => {
        if (busy)
            return;
        const next = nextSpeedTier(state.tier);
        const previous = state.tier;
        // Flip the icon and tooltip immediately; revert if the write fails.
        setState({ ...state, tier: next });
        setBusy(true);
        void setSpeed(next, state.model).then((ok) => {
            if (!mounted.current)
                return;
            setBusy(false);
            if (!ok)
                setState(current => current === null ? current : { ...current, tier: previous });
            void refresh(); // Read the currently selected model, even when the save concerned another.
        }, () => {
            if (!mounted.current)
                return;
            setBusy(false);
            setState(current => current === null ? current : { ...current, tier: previous });
            void refresh();
        });
    };
    return (_jsx(SpeedToggleButton, { tier: state.tier, busy: busy, onToggle: toggle, t: translate }));
}
/**
 * Compact lightning-bolt control: hollow = Standard, filled = Fast. One click
 * calls `onToggle`; hover/focus expose the localized current-speed tooltip.
 */
export function SpeedToggleButton({ tier, busy = false, onToggle, t }) {
    const fast = tier === 'fast';
    const label = speedCurrentLabel(tier, t);
    return (_jsxs("div", { className: "dsh-subscription-speed", style: styles.root, children: [_jsx("style", { children: subscriptionChromeCss }), _jsx("button", { type: "button", className: "dsh-subscription-speed-toggle", style: styles.trigger, "aria-label": label, "aria-pressed": fast, "aria-disabled": busy || undefined, title: label, "data-speed-tier": tier, onClick: () => { if (!busy)
                    onToggle(); }, children: _jsx(LightningIcon, { filled: fast }) })] }));
}
/** Hollow bolt for Standard; solid fill for Fast. */
function LightningIcon({ filled }) {
    return (_jsx("svg", { viewBox: "0 0 24 24", width: "16", height: "16", "aria-hidden": "true", style: { fill: filled ? 'currentColor' : 'none' }, children: _jsx("path", { d: "M13 2 4 14h7l-1 8 9-12h-7l1-8Z", stroke: "currentColor", strokeWidth: "1.7", strokeLinejoin: "round" }) }));
}
const styles = {
    root: { position: 'relative', display: 'inline-flex', alignItems: 'center' },
    trigger: {
        display: 'grid', placeItems: 'center',
        width: 28, height: 28, padding: 0,
        border: 'none', borderRadius: 'var(--dsw-radius-sm, 8px)',
        background: 'var(--dsh-subscription-speed-hover, transparent)',
        color: 'var(--dsw-alias-label-secondary)',
        cursor: 'pointer',
    },
};
