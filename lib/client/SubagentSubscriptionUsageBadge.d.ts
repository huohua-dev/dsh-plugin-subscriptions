import type { PropsRuntime, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots';
import type { ModelSelection, SubscriptionUsageBadgeInjected } from './SubscriptionUsageBadge.js';
/**
 * Use the last route reported in the latest turn-tail's tokenUsage.routes.
 * Chat omits routes if any attempt lacks a route. Never fall back to an older turn.
 */
export declare function latestSubagentSubscriptionModel(chat: unknown): ModelSelection | undefined;
type HeaderProps = PropsRuntime<'conversation.session.header.utilities'> & Partial<Pick<SubscriptionUsageBadgeInjected, 'rpc'>> & Partial<PropsLocale<'settings.subscriptions'>>;
/** Only addressed or listed subagents need a chat subscription, whether one-shot or continuable. */
export declare function SubagentSubscriptionUsageBadge(props: HeaderProps): import("react").JSX.Element | null;
export {};
