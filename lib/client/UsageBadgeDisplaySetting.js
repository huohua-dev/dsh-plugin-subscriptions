import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useId, useState } from 'react';
import { Button, Menu, Switch } from '@deepseek-ai/dsh-client-ui-primitives';
import * as primitives from '@deepseek-ai/dsh-client-ui-primitives';
import { hostIcon } from './host-icons.js';
import { SettingHelp } from './SettingHelp.js';
import { setSidebarEntry, setUsageBadgeMode, useSidebarEntry, useUsageBadgeMode, setQuotaDisplayMode, useQuotaDisplayMode, setUsageBadgeStyle, useUsageBadgeStyle, setBudgetTargetLine, useBudgetTargetLine, } from './usage-badge-preferences.js';
const Chevron = hostIcon(primitives, 'ChevronDownOutline');
function PreferenceMenu({ title, hint, value, options, onChange, t, trailing }) {
    const id = useId();
    const [open, setOpen] = useState(false);
    const selected = options.find(option => option.id === value);
    const anchor = (_jsxs(Button, { id: id, variant: "outline", style: { width: '100%', justifyContent: 'space-between' }, className: "dsh-subscription-native-control", "aria-label": selected ? `${t(title)} · ${t(selected.label)}` : t(title), "aria-haspopup": "menu", "aria-expanded": open, onClick: () => setOpen(previous => !previous), children: [selected && t(selected.label), _jsx(Chevron, {})] }));
    const menu = typeof document === 'undefined' ? anchor : (_jsx(Menu, { open: open, onClose: () => setOpen(false), items: options.map(option => ({
            id: option.id,
            // The host marks the selection with a decorative check icon only.
            label: option.id === value
                ? _jsxs(_Fragment, { children: [t(option.label), _jsxs("span", { style: styles.srOnly, children: [" ", t('preferenceSelected')] })] })
                : t(option.label),
        })), selectedId: value, portal: true, minWidthFromAnchor: true, onSelect: next => {
            setOpen(false);
            const option = options.find(candidate => candidate.id === next);
            if (option !== undefined)
                onChange(option.id);
        }, anchor: anchor }));
    return (_jsxs("div", { style: styles.field, children: [_jsxs("div", { style: styles.labelRow, children: [_jsx("label", { htmlFor: id, children: t(title) }), _jsx(SettingHelp, { title: t(title), hint: t(hint), t: t })] }), trailing === undefined ? menu : _jsxs("div", { style: styles.trailingRow, children: [_jsx("div", { style: styles.trailingMenu, children: menu }), trailing] })] }));
}
/** Browser-local display preference; never changes provider or account settings. */
export function UsageBadgeDisplaySetting({ t, onOpenUsageDashboard }) {
    const mode = useUsageBadgeMode();
    const quotaMode = useQuotaDisplayMode();
    const sidebarMode = useSidebarEntry();
    const styleMode = useUsageBadgeStyle();
    const budgetTargetEnabled = useBudgetTargetLine();
    const [failed, setFailed] = useState(false);
    const save = (write) => {
        try {
            write();
            setFailed(false);
        }
        catch (error) {
            if (!(error instanceof DOMException) || !['SecurityError', 'QuotaExceededError'].includes(error.name))
                throw error;
            setFailed(true);
        }
    };
    return (_jsxs("div", { className: "dsh-subscription-settings-card", style: styles.card, children: [_jsx(PreferenceMenu, { title: "usageBadgeDisplay", hint: "usageBadgeDisplayHint", value: mode, t: t, options: [{ id: 'recent', label: 'usageBadgeDisplayRecent' }, { id: 'hidden', label: 'usageBadgeDisplayHidden' }], onChange: value => save(() => setUsageBadgeMode(value)) }), mode !== 'hidden' && _jsxs(_Fragment, { children: [_jsx(PreferenceMenu, { title: "usageBadgeStyle", hint: "usageBadgeStyleHint", value: styleMode, t: t, options: [{ id: 'text', label: 'usageBadgeStyleText' }, { id: 'compact', label: 'usageBadgeStyleCompact' }], onChange: value => save(() => setUsageBadgeStyle(value)) }), styleMode === 'compact' && _jsxs("div", { style: styles.switchRow, children: [_jsxs("div", { style: styles.labelRow, children: [_jsx("span", { style: styles.switchLabel, children: t('budgetTargetTitle') }), _jsx(SettingHelp, { title: t('budgetTargetTitle'), hint: t('budgetTargetHint'), t: t })] }), _jsx(Switch, { checked: budgetTargetEnabled, label: t('budgetTargetTitle'), className: "dsh-subscription-native-control", title: t(budgetTargetEnabled ? 'budgetTargetOn' : 'budgetTargetOff'), onChange: next => save(() => setBudgetTargetLine(next)) })] })] }), _jsx(PreferenceMenu, { title: "quotaDisplay", hint: "quotaDisplayHint", value: quotaMode, t: t, options: [{ id: 'used', label: 'quotaUsed' }, { id: 'remaining', label: 'quotaRemaining' }], onChange: value => save(() => setQuotaDisplayMode(value)) }), _jsx(PreferenceMenu, { title: "sidebarEntry", hint: "sidebarEntryHint", value: sidebarMode, t: t, options: [{ id: 'shown', label: 'sidebarEntryShown' }, { id: 'hidden', label: 'sidebarEntryHidden' }], onChange: value => save(() => setSidebarEntry(value)), trailing: onOpenUsageDashboard === undefined ? undefined : (_jsx(Button, { type: "button", variant: "outline", className: "dsh-subscription-native-control", style: styles.openDashboard, onClick: onOpenUsageDashboard, children: t('openUsageDashboard') })) }), failed && _jsx("p", { role: "alert", style: { ...styles.hint, color: 'var(--dsw-alias-state-error-primary)' }, children: t('usageBadgeDisplaySaveFailed') })] }));
}
const styles = {
    srOnly: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap' },
    card: {
        border: '0.5px solid var(--dsw-alias-settings-card-stroke, var(--dsw-alias-border-l4))',
        borderRadius: 'var(--dsw-radius-xl, 20px)', background: 'var(--dsw-alias-settings-card-fill, var(--dsw-alias-bg-layer-2))',
        padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 12,
    },
    field: { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 500, lineHeight: '20px' },
    labelRow: { display: 'flex', alignItems: 'center', gap: 4 },
    trailingRow: { display: 'flex', alignItems: 'center', gap: 8 },
    trailingMenu: { flex: '1 1 auto', minWidth: 0 },
    openDashboard: { whiteSpace: 'nowrap', flex: '0 0 auto' },
    switchRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, minHeight: 30 },
    switchLabel: { fontSize: 13, fontWeight: 500, lineHeight: '20px' },
    hint: { margin: 0, fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-label-tertiary)' },
};
