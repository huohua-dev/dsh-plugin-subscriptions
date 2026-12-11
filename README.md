# dsh-plugin-subscriptions [![Awesome DSH Plugin](https://awesome-dsh-plugin.com/badge.svg)](https://awesome-dsh-plugin.com)

English | [中文](README.zh.md)

Use your **ChatGPT (Codex)**, **Claude**, **Grok (X Premium)**, **GitHub Copilot**, **Google Antigravity**, and **Meta Muse Code** subscriptions as LLM providers in [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) — no API keys. Codex, Grok, and Antigravity log in via OAuth in the dsh web UI (Settings → Subscriptions), while Copilot and Muse Code use OAuth device flows (GitHub and Meta); Claude imports credentials from an existing Claude Code session when there is one (macOS Keychain or `~/.claude/.credentials.json`) and otherwise falls back to the same browser OAuth flow, so the Claude Code CLI is not required. Tokens live at `~/.dsh/plugins/subscriptions/auth.json` (mode 0600) and refresh automatically.

## Subscription and model display names

Open **Settings → Subscriptions → Manage** to set a subscription display name, or edit a model's display name under **Edit model list**. Both share the existing Save/Cancel actions; clearing a name or choosing Reset to default and saving restores the original name. Names are single-line text of up to 80 characters, stored per provider and model ID in `provider-settings.json`, and survive restarts and catalog refreshes. They only change presentation: provider IDs, model IDs, reasoning settings, and account routing remain unchanged. Existing account aliases continue to work independently.

Subscription display names also label provider groups in the native model picker. Saving a cleared name restores the provider's default group title.

## Antigravity model and effort selection

Antigravity now advertises one picker entry per effort group, using the same native model/effort controls as Codex. When supplied, `agentModelSorts` alone determines the selectable roster/order; only explicit Low/Medium/High variants present there are grouped. `tieredModelIds` category keys such as `pro` and `flashLite` are not model identities and do not expand the picker. Catalog `thinkingLevel` and `thinkingBudget` settings are preserved on the wire. Explicit Low/Medium/High suffixes in known model families provide a compatibility fallback for older catalogs; unrelated models are not merged by display name.

Group defaults prefer High, then Medium, then Low when no valid saved preference exists. Existing concrete model IDs remain callable. Account pools retain their existing conservative intersection of members' efforts. Refresh the model list after installing so older caches acquire roster metadata. Without roster metadata, legacy/internal filtering is best effort; exact parity with the official client requires checking the live account. See [verification notes](docs/issue180-testing.md).

Antigravity usage keeps explicitly reported shared limits from `retrieveUserQuotaSummary`. The Gemini group includes Argon; native two-group summaries report weekly and five-hour windows for Gemini and Claude/GPT. Account-wide shared quotas remain visible independently of model picker visibility. Settings and the composer dialog show remaining percentages with horizontal bars, without duplicating effort variants. Missing shared groups can supplement uncovered model quotas from `fetchAvailableModels`; a reset timestamp alone never establishes a cadence. Supplemental failures retain valid summaries; cancellation propagates.

## Demo

Settings → **Subscriptions**: per-provider login/logout, no API keys. Claude imports credentials from Claude Code when available and otherwise uses OAuth, as Codex and Grok always do (settings screenshots use demo accounts and catalog data):

![Subscriptions settings page](https://raw.githubusercontent.com/V1ki/dsh-plugin-subscriptions/main/docs/images/subscriptions.png)

Configure visibility, default reasoning effort, and context together in **Edit model list**, with shared Save and Cancel actions:

![Model settings](https://raw.githubusercontent.com/V1ki/dsh-plugin-subscriptions/main/docs/images/model-settings.png)

Configure image generation, video generation, and X search per provider. Tool switches apply only to sessions created after saving:

![Provider tools](https://raw.githubusercontent.com/V1ki/dsh-plugin-subscriptions/main/docs/images/provider-tools.png)

Logged-in providers join the session model picker with their live model catalogs:

![Model picker with subscription models](https://raw.githubusercontent.com/V1ki/dsh-plugin-subscriptions/main/docs/images/model-picker.png)

Models that advertise reasoning levels get an **Effort** selector in the same menu — Codex models, Grok 4.6 / 4.5, and Copilot's reasoning models (levels and defaults come from each provider's live catalog, not a hardcoded list; Copilot's `capabilities.supports.reasoning_effort` array is sent as `reasoning_effort` on chat completions and `reasoning.effort` on the Responses wire). Models listing both Copilot endpoints (gpt-5.4, gpt-5-mini) normally speak chat completions but reroute to `/responses` when a request combines function tools with an effort — Copilot rejects that combination on the chat wire:

![Reasoning effort selector](https://raw.githubusercontent.com/V1ki/dsh-plugin-subscriptions/main/docs/images/model-effort.png)

Codex models whose catalog advertises the fast tier (the codex CLI's fast mode) get a **Speed** toggle in the composer's tool row, next to the model selector — Standard or Fast (`service_tier: priority`), per session. The `/fast` slash command offers the same choice as a popup; it errors with an explanation when the current model has no fast tier.

Subagents have a separate per-model default: **Settings → Subscriptions → ChatGPT (Codex) → Manage → Edit model list → Subagent default speed**. Save changes to apply it to subsequent requests, including running subagents. This setting persists across restarts and works regardless of the parent model; main-session Speed choices do not propagate to children. A speed explicitly selected in a child session overrides its model default, including Standard. Explicit session choices reset on restart. Fast still requires catalog support for the actual Codex model. Hosts without live agent origin metadata keep Standard unless the session has an explicit speed choice.

![Speed toggle with the Standard/Fast menu open](https://raw.githubusercontent.com/V1ki/dsh-plugin-subscriptions/main/docs/images/speed-toggle.png)

The composer's stats row gains a **subscription usage** pill showing quota information for the provider of the session's current model (Codex for a Codex model, Grok for a Grok model, and so on). It shows at most one provider, and only while a subscription model is selected: switching to an official or bring-your-own-key model hides the pill instead of leaving the previous subscription on screen. A model the shell cannot read yet keeps the current selection, so the pill does not flicker between polls. Nothing about this survives a page reload. Click the pill to expand every logged-in provider and account — the default account is starred, and the current provider is listed first. Antigravity previews only the current model's windows (at most two per account); the other model windows remain available in a closed disclosure.

**Settings → Subscriptions → Status-bar quota display** selects **Current subscription only** (default) or **Hidden**. The display preference is saved in the current browser, applies immediately, survives reloads, and synchronizes between tabs of the same origin. It does not hide usage details in Settings, change model selection, or change account routing.

**Quota percentages** independently selects **Used (default)** or **Remaining** for Settings, the composer/status-bar pill, and its expanded account rows. Both preferences are browser-local and synchronize across tabs. Bars fill in the selected direction, while warning colors still indicate high **used** quota (80% warning, 95% critical). Unknown or invalid telemetry stays unknown, never 100% remaining; passed reset times retain the last reported value until a refresh.

The compact pill is deliberately narrow: a single account reads as the provider name and up to two percentages, e.g. “Codex · 13% used / 25% used”, with the 5-hour limit first and the weekly limit second. Window names, the stale note, remaining windows and Codex credits all live in the dialog the pill opens, whose account rows still star the configured default. For multiple accounts the pill says e.g. “Codex · 2 signed-in accounts”; expand it for each account's windows, model scopes and reset times. Percentages are never added or averaged. Signed-in accounts need not be members of the selected model's pool, and neither a default star nor session affinity proves which account successfully served a request.

Expanded details and Settings show the last successful fetch time, stale status and the next permitted retry after a failed refresh, when known. Unsupported quota queries, empty results, and failed queries without a previous snapshot have distinct messages. If an older backend omits quota timestamps, the UI shows when it received the response and explicitly says the quota update time was not provided; receipt time never proves that upstream quota was refreshed. Clicking the account Refresh button requests `force: true`, but endpoint failure cooldowns still apply. Opening the badge rereads normally, not forcibly. Existing snapshots survive failures without being relabeled fresh; the endpoint cooldown remains intact. Open Settings and badges share successful usage reads in connection-local memory and reread that memory on focus, without additional upstream requests. This does not poll the server cache on focus; normal badge polling and manual refresh retain their existing behavior. The preference never changes internal `usedPercent`, account selection, exhaustion protection or cooldowns. Pool membership and successful-serving-account telemetry remain separate follow-ups to [#202](https://github.com/V1ki/dsh-plugin-subscriptions/issues/202). Antigravity summary endpoints/grouping in #182, #184 and #187 are not incorporated here.

![Subscription usage pill expanded to show every provider and account](https://raw.githubusercontent.com/V1ki/dsh-plugin-subscriptions/main/docs/images/usage-badge.png)

The `image_generate` tool renders its result inline in the conversation:

![image_generate renders the image inline](https://raw.githubusercontent.com/V1ki/dsh-plugin-subscriptions/main/docs/images/image-generate-inline.png)

Its `provider` parameter picks the image backend — the same prompt through GPT (`gpt-image-2`, top) and Grok (`grok-imagine-image-2.0`, bottom):

![image_generate with provider gpt vs grok](https://raw.githubusercontent.com/V1ki/dsh-plugin-subscriptions/main/docs/images/image-generate-providers.png)

The `video_generate` tool plays the generated clip inline:

![video_generate plays the clip inline](https://raw.githubusercontent.com/V1ki/dsh-plugin-subscriptions/main/docs/images/video-generate-inline.png)

## Usage Dashboard & token history

Open **Subscriptions** from the DSH sidebar to view the unified page with **Usage** (default) and **Settings** tabs (older hosts without sidebar panels keep **Settings → Subscriptions** unchanged). The Usage Dashboard aggregates tracked input, output, cache-read, and cache-write tokens across **Codex**, **Claude**, **Grok**, **Antigravity**, and **Muse Code** — filterable by provider, account (including signed-out historical accounts), and time range (`7D`, `30D`, `90D`, `All`). Reasoning tokens, when reported, are part of output and never double-counted; overlapping 5-hour and weekly quota windows are deduplicated in daily and KPI totals. Copilot is not tracked.

- **Overview & trends**: KPI summary cards, a **26-week UTC calendar heatmap** (click any day cell to inspect its per-model and per-provider breakdown), a daily stacked token trend chart, and a ranked **By Model / By Provider** distribution view.
- **Quota cycles**: a dual-axis combo chart comparing each 5-hour or weekly cycle's token consumption (bars) against its observed quota utilization percentage (line, with peak markers and gap breaks when quota `%` was not observed), plus quick pills for active cycles and an inline cycle inspector.

![Sidebar Subscriptions Usage Dashboard with KPIs, 26-week heatmap, daily trend, and model distribution](https://raw.githubusercontent.com/V1ki/dsh-plugin-subscriptions/main/docs/images/usage-dashboard.png)

![Quota Cycles dual-axis combo chart comparing cycle tokens and quota utilization percentage](https://raw.githubusercontent.com/V1ki/dsh-plugin-subscriptions/main/docs/images/usage-quota-cycles.png)

The plugin saves aggregate counts, cycle quota percentages, and window metadata locally under `~/.dsh/plugins/subscriptions/usage/` (mode `0600`); it does not store prompts, credentials, or per-request logs there. **Clear history** removes this plugin's local usage history for a selected provider or all providers without affecting DSH sessions, accounts, or live quota. Opening the dashboard makes no extra quota requests and does not estimate cost.

## Providers

| Route    | Subscription      | Models |
|----------|-------------------|--------|
| `codex`  | ChatGPT Plus/Pro  | live catalog from `chatgpt.com/backend-api/codex/models` |
| `claude` | Claude Pro/Max    | all models available in your subscription (Opus, Sonnet, Haiku, Fable — static catalog, updated with the plugin) |
| `grok`   | X Premium (xAI)   | live catalog from `api.x.ai/v1/models` (chat models only); reasoning efforts from the Grok CLI catalog (`cli-chat-proxy.grok.com/v1/models`) |
| `copilot` | GitHub Copilot   | live catalog from `api.githubcopilot.com/models` (chat models on both wires, with per-model vision flags and reasoning efforts); login uses the OAuth device flow (enter the shown code at `github.com/login/device`) |
| `antigravity` | Google Antigravity | live catalog from Antigravity `v1internal:fetchAvailableModels`; requests use `generateContent` / `streamGenerateContent` with text, image, streaming reasoning, and tool-call conversion |
| `muse` | Meta Muse Code | live catalog from `api.meta.ai/muse-code/models` when non-empty, otherwise the built-in Muse Wonder / Spark models; requests use the Responses API at `api.meta.ai/v1/responses`; login uses the Meta device flow (confirm the shown code on `auth.meta.com`) |

Only logged-in providers appear in the session model picker; the lists above refresh on login/logout. Vision-capable models declare `['text', 'image']` input modalities, and image content is translated to each provider's wire format.

Logged-in cards also show **subscription usage** — per rate-limit window (5-hour session, weekly, and per-model weekly where the plan has one) with the used percentage, a progress bar, and the reset time, plus a Refresh button. Codex usage comes from `chatgpt.com/backend-api/wham/usage` (also reports the plan), Claude usage from `api.anthropic.com/api/oauth/usage`, and Grok usage from the Grok Build CLI proxy's `cli-chat-proxy.grok.com/v1/billing` (the source of the CLI's `/usage` panel; reports the shared weekly pool and the subscription tier). Antigravity reads shared quota groups from `retrieveUserQuotaSummary`: Gemini Models, Claude and GPT models, and Gemini 4 Argon when available. Its Settings card shows remaining allowance, weekly/5h windows, and reset countdowns. `loadCodeAssist` supplies plan/credits; if the summary is unavailable, `fetchAvailableModels` supplies only selectable-model quotas without inventing shared windows. Muse Code reports its tier and 5-hour/weekly windows from the `api.meta.ai/muse-code/key` mint response. Copilot exposes no usage endpoint, so its card shows no usage section.

Also included, registered when the matching provider is enabled:

- **`web_search`** provider (Codex) — uses Codex's hosted web search through DSH's native tool and citation UI. It follows the default Codex account, including that account's own proxy when one is configured. It registers as one candidate behind the host's `web` seam and does not claim it: with no other search provider mounted DSH auto-selects it, and alongside another one you pick the winner with the host's own `web.searchProvider` setting. Turning **Web search** off under Codex's **Provider tools** withdraws this provider, leaving the host's `web_search` tool to whatever else is registered.
- **`x_search`** tool (Grok) — xAI's hosted X search, returning `{ answer, citations }`.
- **`image_generate`** tool (ChatGPT or Grok) — `gpt-image-2` via the Codex backend, or `grok-imagine-image-2.0` via `api.x.ai/v1/images/generations`. The `provider` argument picks the preferred provider (`gpt`, the default, or `grok`); when the preferred one is logged out the other serves as fallback. Images are saved under `~/.dsh/plugins/subscriptions/images/` and the paths returned. The `size`/`quality` arguments map onto Grok's `aspect_ratio`/`quality` on the Grok path.
- **`video_generate`** tool (Grok) — `grok-imagine-video-1.5` via `api.x.ai/v1/videos` (async submit + poll); MP4s are saved under `~/.dsh/plugins/subscriptions/videos/`, the path returned, and the clip plays inline in the conversation. Supports duration (1–15 s), aspect ratio, resolution, and image-to-video via `image_url`.

`image_generate` also supports editing: the model passes optional `referenceImages` (1–5 complete DSH attachment references) to edit or use existing images as sources; omitting it keeps text-to-image generation. References can come from uploads, `read_image`, or previous generated images. Read local files with `read_image` first; paths are not attachment references. Copy references from the image reference text or structured tool results. Their order matches the prompt's image order. Edits save new files and return reusable references, including for subsequent edits with another provider.

Codex edits use `/backend-api/codex/images/edits`; Grok edits use `/v1/images/edits`. Existing provider preference, logged-out fallback, and session tool policy still apply. Empty arrays, duplicate or invalid references, and attachment-limit violations fail explicitly instead of generating a new image. Editing requires the DSH attachment service.


Image generation and editing share same-provider account scheduling: try the default account first, then prefer the successful account in that session. Explicit quota, authentication, or image-entitlement rejection tries the remaining accounts; a 401 gets at most one credential refresh and retry first. Image-only cooldowns honor provider reset times and clear on login/logout. Transport failures, timeouts, 5xx responses, and invalid requests do not automatically resend, avoiding duplicate images. Set `pool.enabled: false` or `pool.autoAccounts: false` (legacy `autoFamilies` is accepted) to use only the default account. Image scheduling does not use chat catalogs, chat quota scoring, `families`, or `tiers`.

## Install

### DSH compatibility

DSH peers use three short ranges with no upper bound: `>=0.2.0-rc.2 || >=0.2.1-0 || >=0.2.2-0`. The first retains the minimum supported version; each later one is the prerelease anchor of a supported release line (`0.2.1`, `0.2.2`), admitting all of its alpha/RC builds under npm/pnpm's default peer matching and avoiding version-mismatch warnings from these five DSH peers for that line. Maintain one prerelease anchor per supported release line, not an entry for every RC. Development dependencies are pinned to `0.2.2-rc.3` (cordis `4.1.0`).

Harness uses `includePrerelease: true` and admits all versions at or above the minimum, including future prereleases. npm/pnpm default matching admits later stable versions but requires an explicit prerelease anchor for each new release line (for example, `>=0.2.3-0` for `0.2.3` prereleases). There is no upper bound: future incompatible releases are not blocked, and admission does not guarantee runtime compatibility.

Admission is not a runtime guarantee, and DSH `0.2.2-alpha.2` is the example: it removed `useAnchoredPosition` (and `AnchoredPositionOptions`) from `@deepseek-ai/dsh-client-ui-primitives` (the "CSS-anchored menus" upgrade guide). A browser bundle reads host modules at runtime, so the badge's named import became `undefined` and calling it threw on every render; the framework retires a crashed slot entry, so the subscription usage pill under the composer vanished with no visible error. The badge now places its dialog and handles outside dismissal itself (`src/client/anchored-panel.ts`) and reads only icon glyphs from the host primitives, by name. `test/host-primitives-contract.spec.ts` pins the export set of the DSH `0.2.2-rc.2` primitives module and fails when client code takes a named import outside it; the optional `test/client-bundle-browser.mjs` loads the built `lib/client.js` against a module table without that hook.

Version `0.9.16` adds DSH `0.2.2` to the supported release lines: the peer ranges gain the `>=0.2.2-0` anchor and development dependencies are pinned to `0.2.2-rc.3` (cordis `4.1.0`; the pnpm package extension moved to `pnpm-workspace.yaml`). DSH `0.2.2` types the `LlmError` constructor with built-in failure codes only, with runtime behavior unchanged (the "`new LlmError` accepts only built-in failure codes" upgrade guide), so a failure that carries another code (provider-specific ones such as Muse's, or a member's failure re-raised by the pool) is built with `LlmError.fromFailure` where the host has it and with the legacy constructor on older hosts; every code stays intact. The image and video tool views read the streaming `args` view where the host provides it, so the title shows the prompt while the call is still being prepared, and fall back to the raw arguments on older hosts. Antigravity effort tiers now include `xhigh`: an `-xhigh` model id joins its family as an Extra High effort, and High stays the default.

Version `0.9.10` adds support for DSH `0.2.1-rc.1`, with development dependencies pinned to that runtime (cordis `4.0.5`, schemastery `3.18.5`). DSH refuses to start a plugin whose declared peer ranges exclude the running runtime, so `0.9.9` and earlier were blocked by the compatibility gate on any `0.2.1` build; the peer ranges gained `^0.2.1-rc.1`. Preparing tool-call blocks gained a lazy `args` view in this line, which the media tool views do not read. The caret range covers the later `0.2.1-rc` builds; the `0.2.1-alpha.2` / `0.2.1-alpha.3` builds, which it excludes, are listed explicitly.

Version `0.9.7` added support for DSH `0.2.0-rc.2`; DSH `0.2.1-alpha.2`, `0.2.1-alpha.3`, `0.2.1-rc.2` and `0.2.1-rc.3` are supported as well, with development dependencies pinned to `0.2.1-rc.2`. It handles request-only messages, first-class tool results, preparing tool views, and offloaded image placeholders while retaining legacy history translation. `0.2.1-rc.2` additionally requires tool arguments on every call head and takes the web runtime's provider overrides as `Volatile` refs. Other `0.2` prereleases were not implicitly allowed in that release.

In DSH `0.2.1-rc.2`, the load-time check uses `engines.dsh` when declared; otherwise, every `@deepseek-ai/dsh` and `@deepseek-ai/dsh-*` peer must match the running DSH version. Prereleases participate in this check. This plugin does not declare `engines.dsh`, so its DSH peer ranges determine whether it can load. The `@deepseek-ai/cordis` and `@deepseek-ai/schemastery` peers affect package-manager dependency resolution, not this load-time check. They keep their `^4.0.1` / `^3.18.1` floors and also list the `4.0.5-alpha` / `3.18.5-alpha` builds bundled with DSH `0.2.1-alpha.2` and `0.2.1-alpha.3`, because those caret ranges exclude these prereleases under npm's default semver rules.

DSH `0.1.x` is no longer supported. Users on that line must upgrade to a supported DSH version or retain an older compatible plugin release.

### Managing accounts and pool models

Open **Settings → Subscriptions → provider → Manage** to edit account aliases, automatic-pool participation and model allowlists, and independent account model entries. Existing accounts continue using automatic pooling by default. Independent entries stay bound to one account and never fall back to another account when unavailable. These settings govern LLM routing, not image/video/search tool account policies. See [Account and model management](docs/account-management.md).

### Refreshing model lists

The model picker uses saved catalogs immediately, including catalogs for non-default accounts, without waiting for network discovery or starting a refresh on each open or selection. The plugin checks catalogs at startup, skips snapshots fetched within the last five minutes, then checks again 60 minutes after the previous check finishes. Failed checks retain saved models and wait for the next scheduled check. An account without any saved catalog still waits for its first discovery.

In **Settings → Subscriptions → provider → Edit model list**, use **Refresh** to fetch the current catalog immediately and update the conversation model picker. Successful background updates also invalidate the picker cache. This is separate from subscription-usage and credential refresh, whose behavior is unchanged. If `models.<provider>` is explicitly configured with a non-empty list, that list still overrides discovery.

Codex catalog visibility depends on the `client_version` request parameter. By default the plugin reads the stable version from the official npm `@openai/codex` package's public metadata (no CLI installation or subscription credentials sent to npm). Successful lookups are cached in memory for six hours; failures retry after five minutes and retain the last successful version, or the verified `0.153.4` fallback on first use. The lookup has a 5-second deadline, shares in-flight work across accounts, and ignores prerelease or regressed versions. On load the plugin also raises Node's Happy Eyeballs per-address connect attempt timeout to at least 1.5 seconds (never lowering a larger host value), because the 250ms default drops every connection on links where one TCP handshake takes longer than that. Manual model-list refresh also rechecks the version. An explicit plugin configuration field, `codexClientVersion: '0.153.4'`, takes precedence and disables automatic lookup; restart DSH after changing it. Model availability remains account-dependent; see [verification notes](docs/codex-catalog-refresh.md).

Claude requests present themselves as Claude Code, and the endpoint gates newer models on the Claude Code version (for example, Opus 5.5 requires 2.1.280 or newer). The plugin therefore reads the `latest` version from the official npm `@anthropic-ai/claude-code` package's public metadata, with the same caching, deadline, and retry rules as the Codex lookup, and no subscription credentials sent to npm. It never presents a version older than the locally installed `claude` CLI or the bundled fallback, which is also what it uses while npm is unreachable. Manual model-list refresh also rechecks the version. **Settings → Subscriptions** shows the version Codex and Claude currently present next to each name, along with its source: the latest on npm, the local CLI, the built-in fallback, or your configured value. A fallback there means the npm lookup is not getting through.

### Installation commands

With the `dsh` CLI available, install from npm (prebuilt artifacts, no build permission needed):

```sh
dsh plugin --profile web add dsh-plugin-subscriptions
```

Or install the prebuilt `dist` branch from GitHub (also no build permission needed):

```sh
dsh plugin --profile web add github:huohua-dev/dsh-plugin-subscriptions#dist
```

The `dist` branch is rebuilt by GitHub Actions ([`dist.yml`](.github/workflows/dist.yml)) on every push to `main`: it contains the built `lib/` and a `package.json` without lifecycle scripts, so pnpm has nothing to build. Installing the bare repository (without `#dist`) fetches the sources instead, and pnpm 11 then refuses to run their `prepare` build until the profile's `pnpm-workspace.yaml` lists `allowBuilds` for that exact commit — a new entry for every commit, which is why `#dist` is recommended.

From a local checkout instead:

```sh
git clone https://github.com/V1ki/dsh-plugin-subscriptions.git
cd dsh-plugin-subscriptions && pnpm install && pnpm build
dsh plugin --profile web add ./dsh-plugin-subscriptions
```

Headless-only usage without installing into a profile (log in via the web UI first — the token file is shared):

```sh
cp overlay.example.yml overlay.yml   # then edit the name: to this checkout's absolute lib/index.js path
dsh --profile headless --patch <checkout>/overlay.yml "your task"
```

## Update

Installed from npm:

```sh
dsh plugin --profile web update --latest dsh-plugin-subscriptions
```

Installed from GitHub: re-run the same `add github:huohua-dev/dsh-plugin-subscriptions#dist` command — it re-resolves the branch to its latest prebuilt commit. A linked local checkout just needs `git pull && pnpm build` in the checkout.

Either way, restart `dsh web` afterwards so the new version loads.

## Use

1. `dsh web`, open the printed URL.
2. Settings → **Subscriptions**: click **Connect** on a provider. For Claude, credentials are imported instantly if you have run `claude` and logged in at least once; without them, Claude authorizes in the browser like the others. For Codex, Grok, and Antigravity, authorize in the opened browser tab; Copilot shows a GitHub device code to enter at `github.com/login/device`; Muse Code shows a code to confirm on the opened `auth.meta.com` page; if a browser flow can't complete (headless host), expand the manual fallback and paste the callback URL or code. Claude can also take a ready-made token: see [Import a Claude token](#import-a-claude-token).
3. In any session, open the model picker (`/model`) and choose a model under **ChatGPT (Codex)** / **Claude (Subscription)** / **Grok (Subscription)** / **GitHub Copilot** / **Google Antigravity** / **Muse Code (Meta)**.

> **Note on Google Antigravity:** Antigravity is off by default even with saved accounts, due to account-suspension risk from private endpoints and upstream HTTP 429 rejections of DSH chat requests. Credentials and preferences are kept locally. You can opt in from **Settings → Subscriptions** after acknowledging the risk. Opting in does not guarantee that Google will accept model requests.

Not logged in? The provider stays out of the picker, and requests fail with `MISSING_CREDENTIAL` pointing at the Settings page; nothing else breaks.

### Import a Claude token

If all you have is a `sk-ant-oat01-…` token — the long-lived one that `claude setup-token` prints, or one handed to you for a Claude subscription — use **Settings → Subscriptions → Claude → Import token** and paste it. The paste may be the bare token, a quoted one, `export CLAUDE_CODE_OAUTH_TOKEN=…`, or the whole `setup-token` output; the `sk-ant-oat…` token in it is used (one token per import: a paste holding several different ones is refused). The same token pasted into the manual fallback of a browser login (*Paste the callback URL, code, or token*) is imported too, and ends that browser attempt.

A pasted token becomes an ordinary Claude account that joins the pool, with these differences:

- **It cannot refresh.** `claude setup-token` tokens last about a year and have no refresh token, so the plugin never contacts the OAuth token endpoint for them. The card shows a **Token** badge instead of an expiry (the real expiry is unknown). When the token expires or is revoked, requests fail with Anthropic's own 401 message; log the account out and import a new token. The same goes for an ordinary short-lived access token copied out of Claude Code's credentials: it imports, but lapses within hours — use **Import Claude Code** or **Browser authorization** for those. A paste that holds an access token together with its refresh token is refused with that advice.
- **No usage or e-mail.** A `setup-token` token carries `user:inference` only, so the profile and usage endpoints refuse it. The account is labelled with a masked handle (`sk-ant-oat01-…ab12`) and its usage section says why no quota is shown; pool routing treats it as an account with no quota information. A token that can read its profile (a regular login's access token) shows its e-mail and plan, and usage works for it as usual. A token whose check could not run (offline, behind a proxy) is kept with its scopes unknown: usage is simply tried, and a 403 from it reads as "no quota" rather than as an error.
- **It is checked once, on import.** One `GET /api/oauth/profile` request tells a valid token (200, or a `permission_error` 403 when it lacks the profile scope, as `setup-token` tokens do) from a revoked or mistyped one: an `authentication_error` 401 is refused with its reason and nothing is stored. Any other answer — no network, a 5xx, a 401 or 403 of a kind it does not recognize — keeps the token, and the first request tells. If the token was cut in two by a terminal line break, only its first half is read and the check refuses it; paste the token on one line.
- **It never replaces another login.** A pasted token is keyed by the token itself, so importing it again updates the same entry, and it never overwrites the e-mail-keyed, refreshable login of the same person.
- **Keep your own copy.** `claude setup-token` cannot show a token again, and a plugin version from before this feature does not know pasted tokens: it drops them from `auth.json` the next time it writes that file.
- **Other Anthropic keys are named, not misused.** An API key (`sk-ant-api…`), a refresh token (`sk-ant-ort…`) or a claude.ai session key (`sk-ant-sid…`) is refused with what to paste instead; they used to reach the OAuth code exchange and fail with an opaque `invalid_grant`.

### Multiple accounts

Every provider accepts several accounts: once one is connected, the card grows an **Add account** button (Claude offers **Browser authorization**, **Import Claude Code** and **Import token** separately). Accounts are keyed by their identity (email / login) — re-logging the same account updates it in place, a different account appends. Browser authorization signs in whichever account the browser currently uses, so switch accounts there first (or use an incognito window with the manual code) to add a different one. The ★ default account serves the direct provider routes; pool routes use every account. A Claude account imported from Claude Code stays synced with the CLI's credential store; OAuth-added Claude accounts refresh standalone so several accounts never fight over the Keychain entry.

### Edit visible models, context windows, and tools

Open **Settings → Subscriptions → provider → Edit model list**, search and select models, then **Save changes**. All discovered models are shown automatically by default. Selecting individual models, selecting all, or clearing the selection saves an explicit list; newly discovered models then stay hidden until selected. Enable automatic display again to restore discovery-driven visibility. Hidden models remain usable by existing sessions, and the editor retains the full catalog so they can be restored. Refreshing discovery preserves preferences. The dialog has one **Save changes** / **Cancel** pair: Save submits the model list together with the account settings above it, and Cancel discards both and closes the dialog.

Codex has provider-wide **Default context window** and **Default output reservation** settings, plus a per-model context override. The plugin adds the effective local output reservation (8,192 tokens by default; an explicit model `maxTokens` takes precedence) to the catalog's input-only `context_window` and `max_context_window`, because DSH subtracts that reservation before budgeting history. A per-model window overrides the provider-wide setting; leaving both blank uses the account's maximum combined window. An absent catalog maximum keeps the standard limit. Pools resolve each account separately and use the smallest window. These settings affect local compaction, not the API's capacity or generation limit. Longer histories may increase latency and quota usage.

Grok models whose catalog publishes a `context_windows` tier list offer a window picker instead: keep **Follow provider** for the advertised default (currently 256K) or pick a tier such as **500K**. The plugin reads the tiers from the Grok CLI catalog, caps the choice at the largest advertised tier, keeps the advertised default when the catalog offers no list, and shows a still-saved tier as unavailable instead of silently dropping it after a refresh stops offering it. Like the Codex field above, this only changes DSH's local history budget and compaction timing; it does not raise the API's own capacity, and the provider decides how a larger window is billed. New sessions pick up the updated window immediately; existing sessions apply it on the next message.

The same editor controls Codex Web Search and image generation, plus Grok image generation, video generation, and X search. Changes apply only to sessions created after saving; existing sessions retain their creation-time policy, including after restart. Image generation is shared: it disappears only when neither configured provider enables it, and execution never falls back to a provider disabled for that session. Claude and Copilot currently have no standalone subscription tools to configure.

Preferences and tool-policy history live in `~/.dsh/plugins/subscriptions/provider-settings.json` (mode 0600), independently of model-catalog refresh. Existing non-empty `models.<provider>` configuration still defines the base catalog; visibility selections filter that catalog.

### Remembered composer speed

The Codex **Speed** control and `/fast` remember the last successful choice per underlying model (shared with its independent-account entries), across model switches and host restarts. These preferences live in `~/.dsh/plugins/subscriptions/model-speeds.json` (mode 0600), independently of the model editor's subagent speed defaults. Subagents still use their configured defaults unless explicitly overridden in that session. Fast routing always requires the current catalog to advertise it; a save failure leaves the previous confirmed choice unchanged. Legacy RPC callers without a model keep session-only behavior.

### Reasoning defaults in the model editor

Default reasoning effort now lives in **Edit model list**, beside each model's visibility and context settings. Apply edits with the dialog's **Save changes**, or discard unsaved edits with Cancel. Hidden models remain editable. Models without reasoning levels have no selector; **Follow provider** clears an override. Choices come from live capabilities, intersected across account-pool members. Custom pool aliases do not offer ineffective effort overrides.

Existing defaults continue to load from and save to `~/.dsh/plugins/subscriptions/model-defaults.json` (mode 0600). If a save fails partway through, unfinished edits remain in the draft; the UI reports any defaults already saved and lets you retry.

## Config

```yaml
- id: llm-subscriptions
  name: dsh-plugin-subscriptions
  config:
    providers: [codex, claude]        # subset; all six registered by default, Antigravity is opt-in
    streamIdleTimeoutMs: 300000
    claudePromptCacheTtl: 5m           # Claude prompt-cache lifetime: 5m (default) or 1h
    museAutoContinue: true             # Muse: ask the model once when it stops after announcing a step (default on)
    claudeDeferTools: []               # Claude: tool-name patterns sent deferred (see below); empty = unchanged request
    rateLimit:
      wait: false                      # default: no hours-long rate-limit waits
      maxWaitMs: 21600000              # opt-in wait ceiling; QUOTA never auto-retries
    models:                            # override the discovered/built-in catalogs
      codex:
        - { id: gpt-5.6-sol, name: GPT-5.6 Sol, contextWindow: 400000, inputModalities: [text, image] }
      copilot:                         # manual entries disable Copilot catalog discovery
        - { id: gpt-5.6-sol, wire: responses }   # copilot only: force the upstream protocol
```

`museAutoContinue` (default `true`) controls the Muse early-stop safeguard described under Muse Code below: set it to `false` to get the model's replies exactly as it ends them.

`claudeDeferTools` lists tool names (or prefixes ending in `*`, for example `mcp__*`) whose definitions the Claude route sends with
`defer_loading: true`. When at least one tool is deferred, the route also adds Anthropic's server-side tool search tool
(`tool_search_tool_regex_20251119`), so the model loads a deferred definition only when it needs it. This shrinks the tool
definitions every request carries: in the verification in [`docs/claude-deferred-tools-verification.md`](docs/claude-deferred-tools-verification.md)
30 tools of about 600 tokens each went from 18,658 to 713 input tokens. The default is empty and then the request is
byte-identical to earlier releases. The first turn in which the set of deferred tools becomes non-empty (or empty again) changes `tools`, which
Anthropic documents as invalidating the cache once; later turns keep the cache. A pattern is a literal name or a prefix with one trailing `*`; it is never a regular
expression. If DSH core ever passes a tool marked `deferLoading` to this route, that tool is deferred too; today core removes the marker before the request reaches this plugin (the route does not declare `toolUpdate`), so the pattern list is what defers tools. Limits of the API: only models that support tool search accept it (Opus 4.1 and earlier do not; a model that rejects it answers 400, so enable the option only with
supported models); at least one tool must stay
loaded (the search tool counts), and a deferred tool cannot carry `cache_control` (this route never puts one on a tool; the
tools+system mark sits on `system`). When the model runs a search inside a turn, usage is the cumulative total the endpoint reports in `message_delta`. A request with deferred tools was served from the prompt cache in the end-to-end check, and Anthropic documents that deferred tools
leave the cached prefix untouched ([prompt caching with tools](https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-use-with-prompt-caching));
a hit rate across a long session was not measured.

`claudePromptCacheTtl` sets how long Anthropic keeps the Claude conversation cache after its last use.
It can also be changed without a restart from Settings → Subscriptions → Claude → Manage ("Prompt cache
lifetime"); that choice is stored in `provider-settings.json`, overrides the config value, and applies
from the next turn. The tools+system prefix breakpoint is always sent with `ttl: "1h"`, the way Claude Code
pins it; this setting controls the conversation breakpoints. The default, `5m`, leaves them without a `ttl`
field; `1h` marks them with `ttl: "1h"` too. Because the prefix anchor comes first, a request never puts a
one-hour breakpoint after a five-minute one, which Anthropic rejects.
Cache reads have the same price for either TTL, but a one-hour *write* is priced at 2×
the base input price instead of 1.25×. One hour may pay off when you often pause for 5–60 minutes
between messages and can reuse the prefix; the benefit depends on the workload and does not establish
subscription quota savings. With frequent reuse inside five minutes, the higher write price may not pay off.
Claude Code itself requests the one-hour TTL for the main conversation on a subscription; see
[Claude Code's prompt-caching notes](https://code.claude.com/docs/en/prompt-caching#which-ttl-each-request-gets).
Changing the setting on an already-cached conversation may cause one prefix rewrite: with a conversation-tail
breakpoint, the first one-hour request after five-minute writes rewrote the prefix in testing, while a
system-only breakpoint could hit. A five-minute request can read a one-hour entry, but a one-hour-marked
read does not upgrade a five-minute entry's lifetime. Compaction and session-title requests stay on five
minutes to preserve their existing auxiliary-request behavior. Requests from subagents carry no marker the plugin can see, so they follow the setting
along with the main conversation. It takes effect after restarting DSH and affects Claude only; Codex, Grok,
Copilot and Antigravity use their own caching.

Claude's extended thinking is replayed the way Claude Code replays it: each `thinking` block's signature (and each
`redacted_thinking` payload) is kept with the assistant message, together with the received thinking text, and both
are sent back unchanged, in their original position, on later requests. In a tool loop that lets the model continue
from its earlier reasoning instead of re-deriving it after every tool result.

This plugin conservatively replays thinking only to the same concrete provider, account, and model that produced
it. Some models support cross-model thinking replay; this plugin does not enable it. History from another model,
provider or pool member is sent without its thinking, as before, and so is reasoning stored by earlier releases.

Anthropic binds each thinking block to everything before it (the `system` prompt, the set of `tools`, and earlier
messages) and to the thinking block that preceded it; see
[preserved thinking](https://platform.claude.com/docs/en/build-with-claude/preserved-thinking#prefix-check). The
plugin records that binding with each response and sends a block back only while it still holds, so when DSH changes
an earlier part of the request (a rewritten system prompt or tool list, a pruned tool result, a compaction summary)
the thinking that depended on it is left out and the rest of the history is sent as usual. As a backstop, requests to
Claude 5.1 and later models also ask the API to drop, rather than reject, a block it finds invalid
(`block_binding: { prefix_mismatch_behavior: "drop_block" }` with the `thinking-binding-controls-2026-08-01` beta),
and if the API still refuses a replayed block the turn is retried once without replayed thinking. Cache breakpoints
never land on a thinking block, which Anthropic rejects.

`wire` (copilot entries only) pins a model to `chat-completions` or `responses`. Manual
entries keep working without it — the field exists because a configured model the live
catalog does not know would otherwise default to `/chat/completions`, which
responses-only families (gpt-5.5/5.6, …) reject. Pinning `chat-completions` also opts
out of the tools+effort auto-reroute described above.

Antigravity includes the public desktop OAuth client identity used by [pi-antigravity](https://github.com/Rahularya01/pi-antigravity/blob/697858cafcf1faddf2ae898d2f053b2ff26c05e6/SECURITY.md#oauth-client-credentials), so **Log in** opens Google authorization without additional client configuration. To use your own client, configure `antigravity.clientId` and its optional `antigravity.clientSecret`, or set `ANTIGRAVITY_CLIENT_ID` and its optional `ANTIGRAVITY_CLIENT_SECRET`. Priority is plugin configuration, environment, then the bundled default. Each source supplies its own client pair; a custom client ID never inherits the default secret, and a secret without a matching ID is rejected. Optional `antigravity.baseURL`, `antigravity.userAgent`, and `antigravity.onboard` configure its endpoint, client identity, and account initialization. The default identity is the desktop client's `antigravity/hub/<version> (aidev_client; os_type=<os>; arch=<arch>; cl=<n>)` (version `2.34.0`); the backend gates its model list on it (an older identity loses the per-effort Gemini 3.8 Flash models, and Gemini 4 Argon is listed only for `hub` 2.23.0 or later), so leave `userAgent` empty unless you need to pin another. Catalog entries the account cannot use (flagged `disabled`, or `*-disabled` placeholders such as `gemini-4-argon-disabled` on an account Argon has not reached yet) are left out of the picker. This route uses Antigravity OAuth and the v1internal project envelope, independently of Gemini CLI.

Muse Code reuses the Muse CLI's own login: the device flow at `auth.meta.com` (the CLI's public client id) grants a Meta identity token, which is exchanged at `api.meta.ai/muse-code/key` for the Model API key the requests carry. The identity token is kept to re-mint the key daily (the mint is idempotent, so this does not rotate the key the CLI uses). The same mint response reports the account email, the tier, and the 5-hour/weekly usage windows. Requests are shaped like the CLI's own (`reasoning.summary: auto`, encrypted reasoning, `store: false`, a prompt-cache key, and the CLI's user agent and `x-client-id`/session headers); efforts are `minimal` through `max` (default `high`). Completed reasoning items of a tool-calling turn are stored in the turn's replay state and sent back before the matching function call, only to the same model and account; if Meta rejects them with HTTP 400, the request is retried once without them. The model list comes from the CLI's `api.meta.ai/muse-code/models` catalog (limits, modalities, efforts, hidden flags). Meta blocks Muse on some networks (commercial proxy exits among them): the catalog comes back empty there — the built-in Muse Wonder 1.0 / Spark 1.3 / Spark 1.2 catalog then serves, with one warning — and requests are refused with 404 `model_not_found` for some models some of the time. Each such refusal also makes Meta refuse that model for the whole account on every network for a few minutes, intermittently — including other devices and the official Muse CLI on a clean VPS (live-verified with one key; reading the catalog or a served request does not do this). So a `model_not_found` on a network whose catalog is empty fails at once with `MUSE_NETWORK_BLOCKED`, is not retried, does not park a pool member, and further requests within five minutes re-check the catalog before sending instead of refusing again. On a network that lists the catalog, the 404 is the account still recovering: it is retried in place (about 7 s) and then surfaces as a retryable server error so the harness keeps retrying. Route `api.meta.ai` through a network Meta does not block (a VPS or residential exit, or the plugin proxy); after switching, expect a few minutes of intermittent 404s. TLS and HTTP/2 fingerprints are not the factor: the CLI itself speaks HTTP/1.1 over rustls and is refused the same way on a blocked network.

**Client attestation.** Meta refuses a subscription-billed key with `403 client_attestation_denied` ("This API key is billed to a Muse Code subscription, and this request does not carry Muse Code's builtin tool declarations") when a request declares more than a handful of tools without the CLI's own builtin declarations. Every tool-carrying request therefore carries Muse Code's builtin `muse` namespace verbatim — `src/providers/muse-builtin-tools.ts`, extracted from the installed CLI (1.4.14) — ahead of the session's own tools, and a short note in `instructions` tells the model to keep calling the top-level tools. A namespaced call the session also declares at the top level (`muse.bash` → `bash`) is un-namespaced on the way to the harness; any other `muse.*` name fails as an ordinary unknown tool. The declaration, the presented CLI version, and the user agent move together: re-extract with `scripts/extract-muse-builtin-tools.mjs` when Muse Code changes its tools.

**Stops mid-task.** Muse sometimes ends a turn right after a one-line progress message that announces its next action ("now running the three variants:") without making the tool call. On the wire that is an ordinary `completed` response — no `phase`, `end_turn`, or status separates it from a real final answer — so the harness, which ends a turn at the first response with no tool call, stops and waits for you to type "continue". The same replayed request stops on most samples at some points of a long tool loop and on a few percent at others; a persistence instruction in the system prompt and the catalog's `temperature`/`top_p` defaults make no difference. The route therefore does what you would do by hand, once: when a response in the middle of a tool loop is short, text-only, and does not read as a final answer (no question or offer to you, no list or code, not "done"), or when the first reply to your own message only announces the action it is about to take ("I'll create and push the tag."), it sends the request again with the model's own reply followed by a notice asking whether it announced an action it has not performed. A tool call in the answer joins the same assistant message (the notice itself is never stored); a text-only answer means the model really was done and is dropped unseen. The extra request is best effort — a 4xx refusal ends the attempt immediately, a transport cut or 5xx is retried up to four times, and only then does the turn end exactly as the model ended it — and short complete answers cost one extra, discarded request. In the recorded sessions every premature stop was 110 characters or fewer and every real answer after tool work 428 or more. Turn it off with `museAutoContinue: false`.

Antigravity converts Gemini tools to `parametersJsonSchema` and Claude/GPT-OSS tools to the supported `parameters` subset, resolving local schema references without modifying the DSH tool registry. Unresolved/cyclic references and custom-tool unions that cannot be represented fail before the request. Known runtime families expose their reasoning efforts in model settings and use model-specific thinking budgets; signed text, reasoning, and tool calls are replayed only to the same provider/model. Compatibility mapping is based on [pi-antigravity](https://github.com/Rahularya01/pi-antigravity/tree/697858cafcf1faddf2ae898d2f053b2ff26c05e6); offline tests do not verify account eligibility or live API acceptance.

Antigravity can also answer a generic `429 RESOURCE_EXHAUSTED` for particular fixed DeepSeek Harness system-prompt passages placed in `systemInstruction`, even when the account's quota is untouched. The Antigravity translator therefore paraphrases the known DSH identity opener, Web GUI browser-context sentence, and `@` file-reference paragraph before sending, preserving their meaning; conversation and tool content remain verbatim. This is a narrow compatibility rewrite for the current upstream filter — another generic 429 still requires comparing the request against a minimal control rather than assuming a quota reset.

Without `antigravity.baseURL`, generation and catalog/project reads try the daily endpoint, then production on a transport failure or HTTP 404/502/503/504, before returning any stream content. Explicit origins stay pinned. HTTP 400/401/403/429 and cancelled requests do not trigger endpoint fallback; onboarding is never repeated across endpoints.

## Model pools

When a provider has **two or more logged-in accounts**, the picker shows the **union** of every account's catalog (duplicates dropped). Pick `claude-sonnet-5` under Claude (or `gpt-5.4` under ChatGPT) as usual — there is no extra pool group and no new model id.

- **Shared models.** A model listed by ≥2 accounts failovers between them (sticky, quota-aware). Each account is discovered separately, so a Plus login is not asked to serve a Pro-only model.
- **Account-only models.** A model listed by only one account is sent to that account. It still appears in the picker even if that account is not the default.
- **Explicit account lists (`families`).** Replace the auto member list for one catalog model (same provider only; cross-provider members are ignored). Pin `account` or omit it for the default.
  `account` is the stable account key shown by the `status` endpoint — an email for Claude, a login for Grok / Copilot / Antigravity. Codex keys are per workspace **and** user (`["<workspace-id>","user","<user-id>"]`), so for Codex you may instead pin the login email, or the bare workspace ID when only one user of that workspace is logged in; an ambiguous reference resolves to nothing rather than to the wrong user.
- **Tier extras (`tiers`, optional).** Extra picker rows with heterogeneous fallbacks, listed under the first member's provider. Not created automatically.

Selection is sticky per session (prompt caches survive) with two existing strategies: `priority` (first healthy member wins) and `quota_aware` (the default — each member is scored by its required burn rate, `remaining quota / time until window reset`, so a window about to reset with plenty left gets spent instead of wasted; the sticky member holds until a challenger out-scores it by `switchMargin`). Under `quota_aware`, members at 95–<100% on an applicable usage window are near-full fallbacks, still ordered by urgency. **All strategies skip members with a known applicable window at ≥100% even when that Codex account reports purchased credits.** This fork does not enable automatic paid-credit fallback. When every currently usable candidate is exhausted, the request stops with a quota error. The expanded usage badge shows the credit balance and warns when all displayed Codex accounts report exhaustion. After an external reset, use the account's **Settings → Subscriptions → Refresh** button (a live usage-endpoint failure cooldown still applies). This is best-effort protection based on cached telemetry, not a billing cap: unknown usage remains usable, snapshots can lag, and independent/direct-account or image/video routes are outside this model-pool guard. Before any content is delivered, an empty completion or transport failure switches to the next eligible member without starting a cooldown. Other sessions can still use the member that returned an empty completion. Quota and rate-limit failures retain their cooldown (using the provider’s retry hint or reset when available): it applies to the whole account, except for Claude and Antigravity’s model-scoped limits. Transient server/timeout/empty failures do not poison shared health; only an explicit Codex overload retry hint establishes a member-local wait. Copilot exposes no usage telemetry, so it scores zero and naturally serves as the fallback of last resort.

Set `pool.strategy: quota_normalized` to opt into relative pacing. It divides the remaining quota fraction by the fraction of the reported window duration left until reset (bounded between 0.001 and 1). If the duration or reset is unknown, the remaining quota fraction alone is the score; the plugin never guesses a duration from time left. The same 95% fallback, 100% exclusion (including accounts with purchased credits) and session stickiness apply. Set it back to `quota_aware` or remove the setting to restore the default ranking.

```yaml
- id: llm-subscriptions
  name: dsh-plugin-subscriptions
  config:
    pool:
      enabled: true                   # default; needs ≥2 accounts of one provider
      strategy: quota_aware           # or priority / quota_normalized
      switchMargin: 2                 # hysteresis factor for quota_aware
      autoAccounts: true              # pool each catalog model across that provider's accounts
      families:                       # explicit account list for one catalog model (same provider)
        claude-sonnet-5:
          - { provider: claude, model: claude-sonnet-5 }                   # default account
          - { provider: claude, account: bob@example.com, model: claude-sonnet-5 }
      tiers:                          # optional extra picker rows
        smart:
          - { provider: claude, model: claude-sonnet-5 }
          - { provider: codex, model: gpt-5.6-sol }
          - { provider: grok, model: grok-4.6 }
```

### Quota exhaustion and rate-limit retries

**Subscription quota exhaustion ends the current turn instead of waiting for a reset.** Explicit usage-limit errors (including HTTP 429), Claude's rejected unified subscription window, and quota-bearing SSE errors are reported as non-retryable `QUOTA`. The error explains that quota is exhausted and includes the reset time when disclosed. Another eligible account is tried before giving up; if every account is out of quota, the task stops. Reset hints are still kept as account cooldowns so subsequent requests do not repeatedly hit the closed window.

Ordinary burst throttling remains `RATE_LIMIT`. Pool errors preserve the actual failure class and explanation, including when all accounts were already cooling down. Authentication failures no longer masquerade as rate limits. Empty responses, timeouts, transport and server errors can fail over within the request but do not park accounts globally: an auxiliary Auto review failure must not suppress an otherwise healthy foreground request.

An Antigravity generation HTTP 429 with no retry/reset hint and no confirmed subscription exhaustion triggers a 15-second local cooldown for the affected account/model, not a five-minute lockout. If no other eligible account can serve, DSH can retry after the backoff and the pool rechecks usage before sending another request. The countdown is not a promise that Google will have lifted the limit. An explicit `QUOTA` error or a provider-supplied delay keeps its existing behavior.

Per-bucket rollover snapshots are not used to infer a provider reset. When available, the pool honors the provider's rejected-window signal or `retry-after`. Its recovery hint accounts for both account and model cooldowns, not an unrelated account or an earlier partial recovery.

Transient retries are executed by [`@deepseek-ai/dsh-llm-retry`](https://www.npmjs.com/package/@deepseek-ai/dsh-llm-retry). All five routes default to ten retries after the first attempt, starting at 1 s with 20% jitter and a 60 s ceiling. Long waits are **off by default**. A disclosed delay beyond that ceiling fails the turn instead of clamping it and retrying too early.

```yaml
- name: '@deepseek-ai/dsh-llm-retry'
- name: dsh-plugin-subscriptions
  config:
    rateLimit:
      wait: false          # default; true explicitly allows long RATE_LIMIT waits
      maxWaitMs: 21600000  # opt-in ceiling: 6 hours
```

`wait: true` only widens the retry delay ceiling for retryable failures; it **never makes `QUOTA` retryable**. Existing explicit `wait: true` configurations remain honored. The host shares that ceiling with exponential backoff, so opting in also permits longer waits for unrelated transient failures. Copilot uses generic `retry-after`; unrecognized rate-limit headers are logged for diagnosis.

## Proxy

DSH `v0.1.3-alpha.1` introduces host-managed proxy routing. Prefer configuring `HTTP_PROXY` / `HTTPS_PROXY` (or `ALL_PROXY`) and `NO_PROXY` in the launch environment or `$DSH_HOME/.env`, then restart DSH and **disable the plugin proxy**. See the [DSH network proxy guide](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.1.3-alpha.1/docs/user/guide/network-proxy.md). Proxy credentials in environment variables are inherited by child commands; this differs from keeping them in the plugin's private config. Existing settings are not deleted or migrated automatically.

The optional plugin override remains available for supported older DSH hosts and subscription-only routing. Every subscription request — token exchanges, model-API streams, usage lookups, model discovery, and the `web_search` / `x_search` / `image_generate` / `video_generate` tools — can use it. Configure it in **Settings → Subscriptions → Proxy → Configure…**: enable the flag, enter the proxy URL (`http://127.0.0.1:7890`), optional username/password, and an optional comma-separated bypass list (`127.0.0.1`, `localhost`, `*.example.com`). Disabled or bypassed requests use DSH's global fetch routing, **not necessarily a direct connection**; use the host's `NO_PROXY` when direct routing is required. The password is stored in `~/.dsh/plugins/subscriptions/proxy.json` (mode 0600) and is never returned to the browser. A "Test" button probes one endpoint through the current configuration and shows the HTTP status/latency.

Changes apply immediately to subsequent requests — no restart needed. The OAuth authorization page opens in your browser and follows the browser/system proxy, not this setting.

`http://`, `https://`, `socks5://` and `socks5h://` origins are all accepted (credentials in the URL are used for proxy authentication; SOCKS5 resolves destination names at the proxy).

### Per-account proxies

Each account of every subscription can route through its own proxy, independently of the plugin-wide setting above. In **Settings → Subscriptions → Manage…**, every account card has one **Proxy** field:

```
socks5://user:pass@proxy.example:1080
http://proxy.example:8080
```

The value is plain text — it is shown, edited and stored as typed, credentials included, in `~/.dsh/plugins/subscriptions/provider-settings.json` (mode 0600). Everything that account sends goes through it: model requests (pooled and independent entries), token refresh, quota/usage lookups, per-account model discovery, the Codex reset-credit redemption, Claude's background keychain sync, and that account's tool calls (`x_search`, `video_generate`, `image_generate`, and `web_search` for the default Codex account).

Logging in a brand-new account is the one exception: the OAuth token exchange happens before the account exists, so it follows the plugin-wide proxy (or the host's own network settings) — the OAuth consent page itself always opens in the browser.

An account with the field blank follows the plugin-wide proxy (and DSH's own network settings when that is disabled). An account with a proxy does **not** consult the plugin-wide bypass list: naming a proxy per account is an explicit choice for that account's traffic. A proxy that cannot be reached fails the request — it never silently falls back to a direct connection. Saving takes effect on the next request; no restart, and no pools or sessions are disturbed.

#### Testing one account's proxy

Every account card also has a **Test model fetch** button: one live model-list request for that account alone, reported on the card (model count, latency and the route actually used on success; the cause on failure). It answers one question per account — *can this account pull models through its own proxy?*

- **It tests what the field says, saving not required.** An unsaved proxy URL is used for that probe only, through a throwaway tunnel; the account's live traffic keeps using the stored setting. A blank field means this probe deliberately takes no account proxy, so it exercises DSH's own network settings even when a proxy is saved.
- **One account per click.** No sibling account, pool or session is touched, so one account's broken proxy can never be masked by another's working one.
- **No cache in, no cache out.** The probe is a real request: a cached or built-in catalog is never replayed as success, and the probe does not rewrite the saved model lists (those still refresh on the normal schedule, or via "Refresh model lists").
- **The answer is checkable.** Success reports whether the request left through the account proxy or DSH's network settings; a failure names the cause (`connect ECONNREFUSED`, an unsupported proxy scheme, a revoked login), so "the proxy is unreachable" is never confused with "the account is logged out". A token that expired on its own is refreshed during the probe, exactly as a normal request would.

## Related plugins

This plugin only supplies model routes. Approval policy lives elsewhere:

- [`dsh-plugin-auto-review`](https://github.com/delef/dsh-plugin-auto-review) — provider-native automatic review for DSH tool approvals. It reproduces Codex Guardian and Grok escalation logic on top of the `codex` / `grok` routes registered here (or compatible routes from other DSH LLM adapters) via `ctx.llm.stream()`, and does not touch accounts or credentials. Install with `dsh plugin --profile web add dsh-plugin-auto-review`.
- [`dsh-sidebar-session-provider-icon`](https://github.com/prgrmrwy/dsh-sidebar-session-provider-icon) — tells the routes registered here apart in the session list: it draws the brand logo of the model selected in the composer in front of each sidebar session title, so a `codex`, `claude`, `grok` or `copilot` session (or an aggregator route) is recognisable without opening it. Reads DSH's own model-selection state, with a last-request fallback for history sessions. It reuses the host’s model catalog and does not call model providers directly. Install with `dsh plugin --profile web add dsh-sidebar-session-provider-icon`.

## Develop

```sh
pnpm install   # development baseline: published DSH 0.2.1-rc.2 packages
pnpm build     # tsc (lib/) + tsdown (lib/client.js browser bundle)
pnpm test      # node --test over compiled unit specs
```

For the optional offline quota UI check, point `PLAYWRIGHT_PATH` at an installed Playwright package and run `node test/subscription-usage-browser.mjs`. It uses synthetic accounts and intercepted browser routes, without a DSH server or credentials.

After `pnpm build`, `node test/client-bundle-browser.mjs` (same `PLAYWRIGHT_PATH`; `PLAYWRIGHT_CHROMIUM_EXECUTABLE` selects a browser) loads the built `lib/client.js` unmodified against a stand-in for the DSH `0.2.2` module table and drives the composer usage badge: registration, placement, dismissal and resizing. `CLIENT_BUNDLE=<path>` points it at another build, such as an installed copy.

The pnpm package extension (in `pnpm-workspace.yaml`) supplies the published UI primitives' browser dependencies for Node component tests. DSH supplies those libraries to the browser at runtime.

`node scripts/make-dist.mjs <outDir>` (run by `dist.yml` after `pnpm build` and `pnpm test`) assembles the `dist` branch tree: `lib/`, `cordis.patch.yml`, docs, and the manifest stripped of scripts, dev dependencies, and pnpm settings.

`prepare` (used by source git installs without `#dist`) runs `tsdown.prepare.config.ts`: a self-contained bundle build of both faces with all `@deepseek-ai/*` specifiers external — they resolve from the dsh installation at runtime, so this package never carries a second cordis copy.

After `pnpm build`, restart `dsh web` to pick up changes.

### Release

Releases are published by GitHub Actions ([`release.yml`](.github/workflows/release.yml)), not from a maintainer machine. Bump `version` in `package.json`, commit, then push a matching tag:

```sh
git tag v0.9.8 && git push origin main v0.9.8
```

The workflow checks that the tag matches `package.json`, installs with the frozen lockfile, runs `pnpm build` and `pnpm test`, publishes through [npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers) with a [provenance attestation](https://docs.npmjs.com/generating-provenance-statements), and creates the GitHub release with generated notes. Prerelease versions (`0.10.0-rc.1`) go to the `next` dist-tag. No npm token is stored in the repository: npm authenticates the workflow via OIDC, and the provenance on the npm package page links each published tarball to the exact commit and workflow run that built it.

## Layout

- `src/index.ts` — plugin entry: config schema, adapter registration, auth-change re-announce, RPC wiring
- `src/auth/` — PKCE/JWT helpers, token store, OAuth flow engine (temp loopback callback server), Claude Code credential reader (Keychain/file), pasted Claude token parser, `/subscriptions-auth` RPC channel
- `src/providers/` — per-provider OAuth constants/exchange/refresh + `LlmAdapter`s, multi-account token plumbing (`accounts.ts`), the pool (`pool.ts` + `pool-health.ts` / `pool-usage.ts` / `pool-family.ts`), and `rate-limit.ts` (reset-instant parsing + retry policy)
- `src/translate/` — dsh `Message[]` ⟷ OpenAI Responses / Anthropic Messages / Antigravity wire formats, SSE → `StreamChunk`
- `src/providers/codex-search.ts` — Codex provider for DSH's native `web_search` capability
- `src/tools/` — `x_search`, `image_generate`, and `video_generate`
- `src/client/` — the Settings → Subscriptions page (browser half, zh/en, theme-token aware)
