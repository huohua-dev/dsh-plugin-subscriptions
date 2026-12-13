# Account and model management

[中文](./account-management.zh.md) · [Documentation](./README.md)

Configure accounts and provider preferences in **Settings → Subscriptions → provider → Manage**. Edits stay in a local draft until saved; canceling discards them without writing to disk.

## Configuration options

- **Subscription display name / Model display name**: Customize the provider display name (used in the status-bar quota badge and subscription headings) and individual model names; leave blank to restore defaults. Display names are presentation-only and never act as routing or binding keys.
- **Alias**: Optional label such as "Personal" or "Work". Independent model entries display the alias while binding internally to the account's stable key; renaming an alias never breaks the binding.
- **Include in the LLM account pool**: Allows the account to participate in automatic pool scheduling for standard chat model entries. Enabled by default.
- **Pool model allowlist**: Restricts which models this account may serve in the pool. "Allow all models, including future models" (absent allowlist) follows all discovered models including future additions; an explicit selection restricts to the chosen list; an empty selection permits none.
- **Independent model entry**: Adds separate single-account entries to the model picker. Disabled by default; when enabled, those entries stay bound directly to that account without pool failover.
- **Proxy** (fork): a plain-text URL (`socks5://user:pass@host:port`, `socks5h://…`, `http://…`, `https://…`) shown and stored as typed, credentials included. Blank means the account follows the plugin-wide proxy. A configured proxy covers every request of that account — model calls, token refresh, usage lookups, model discovery and its tool calls — and is not subject to the plugin-wide bypass list. An unreachable proxy fails the request instead of silently going direct.
- **Test model fetch** (fork): one live model-list request for that account alone, using the proxy field as currently typed (saving not required), reported on the card. See [Testing one account's proxy](#testing-one-accounts-proxy).
- **Prompt cache lifetime (Claude only)**: Overrides the conversation prompt cache TTL to `5 minutes`, `1 hour`, or `Follow config`. Cache reads cost the same under either TTL, while 1-hour cache writes cost 2× base input (versus 1.25× for 5 minutes). Changes apply from the next turn after saving.
- **Google AI Ultra** uses the built-in Desktop OAuth client to sign in under **Settings → Subscriptions → Google AI Ultra**. To use a custom client, supply its ID and secret together in Settings, plugin config, or environment variables. Clearing the Settings override falls back to plugin config, then environment variables, then the built-in client. **Log out** clears the local session and leaves the Google grant active. **Disconnect** requests revocation at Google before clearing the local session. [OAuth configuration](./configuration-and-storage.md#googleaiultra-options)


## Work and personal account example

| Account | Alias | Include in automatic pool | Independent model entry |
|---|---|---|---|
| Personal account | Personal | On | Optional |
| Work account | Work | Off | On |

Standard model entries only use accounts enabled for automatic pooling. Selecting an independent model entry labeled "Work" routes exclusively to the work account; if the account is removed, its independent entry is turned off, credentials fail, or quota is exhausted, it will not silently fall back to the personal account.

## Scope and limitations

These controls govern the plugin's **LLM chat model routing** only and are not a session-wide privacy-isolation switch. Tools such as image generation, video generation, and X search retain their own account policies, and subagents explicitly selecting other models are not automatically bound to the same account. Do not rely solely on this setting when strict work/personal data isolation is required.

Provider-level **Edit model list** continues to manage model visibility, context windows, and tool toggles; account settings do not reset those preferences. The default-account star and the automatic-pool toggle are independent settings.

### Testing one account's proxy

Every account card has a **Test model fetch** button: one live model-list request for that account alone, reported on that card (model count and latency on success, the reason on failure). It answers one question per account — *can this account pull models through its own proxy?*

- **It tests what the field says, saving not required.** An unsaved proxy URL is used for the probe only, through a throwaway tunnel; live traffic keeps using the stored setting. A blank field means this probe deliberately takes no account proxy, so it exercises DSH's own network settings even when a proxy is saved.
- **One account per click.** No sibling account, pool, or session is touched, so a broken proxy on one account cannot be masked by another.
- **No cache, no fallback.** The probe is a real request: a cached or built-in catalog is never replayed as success, and the probe does not rewrite the saved model lists (those still refresh on the normal schedule, or via "Refresh model lists").
- **The answer is checkable.** Success reports the route actually used (account proxy vs DSH network settings) plus the model count and latency; a failure names the cause (`connect ECONNREFUSED`, an unsupported proxy scheme, a revoked login), so "the proxy is unreachable" is never confused with "the account is logged out".

A token that expired on its own is refreshed during the probe, exactly as a normal request would.
