import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import * as primitives from '@deepseek-ai/dsh-client-ui-primitives';
/**
 * The host tooltip, read by name at render time. Since DSH 0.2.3-alpha.2 the
 * primitives package root is an empty Host entry in Node (the values live
 * behind `/client` in the browser module table), so a named import would fail
 * to link outside the browser; a namespace read degrades to the native title
 * instead of crashing the Settings section.
 */
function hostTooltip() {
    const exports = primitives;
    return typeof exports.Tooltip === 'function' ? exports.Tooltip : undefined;
}
/** A separate button avoids nesting interactive help inside a control label. */
export function SettingHelp({ title, hint, t, portal = true }) {
    const Tooltip = hostTooltip();
    const button = (extra) => (_jsx("button", { type: "button", className: "dsh-subscription-setting-help", "aria-label": t('settingsHelpLabel', { setting: title }), ...extra, children: _jsxs("svg", { "aria-hidden": "true", width: "16", height: "16", viewBox: "0 0 16 16", fill: "none", children: [_jsx("circle", { cx: "8", cy: "8", r: "6.25", stroke: "currentColor", strokeWidth: "1.3" }), _jsx("path", { d: "M8 7v4M8 4.75v.1", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round" })] }) }));
    if (Tooltip === undefined)
        return button({ title: hint });
    return _jsx(Tooltip, { label: hint, side: "bottom", portal: portal, openOnClick: true, maxWidth: 340, children: button({}) });
}
