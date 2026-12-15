import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useId } from 'react';
import { SettingHelp } from './SettingHelp.js';
/** The checkbox reflects the last setting confirmed by the server. */
export function PoolCooldownSetting({ t, enabled, busy, failed, onChange }) {
    const id = useId();
    return (_jsx("div", { className: "dsh-subscription-settings-card", style: styles.card, children: _jsxs("div", { style: styles.field, children: [_jsxs("div", { style: styles.labelRow, children: [_jsx("label", { htmlFor: id, children: t('poolCooldown') }), _jsx(SettingHelp, { title: t('poolCooldown'), hint: t('poolCooldownHint'), t: t })] }), _jsxs("label", { style: styles.switchRow, children: [_jsx("input", { id: id, type: "checkbox", checked: enabled, disabled: busy, onChange: event => { onChange(event.currentTarget.checked); } }), _jsx("span", { style: styles.hint, children: enabled ? t('poolCooldownOn') : t('poolCooldownOff') })] }), failed && _jsx("p", { role: "alert", style: { ...styles.hint, color: 'var(--dsw-alias-state-error-primary)' }, children: t('poolCooldownSaveFailed') })] }) }));
}
const styles = {
    card: {
        border: '0.5px solid var(--dsw-alias-settings-card-stroke, var(--dsw-alias-border-l4))',
        borderRadius: 'var(--dsw-radius-xl, 20px)', background: 'var(--dsw-alias-settings-card-fill, var(--dsw-alias-bg-layer-2))',
        padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 12,
    },
    field: { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 500, lineHeight: '20px' },
    labelRow: { display: 'flex', alignItems: 'center', gap: 4 },
    switchRow: { display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' },
    hint: { margin: 0, fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-label-tertiary)', fontWeight: 400 },
};
