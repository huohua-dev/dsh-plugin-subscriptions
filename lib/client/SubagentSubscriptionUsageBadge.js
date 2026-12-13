import { jsx as _jsx } from "react/jsx-runtime";
import { SubscriptionUsageBadge } from './SubscriptionUsageBadge.js';
/**
 * Use the last route reported in the latest turn-tail's tokenUsage.routes.
 * Chat omits routes if any attempt lacks a route. Never fall back to an older turn.
 */
export function latestSubagentSubscriptionModel(chat) {
    if (typeof chat !== 'object' || chat === null || !('nodes' in chat))
        return undefined;
    const nodes = chat.nodes;
    if (!nodes || typeof nodes.values !== 'function')
        return undefined;
    let latest;
    for (const node of nodes.values()) {
        if (node.kind === 'turn-tail' && (!latest || node.anchorSeq > latest.anchorSeq))
            latest = node;
    }
    if (!latest || typeof latest.data !== 'object' || latest.data === null
        || !('tokenUsage' in latest.data))
        return undefined;
    const usage = latest.data.tokenUsage;
    if (typeof usage !== 'object' || usage === null || !('routes' in usage)
        || !Array.isArray(usage.routes))
        return undefined;
    const routes = usage.routes;
    const route = routes.at(-1);
    if (!route || typeof route !== 'object' || !('provider' in route)
        || !('model' in route) || typeof route.provider !== 'string'
        || route.provider.length === 0 || typeof route.model !== 'string' || route.model.length === 0)
        return undefined;
    return { provider: route.provider, model: route.model };
}
/** Only addressed or listed subagents need a chat subscription, whether one-shot or continuable. */
export function SubagentSubscriptionUsageBadge(props) {
    const { sessionId, useSession, useSessions } = props;
    const addressedChild = useSession(snapshot => snapshot.subagent != null);
    const listedChild = useSessions(state => state.byId[sessionId]?.origin === 'subagent');
    if (!addressedChild && !listedChild)
        return null;
    return _jsx(SubagentUsage, { ...props });
}
function SubagentUsage({ useConversation, rpc, t }) {
    // A primitive selector result stays equal across streaming updates to the same route.
    const key = useConversation(state => {
        const chat = state.views.get('chat');
        const model = latestSubagentSubscriptionModel(chat);
        return model === undefined ? undefined : JSON.stringify(model);
    });
    const selectedModel = key === undefined ? undefined : JSON.parse(key);
    return _jsx(SubscriptionUsageBadge, { ...(rpc === undefined ? {} : { rpc }), selectedModel: selectedModel, ...(t === undefined ? {} : { t }), headerPlacement: true });
}
