import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
/**
 * Subscriptions settings section: one card per subscription provider with an
 * OAuth login/logout flow driven by the node half's `/subscriptions-auth` RPC
 * channel. Login state lives server-side; the page polls `status` only while
 * a login attempt is busy, so an idle page never polls. Usage snapshots also synchronize
 * through a connection-local memory cache shared with the badge.
 *
 * Every color resolves through a `--dsw-alias-*` design token (the ui-theme
 * design-platform.css values flip under `body[data-ds-dark-theme]`), and
 * every user-visible string goes through the locale-bound `t` of the
 * 'settings.subscriptions' namespace. Buttons and inputs take the
 * native settings vocabulary with shared, scoped control states.
 */
import { creditBalanceText, GoogleModelUsage, quotaIsStale, quotaPercent, quotaText, UsageFreshness, useQuotaClock } from './quota-display.js';
import { useQuotaDisplayMode } from './usage-badge-preferences.js';
import { readUsageCache, subscribeUsage } from './usage-cache.js';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { en } from './locales.js';
import { resetActionBlock, resetActionTarget, resetConfirmationPercents, resetConfirmationWarningKey, resetConsumeMessageKey, } from './reset-action.js';
import { ProviderAccountManager } from './ProviderAccountManager.js';
import { ProviderActionIcon } from './ProviderActionIcon.js';
import { ProviderRefreshButton } from './ProviderRefreshButton.js';
import { SettingHelp } from './SettingHelp.js';
import { SubscriptionTabs } from './SubscriptionTabs.js';
import { providerSettingsCss } from './provider-settings-styles.js';
import { UsageBadgeDisplaySetting } from './UsageBadgeDisplaySetting.js';
import { PoolCooldownSetting } from './PoolCooldownSetting.js';
import { usageWindowLabel } from './usage-format.js';
import { callSubscriptionsAuth, messageOf, SubscriptionsAuthError } from './subscriptions-rpc.js';
export { callSubscriptionsAuth } from './subscriptions-rpc.js';
/** Poll cadence while a provider login attempt is busy. */
const POLL_INTERVAL_MS = 2000;
/**
 * Model count above which the expanded default-effort list also offers a name
 * filter; below it the list is short enough to scan.
 */
const MODEL_FILTER_THRESHOLD = 8;
const CLIENT_VERSION_SOURCES = {
    npm: 'clientVersionNpm',
    local: 'clientVersionLocal',
    fallback: 'clientVersionFallback',
    config: 'clientVersionConfig',
};
/** Card display metadata, in page order (names are brand names, not translated). */
const PROVIDERS = [
    { id: 'codex', name: 'Codex (ChatGPT)' },
    { id: 'claude', name: 'Claude' },
    { id: 'grok', name: 'Grok (X Premium)' },
    { id: 'copilot', name: 'GitHub Copilot' },
    { id: 'google-ai-ultra', name: 'Google AI Ultra' },
    { id: 'kimi', name: 'Kimi Code' },
    { id: 'glm', name: 'GLM Coding Plan' },
    { id: 'qwen', name: 'Qwen 千问AI平台' },
    { id: 'muse', name: 'Muse Code (Meta)' },
];
/**
 * Providers that finish through a loopback callback can accept a pasted
 * callback URL/code; device-code and server-mediated flows have nothing to
 * paste, so they never render the manual fallback.
 */
const MANUAL_CALLBACK_PROVIDERS = new Set([
    'codex', 'claude', 'grok', 'google-ai-ultra',
]);
function isTokenImportProvider(provider) {
    return provider === 'claude' || provider === 'codex';
}
/** The copy of one provider's import form: button, hint and placeholder. */
const TOKEN_IMPORT_COPY = {
    claude: { button: 'addAccountToken', hint: 'tokenImportHint', placeholder: 'tokenImportPlaceholder' },
    codex: { button: 'addAccountApiKey', hint: 'apiKeyImportHint', placeholder: 'apiKeyImportPlaceholder' },
};
/** Sort connected providers first, then by their display names. */
export function sortedSubscriptionProviders(statuses) {
    const rank = (status) => hasAccount(status) ? 0 : 1;
    return [...PROVIDERS].sort((a, b) => {
        const order = rank(statuses[a.id]) - rank(statuses[b.id]);
        return order || (statuses[a.id]?.displayName || a.name).localeCompare(statuses[b.id]?.displayName || b.name)
            || a.id.localeCompare(b.id);
    });
}
/** Copy a keyed map without the entries whose key is not in `live`. */
function dropStale(map, live) {
    const stale = Object.keys(map).filter(key => !live.has(key));
    if (stale.length === 0)
        return map;
    const next = { ...map };
    for (const key of stale)
        delete next[key];
    return next;
}
/**
 * English-dictionary fallback for a missing inject `t` (standalone renders);
 * the slot inject always supplies the locale-bound one.
 * @param key - dictionary key.
 * @param params - `{name}` template params.
 * @returns the template with params substituted.
 */
function fallbackTranslate(key, params) {
    let text = en[key];
    for (const [name, value] of Object.entries(params ?? {})) {
        text = text.replaceAll(`{${name}}`, String(value));
    }
    return text;
}
const styles = {
    section: {
        display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 560,
        color: 'var(--dsw-alias-label-primary)',
    },
    intro: { margin: 0, color: 'var(--dsw-alias-label-tertiary)', fontSize: 14, lineHeight: '22px' },
    card: {
        border: '0.5px solid var(--dsw-alias-settings-card-stroke, var(--dsw-alias-border-l4))',
        borderRadius: 'var(--dsw-radius-xl, 20px)', background: 'var(--dsw-alias-settings-card-fill, var(--dsw-alias-bg-layer-2))',
        padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 6,
    },
    proxyCard: {
        padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 6,
    },
    separator: { borderTop: '0.5px solid var(--dsw-alias-border-l2)' },
    cardHeader: { display: 'flex', alignItems: 'center', gap: 8 },
    dot: { width: 8, height: 8, borderRadius: '50%', flexShrink: 0 },
    name: { fontWeight: 500, fontSize: 14, lineHeight: '22px', color: 'var(--dsw-alias-label-primary)' },
    statusLine: { margin: 0, fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-label-tertiary)' },
    clientVersion: { fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-label-tertiary)', fontVariantNumeric: 'tabular-nums' },
    errorLine: { margin: 0, fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-state-error-primary)' },
    actions: { display: 'flex', gap: 8, marginTop: 4, alignItems: 'center', flexWrap: 'wrap' },
    usage: {
        display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4,
        borderTop: '0.5px solid var(--dsw-alias-border-l2)', paddingTop: 8,
    },
    usageHeader: { display: 'flex', alignItems: 'center', gap: 8 },
    usageTitle: { fontSize: 12, lineHeight: '18px', fontWeight: 500, color: 'var(--dsw-alias-label-secondary)' },
    usagePlan: { fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-label-tertiary)' },
    usageRow: { display: 'flex', flexDirection: 'column', gap: 3 },
    usageMeta: {
        display: 'flex', justifyContent: 'space-between', gap: 8,
        fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-label-tertiary)',
    },
    accountRow: {
        display: 'flex', flexDirection: 'column', gap: 6,
        border: '0.5px solid var(--dsw-alias-border-l2)', borderRadius: 'var(--dsw-radius-lg, 16px)',
        padding: '8px 10px', marginTop: 4,
    },
    accountHeader: { display: 'flex', alignItems: 'center', gap: 8 },
    accountName: { fontSize: 13, lineHeight: '20px', color: 'var(--dsw-alias-label-primary)', userSelect: 'all' },
    starButton: {
        border: 'none', padding: 0, width: 28,
        font: 'inherit', fontSize: 14, lineHeight: '20px', cursor: 'pointer',
        color: 'var(--dsw-alias-state-warn-label)',
    },
    usageTrack: {
        height: 6, borderRadius: 3, overflow: 'hidden',
        background: 'var(--dsw-alias-bg-layer-1)', border: '0.5px solid var(--dsw-alias-border-l2)',
    },
    usageFill: { height: '100%', borderRadius: 3 },
    deviceCode: {
        marginTop: 4, display: 'flex', flexDirection: 'column', gap: 6,
        border: '0.5px solid var(--dsw-alias-border-l2)', borderRadius: 'var(--dsw-radius-lg, 16px)',
        padding: '10px 12px', background: 'var(--dsw-alias-bg-layer-1)',
    },
    deviceCodeText: {
        fontFamily: 'monospace', fontSize: 18, lineHeight: '24px', letterSpacing: 2,
        color: 'var(--dsw-alias-label-primary)', userSelect: 'all',
    },
    proxyField: { display: 'flex', flexDirection: 'column', gap: 4 },
    proxyLabel: { fontSize: 13, fontWeight: 500, lineHeight: '20px', color: 'var(--dsw-alias-label-primary)' },
    proxyInput: { width: '100%' },
    manual: { fontSize: 13, lineHeight: '20px' },
    manualRow: { display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: 8 },
    manualInput: { flex: '1 1 200px', minWidth: 0 },
    tokenForm: {
        display: 'flex', flexDirection: 'column', gap: 4, marginTop: 4,
        border: '0.5px solid var(--dsw-alias-border-l2)', borderRadius: 'var(--dsw-radius-lg, 16px)',
        padding: '10px 12px', background: 'var(--dsw-alias-bg-layer-1)',
    },
    proxyHint: {
        margin: 0, fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-label-tertiary)',
    },
    proxyCheck: {
        display: 'flex', alignItems: 'center', gap: 8,
        fontSize: 13, lineHeight: '20px', color: 'var(--dsw-alias-label-primary)', cursor: 'pointer',
    },
    proxyMessage: { margin: 0, fontSize: 12, lineHeight: '18px' },
    proxyActions: { display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'flex-end', marginTop: 2 },
    modalOverlay: {
        position: 'fixed', inset: 0, zIndex: 1000,
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
        background: 'var(--dsw-alias-bg-mask-1, #0006)', backdropFilter: 'var(--dsw-mask-blur, none)',
    },
    modal: {
        width: 460, maxWidth: '100%', maxHeight: '90vh', overflowY: 'auto',
        boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 12,
        padding: '16px 18px', borderRadius: 'var(--dsw-radius-panel, 28px)',
        background: 'var(--dsw-alias-bg-layer-2)', border: 0, boxShadow: 'var(--dsw-elevation-prominent)',
    },
    modalHeader: { display: 'flex', alignItems: 'center', gap: 8 },
    modalTitle: { fontWeight: 500, fontSize: 16, lineHeight: '24px', color: 'var(--dsw-alias-label-primary)' },
    warnBanner: {
        display: 'flex', flexDirection: 'column', gap: 4, marginTop: 4,
        padding: '10px 12px', borderRadius: 'var(--dsw-radius-lg, 12px)',
        border: '0.5px solid var(--dsw-alias-state-warn-label, #d97706)',
        background: 'color-mix(in srgb, var(--dsw-alias-state-warn-label, #d97706) 8%, transparent)',
    },
    warnBannerTitle: {
        fontSize: 12, lineHeight: '18px', fontWeight: 600,
        color: 'var(--dsw-alias-state-warn-label, #b45309)',
    },
    warnBannerBody: {
        margin: 0, fontSize: 12, lineHeight: '18px',
        color: 'var(--dsw-alias-label-secondary)',
    },
};
/** Status dot color for one provider state. */
function dotColor(status) {
    if (status?.busy === true)
        return 'var(--dsw-alias-state-warn-label)';
    if ((status?.accounts.length ?? 0) > 0)
        return 'var(--dsw-alias-state-success-primary)';
    return 'var(--dsw-alias-label-dimmed)';
}
/**
 * Whether a provider has at least one connected account. Multi-account made
 * "logged in" a property of the account list rather than a flag, so every
 * logged-in test goes through this one predicate.
 * @param status - the provider's last reported state, possibly absent.
 * @returns true when the provider serves at least one account.
 */
function hasAccount(status) {
    return (status?.accounts.length ?? 0) > 0;
}
export function GoogleOAuthSettings({ status, rpc, t, refresh }) {
    const [open, setOpen] = useState(false);
    const [clientId, setClientId] = useState('');
    const [clientSecret, setClientSecret] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const dialog = useRef(null);
    const title = useId();
    useEffect(() => {
        if (open)
            dialog.current?.showModal();
        else
            dialog.current?.close();
    }, [open]);
    const close = () => { setClientSecret(''); setOpen(false); };
    const save = async (clear = false) => {
        setBusy(true);
        setError('');
        try {
            await callSubscriptionsAuth(rpc, 'setGoogleOAuth', {
                provider: 'google-ai-ultra',
                ...(clear ? { clear: true } : { clientId, ...(clientSecret.trim() ? { clientSecret } : {}) }),
            });
            close();
            await refresh();
        }
        catch (error) {
            setError(messageOf(error));
        }
        finally {
            setBusy(false);
        }
    };
    const sourceLabels = {
        settings: 'googleOAuthSourceSettings', config: 'googleOAuthSourceConfig',
        env: 'googleOAuthSourceEnv', default: 'googleOAuthSourceDefault',
    };
    const source = status?.oauthSource;
    const canKeepSecret = status?.oauthClientSecretSet && clientId.trim() === status.oauthClientId;
    return _jsxs(_Fragment, { children: [_jsxs("div", { role: "note", style: styles.warnBanner, children: [_jsx("strong", { style: styles.warnBannerTitle, children: t('googleOAuthTitle') }), _jsx("p", { style: styles.warnBannerBody, children: t('googleOAuthNotice') }), _jsxs("div", { style: styles.actions, children: [_jsx("a", { href: "https://ai.dev/ultra", target: "_blank", rel: "noreferrer", children: t('googlePlans') }), _jsx("a", { href: "https://ai.google.dev/gemini-api/terms#unpaid-services", target: "_blank", rel: "noreferrer", children: t('googleTerms') })] }), _jsxs("div", { style: styles.actions, children: [status?.oauthConfigured && source && _jsx("span", { style: styles.statusLine, children: t('googleOAuthConfigured', { source: t(sourceLabels[source]) }) }), _jsx("button", { type: "button", "aria-haspopup": "dialog", disabled: status?.busy === true, onClick: () => {
                                    setClientId(status?.oauthClientId ?? '');
                                    setClientSecret('');
                                    setError('');
                                    setOpen(true);
                                }, children: t('googleOAuthEdit') })] }), status?.oauthError && _jsx("p", { role: "alert", style: styles.errorLine, children: status.oauthError })] }), _jsx("dialog", { ref: dialog, className: "subscriptions-reset-dialog", "aria-labelledby": title, onCancel: event => { event.preventDefault(); if (!busy)
                    close(); }, onClose: close, style: { ...styles.modal, display: open ? 'flex' : 'none', margin: 'auto', color: 'var(--dsw-alias-label-primary)' }, children: open && _jsxs("form", { style: { display: 'grid', gap: 12, width: '100%' }, onSubmit: event => { event.preventDefault(); void save(); }, children: [_jsx("h3", { id: title, style: styles.modalTitle, children: t('googleOAuthTitle') }), _jsx("p", { style: styles.statusLine, children: t('googleOAuthOverrideHelp') }), _jsxs("label", { style: { ...styles.statusLine, display: 'grid', gap: 4 }, children: [t('googleOAuthClientId'), _jsx("input", { type: "text", value: clientId, onChange: event => setClientId(event.target.value), style: styles.manualInput, autoComplete: "off", spellCheck: false, disabled: busy })] }), _jsxs("label", { style: { ...styles.statusLine, display: 'grid', gap: 4 }, children: [t('googleOAuthClientSecret'), _jsx("input", { type: "password", value: clientSecret, onChange: event => setClientSecret(event.target.value), style: styles.manualInput, autoComplete: "new-password", disabled: busy, placeholder: canKeepSecret ? t('googleOAuthKeepSecret') : undefined })] }), error && _jsx("p", { role: "alert", style: styles.errorLine, children: error }), _jsxs("div", { className: "dsh-subscription-dialog-actions", style: styles.actions, children: [(status?.oauthClientId || status?.oauthClientSecretSet) && _jsx("button", { type: "button", disabled: busy, onClick: () => { void save(true); }, children: t('googleOAuthClear') }), _jsx("button", { type: "button", disabled: busy, onClick: close, children: t('cancel') }), _jsx("button", { className: "dsh-subscription-primary", type: "submit", disabled: busy, children: t('googleOAuthSave') })] })] }) })] });
}
/**
 * The device code to render for one provider: what this page learned from its
 * own `login` answer first, then what the server still reports. The local copy
 * answers instantly; the reported one is what survives a reload of the
 * Settings page, after which the local one is gone but the attempt is not.
 * @param status - the provider's last reported state, possibly absent.
 * @param local - the code this page received from its own login attempt.
 * @returns the code to show, or `undefined` when no attempt is waiting.
 */
export function pendingDeviceCode(status, local) {
    return local ?? status?.pendingLogin;
}
/** The CLI version a route presents, beside the provider name; nothing for routes without one. */
export function ClientVersionTag({ clientVersion, t }) {
    if (clientVersion === undefined)
        return null;
    return (_jsx("span", { style: styles.clientVersion, title: t('clientVersionHint'), children: t('clientVersion', { version: clientVersion.version, source: t(CLIENT_VERSION_SOURCES[clientVersion.source]) }) }));
}
/**
 * One-line status text for one provider state.
 * @param t - section translate.
 * @param status - the provider's last reported state.
 * @returns the localized status line.
 */
function statusText(t, status) {
    if (status === undefined)
        return t('checking');
    if (status.busy)
        return t('loginInProgress');
    if (status.accounts.length > 0)
        return t('loggedInCount', { count: status.accounts.length });
    return t('notLoggedIn');
}
/** Bar fill color: success normally, warn from 80%, error from 95%. Shared with the composer badge. */
export function usageBarColor(usedPercent) {
    if (!Number.isFinite(usedPercent))
        return 'var(--dsw-alias-label-dimmed)';
    if (usedPercent >= 95)
        return 'var(--dsw-alias-state-error-primary)';
    if (usedPercent >= 80)
        return 'var(--dsw-alias-state-warn-label)';
    return 'var(--dsw-alias-state-success-primary)';
}
function proxySummary({ mode, enabled, url, effectiveUrl, error }) {
    return { mode, enabled, url, ...(effectiveUrl === undefined ? {} : { effectiveUrl }), ...(error === undefined ? {} : { error }) };
}
/** One-line status text of the proxy config card. */
function proxyStatusText(t, proxy, loadError) {
    if (loadError !== undefined)
        return t('proxyLoadFailed', { message: loadError });
    if (proxy === undefined)
        return t('proxyLoading');
    if (proxy.error !== undefined)
        return t('proxyStatusError', { message: proxy.error });
    if (proxy.mode === 'auto') {
        return proxy.effectiveUrl === undefined
            ? t('proxyStatusAutoMissing')
            : t('proxyStatusAuto', { url: proxy.effectiveUrl });
    }
    if (proxy.enabled)
        return t('proxyStatusEnabled', { url: proxy.url });
    return t('proxyStatusNone');
}
/** Feedback-line color of the proxy dialog. */
function messageColor(tone) {
    return tone === 'error'
        ? 'var(--dsw-alias-state-error-primary)'
        : 'var(--dsw-alias-state-success-primary)';
}
/**
 * Derive one provider's default-effort section from its catalog and filter.
 * Pure so the collapsed-header counts and the filter stay testable without a
 * DOM: rows come only from models that advertise levels, the count of the rest
 * rides as one line, and the filter matches display name or model id.
 * @param models - the provider's catalog models, or undefined while loading.
 * @param filter - the raw filter input (trimmed and lowercased here).
 * @returns the section's rows and header counts.
 */
export function deriveModelDefaultsView(models, filter) {
    const all = models ?? [];
    const withEfforts = all.filter(model => model.efforts.length > 0);
    const query = filter.trim().toLowerCase();
    const shown = query === ''
        ? withEfforts
        : withEfforts.filter(model => model.name.toLowerCase().includes(query)
            || model.id.toLowerCase().includes(query));
    return {
        shown,
        total: withEfforts.length,
        overridden: withEfforts.filter(model => model.configured !== undefined).length,
        withoutEfforts: all.length - withEfforts.length,
        showFilter: withEfforts.length > MODEL_FILTER_THRESHOLD,
    };
}
/**
 * Whether the default-effort catalog needs (re)fetching.
 *
 * Fetching is gated on an *attempt* signature rather than on the payload
 * being empty: an empty answer is a legitimate result (a narrowed
 * `config.providers`, or a catalog that is momentarily unavailable), and
 * treating it as "not loaded yet" re-ran this effect forever. The signature
 * also covers the accounts, so logging a second provider in refetches
 * instead of leaving that card on the previous answer.
 * @param input - the decision inputs.
 * @returns true when the caller should start a fetch.
 */
export function shouldFetchModelDefaults(input) {
    if (input.failed)
        return false;
    if (input.loggedIn.length === 0)
        return false;
    // Only an open disclosure pays for the per-model live resolve.
    if (!input.open.some(provider => input.loggedIn.includes(provider)))
        return false;
    return input.loadedFor !== input.signature;
}
/**
 * Stable signature of the accounts a catalog answer depends on. A change
 * means a previous answer is stale (an account arrived or left), so the next
 * open disclosure refetches.
 * @param statuses - the per-provider status snapshot.
 * @returns a signature string, stable across renders with equal accounts.
 */
export function modelDefaultsSignature(statuses) {
    return PROVIDERS
        .map(({ id }) => `${id}:${(statuses[id]?.accounts ?? []).map(account => account.key).sort().join(',')}`)
        .join('|');
}
/** Allow one forced read of a previously unsupported account per linked period. */
export function takeLinkedUsageRetry(retried, key, account, usage, inflight) {
    if (account.quotaLinked !== true || usage?.supported === true) {
        retried.delete(key);
        return false;
    }
    if (usage?.supported !== false || inflight || retried.has(key))
        return false;
    retried.add(key);
    return true;
}
export function AccountAuthActions({ provider, account, busy, t, onQuotaLogin, onLogout }) {
    const showQuotaLogin = provider === 'qwen' && !busy;
    return _jsxs(_Fragment, { children: [showQuotaLogin && _jsx("button", { type: "button", style: { marginLeft: 'auto', flexShrink: 0 }, onClick: onQuotaLogin, children: t(account.quotaLinked === true ? 'qwenQuotaRelogin' : 'qwenQuotaLogin') }), _jsx("button", { type: "button", style: { marginLeft: showQuotaLogin ? 8 : 'auto', flexShrink: 0 }, onClick: () => onLogout(), children: t('logout') }), provider === 'google-ai-ultra' && _jsx("button", { type: "button", onClick: () => onLogout(true), children: t('googleDisconnect') })] });
}
// The last displayable response belongs to this connection, in browser memory only.
const previews = new WeakMap();
let nextPreviewKey = 0;
const pendingStatuses = {};
/**
 * Whether a provider's login attempt has settled, i.e. nothing is waiting on
 * the authorization server any more — the poll loop has served its purpose
 * and the device-code card can go.
 *
 * Only `busy` decides this. The server keeps a provider busy for the whole
 * attempt *and* the exchange + store write that follows it, so a settled
 * attempt always has its session (or its error) already in the status the poll
 * just read. The account list must not take part: reading "it has accounts" as
 * "the attempt finished" made adding a *second* account end one poll tick in —
 * the first account was already there, so the card lost the user code and the
 * "open the page" button within ~2s and the poller stopped, leaving a login
 * that finished in the browser invisible until the page was reloaded.
 * @param status - the provider's last reported state.
 * @returns true when no login attempt is running for the provider.
 */
export function attemptSettled(status) {
    return !status.busy;
}
/**
 * The Subscriptions settings page component.
 * @param props - the slot inject face ({@link SubscriptionsSectionInjected}).
 * @returns the section body, or a notice while the RPC face is absent.
 */
export function SubscriptionsSection(props) {
    if (!props.rpc)
        return _jsx("p", { style: styles.intro, children: (props.t ?? fallbackTranslate)('unavailable') });
    let preview = previews.get(props.rpc);
    if (!preview) {
        preview = { key: ++nextPreviewKey };
        previews.set(props.rpc, preview);
    }
    return _jsx(ConnectedSettings, { ...props, rpc: props.rpc, preview: preview }, preview.key);
}
function ConnectedSettings(props) {
    const { preview } = props;
    const quotaMode = useQuotaDisplayMode();
    const quotaNow = useQuotaClock();
    const { rpc, hideUsageHint = false, embedded = false, close, openUsageDashboard } = props;
    const t = props.t ?? fallbackTranslate;
    // Settings → Subscriptions must stay a way into the dashboard once the
    // sidebar launcher is hidden; the shell owns the Settings dialog, so the
    // section closes it after asking the layout service for the page.
    const openDashboard = openUsageDashboard === undefined || embedded
        ? undefined
        : () => {
            openUsageDashboard();
            close?.();
        };
    const [statuses, setStatuses] = useState(pendingStatuses);
    // Undefined until a status snapshot arrives or the user chooses a tab.
    const [selectedProvider, setSelectedProvider] = useState();
    const tabIdPrefix = useId();
    const tabRefs = useRef({});
    const focusToRestore = useRef(null);
    useLayoutEffect(() => {
        const previous = focusToRestore.current;
        focusToRestore.current = null;
        if (!previous || (document.activeElement !== document.body && document.activeElement !== previous.element))
            return;
        if (previous.element.isConnected)
            previous.element.focus();
        else
            tabRefs.current[previous.provider]?.focus();
    }, [statuses]);
    const statusPending = statuses === pendingStatuses;
    const previousStatuses = statusPending ? preview.providers : undefined;
    const showingPreview = previousStatuses !== undefined;
    const displayedStatuses = previousStatuses ?? statuses;
    const sortedProviders = sortedSubscriptionProviders(displayedStatuses);
    const activeProvider = selectedProvider ?? sortedProviders[0].id;
    const [errors, setErrors] = useState({});
    const [manualDrafts, setManualDrafts] = useState({
        codex: '', claude: '', grok: '', copilot: '', 'google-ai-ultra': '', kimi: '', glm: '', qwen: '', muse: '',
    });
    /** Qwen 千问AI平台 inference key draft; saved through the saveKey endpoint. */
    const [qwenKeyDraft, setQwenKeyDraft] = useState('');
    /**
     * Refusals of the paste box, kept apart from `errors`: the poll that runs for
     * as long as the attempt is pending wipes every `errors` line within two
     * seconds, and the paste box is exactly where the person is reading.
     */
    const [manualErrors, setManualErrors] = useState({});
    const [manualBusy, setManualBusy] = useState({});
    /** Providers with a paste in flight; a ref so a double click in one tick is still caught. */
    const manualInflightRef = useRef(new Set());
    /**
     * The paste-in import form (Claude "Import token", Codex "Import API key"):
     * which card has it open, the pasted text, a request in flight, and the last refusal.
     */
    const [tokenForm, setTokenForm] = useState();
    const [tokenDraft, setTokenDraft] = useState('');
    const [tokenBusy, setTokenBusy] = useState(false);
    const [tokenError, setTokenError] = useState(undefined);
    /**
     * Device-flow codes this page learned from its own `login` answers, shown
     * while the attempt polls. The server reports the live attempt in `status`
     * too, so a reloaded page keeps the card; this only spares the first paint
     * after the click and is dropped once the attempt settles.
     */
    const [deviceCodes, setDeviceCodes] = useState({});
    const [copiedCode, setCopiedCode] = useState(undefined);
    /** Usage snapshots keyed `${provider}:${accountKey}` — every account tracks its own windows. */
    const [usages, setUsages] = useState({});
    const [usageErrors, setUsageErrors] = useState({});
    const [usageLoading, setUsageLoading] = useState({});
    const [resetConfirmation, setResetConfirmation] = useState();
    const [resetBusy, setResetBusy] = useState(false);
    const [resetAcknowledged, setResetAcknowledged] = useState(false);
    const [resetMessage, setResetMessage] = useState('');
    const [resetAccount, setResetAccount] = useState();
    const resetDialogRef = useRef(null);
    useEffect(() => {
        if (resetConfirmation)
            resetDialogRef.current?.showModal();
        else
            resetDialogRef.current?.close();
    }, [resetConfirmation]);
    const resetInflight = useRef(false);
    const mountedRef = useRef(true);
    const pollersRef = useRef(new Map());
    /** Accounts with a `usage` call in flight; guards the auto-fetch effect against re-entry. */
    const usageInflightRef = useRef(new Set());
    const linkedUsageRetries = useRef(new Set());
    /** Proxy config as last answered by `proxyGet`/`proxySet`. */
    const [proxy, setProxy] = useState(undefined);
    const [proxyLoadError, setProxyLoadError] = useState(undefined);
    /** Proxy dialog state (draft fields; the password never pre-fills). */
    const [proxyOpen, setProxyOpen] = useState(false);
    const [managedProvider, setManagedProvider] = useState();
    const [proxyEnabled, setProxyEnabled] = useState(false);
    const [proxyAuto, setProxyAuto] = useState(false);
    const [proxyUrl, setProxyUrl] = useState('');
    const [proxyUsername, setProxyUsername] = useState('');
    const [proxyPassword, setProxyPassword] = useState('');
    const [proxyClearPassword, setProxyClearPassword] = useState(false);
    const [proxyBypass, setProxyBypass] = useState('');
    const [proxySaving, setProxySaving] = useState(false);
    const [proxyTesting, setProxyTesting] = useState(false);
    const [proxyMessage, setProxyMessage] = useState(undefined);
    const [proxyTestResult, setProxyTestResult] = useState(undefined);
    const [poolCooldown, setPoolCooldown] = useState();
    // A status poll started before a successful save may return the previous setting.
    const cooldownRevision = useRef(0);
    const [poolCooldownBusy, setPoolCooldownBusy] = useState(false);
    const [poolCooldownFailed, setPoolCooldownFailed] = useState(false);
    const togglePoolCooldown = useCallback(async (enabled) => {
        if (rpc === undefined)
            return;
        setPoolCooldownBusy(true);
        setPoolCooldownFailed(false);
        try {
            const result = await callSubscriptionsAuth(rpc, 'setPoolCooldown', { enabled });
            cooldownRevision.current++;
            setPoolCooldown(result.cooldown);
        }
        catch {
            setPoolCooldownFailed(true);
        }
        finally {
            setPoolCooldownBusy(false);
        }
    }, [rpc]);
    const setProviderError = useCallback((provider, message) => {
        if (!mountedRef.current)
            return;
        setErrors((prev) => {
            const next = { ...prev };
            if (message === undefined)
                delete next[provider];
            else
                next[provider] = message;
            return next;
        });
    }, []);
    const setManualError = useCallback((provider, message) => {
        if (!mountedRef.current)
            return;
        setManualErrors((prev) => {
            const next = { ...prev };
            if (message === undefined)
                delete next[provider];
            else
                next[provider] = message;
            return next;
        });
    }, []);
    const stopPolling = useCallback((provider) => {
        const poller = pollersRef.current.get(provider);
        if (poller !== undefined) {
            clearInterval(poller);
            pollersRef.current.delete(provider);
        }
    }, []);
    /** Refetch every provider's status; stop a provider's poller once its attempt settles. */
    const refresh = useCallback(async () => {
        if (rpc === undefined)
            return;
        const revision = cooldownRevision.current;
        let response;
        try {
            response = await callSubscriptionsAuth(rpc, 'status', {});
        }
        catch (error) {
            // A failed poll must not kill the page; busy providers keep polling and
            // the action paths report their own errors. But staying silent turns a
            // persistent failure into an endless "Checking…" — show it instead.
            const message = error instanceof Error ? error.message : String(error);
            if (!mountedRef.current)
                return;
            delete preview.providers;
            for (const { id } of PROVIDERS)
                setProviderError(id, message);
            return;
        }
        if (!mountedRef.current)
            return;
        const focused = document.activeElement;
        const provider = focused instanceof HTMLElement ? focused.closest('[data-subscription-provider]')?.dataset.subscriptionProvider : undefined;
        focusToRestore.current = focused instanceof HTMLElement && provider ? { element: focused, provider } : null;
        preview.providers = response.providers;
        setStatuses(response.providers);
        if (revision === cooldownRevision.current)
            setPoolCooldown(response.poolCooldown);
        setSelectedProvider(current => current ?? sortedSubscriptionProviders(response.providers)[0].id);
        // The poll recovered: drop any error line a previous failed poll left.
        for (const { id } of PROVIDERS)
            setProviderError(id, undefined);
        for (const { id } of PROVIDERS) {
            const status = response.providers[id];
            // Only a settled attempt stops the loop: an account the provider already
            // served says nothing about the second one the user is authorizing now.
            if (status !== undefined && attemptSettled(status)) {
                stopPolling(id);
                // The attempt settled (success, timeout, or cancel): drop the code card.
                setDeviceCodes((prev) => {
                    if (prev[id] === undefined)
                        return prev;
                    const next = { ...prev };
                    delete next[id];
                    return next;
                });
            }
        }
    }, [rpc, preview, stopPolling, setProviderError]);
    const startPolling = useCallback((provider) => {
        if (pollersRef.current.has(provider))
            return;
        pollersRef.current.set(provider, setInterval(() => { void refresh(); }, POLL_INTERVAL_MS));
    }, [refresh]);
    // Initial load; every busy provider (e.g. an attempt started before a page
    // reload) resumes polling. Teardown clears pollers and the mounted guard.
    useEffect(() => {
        mountedRef.current = true;
        void refresh().then(() => {
            if (!mountedRef.current)
                return;
            setStatuses((current) => {
                for (const { id } of PROVIDERS) {
                    if (current[id]?.busy === true)
                        startPolling(id);
                }
                return current;
            });
        });
        return () => {
            mountedRef.current = false;
            for (const poller of pollersRef.current.values())
                clearInterval(poller);
            pollersRef.current.clear();
        };
    }, [refresh, startPolling]);
    const loadUsage = useCallback(async (provider, account, force = false) => {
        const key = `${provider}:${account}`;
        if (rpc === undefined || usageInflightRef.current.has(key))
            return;
        usageInflightRef.current.add(key);
        setUsageLoading(prev => ({ ...prev, [key]: true }));
        try {
            const usage = await callSubscriptionsAuth(rpc, 'usage', { provider, account, ...force ? { force: true } : {} });
            if (!mountedRef.current)
                return;
            setUsages(prev => ({ ...prev, [key]: usage }));
            setUsageErrors((prev) => {
                const next = { ...prev };
                delete next[key];
                return next;
            });
        }
        catch (error) {
            if (mountedRef.current)
                setUsageErrors(prev => ({ ...prev, [key]: messageOf(error) }));
        }
        finally {
            usageInflightRef.current.delete(key);
            if (mountedRef.current)
                setUsageLoading(prev => ({ ...prev, [key]: false }));
        }
    }, [rpc]);
    // Synchronize existing telemetry without polling providers or invoking routing.
    useEffect(() => {
        if (!rpc)
            return;
        const sync = (key, usage) => {
            const live = PROVIDERS.some(({ id }) => statuses[id]?.accounts.some(account => `${id}:${account.key}` === key));
            if (!live)
                return;
            setUsages(previous => ({ ...previous, [key]: usage }));
            if (!usage.refreshFailed)
                setUsageErrors(previous => {
                    const next = { ...previous };
                    delete next[key];
                    return next;
                });
        };
        const focus = () => {
            for (const { id } of PROVIDERS)
                for (const account of statuses[id]?.accounts ?? []) {
                    const key = `${id}:${account.key}`;
                    const usage = readUsageCache(rpc, key);
                    if (usage)
                        sync(key, usage);
                }
        };
        const unsubscribe = subscribeUsage(rpc, sync);
        focus();
        window.addEventListener('focus', focus);
        return () => { unsubscribe(); window.removeEventListener('focus', focus); };
    }, [rpc, statuses]);
    async function prepareReset(account) {
        if (!rpc || resetInflight.current)
            return;
        resetInflight.current = true;
        setResetBusy(true);
        setResetAccount(account);
        setResetConfirmation(undefined);
        setResetMessage('');
        try {
            const result = await callSubscriptionsAuth(rpc, 'prepareReset', { account });
            setResetAcknowledged(false);
            setResetConfirmation({ ...result, account });
        }
        catch (error) {
            setResetMessage(messageOf(error));
        }
        finally {
            resetInflight.current = false;
            setResetBusy(false);
        }
    }
    async function consumeReset() {
        if (!rpc || !resetConfirmation || !resetAcknowledged || resetInflight.current)
            return;
        const { account, ticket } = resetConfirmation;
        resetInflight.current = true;
        setResetBusy(true);
        setResetConfirmation(undefined);
        try {
            const result = await callSubscriptionsAuth(rpc, 'consumeReset', { account, ticket });
            setResetMessage(t(resetConsumeMessageKey(result)));
        }
        catch (error) {
            setResetMessage(messageOf(error));
        }
        finally {
            await loadUsage('codex', account, true);
            resetInflight.current = false;
            setResetBusy(false);
        }
    }
    // Fetch usage once an account is logged in; drop the snapshots of accounts
    // that vanished so a re-login refetches. A failed lookup does not auto-retry
    // — the per-account Refresh button is the retry path.
    useEffect(() => {
        if (rpc === undefined)
            return;
        const live = new Set();
        const retried = linkedUsageRetries.current;
        for (const { id } of PROVIDERS) {
            for (const account of statuses[id]?.accounts ?? []) {
                const key = `${id}:${account.key}`;
                live.add(key);
                const usage = usages[key];
                if (takeLinkedUsageRetry(retried, key, account, usage, usageInflightRef.current.has(key))) {
                    void loadUsage(id, account.key, true);
                }
                else if (usage === undefined && usageErrors[key] === undefined) {
                    void loadUsage(id, account.key);
                }
            }
        }
        for (const key of retried)
            if (!live.has(key))
                retried.delete(key);
        setUsages(prev => dropStale(prev, live));
        setUsageErrors(prev => dropStale(prev, live));
    }, [rpc, statuses, usages, usageErrors, loadUsage]);
    const login = useCallback(async (provider, method, account) => {
        if (rpc === undefined)
            return;
        setProviderError(provider, undefined);
        setManualError(provider, undefined);
        try {
            const response = await callSubscriptionsAuth(rpc, 'login', {
                provider,
                ...method === undefined ? {} : { method },
                ...account === undefined ? {} : { account },
            });
            if (typeof response.authorizeUrl === 'string' && response.authorizeUrl === '') {
                // Instant login (e.g. imported from Claude Code credentials)
                await refresh();
                return;
            }
            if (typeof response.authorizeUrl !== 'string') {
                throw new SubscriptionsAuthError(t('loginMissingUrl'));
            }
            if (!mountedRef.current)
                return;
            // Optimistic busy so Cancel and the manual fallback appear before the first poll tick.
            setStatuses(prev => ({
                ...prev,
                [provider]: { accounts: prev[provider]?.accounts ?? [], ...prev[provider], busy: true },
            }));
            if (typeof response.userCode === 'string' && response.userCode.length > 0) {
                // Device flow: show the code card instead of opening the page blind —
                // the user copies the code first, then opens the verification page.
                setDeviceCodes(prev => ({ ...prev, [provider]: { userCode: response.userCode, verificationUrl: response.authorizeUrl } }));
            }
            else {
                window.open(response.authorizeUrl, '_blank', 'noopener');
            }
            startPolling(provider);
        }
        catch (error) {
            setProviderError(provider, messageOf(error));
        }
    }, [rpc, t, setProviderError, setManualError, startPolling]);
    const cancel = useCallback(async (provider) => {
        if (rpc === undefined)
            return;
        stopPolling(provider);
        setManualError(provider, undefined);
        try {
            await callSubscriptionsAuth(rpc, 'cancel', { provider });
        }
        catch (error) {
            setProviderError(provider, messageOf(error));
        }
        await refresh();
    }, [rpc, stopPolling, setProviderError, setManualError, refresh]);
    const submitManual = useCallback(async (provider) => {
        if (rpc === undefined || manualInflightRef.current.has(provider))
            return;
        const input = manualDrafts[provider].trim();
        if (input === '')
            return;
        manualInflightRef.current.add(provider);
        setManualBusy(prev => ({ ...prev, [provider]: true }));
        setProviderError(provider, undefined);
        setManualError(provider, undefined);
        try {
            await callSubscriptionsAuth(rpc, 'manual', { provider, input });
            if (mountedRef.current)
                setManualDrafts(prev => ({ ...prev, [provider]: '' }));
        }
        catch (error) {
            setManualError(provider, messageOf(error));
        }
        finally {
            manualInflightRef.current.delete(provider);
            if (mountedRef.current)
                setManualBusy(prev => ({ ...prev, [provider]: false }));
        }
        await refresh();
    }, [rpc, manualDrafts, setProviderError, setManualError, refresh]);
    const openTokenForm = useCallback((provider) => {
        setTokenError(undefined);
        setTokenDraft('');
        setTokenForm(provider);
    }, []);
    const closeTokenForm = useCallback(() => {
        setTokenForm(undefined);
        setTokenDraft('');
        setTokenError(undefined);
    }, []);
    /** Import the pasted token or API key as an account; the form stays open, with the reason, when it is refused. */
    const submitToken = useCallback(async () => {
        if (rpc === undefined || tokenBusy || tokenForm === undefined)
            return;
        const token = tokenDraft.trim();
        if (token === '')
            return;
        setTokenBusy(true);
        setTokenError(undefined);
        try {
            await callSubscriptionsAuth(rpc, 'importToken', { provider: tokenForm, token });
            if (mountedRef.current)
                closeTokenForm();
            await refresh();
        }
        catch (error) {
            if (mountedRef.current)
                setTokenError(messageOf(error));
        }
        finally {
            if (mountedRef.current)
                setTokenBusy(false);
        }
    }, [rpc, tokenBusy, tokenForm, tokenDraft, closeTokenForm, refresh]);
    const saveQwenKey = useCallback(async () => {
        if (rpc === undefined)
            return;
        const key = qwenKeyDraft.trim();
        if (key === '')
            return;
        setProviderError('qwen', undefined);
        try {
            await callSubscriptionsAuth(rpc, 'saveKey', { provider: 'qwen', key });
            if (mountedRef.current)
                setQwenKeyDraft('');
            await refresh();
        }
        catch (error) {
            setProviderError('qwen', messageOf(error));
        }
    }, [rpc, qwenKeyDraft, setProviderError, refresh]);
    const logout = useCallback(async (provider, account, display, name, revoke = false) => {
        if (rpc === undefined)
            return;
        if (!window.confirm(t(revoke ? 'googleDisconnectConfirm' : 'logoutAccountConfirm', { provider: name, account: display })))
            return;
        setProviderError(provider, undefined);
        try {
            const result = await callSubscriptionsAuth(rpc, 'logout', { provider, account, ...(revoke ? { revoke } : {}) });
            if (result.warning)
                setProviderError(provider, t('googleDisconnectWarning'));
        }
        catch (error) {
            setProviderError(provider, messageOf(error));
        }
        await refresh();
    }, [rpc, t, setProviderError, refresh]);
    const setDefault = useCallback(async (provider, account) => {
        if (rpc === undefined)
            return;
        setProviderError(provider, undefined);
        try {
            await callSubscriptionsAuth(rpc, 'setDefault', { provider, account });
        }
        catch (error) {
            setProviderError(provider, messageOf(error));
        }
        await refresh();
    }, [rpc, setProviderError, refresh]);
    const copyDeviceCode = useCallback((provider, userCode) => {
        void navigator.clipboard?.writeText(userCode).then(() => {
            if (!mountedRef.current)
                return;
            setCopiedCode(provider);
            setTimeout(() => {
                if (mountedRef.current) {
                    setCopiedCode(current => current === provider ? undefined : current);
                }
            }, 1500);
        }).catch(() => undefined);
    }, []);
    // Proxy configuration: load once on mount; the dialog drives proxySet/proxyTest.
    useEffect(() => {
        if (rpc === undefined)
            return;
        let alive = true;
        void callSubscriptionsAuth(rpc, 'proxyGet', {}).then((view) => {
            if (!alive)
                return;
            preview.proxy = proxySummary(view);
            setProxy(view);
            setProxyLoadError(undefined);
        }).catch((error) => {
            if (alive) {
                delete preview.proxy;
                setProxyLoadError(messageOf(error));
            }
        });
        return () => { alive = false; };
    }, [rpc, preview]);
    useEffect(() => {
        if (!proxyOpen)
            return;
        const onKey = (event) => {
            if (event.key === 'Escape')
                setProxyOpen(false);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [proxyOpen]);
    const openProxyDialog = useCallback(() => {
        if (proxy === undefined)
            return;
        setProxyAuto(proxy.mode === 'auto');
        setProxyEnabled(proxy.enabled);
        setProxyUrl(proxy.url);
        setProxyUsername(proxy.username ?? '');
        setProxyPassword('');
        setProxyClearPassword(false);
        setProxyBypass(proxy.bypass.join(', '));
        setProxyMessage(undefined);
        setProxyTestResult(undefined);
        setProxyOpen(true);
    }, [proxy]);
    const saveProxy = useCallback(async () => {
        if (rpc === undefined)
            return;
        setProxySaving(true);
        setProxyMessage(undefined);
        try {
            const mode = proxyAuto ? 'auto' : proxyEnabled ? 'manual' : 'off';
            const view = await callSubscriptionsAuth(rpc, 'proxySet', {
                mode,
                enabled: mode !== 'off',
                url: proxyUrl.trim(),
                username: proxyUsername,
                ...proxyClearPassword ? { password: null } : proxyPassword !== '' ? { password: proxyPassword } : {},
                bypass: proxyBypass.split(/[,\n]/).map(entry => entry.trim()).filter(entry => entry !== ''),
            });
            preview.proxy = proxySummary(view);
            setProxy(view);
            setProxyLoadError(undefined);
            setProxyMessage({ tone: 'success', text: t('proxySaved') });
            setProxyOpen(false);
        }
        catch (error) {
            setProxyMessage({ tone: 'error', text: t('proxySaveFailed', { message: messageOf(error) }) });
        }
        finally {
            setProxySaving(false);
        }
    }, [rpc, preview, proxyAuto, proxyEnabled, proxyUrl, proxyUsername, proxyPassword, proxyClearPassword, proxyBypass, t]);
    const testProxy = useCallback(async () => {
        if (rpc === undefined || proxyTesting)
            return;
        setProxyTesting(true);
        setProxyTestResult(undefined);
        try {
            // Test the dialog's current inputs (they do not need to be saved first);
            // the host builds a throwaway agent for the probe.
            // In auto mode there is no URL to draft: probe the stored config, whose
            // route the host resolves through the operating system.
            setProxyTestResult(await callSubscriptionsAuth(rpc, 'proxyTest', proxyAuto
                ? {}
                : {
                    proxy: {
                        url: proxyUrl.trim(),
                        ...proxyUsername.trim() !== '' ? { username: proxyUsername.trim() } : {},
                        ...proxyPassword !== '' ? { password: proxyPassword } : {},
                    },
                }));
        }
        catch (error) {
            setProxyTestResult({ ok: false, viaProxy: false, error: messageOf(error) });
        }
        finally {
            setProxyTesting(false);
        }
    }, [rpc, proxyTesting, proxyAuto, proxyUrl, proxyUsername, proxyPassword]);
    const displayedProxy = proxy ?? preview.proxy;
    const providerPanels = sortedProviders.map(({ id, name }) => {
        const status = displayedStatuses[id];
        const busy = status?.busy === true;
        const deviceCode = pendingDeviceCode(status, deviceCodes[id]);
        const accounts = status?.accounts ?? [];
        return (_jsx("div", { role: "tabpanel", "data-subscription-provider": id, id: `${tabIdPrefix}-panel-${id}`, "aria-labelledby": `${tabIdPrefix}-tab-${id}`, hidden: activeProvider !== id, tabIndex: 0, children: _jsxs("fieldset", { disabled: statusPending, "aria-busy": statusPending && errors[id] === undefined, className: "dsh-subscription-settings-card", style: { ...styles.card, minWidth: 0, margin: 0 }, children: [_jsxs("div", { className: "dsh-subscription-provider-header", children: [_jsxs("div", { className: "dsh-subscription-provider-identity", children: [_jsxs("div", { style: { ...styles.cardHeader, flexWrap: 'wrap' }, children: [_jsx("span", { style: { ...styles.dot, background: dotColor(status) } }), _jsx("span", { style: styles.name, children: status?.displayName || name }), status?.displayName && _jsx("small", { style: styles.statusLine, children: name }), _jsx(ClientVersionTag, { clientVersion: status?.clientVersion, t: t })] }), _jsxs("p", { style: styles.statusLine, children: [statusText(t, status), showingPreview && ` · ${t('checking')}`] })] }), _jsxs("div", { className: "dsh-subscription-provider-actions", children: [!busy && id !== 'qwen' && accounts.length === 0 && (_jsx("button", { type: "button", onClick: () => { void login(id); }, children: t('login') })), !busy && accounts.length > 0 && id === 'claude' && (_jsxs(_Fragment, { children: [_jsxs("div", { className: "dsh-subscription-add-account", children: [_jsx(SettingHelp, { title: t('addAccountOAuth'), hint: t('addAccountHint'), t: t }), _jsxs("button", { type: "button", onClick: () => { void login(id, 'oauth'); }, children: [_jsx(ProviderActionIcon, { icon: "add" }), t('addAccountOAuth')] })] }), _jsx("button", { type: "button", onClick: () => { void login(id, 'keychain'); }, children: t('addAccountKeychain') })] })), !busy && accounts.length > 0 && id !== 'claude' && id !== 'qwen' && (_jsxs("div", { className: "dsh-subscription-add-account", children: [_jsx(SettingHelp, { title: t('addAccount'), hint: t('addAccountHint'), t: t }), _jsxs("button", { type: "button", onClick: () => { void login(id); }, children: [_jsx(ProviderActionIcon, { icon: "add" }), t('addAccount')] })] })), !busy && isTokenImportProvider(id) && (_jsx("button", { type: "button", "aria-expanded": tokenForm === id, disabled: tokenBusy, onClick: () => { if (tokenForm === id)
                                            closeTokenForm();
                                        else
                                            openTokenForm(id); }, children: t(TOKEN_IMPORT_COPY[id].button) })), !busy && _jsxs("button", { type: "button", "aria-haspopup": "dialog", onClick: () => setManagedProvider({ id, name }), children: [_jsx(ProviderActionIcon, { icon: "manage" }), t('accountsManage')] }), busy && (_jsx("button", { type: "button", onClick: () => { void cancel(id); }, children: t('cancel') }))] })] }), !busy && id === 'qwen' && (_jsxs(_Fragment, { children: [_jsxs("div", { style: styles.manualRow, children: [_jsx("input", { type: "password", autoComplete: "off", style: styles.manualInput, value: qwenKeyDraft, placeholder: t('qwenKeyPlaceholder'), onChange: event => setQwenKeyDraft(event.target.value) }), _jsx("button", { type: "button", disabled: qwenKeyDraft.trim() === '', onClick: () => { void saveQwenKey(); }, children: accounts.length > 0 ? t('qwenKeyChange') : t('qwenKeySave') })] }), _jsx("p", { style: styles.statusLine, children: status?.quotaLinked === true ? t('qwenQuotaLinked') : t('qwenKeyHint') })] })), id === 'google-ai-ultra' && _jsx(GoogleOAuthSettings, { status: status, rpc: rpc, t: t, refresh: refresh }), status?.detail !== undefined && status.detail !== '' && (_jsx("p", { style: styles.statusLine, children: status.detail })), errors[id] !== undefined && _jsx("p", { style: styles.errorLine, children: errors[id] }), isTokenImportProvider(id) && tokenForm === id && !busy && (_jsxs("form", { style: styles.tokenForm, onSubmit: (event) => { event.preventDefault(); void submitToken(); }, children: [_jsx("p", { style: styles.statusLine, children: t(TOKEN_IMPORT_COPY[id].hint) }), _jsxs("div", { style: styles.manualRow, children: [_jsx("input", { type: "password", autoComplete: "new-password", autoFocus: true, spellCheck: false, style: styles.manualInput, "aria-label": t(TOKEN_IMPORT_COPY[id].button), value: tokenDraft, placeholder: t(TOKEN_IMPORT_COPY[id].placeholder), onChange: event => setTokenDraft(event.target.value) }), _jsx("button", { type: "submit", disabled: tokenBusy || tokenDraft.trim() === '', children: tokenBusy ? t('tokenImporting') : t('tokenImportSubmit') }), _jsx("button", { type: "button", disabled: tokenBusy, onClick: closeTokenForm, children: t('cancel') })] }), tokenError !== undefined && _jsx("p", { role: "alert", style: styles.errorLine, children: tokenError })] })), accounts.map((account) => {
                        const usageKey = `${id}:${account.key}`;
                        const usage = usages[usageKey] ?? (showingPreview ? readUsageCache(rpc, usageKey) : undefined);
                        const shownWindows = usage?.windows ?? [];
                        const usageError = usageErrors[usageKey];
                        const display = account.account ?? account.key;
                        const now = Date.now();
                        const sortedCredits = [...(usage?.resetCredits ?? [])].sort((a, b) => (a.expiresAt ?? Infinity) - (b.expiresAt ?? Infinity));
                        const balance = creditBalanceText(usage?.credits, t);
                        const resetCount = sortedCredits.length === 1 ? t('resetCreditAvailable') : t('resetCreditsAvailable', { count: sortedCredits.length });
                        const nextReset = resetActionTarget(sortedCredits, now);
                        const resetBlock = usage ? resetActionBlock(usage, now) : 'resetUseRefresh';
                        const resetDisabled = resetBusy || resetBlock !== undefined;
                        const showUsage = usage !== undefined || usageError !== undefined || usageLoading[usageKey] === true;
                        return (_jsxs("div", { style: styles.accountRow, children: [_jsxs("div", { style: styles.accountHeader, children: [_jsx("button", { type: "button", style: styles.starButton, title: account.isDefault ? t('defaultBadge') : t('setDefault'), onClick: () => {
                                                if (!account.isDefault)
                                                    void setDefault(id, account.key);
                                            }, children: account.isDefault ? '★' : '☆' }), _jsx("span", { style: styles.accountName, children: display }), account.plan !== undefined && (_jsx("span", { style: styles.usagePlan, children: account.plan })), account.staticToken === true && (_jsx("span", { style: styles.usagePlan, title: t('accountTokenHint'), children: t('accountTokenBadge') })), account.apiKey === true && (_jsx("span", { style: styles.usagePlan, title: t('accountApiKeyHint'), children: t('accountApiKeyBadge') })), account.expiresAt !== undefined && (_jsx("span", { style: styles.statusLine, children: t('accountExpires', { date: new Date(account.expiresAt).toLocaleString() }) })), _jsx(AccountAuthActions, { provider: id, account: account, busy: busy, t: t, onQuotaLogin: () => { void login('qwen', undefined, account.key); }, onLogout: revoke => { void logout(id, account.key, display, name, revoke); } })] }), showUsage && (_jsxs("div", { style: styles.usage, children: [_jsxs("div", { style: styles.usageHeader, children: [_jsx("span", { style: styles.usageTitle, children: t('usageTitle') }), usage?.plan !== undefined && (_jsx("span", { style: styles.usagePlan, children: t('usagePlan', { plan: usage.plan }) })), usage?.supported !== false && _jsx(ProviderRefreshButton, { label: t('usageRefresh'), disabled: usageLoading[usageKey] === true, onClick: () => { void loadUsage(id, account.key, true); } })] }), usage && usage.supported !== false && _jsx(UsageFreshness, { usage: usage, t: t }), usage?.supported === false && (_jsx("p", { style: styles.statusLine, children: t(account.staticToken === true ? 'usageTokenUnsupported'
                                                : account.apiKey === true ? 'usageApiKeyUnsupported'
                                                    : id === 'qwen' ? 'qwenUsageNote' : 'quotaUnsupported') })), usage === undefined && usageError === undefined && (_jsx("p", { style: styles.statusLine, children: t('usageLoading') })), usageError !== undefined && (_jsx("p", { style: styles.errorLine, children: t('usageError', { message: usageError }) })), id === 'muse' && usage?.windows !== undefined && usage.windows.length === 0 && (_jsx("p", { style: styles.statusLine, children: t('usageEmptyMuse') })), shownWindows.map((window, index) => {
                                            const percent = quotaPercent(window.usedPercent, quotaMode, window.kind);
                                            return (_jsxs("div", { style: styles.usageRow, children: [_jsxs("div", { style: styles.usageMeta, children: [_jsx("span", { children: usageWindowLabel(t, window) }), _jsxs("span", { style: { color: usageBarColor(window.usedPercent) }, children: [quotaText(window.usedPercent, quotaMode, t, window.kind), window.resetsAt !== undefined
                                                                        && ` · ${t('usageResets', { date: new Date(window.resetsAt).toLocaleString() })}${window.resetsAt <= quotaNow ? ` · ${t('quotaExpiredWindow')}` : ''}`] })] }), _jsx("div", { style: styles.usageTrack, "aria-hidden": true, children: _jsx("div", { style: { ...styles.usageFill, width: `${percent ?? 0}%`, background: usageBarColor(window.usedPercent) } }) })] }, index));
                                        }), id === 'google-ai-ultra' && usage && usageError === undefined && !quotaIsStale(usage)
                                            && _jsx(GoogleModelUsage, { models: usage.googleModelUsages, t: t }), (balance !== undefined || usage?.resetCredits !== undefined || (resetAccount === account.key && !!resetMessage)) && (_jsxs("div", { className: "subscriptions-credit-summary", style: styles.statusLine, children: [sortedCredits.length > 0 ? (_jsxs("details", { className: "subscriptions-reset-credits", children: [_jsxs("summary", { children: [balance !== undefined && _jsx("span", { children: balance }), _jsxs("span", { className: "subscriptions-reset-count", children: [_jsx("span", { children: resetCount }), _jsxs("span", { className: "subscriptions-reset-disclosure", children: [_jsx("span", { className: "subscriptions-reset-expand", children: t('modelsExpand') }), _jsx("span", { className: "subscriptions-reset-collapse", children: t('modelsCollapse') }), _jsx("svg", { "aria-hidden": "true", width: "12", height: "12", viewBox: "0 0 16 16", children: _jsx("path", { d: "m4 6 4 4 4-4", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", strokeLinejoin: "round" }) })] })] })] }), _jsx("div", { className: "subscriptions-reset-list", children: sortedCredits.map((credit, index) => (_jsxs("div", { className: "subscriptions-reset-row", children: [_jsx("span", { children: credit.expiresAt === undefined ? t('resetCreditExpiryUnknown') : t('resetCreditExpires', { date: new Date(credit.expiresAt).toLocaleString() }) }), id === 'codex' && credit === nextReset && (_jsx("button", { type: "button", "aria-disabled": resetDisabled, title: t(resetBusy ? 'resetUseChecking' : resetBlock ?? 'resetUseReady'), style: { height: 22, minHeight: 22, padding: '0 7px',
                                                                            opacity: resetDisabled ? 0.35 : 1, cursor: resetDisabled ? 'not-allowed' : 'pointer' }, onClick: () => { if (!resetDisabled)
                                                                            void prepareReset(account.key); }, children: resetBusy && resetAccount === account.key ? t('resetUseChecking') : t('resetUseButton') }))] }, credit.id?.trim() ? credit.id : index))) })] })) : (balance !== undefined || usage?.resetCredits !== undefined) && _jsxs("div", { className: "subscriptions-credit-line", children: [balance !== undefined && _jsx("span", { children: balance }), usage?.resetCredits !== undefined && _jsx("span", { className: "subscriptions-reset-count", children: resetCount })] }), resetAccount === account.key && resetMessage && _jsx("p", { role: "status", style: styles.statusLine, children: resetMessage })] })), usage?.resetCreditsError !== undefined && (_jsx("p", { style: styles.errorLine, children: t('resetCreditsError', { message: usage.resetCreditsError }) }))] }))] }, account.key));
                    }), busy && deviceCode !== undefined && (_jsxs("div", { style: styles.deviceCode, children: [_jsx("span", { style: styles.statusLine, children: t(id === 'muse' ? 'museDeviceCodePrompt' : 'deviceCodePrompt') }), _jsx("span", { style: styles.deviceCodeText, children: deviceCode.userCode }), _jsxs("div", { style: styles.actions, children: [_jsx("button", { type: "button", onClick: () => { copyDeviceCode(id, deviceCode.userCode); }, children: copiedCode === id ? t('deviceCodeCopied') : t('deviceCodeCopy') }), _jsx("button", { type: "button", onClick: () => { window.open(deviceCode.verificationUrl, '_blank', 'noopener'); }, children: t(id === 'muse' ? 'museDeviceCodeOpenPage' : 'deviceCodeOpenPage') })] })] })), busy && deviceCode === undefined && MANUAL_CALLBACK_PROVIDERS.has(id) && (_jsxs("details", { style: styles.manual, children: [_jsx("summary", { children: t(id === 'claude' ? 'manualSummaryClaude' : id === 'codex' ? 'manualSummaryCodex' : 'manualSummary') }), _jsxs("div", { style: styles.manualRow, children: [_jsx("input", { style: styles.manualInput, value: manualDrafts[id], placeholder: t(id === 'claude' ? 'manualPlaceholderClaude' : id === 'codex' ? 'manualPlaceholderCodex'
                                            : id === 'google-ai-ultra' ? 'googleCallbackHint' : 'manualPlaceholder'), onChange: event => setManualDrafts(prev => ({ ...prev, [id]: event.target.value })) }), _jsx("button", { type: "button", disabled: manualBusy[id] === true, onClick: () => { void submitManual(id); }, children: t('submit') })] }), manualErrors[id] !== undefined && _jsx("p", { role: "alert", style: styles.errorLine, children: manualErrors[id] })] }))] }) }, id));
    });
    const proxyCardNode = (_jsxs("div", { className: embedded ? 'dsh-subscription-settings-card' : undefined, style: embedded ? { ...styles.card, padding: '14px 16px', gap: 8 } : styles.proxyCard, children: [_jsxs("div", { style: styles.cardHeader, children: [_jsx("span", { style: {
                            ...styles.dot,
                            background: displayedProxy?.enabled === true
                                ? 'var(--dsw-alias-state-success-primary)'
                                : 'var(--dsw-alias-label-dimmed)',
                        } }), _jsx("span", { style: styles.name, children: t('proxyTitle') }), _jsx("button", { type: "button", style: { marginLeft: 'auto', flexShrink: 0 }, disabled: proxy === undefined, onClick: openProxyDialog, children: t('proxyConfigure') })] }), _jsx("p", { style: styles.statusLine, children: proxyStatusText(t, displayedProxy, proxyLoadError) })] }));
    const cooldownSetting = poolCooldown === undefined ? null : (_jsx(PoolCooldownSetting, { t: t, enabled: poolCooldown, busy: poolCooldownBusy || rpc === undefined, failed: poolCooldownFailed, onChange: togglePoolCooldown }));
    const providerTabsNode = (_jsx(SubscriptionTabs, { prefix: tabIdPrefix, label: t('providerTabs'), active: activeProvider, scrollLeftLabel: t('scrollProvidersLeft'), scrollRightLabel: t('scrollProvidersRight'), onSelect: setSelectedProvider, tabRefs: tabRefs, tabs: sortedProviders.map(({ id, name }) => {
            const status = displayedStatuses[id];
            const displayName = status?.displayName || name;
            return { key: id, id, label: displayName, provider: id,
                ariaLabel: displayName + ' — ' + statusText(t, status),
                content: _jsxs(_Fragment, { children: [_jsx("span", { "aria-hidden": "true", style: { ...styles.dot, background: dotColor(status) } }), displayName] }) };
        }) }));
    return (_jsxs("div", { className: embedded ? 'dsh-subscriptions-settings dsh-subscriptions-settings-embedded' : 'dsh-subscriptions-settings', style: embedded ? { ...styles.section, maxWidth: 'none', width: '100%' } : styles.section, children: [_jsx("style", { children: providerSettingsCss }), _jsx("p", { style: styles.intro, children: t('intro') }), !hideUsageHint && _jsx("p", { style: styles.statusLine, children: t('usageSettingsHint') }), embedded ? (_jsxs(_Fragment, { children: [_jsx("div", { className: "dsh-subscription-provider-area", children: providerTabsNode }), _jsxs("div", { className: "dsh-subscriptions-embedded-grid", children: [_jsx("div", { className: "dsh-subscriptions-embedded-main", children: providerPanels }), _jsxs("aside", { className: "dsh-subscriptions-embedded-aside", children: [_jsx(UsageBadgeDisplaySetting, { t: t, onOpenUsageDashboard: openDashboard }), cooldownSetting, proxyCardNode] })] })] })) : (_jsxs(_Fragment, { children: [_jsxs("div", { className: "dsh-subscription-provider-area", children: [providerTabsNode, providerPanels] }), _jsx("div", { style: styles.separator }), _jsx(UsageBadgeDisplaySetting, { t: t, onOpenUsageDashboard: openDashboard }), cooldownSetting, proxyCardNode] })), managedProvider && _jsx(ProviderAccountManager, { provider: managedProvider.id, name: managedProvider.name, rpc: rpc, t: t, accountsVersion: JSON.stringify((statuses[managedProvider.id]?.accounts ?? []).map(account => account.key).sort()), onClose: () => { setManagedProvider(undefined); void refresh(); } }), _jsx("style", { children: '.subscriptions-reset-dialog::backdrop { background: var(--dsw-alias-bg-mask-1, #0006); backdrop-filter: var(--dsw-mask-blur, none); }' }), _jsx("dialog", { ref: resetDialogRef, className: "subscriptions-reset-dialog", "aria-labelledby": "subscriptions-reset-title", onCancel: () => setResetConfirmation(undefined), onClose: () => setResetConfirmation(undefined), style: { ...styles.modal, display: resetConfirmation ? 'flex' : 'none', margin: 'auto', color: 'var(--dsw-alias-label-primary)' }, children: resetConfirmation && _jsxs(_Fragment, { children: [_jsx("h3", { id: "subscriptions-reset-title", style: { ...styles.modalTitle, margin: 0 }, children: t('resetUseConfirmTitle') }), _jsx("p", { style: { ...styles.statusLine, overflowWrap: 'anywhere' }, children: statuses.codex?.accounts.find(a => a.key === resetConfirmation.account)?.account ?? resetConfirmation.account }), resetConfirmationPercents(resetConfirmation).map(row => (_jsxs("div", { style: { ...styles.usageMeta, gap: 12 }, children: [_jsx("span", { children: t(row.labelKey) }), _jsx("strong", { children: quotaText(row.usedPercent, 'used', t) })] }, row.labelKey))), _jsx("div", { style: styles.usageMeta, children: _jsx("span", { children: resetConfirmation.creditExpiresAt === undefined ? t('resetCreditExpiryUnknown') : t('resetCreditExpires', { date: new Date(resetConfirmation.creditExpiresAt).toLocaleString() }) }) }), _jsx("p", { style: { ...styles.statusLine, margin: '4px 0' }, children: t(resetConfirmationWarningKey(resetConfirmation)) }), _jsxs("label", { style: { display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 12 }, children: [_jsx("input", { type: "checkbox", checked: resetAcknowledged, onChange: e => setResetAcknowledged(e.target.checked) }), t('resetUseAcknowledge')] }), _jsxs("div", { className: "dsh-subscription-dialog-actions", style: { ...styles.actions, justifyContent: 'flex-end', marginTop: 8 }, children: [_jsx("button", { type: "button", autoFocus: true, onClick: () => setResetConfirmation(undefined), children: t('cancel') }), _jsx("button", { type: "button", className: "dsh-subscription-primary", style: { opacity: resetAcknowledged ? 1 : 0.35, cursor: resetAcknowledged ? 'pointer' : 'not-allowed' }, disabled: !resetAcknowledged || resetBusy, onClick: () => { void consumeReset(); }, children: t('resetUseConfirm') })] })] }) }), proxyOpen && (_jsx("div", { style: styles.modalOverlay, onClick: () => setProxyOpen(false), children: _jsxs("div", { style: styles.modal, onClick: event => event.stopPropagation(), children: [_jsxs("div", { style: styles.modalHeader, children: [_jsx("span", { style: styles.modalTitle, children: t('proxyDialogTitle') }), _jsx("button", { type: "button", style: { marginLeft: 'auto' }, onClick: () => setProxyOpen(false), children: t('proxyDialogClose') })] }), _jsxs("label", { style: styles.proxyCheck, children: [_jsx("input", { type: "checkbox", checked: proxyAuto, onChange: event => setProxyAuto(event.target.checked) }), _jsx("span", { children: t('proxyAuto') })] }), _jsx("p", { style: styles.proxyHint, children: t('proxyAutoHint') }), proxyAuto && proxy?.system !== undefined && (_jsx("p", { style: styles.proxyHint, children: proxy.system.found
                                ? t('proxyAutoDetected', { url: proxy.system.url ?? '' })
                                : t('proxyAutoNotFound', { source: proxy.system.source }) })), _jsxs("label", { style: { ...styles.proxyCheck, opacity: proxyAuto ? 0.5 : 1 }, children: [_jsx("input", { type: "checkbox", checked: proxyEnabled, disabled: proxyAuto, onChange: event => setProxyEnabled(event.target.checked) }), _jsx("span", { children: t('proxyEnabled') })] }), _jsxs("label", { style: styles.proxyField, children: [_jsx("span", { style: styles.proxyLabel, children: t('proxyUrl') }), _jsx("input", { style: styles.proxyInput, value: proxyUrl, disabled: proxyAuto, placeholder: t('proxyUrlPlaceholder'), onChange: event => setProxyUrl(event.target.value) }), _jsx("p", { style: styles.proxyHint, children: t('proxyUrlHint') })] }), _jsxs("label", { style: styles.proxyField, children: [_jsx("span", { style: styles.proxyLabel, children: t('proxyUsername') }), _jsx("input", { style: styles.proxyInput, value: proxyUsername, placeholder: t('proxyUsernamePlaceholder'), onChange: event => setProxyUsername(event.target.value) })] }), _jsxs("div", { style: styles.proxyField, children: [_jsx("span", { style: styles.proxyLabel, children: t('proxyPassword') }), _jsx("input", { type: "password", style: styles.proxyInput, value: proxyPassword, placeholder: t('proxyPasswordPlaceholder'), onChange: event => setProxyPassword(event.target.value) }), _jsxs("label", { style: styles.proxyCheck, children: [_jsx("input", { type: "checkbox", checked: proxyClearPassword, onChange: event => setProxyClearPassword(event.target.checked) }), _jsx("span", { children: t('proxyClearPassword') })] })] }), _jsxs("label", { style: styles.proxyField, children: [_jsx("span", { style: styles.proxyLabel, children: t('proxyBypass') }), _jsx("input", { style: styles.proxyInput, value: proxyBypass, placeholder: t('proxyBypassPlaceholder'), onChange: event => setProxyBypass(event.target.value) }), _jsx("p", { style: styles.proxyHint, children: t('proxyBypassHint') })] }), _jsx("p", { style: styles.proxyHint, children: t('proxyNote') }), proxyMessage !== undefined && (_jsx("p", { style: { ...styles.proxyMessage, color: messageColor(proxyMessage.tone) }, children: proxyMessage.text })), proxyTestResult !== undefined && (_jsx("p", { style: {
                                ...styles.proxyMessage,
                                color: proxyTestResult.ok
                                    ? 'var(--dsw-alias-state-success-primary)'
                                    : 'var(--dsw-alias-state-error-primary)',
                            }, children: proxyTestResult.ok
                                ? (proxyTestResult.viaProxy
                                    ? t('proxyTestOk', { status: String(proxyTestResult.status), ms: String(proxyTestResult.latencyMs) })
                                    : t('proxyTestOkDirect', { status: String(proxyTestResult.status), ms: String(proxyTestResult.latencyMs) }))
                                : t('proxyTestFail', { message: proxyTestResult.error ?? '' }) })), _jsxs("div", { className: "dsh-subscription-dialog-actions", style: styles.proxyActions, children: [_jsx("button", { type: "button", disabled: proxyTesting, onClick: () => { void testProxy(); }, children: proxyTesting ? t('proxyTesting') : t('proxyTest') }), _jsx("button", { type: "button", className: "dsh-subscription-primary", disabled: proxySaving, onClick: () => { void saveProxy(); }, children: proxySaving ? t('proxySaving') : t('proxySave') }), _jsx("button", { type: "button", onClick: () => setProxyOpen(false), children: t('proxyCancel') })] })] }) }))] }));
}
