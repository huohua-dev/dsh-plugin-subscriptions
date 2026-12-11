# dsh-plugin-subscriptions [![Awesome DSH Plugin](https://awesome-dsh-plugin.com/badge.svg)](https://awesome-dsh-plugin.com)

[English](README.md) | 中文

把你的 **ChatGPT(Codex)**、**Claude**、**Grok(X Premium)**、**GitHub Copilot**、**Google Antigravity** 和 **Meta Muse Code** 订阅当作 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 的 LLM provider 使用 —— 不需要 API key。Codex、Grok 和 Antigravity 通过 dsh web 界面 OAuth 登录(设置 → 订阅);Copilot 和 Muse Code 分别使用 GitHub 与 Meta 的 OAuth 设备码流程;Claude 在存在 Claude Code 会话时直接导入凭据(macOS Keychain 或 `~/.claude/.credentials.json`),否则回退到同样的浏览器 OAuth 流程,因此不要求安装 Claude Code CLI。Token 保存在 `~/.dsh/plugins/subscriptions/auth.json`(权限 0600),过期自动刷新。

## 订阅与模型显示名

在 **设置 → 订阅 → 管理** 顶部修改订阅显示名，在 **编辑模型列表** 中修改模型显示名；使用同一组保存／取消按钮，留空或恢复默认后保存可恢复原名。名称按服务商和模型 ID 存储在原有 `provider-settings.json`，跨重启和目录刷新保留。名称为最多 80 字符的单行文本，仅改变显示，不改变 provider、模型 ID、推理参数或账号路由；现有账号别名可继续独立使用。

订阅显示名也用于原生模型选择器的服务商分组标题；清空显示名并保存后，分组恢复为服务商默认名称。

## Antigravity 模型与推理强度选择

将同一模型的 Low / Medium / High 变体合并为一个条目，复用 Codex 的原生模型与推理强度选择控件。存在时，`agentModelSorts` 决定可选模型及顺序，只合并其中明确的 Low / Medium / High 变体。`tieredModelIds` 中的 `pro` / `flashLite` 是分类键，不会创建模型或扩展列表。请求保留目录中的 `thinkingLevel` / `thinkingBudget`，旧的具体模型 ID 仍可用于历史会话。

未设置有效偏好时，默认按 High、Medium、Low 的顺序选择可用强度。账号池沿用各成员能力交集。安装后请刷新模型目录；旧目录缺少官方列表元数据时只能按兼容规则过滤，真实账号的选择器与用量显示已有截图验证；所有模型及强度的实际请求仍需进一步验证。参见 [验证说明](docs/issue180-testing.md)。

Antigravity 用量优先读取 `retrieveUserQuotaSummary`，只展示服务端明确返回的共享限额。Gemini 组包含 Argon；原生常见的两组（Gemini、Claude/GPT）各有周/5小时窗口，账户共享组不随模型白名单隐藏。设置页与订阅弹层复用分组展示，横条和百分比均表示剩余份额，不按Low/Medium/High重复列出。摘要缺少共享组时补读未覆盖的可选型号原始额度，不根据重置时间推断周期；补读失败保留有效摘要、取消向上传播。

## 演示

设置 → **订阅**:每个 provider 的登录/退出,无需 API key。Claude 有 Claude Code 会话时导入凭据,否则和 Codex、Grok 一样走 OAuth(以下设置截图使用演示账号与目录数据):

![订阅设置页](https://raw.githubusercontent.com/V1ki/dsh-plugin-subscriptions/main/docs/images/subscriptions.png)

模型显示、默认推理档和上下文已合并到 **编辑模型列表**，统一保存或取消：

![Model settings](https://raw.githubusercontent.com/V1ki/dsh-plugin-subscriptions/main/docs/images/model-settings.png)

按 provider 配置图片生成、视频生成和 X 搜索，工具开关仅影响保存后新建的会话：

![Provider tools](https://raw.githubusercontent.com/V1ki/dsh-plugin-subscriptions/main/docs/images/provider-tools.png)

已登录的 provider 会带着实时模型目录进入会话模型选择器:

![模型选择器中的订阅模型](https://raw.githubusercontent.com/V1ki/dsh-plugin-subscriptions/main/docs/images/model-picker.png)

声明了推理等级的模型会在同一菜单里多出**推理等级**选择 —— Codex 系列模型、Grok 4.6 / 4.5,以及 Copilot 的推理模型(档位和默认值来自各 provider 的实时目录,不是硬编码列表;Copilot 的 `capabilities.supports.reasoning_effort` 数组会按协议映射为 chat completions 的 `reasoning_effort` 或 Responses 的 `reasoning.effort`)。同时声明两个 Copilot 端点的模型(gpt-5.4、gpt-5-mini)默认走 chat completions,但请求同时携带函数工具和推理等级时会自动改走 `/responses` —— Copilot 在 chat 线路上拒绝这种组合:

![推理等级选择器](https://raw.githubusercontent.com/V1ki/dsh-plugin-subscriptions/main/docs/images/model-effort.png)

目录声明了 fast tier(即 codex CLI 的 fast 模式)的 Codex 模型,会在输入框工具行(模型选择器旁)多出一个**速度**开关 —— 标准 / 快速(`service_tier: priority`),按会话生效。`/fast` 斜杠命令提供同样的弹窗选择;当前模型不支持快速档时会提示原因。

子代理的默认速度单独按模型设置：**设置 → 订阅 → ChatGPT（Codex）→ 管理 → 编辑模型列表 → 子代理默认速度**。点击「保存更改」后，对子代理的后续请求生效，正在运行的子代理也会采用新设置。该设置重启后保留，与父会话使用什么模型无关；主会话的速度不会传递给子代理。如果在某个子会话中明确选择了速度（包括标准档），则优先使用该会话的选择；会话内的明确选择重启后重置。快速档仍要求实际使用的 Codex 模型目录声明支持。宿主无法提供运行中 Agent 的来源元数据时，未明确设置速度的会话保持标准档。

![速度开关及其标准/快速菜单](https://raw.githubusercontent.com/V1ki/dsh-plugin-subscriptions/main/docs/images/speed-toggle.png)

输入框下方的统计行会多出一个**订阅用量**胶囊，显示当前会话所选模型对应服务商的额度信息（选 Codex 模型时显示 Codex，选 Grok 模型时显示 Grok，以此类推）。状态栏最多显示一家，且仅当选用订阅模型时显示：切到官方或自带 Key 的模型即隐藏，不会把上一次的订阅留在屏幕上；宿主暂时读不到当前模型时沿用当前选择，避免轮询之间闪烁。这些状态不跨页面刷新保存。点击可展开查看所有已登录服务商及其全部账号 —— 默认账号带星标，当前服务商排在最前。Antigravity 仅预览当前模型的额度窗口（每个账号最多两个），其余模型窗口默认折叠，仍可点击展开。

在 **设置 → 订阅 → 状态栏额度显示** 中可选择 **仅显示当前订阅**（默认）或 **不显示**。显示偏好自动保存到当前浏览器，立即生效、刷新后保留，并在同源标签页之间同步；不影响设置页的额度详情、模型选择或账号路由。

独立的 **额度百分比** 选项可选择 **已用（默认）** 或 **剩余**，统一应用于设置页、输入框状态栏和展开后的账号详情。两项偏好都保存在当前浏览器，并在标签页之间同步。进度条按所选方向填充，告警颜色仍依据**已用**额度（80% 警告，95% 严重）。未知或无效数据不会显示为剩余 100%；重置时间已过时，保留最后上报值并明确提示等待刷新。

紧凑徽标刻意保持很窄：只有一个账号时只显示服务商名称和最多两个百分比，例如“Codex · 已用 13% / 已用 25%”，5 小时限额在前、每周限额在后。窗口名称、过期提示、其余窗口和 Codex credits 都放在点击展开的详情里，那里的账号行仍为默认账号标星。多账号时徽标显示例如“Codex · 2 个已登录账号”，展开后逐账号保留窗口、模型范围和重置时间，不对百分比求和或平均。已登录账号不一定属于当前模型的账号池；默认星标和会话粘性记录都不能证明哪个账号成功服务了请求。

设置页和展开详情显示最后成功获取时间、过期状态，以及刷新失败后的可重试时间；不支持查询、空结果、查询失败且无历史数据分别提示。旧后端未提供额度时间时，显示收到响应的时间，并明确说明未提供额度更新时间；收到响应不代表上游额度已经刷新。账号的刷新按钮发送 `force: true`，仍遵守端点失败冷却；打开徽标仅普通重读，不强制刷新。刷新失败会保留旧值及其状态，不绕过端点冷却。已打开的设置页和徽标通过连接内的共享内存同步额度读取结果，获焦时只读这份内存，不增加上游请求；获焦不会轮询服务端缓存，既有徽标轮询和手动刷新行为保留。显示偏好不会改变内部 `usedPercent`、账号选择、耗尽保护或冷却策略。账号池成员和最近成功服务账号记录仍由 [#202](https://github.com/V1ki/dsh-plugin-subscriptions/issues/202) 独立跟进；本次未接入 #182、#184、#187 的 Antigravity 汇总端点及分组方案。

![订阅用量胶囊展开后显示所有服务商与账号](https://raw.githubusercontent.com/V1ki/dsh-plugin-subscriptions/main/docs/images/usage-badge.png)

`image_generate` 工具生成的图片直接内联显示在对话里:

![image_generate 内联显示生成的图片](https://raw.githubusercontent.com/V1ki/dsh-plugin-subscriptions/main/docs/images/image-generate-inline.png)

`provider` 参数可选择生图后端——同一条提示词分别走 GPT(`gpt-image-2`,上)和 Grok(`grok-imagine-image-2.0`,下):

![image_generate 的 provider 参数对比 gpt 与 grok](https://raw.githubusercontent.com/V1ki/dsh-plugin-subscriptions/main/docs/images/image-generate-providers.png)

`video_generate` 工具生成的视频直接内联播放:

![video_generate 内联播放生成的视频](https://raw.githubusercontent.com/V1ki/dsh-plugin-subscriptions/main/docs/images/video-generate-inline.png)

## 用量看板与 Token 历史

点击 DSH 左侧边栏的 **订阅** 进入统一页面，顶部可在 **用量**（默认首页）与 **设置** 之间切换（旧版无侧边栏的宿主继续保留 **设置 → 订阅** 入口）。用量看板跨 **Codex**、**Claude**、**Grok**、**Antigravity** 与 **Muse Code** 聚合记录输入、输出、缓存读取与缓存写入 token，支持按服务商、账号（含已退出登录的历史账号）以及时间范围（`7 天`、`30 天`、`90 天`、`全部`）筛选。服务商上报的推理 token 已包含在输出中，不重复计入总数；重叠的 5 小时与每周额度窗口在每日统计与 KPI 汇总中自动去重。暂不统计 Copilot。

- **总览与趋势**：KPI 汇总卡片、**26 周 UTC 日历热力图**（点击任意日期可下钻查看当日模型与服务商明细）、每日 Token 堆叠柱状趋势图，以及 **按模型 / 按服务商** 分布视图。
- **额度周期统计**：双轴组合图同屏对比每个 5 小时 / 每周周期的 Token 用量（左轴柱状）与额度消耗百分比（右轴折线，带峰值刻度；未采集到额度占比时自动断开不误画为 0%），并提供进行中周期快捷胶囊与行内周期详情卡。

![侧边栏订阅用量看板：KPI 汇总、26 周日历热力图、每日趋势与用量分布](https://raw.githubusercontent.com/V1ki/dsh-plugin-subscriptions/main/docs/images/usage-dashboard.png)

![额度周期统计双轴组合图：周期 Token 用量与额度消耗百分比对比](https://raw.githubusercontent.com/V1ki/dsh-plugin-subscriptions/main/docs/images/usage-quota-cycles.png)

插件在本地 `~/.dsh/plugins/subscriptions/usage/`（权限 `0600`）保存汇总计数、周期额度占比和窗口元数据，不在这里保存提示词、凭据或逐请求日志。**清空历史** 支持清空单个服务商或全部服务商在该插件中的本地用量历史，不影响 DSH 会话、账号或实时额度。打开看板不会额外请求额度，也不估算费用。

## Provider 一览

| 路由     | 订阅             | 模型 |
|----------|------------------|------|
| `codex`  | ChatGPT Plus/Pro | 从 `chatgpt.com/backend-api/codex/models` 实时获取 |
| `claude` | Claude Pro/Max   | 订阅内所有可用模型(Opus、Sonnet、Haiku、Fable —— 静态目录,随插件更新) |
| `grok`   | X Premium (xAI)  | 从 `api.x.ai/v1/models` 实时获取(仅对话模型);推理等级来自 Grok CLI 目录(`cli-chat-proxy.grok.com/v1/models`) |
| `copilot` | GitHub Copilot  | 从 `api.githubcopilot.com/models` 实时获取(两种 wire 的对话模型,含按模型的视觉标记与推理等级);登录使用 OAuth 设备码流程(在 `github.com/login/device` 输入页面显示的验证码) |
| `antigravity` | Google Antigravity | 从 Antigravity `v1internal:fetchAvailableModels` 实时获取;请求使用 `generateContent` / `streamGenerateContent`,支持文本、图片、流式推理与工具调用转换 |
| `muse` | Meta Muse Code | `api.meta.ai/muse-code/models` 非空时使用实时目录，否则使用内置 Muse Wonder / Spark 模型；请求走 `api.meta.ai/v1/responses` 的 Responses API；登录使用 Meta 设备码流程（在 `auth.meta.com` 确认显示的验证码） |

只有已登录的 provider 才会出现在会话模型选择器里;登录/退出后列表自动刷新。支持视觉的模型会声明 `['text', 'image']` 输入模态,图片内容会被翻译成各 provider 的 wire 格式。

已登录的卡片还会显示**订阅用量**——按限额窗口(5 小时会话窗、每周窗,以及计划包含的按模型每周窗)展示已用百分比、进度条和重置时间,并带刷新按钮。Codex 用量来自 `chatgpt.com/backend-api/wham/usage`(同时报告计划类型),Claude 用量来自 `api.anthropic.com/api/oauth/usage`,Grok 用量来自 Grok Build CLI 代理的 `cli-chat-proxy.grok.com/v1/billing`(即 CLI `/usage` 面板的数据源,报告共享每周额度和订阅档位)。Antigravity 从 `retrieveUserQuotaSummary` 显示共享限额，按 Gemini、Claude/GPT 与 Gemini 4 Argon 展示剩余百分比和重置时间；`loadCodeAssist` 提供订阅档位与积分。摘要不可用时仅回退到可选模型的原始限额。Muse Code 的订阅档位和 5 小时/每周窗口来自 `api.meta.ai/muse-code/key` 的签发响应。Copilot 没有用量接口,其卡片不显示用量区块。

随 provider 启用自动注册的工具:

- **`web_search`** 搜索提供商(Codex)—— 通过 DSH 原生的 `web_search` 工具和引用界面使用 Codex 托管的网页搜索,复用默认 Codex 账号,若该账号配置了独立代理也会一并使用。它只是注册到宿主 `web` 能力位上的候选之一,不会独占:未挂载其他搜索提供商时 DSH 自动选中它,与其他提供商共存时由宿主自己的 `web.searchProvider` 配置决定优先级。在 Codex 的 **Provider tools** 里关闭 **Web search** 只会撤回本提供商,宿主的 `web_search` 工具仍归其余已注册的提供商使用。
- **`x_search`**(Grok)—— xAI 托管的 X 搜索,返回 `{ answer, citations }`。
- **`image_generate`**(ChatGPT 或 Grok)—— 经 Codex 后端调用 `gpt-image-2`,或经 `api.x.ai/v1/images/generations` 调用 `grok-imagine-image-2.0`。`provider` 参数指定首选提供方(`gpt` 为默认值,可选 `grok`);首选方未登录时自动回退到另一方。图片保存到 `~/.dsh/plugins/subscriptions/images/` 并返回路径。Grok 路径上 `size`/`quality` 参数会映射为 Grok 的 `aspect_ratio`/`quality`。
- **`video_generate`**(Grok)—— 经 `api.x.ai/v1/videos` 调用 `grok-imagine-video-1.5`(异步提交 + 轮询);MP4 保存到 `~/.dsh/plugins/subscriptions/videos/` 并返回路径,视频直接在对话里内联播放。支持时长(1–15 秒)、宽高比、分辨率,以及通过 `image_url` 做图生视频。

`image_generate` 也支持编辑：模型在需要修改或参考已有图片时传入可选的 `referenceImages`（1–5 张完整 DSH 附件引用），未传时继续文生图。参考图可以来自用户上传、`read_image` 的结果或之前生成的图片；本地文件需先调用 `read_image`，不能把文件路径当作引用。图片旁的引用文本和工具结构化结果可直接复用。引用顺序对应提示词中的图片顺序，编辑结果保存为新文件并可继续编辑，也可切换 GPT/Grok 使用同一参考图。

Codex 编辑走 `/backend-api/codex/images/edits`，Grok 编辑走 `/v1/images/edits`；沿用现有 provider 偏好、未登录回退及会话工具开关。空数组、重复或无效引用、超过附件限制会报错，不会降级为文生图；编辑需要 DSH 附件服务。

图片生成与编辑共用同 provider 的账号调度：首次优先默认账号，成功后在当前会话优先复用；收到明确的额度、认证或图片能力拒绝时尝试其余账号。401 最多刷新后重试一次。冷却状态仅用于图片请求，并读取服务商返回的重置时间；登录/退出会清理相关状态。网络中断、超时、5xx 和参数错误不会自动重发，避免重复出图。`pool.enabled: false` 或 `pool.autoAccounts: false`（兼容 `autoFamilies`）关闭图片自动账号池，恢复默认账号直连。图片调度不使用对话模型目录、对话用量评分、`families` 或 `tiers`。

## 安装

### DSH 兼容性

DSH peer 统一使用三段短范围，不设上限：`>=0.2.0-rc.2 || >=0.2.1-0 || >=0.2.2-0`。第一段保留最低支持版本；其后每一段是一条受支持版本线（`0.2.1`、`0.2.2`）的预发布锚点，让该线所有 alpha/RC 都满足 npm/pnpm 默认的 peer 匹配规则，避免这五个 DSH peer 对该版本线产生版本不匹配警告。以后每条受支持的预发布版本线只维护一个锚点，不再逐个追加 RC。开发依赖固定到 `0.2.2-rc.3`（cordis `4.1.0`）。

Harness 使用 `includePrerelease: true`，放行不低于下限的所有版本，包括未来预发布版。npm/pnpm 默认规则允许更高的正式版，但新的预发布版本线仍需显式锚点，例如为 `0.2.3` 预发布版添加 `>=0.2.3-0`。当前不设上限，不会拦截未来可能不兼容的版本；准入不代表运行时兼容保证。

准入不等于运行时兼容，DSH `0.2.2-alpha.2` 就是例子：它从 `@deepseek-ai/dsh-client-ui-primitives` 移除了 `useAnchoredPosition`（以及 `AnchoredPositionOptions`，见升级指南「CSS-anchored menus」）。浏览器 bundle 在运行时才读取宿主模块，徽章里的具名导入因此变成 `undefined`，每次渲染都会抛错；框架会撤下崩溃的 slot 条目，输入框下方的订阅用量胶囊便悄无声息地消失。现在徽章自己负责弹层定位和点击外部关闭（`src/client/anchored-panel.ts`），只按名称读取宿主的图标。`test/host-primitives-contract.spec.ts` 固定了 DSH `0.2.2-rc.2` primitives 模块的导出集合，客户端代码一旦具名导入集合之外的名字就会失败；可选的 `test/client-bundle-browser.mjs` 会把构建好的 `lib/client.js` 放到缺少该 hook 的模块表上加载。

`0.9.16` 版本把 DSH `0.2.2` 纳入受支持版本线：peer 范围加入 `>=0.2.2-0` 锚点，开发依赖固定到 `0.2.2-rc.3`（cordis `4.1.0`；pnpm package extension 移到了 `pnpm-workspace.yaml`）。DSH `0.2.2` 的 `LlmError` 构造函数在类型上只接受内置失败码，运行时行为不变（见升级指南「`new LlmError` 只接受内置失败 code」），因此携带其他 code 的失败（Muse 等提供方自有的 code，或池重新抛出的成员失败）在宿主提供 `LlmError.fromFailure` 时用它构造，旧宿主上仍用原构造函数，所有 code 保持不变。图片/视频工具视图在宿主提供流式 `args` 视图时读取它，因此调用还在准备阶段时标题就能显示 prompt，旧宿主则回退到原始参数。Antigravity 推理档位新增 `xhigh`：`-xhigh` 模型 id 作为「Extra High」档位并入所属模型家族，默认档位仍为 High。

`0.9.10` 版本新增对 DSH `0.2.1-rc.1` 的支持，开发依赖固定到该运行时（cordis `4.0.5`、schemastery `3.18.5`）。DSH 会拒绝启动 peer 依赖范围不包含当前运行时的插件，因此在任何 `0.2.1` 版本上 `0.9.9` 及更早版本都会被兼容性检查拦下；该版本 peer 范围加入了 `^0.2.1-rc.1`。该版本的工具准备状态块新增了惰性 `args` 视图，媒体工具视图并不读取它。脱字符范围已覆盖后续 `0.2.1-rc` 版本；它不包含的 `0.2.1-alpha.2` / `0.2.1-alpha.3` 已单独列出。

`0.9.7` 版本新增对 DSH `0.2.0-rc.2` 的支持；DSH `0.2.1-alpha.2`、`0.2.1-alpha.3`、`0.2.1-rc.2` 和 `0.2.1-rc.3` 同样受支持，开发依赖固定到 `0.2.1-rc.2`。适配请求态消息、独立工具结果、工具准备状态和已省略图片的文本占位，同时保留旧历史格式转换。`0.2.1-rc.2` 还要求每个工具调用头都带上参数，且 Web 运行时的 provider 覆盖改为 `Volatile` 引用。该版本不会自动放行其他 `0.2` 预发布版本。

DSH `0.2.1-rc.2` 加载时优先使用已声明的 `engines.dsh`；未声明时，要求所有 `@deepseek-ai/dsh` 和 `@deepseek-ai/dsh-*` peer 范围均匹配当前 DSH 版本，预发布版本也参与匹配。本插件未声明 `engines.dsh`，因此由 DSH peer 范围决定是否允许加载。`@deepseek-ai/cordis` 与 `@deepseek-ai/schemastery` 的 peer 影响包管理器的依赖解析，不参与这项加载检查；它们保留 `^4.0.1` / `^3.18.1` 下限，并额外列出 DSH `0.2.1-alpha.2`、`0.2.1-alpha.3` 自带的 `4.0.5-alpha` / `3.18.5-alpha` 版本，因为这些脱字符范围按 npm 默认的 semver 规则不包含上述预发布版本。

不再支持 DSH `0.1.x`。仍使用该版本线的用户需要升级到受支持的 DSH 版本，或保留与其兼容的旧版插件。

### 管理账号与 Pool 模型

在 **设置 → 订阅 → 对应 provider → 管理** 中编辑账号别名、自动 Pool 参与范围与独立账号模型入口。默认维持自动 Pool；独立入口固定使用一个账号，失效时不会回退到其他账号。此配置仅约束 LLM 路由，不改变图片、视频和搜索工具的账号策略。详见[账号与模型管理](docs/account-management.md)。

### 刷新模型列表

模型选择器优先使用已保存的目录，包括非默认账号的目录；打开或切换已缓存模型时，不等待在线发现，也不会因此发起刷新。插件启动时检查目录，跳过五分钟内已更新的快照；本轮检查结束后，隔 60 分钟再检查。检查失败时保留已有目录，等待下一轮自动检查。没有任何目录缓存的账号，首次仍需等待在线发现。

在 **设置 → 订阅 → 对应 provider → 编辑模型列表** 中点击 **刷新**，可立即获取最新目录并更新会话模型选择器。后台刷新成功后也会通知选择器重新读取。这与订阅用量、凭据刷新是独立机制，后二者行为保持不变。如果显式配置了非空的 `models.<provider>`，仍使用指定列表，不进行在线发现。

Codex 的目录可见性受请求中的 `client_version` 影响。默认自动读取 npm 官方 `@openai/codex` 包公开元数据中的稳定版本，不安装 CLI，也不向 npm 发送订阅登录凭据。查询成功后在内存缓存六小时；失败后五分钟再试，保留上次成功版本，首次失败则回退到已验证的 `0.153.4`。查询最多等待 5 秒，多账号共用查询，忽略预发布版和低于当前已知版本的结果。插件加载时还会把 Node 的 Happy Eyeballs 单地址建连尝试超时提高到至少 1.5 秒（不会降低宿主已设的更大值），因为默认 250ms 在一次 TCP 握手就超过该值的高延迟链路上会让所有连接失败。手动刷新模型列表也会重新检查版本。显式配置 `codexClientVersion: '0.153.4'` 时优先使用该值，并关闭自动查询；更改配置后需重启 DSH。模型仍以账号实际权限为准，详见[验证记录](docs/codex-catalog-refresh.md)。

Claude 请求以 Claude Code 的身份发出，接口会按 Claude Code 版本放行新模型（例如 Opus 5.5 要求 2.1.280 或更新）。因此插件会读取 npm 官方 `@anthropic-ai/claude-code` 包公开元数据中的 `latest` 版本，缓存、超时和重试规则与 Codex 查询相同，也不会向 npm 发送订阅登录凭据。上报的版本不会低于本机安装的 `claude` CLI 或插件内置的兜底版本；npm 不可达时就使用这个下限。手动刷新模型列表也会重新检查版本。**设置 → 订阅** 里，Codex 和 Claude 名称旁会显示当前使用的版本号及来源：npm 最新、本机 CLI、内置版本或手动配置。如果显示的是内置版本，说明 npm 查询没有成功。

### 安装命令

本机已有 `dsh` CLI 时,从 npm 安装(预构建产物,无需构建授权):

```sh
dsh plugin --profile web add dsh-plugin-subscriptions
```

也可以从 GitHub 安装预构建的 `dist` 分支(同样无需构建授权):

```sh
dsh plugin --profile web add github:huohua-dev/dsh-plugin-subscriptions#dist
```

`dist` 分支由 GitHub Actions([`dist.yml`](.github/workflows/dist.yml))在每次 push 到 `main` 后自动重建:里面是构建好的 `lib/` 和去掉了生命周期脚本的 `package.json`,pnpm 无需执行任何构建。如果不带 `#dist` 直接安装仓库,拉到的是源码,pnpm 11 会拒绝执行其中的 `prepare` 构建,直到 profile 的 `pnpm-workspace.yaml` 里的 `allowBuilds` 列出**这一个 commit** —— 每个新 commit 都要重新加一条,所以推荐用 `#dist`。

本地检出安装:

```sh
git clone https://github.com/V1ki/dsh-plugin-subscriptions.git
cd dsh-plugin-subscriptions && pnpm install && pnpm build
dsh plugin --profile web add ./dsh-plugin-subscriptions
```

不装进 profile 的 headless 用法(先在 web 界面登录过 —— token 文件是共享的):

```sh
cp overlay.example.yml overlay.yml   # 然后把 name: 改成本检出的 lib/index.js 绝对路径
dsh --profile headless --patch <检出目录>/overlay.yml "你的任务"
```

## 更新

npm 安装的:

```sh
dsh plugin --profile web update --latest dsh-plugin-subscriptions
```

GitHub 安装的:重新执行一遍 `add github:huohua-dev/dsh-plugin-subscriptions#dist` —— 会把分支重新解析到最新的预构建 commit。link 的本地检出只需在检出目录里 `git pull && pnpm build`。

无论哪种方式,更新后都要重启 `dsh web` 才会加载新版本。

## 使用

1. `dsh web`,打开打印的 URL。
2. **设置 → 订阅**:点对应 provider 的「连接」。若先运行过 `claude` 并登录,Claude 会即时导入凭据;没有凭据时,Claude 也和其他 provider 一样在浏览器里授权。Codex、Grok 和 Antigravity 在打开的标签页里授权;Copilot 会显示 GitHub 设备码,需在 `github.com/login/device` 输入;Muse Code 会显示验证码，在打开的 `auth.meta.com` 页面确认即可;无浏览器环境下可展开手动兜底,粘贴回调 URL 或授权码。Claude 还可以直接导入现成的令牌:见[导入 Claude 令牌](#导入-claude-令牌)。
3. 在任意会话里打开模型选择器(`/model`),选择 **ChatGPT (Codex)** / **Claude (Subscription)** / **Grok (Subscription)** / **GitHub Copilot** / **Google Antigravity** / **Muse Code (Meta)** 下的模型。

> **关于 Google Antigravity 的说明**：直连私有端点有账号被暂停的风险，Google 也可能对 DSH 对话请求返回 HTTP 429，故 **Antigravity 默认关闭**。升级后同样默认关闭，本地凭据与配置会保留。如需启用，可在 **设置 → 订阅** 中手动确认风险；开启不代表 Google 会接受模型请求。

未登录时:该 provider 不出现在选择器里;直接请求会报 `MISSING_CREDENTIAL` 并提示去设置页登录,不影响其他功能。

### 导入 Claude 令牌

如果手里只有一个 `sk-ant-oat01-…` 令牌——`claude setup-token` 输出的长期令牌,或别人给你的 Claude 订阅令牌——可以在 **设置 → 订阅 → Claude → 导入令牌** 里粘贴。粘贴内容可以是裸令牌、带引号的令牌、`export CLAUDE_CODE_OAUTH_TOKEN=…`,或 `setup-token` 的整段输出,取其中的 `sk-ant-oat…` 令牌(一次只导入一个令牌,一段内容里出现多个不同令牌会被拒绝)。把令牌粘贴进浏览器登录的手动兜底框(*粘贴回调 URL、授权码或令牌*)同样会导入,并结束那次浏览器授权。

粘贴的令牌会成为一个普通的 Claude 账号并加入账号池,但有这些区别:

- **无法刷新。** `claude setup-token` 令牌约一年有效,没有 refresh token,插件不会为它们访问 OAuth 令牌端点。账号卡片显示 **令牌** 标记而不是过期时间(真实过期时间未知)。令牌过期或被撤销后,请求会带着 Anthropic 自己的 401 信息失败;退出该账号后再导入新令牌即可。从 Claude Code 凭据里复制出来的普通短期 access token 也能导入,但几小时内就会失效——这类请用 **导入 Claude Code** 或 **浏览器授权**。同时粘贴 access token 与 refresh token 会被拒绝并给出同样的建议。
- **没有用量和邮箱。** `setup-token` 令牌只有 `user:inference` 权限,资料和用量接口会拒绝它。账号以脱敏标识(`sk-ant-oat01-…ab12`)显示,用量区域会说明为什么没有额度;账号池把它当作没有额度信息的账号。能读取资料的令牌(普通登录的 access token)会显示邮箱和套餐,用量照常可用。校验没能完成(离线、走代理)的令牌会保留下来,权限范围记为未知:用量照常尝试,若返回 403 则显示为「没有额度信息」而不是报错。
- **只在导入时校验一次。** 一次 `GET /api/oauth/profile` 请求即可区分有效令牌(200;缺少资料权限时为 `permission_error` 类型的 403,`setup-token` 令牌就是如此)和已撤销或输错的令牌:`authentication_error` 类型的 401 会连同原因被拒绝,且不保存任何内容。其他回应——没有网络、5xx、不认识的 401 或 403——都会保留令牌,第一次请求时才见分晓。如果令牌被终端换行截成两段,只会读到前半段并被校验拒绝;请把令牌粘贴成一行。
- **不会替换其他登录。** 粘贴的令牌按令牌本身归档,重复导入同一个令牌是原地更新,也不会覆盖同一个人以邮箱归档、可刷新的登录。
- **请自己留一份。** `claude setup-token` 不会再次显示令牌;而本功能之前的插件版本不认识粘贴的令牌,下次写入 `auth.json` 时会把它们丢掉。
- **其他 Anthropic 密钥会被点名而不是误用。** API key(`sk-ant-api…`)、refresh token(`sk-ant-ort…`)和 claude.ai 会话密钥(`sk-ant-sid…`)会被拒绝并告知应当粘贴什么;以前它们会走到 OAuth 授权码交换,得到含糊的 `invalid_grant`。

### 多账号

每个 provider 可以登录多个账号:连上第一个之后,卡片会出现「添加账号」按钮(Claude 拆分为「浏览器授权」「导入 Claude Code」和「导入令牌」三种)。账号按身份(邮箱/用户名)归档——重复登录同一账号是覆盖更新,不同账号才是新增。浏览器授权以浏览器当前登录的账号为准,要添加不同账号请先在浏览器切换账号,或用无痕窗口走手动授权码。★ 默认账号服务直连路由;池路由会使用所有账号。从 Claude Code 导入的 Claude 账号会与 CLI 的凭据存储保持同步;OAuth 添加的 Claude 账号独立刷新,多个账号不会互相覆盖 Keychain。

### 编辑模型列表、上下文与工具

在 **设置 → 订阅 → 对应 provider → 编辑模型列表** 中搜索并勾选要显示的模型，再点击 **保存更改**。默认自动显示全部模型；手动勾选、全选或清空后会保存明确的显示列表，以后发现的新模型不会自动加入。重新勾选「自动显示全部模型」即可恢复。隐藏仅影响模型选择器和默认推理档列表，已有会话仍可使用隐藏模型；编辑器始终保留完整目录，可随时恢复显示。刷新目录不会覆盖选择。对话框只有一组 **保存更改 / 取消**：保存会把模型列表与上方的账号设置一起提交，取消会同时丢弃两者并关闭对话框。

Codex 可按服务商设置**默认上下文窗口**和**默认输出预留**，也能为单个模型覆盖上下文窗口。目录返回的 `context_window` 和 `max_context_window` 是输入上限；插件加上实际的本地输出预留（默认 8,192 token，模型配置中的 `maxTokens` 优先），换算成 DSH 的总窗口。模型窗口优先于服务商默认值；两项都留空则跟随该账号的最大总窗口，没有最大值时以上报的标准窗口为上限。账号池按实际成员分别解析并取最小窗口。这只影响本地压缩时机，不改变 API 容量或输出限制。更长的上下文可能增加延迟和额度消耗。

Grok 模型若目录公布 `context_windows` 档位列表，编辑器会提供上下文窗口下拉：保持 **跟随服务商** 使用目录默认值（当前 256K），或选择 **500K** 这类档位。插件从 Grok CLI 目录读取档位，选择上限不超过目录公布的最大档；目录未提供列表时沿用公布默认值；刷新后不再提供的已选档位会标记为「当前目录未提供」，而不是静默清除。与上面的 Codex 字段一样，这只调整 DSH 的本地上下文预算与压缩时机，不会扩大 API 本身的容量；调大窗口后的计费由服务商决定。新建会话会立即生效；已有会话会在下一条消息更新上下文预算。

同一区块可开关 Codex 的图片生成，以及 Grok 的图片生成、视频生成和 X 搜索。工具策略只影响保存后新建的会话；已有会话及其重启后的恢复保留创建时的策略。图片生成是共享工具，只有 Codex 与 Grok 均关闭或未配置时才完全隐藏；调用时也不会回退到该会话已禁用的 provider。Claude 和 Copilot 当前没有本插件提供的独立工具开关。

设置和工具策略历史独立存于 `~/.dsh/plugins/subscriptions/provider-settings.json`（权限 0600），不受模型目录刷新影响。原有非空 `models.<provider>` 配置仍决定基础目录；界面显示选择在该目录上生效。

### 记住对话速度

Codex 的 **速度** 控件与 `/fast` 按底层模型（与其独立账号入口共用）记住上次成功选择，切换模型及重启主程序后仍保留。偏好存于 `~/.dsh/plugins/subscriptions/model-speeds.json`（权限 0600），与模型编辑器中的子代理默认速度独立。子代理继续采用已配置的默认值，除非在该会话中明确覆盖。快速路由仍须当前目录声明支持；保存失败时保留上次确认值。未传模型的旧 RPC 调用仍仅对当前会话生效。

### 编辑模型的默认推理档

默认推理档已合并进 **编辑模型列表**：每个支持推理档的模型在同一处配置显示、推理档和上下文，统一点击对话框底部的 **保存更改** 后生效。隐藏模型也可以设置推理档；没有推理档的模型不显示下拉框。选择「跟随服务商」清除覆盖，取消会恢复尚未保存的编辑。选项取自模型实时能力目录，账号池使用成员共同支持的档位；自定义池别名不提供无效的推理档覆盖。

原有推理档配置继续从 `~/.dsh/plugins/subscriptions/model-defaults.json`（权限 0600）读取并保存。若保存中途失败，界面会保留未完成的草稿，明确提示已经保存的推理档，并可重试完成。

## 配置

```yaml
- id: llm-subscriptions
  name: dsh-plugin-subscriptions
  config:
    providers: [codex, claude]        # 子集；默认注册六个，Antigravity 仍需手动开启
    streamIdleTimeoutMs: 300000
    claudePromptCacheTtl: 5m           # Claude 提示缓存时长:5m(默认)或 1h
    museAutoContinue: true             # Muse:模型宣告下一步后收尾时自动追问一次(默认开启)
    claudeDeferTools: []               # Claude:按名称延迟加载的工具(见下文);为空则请求不变
    rateLimit:
      wait: false                      # 默认关闭；设为 true 才允许长时间等待限流窗口重开
      maxWaitMs: 21600000              # 单次等待上限;6 小时,足够覆盖 5 小时会话窗口
    models:                            # 覆盖实时发现/内置目录
      codex:
        - { id: gpt-5.6-sol, name: GPT-5.6 Sol, contextWindow: 400000, inputModalities: [text, image] }
      copilot:                         # 手工条目会关闭 Copilot 目录发现
        - { id: gpt-5.6-sol, wire: responses }   # 仅 copilot:强制指定上游协议
```

`museAutoContinue`（默认 `true`）控制下文 Muse Code 一节所述的提前收尾保护：设为 `false` 则原样返回模型的收尾方式。

`claudeDeferTools` 列出要延迟加载的工具名(或以 `*` 结尾的前缀,例如 `mcp__*`)。Claude 路由会为这些工具发送 `defer_loading: true`;
只要有至少一个被延迟的工具,就会同时加入 Anthropic 的服务端工具搜索工具(`tool_search_tool_regex_20251119`),模型只在需要时才加载其定义,
从而减少每次请求携带的工具定义。验证见 [`docs/claude-deferred-tools-verification.md`](docs/claude-deferred-tools-verification.md):
30 个约 600 token 的工具,输入由 18,658 降到 713 token。默认为空,此时请求与以往版本逐字节一致。名称匹配模式只能是字面名称或带一个结尾 `*`
的前缀,不是正则表达式。若核心将来把带 `deferLoading` 标记的工具传给本路由,该工具同样会被延迟;目前核心会在请求到达本插件之前移除该标记(本路由未声明 `toolUpdate`),因此实际由名称模式列表决定哪些工具被延迟。API 限制:至少要有一个工具保持加载(搜索工具算一个);被延迟的工具不能带
`cache_control`(本路由从不在工具上加缓存标记,工具与系统提示的缓存标记在 `system` 上)。端到端验证中,带延迟工具的请求可从提示缓存读取;Anthropic 文档也说明延迟工具不影响已缓存的前缀
([提示缓存与工具](https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-use-with-prompt-caching));长会话中的命中率未测量。

`claudePromptCacheTtl` 决定 Anthropic 在最近一次使用之后保留 Claude 对话缓存多久。工具+系统提示前缀的
缓存断点始终带 `ttl: "1h"`（与 Claude Code 一致），此设置只控制对话中的缓存断点：默认 `5m` 不带 `ttl`
字段，设为 `1h` 时也带上 `ttl: "1h"`。前缀断点排在最前，因此不会出现 Anthropic 拒绝的"5 分钟断点之后
跟 1 小时断点"的顺序。缓存读取
无论哪档价格相同；区别在于 1 小时档的*写入*按基础输入价的 2 倍定价，而不是 1.25 倍。
如果你经常在两条消息之间停顿 5–60 分钟且能复用前缀，`1h` 可能更划算；收益取决于工作负载，不能据此
保证订阅额度节省。如果经常在 5 分钟内复用缓存，更高的写入价格可能无法回本。Claude Code 自己在订阅下
对主对话默认请求 1 小时，见
[Claude Code 的提示缓存说明](https://code.claude.com/docs/en/prompt-caching#which-ttl-each-request-gets)。
在已有缓存的对话上修改该设置可能产生一次前缀重写：带对话尾部缓存点的测试中，5 分钟写入之后的第一个
1 小时请求重写了前缀，但只使用系统缓存点时可以命中。5 分钟请求可以读取 1 小时条目；用 1 小时标记读取
旧的 5 分钟条目不会升级其生命周期。压缩（compaction）和会话标题请求保留原有辅助请求行为，仍使用 5 分钟。子代理
（subagent）的请求没有插件可见的标记，因此与主对话一样遵循该设置。修改后需重启 DSH 生效，且只影响
Claude；Codex、Grok、Copilot 与 Antigravity 使用各自的缓存机制。

Claude 的扩展思考按 Claude Code 的方式回放：每个 `thinking` 块的签名（以及每个 `redacted_thinking` 的载荷）
与收到的思考文本一起随助手消息保存，之后原样按原位置发回。在工具循环里，模型因此能接着之前的推理继续，
而不必在每次拿到工具结果后重新推导。

本插件保守地只把思考回放给产生它的同一 provider、账号和模型。部分模型支持跨模型回放思考，本插件不启用。
来自其他模型、provider 或池成员的历史仍像以前一样不带思考发送，旧版本保存的推理也是如此。

Anthropic 会把每个思考块绑定到它之前的全部内容（`system` 提示、`tools` 集合和更早的消息）以及它前一个思考块，
见 [preserved thinking](https://platform.claude.com/docs/en/build-with-claude/preserved-thinking#prefix-check)。
插件随每个回复记录这一绑定，只在绑定仍成立时发回思考块：DSH 改动请求中较早的部分（重写系统提示或工具列表、
裁剪工具结果、压缩摘要）时，依赖它的思考会被略去，其余历史照常发送。作为兜底，发往 Claude 5.1 及以后模型的
请求还会要求 API 在发现无效块时丢弃而不是拒绝（`block_binding: { prefix_mismatch_behavior: "drop_block" }`，
配合 `thinking-binding-controls-2026-08-01` beta）；如果 API 仍拒绝某个回放的块，该轮会不带回放思考重试一次。
缓存断点不会落在思考块上（Anthropic 会拒绝）。

`wire`（仅 copilot 条目）把模型固定到 `chat-completions` 或 `responses`。不加该字段手工条目照常
工作——它存在的原因是:实时目录不认识的手工模型否则会默认走 `/chat/completions`，而
responses-only 系列（gpt-5.5/5.6 等）会拒绝该端点。固定为 `chat-completions` 也会退出上文所述
tools+effort 的自动改道。

Antigravity 已内置 [pi-antigravity 使用的公开桌面 OAuth 客户端配置](https://github.com/Rahularya01/pi-antigravity/blob/697858cafcf1faddf2ae898d2f053b2ff26c05e6/SECURITY.md#oauth-client-credentials)，无需额外配置客户端即可点击「登录」进入 Google 授权。使用自定义客户端时，可配置 `antigravity.clientId` 及其可选的 `antigravity.clientSecret`，或设置 `ANTIGRAVITY_CLIENT_ID` 及其可选的 `ANTIGRAVITY_CLIENT_SECRET`。优先级为插件配置、环境变量、内置默认值；ID 和 secret 按同一来源成对读取，自定义 ID 不会继承默认 secret，单独提供 secret 会报错。可选的 `antigravity.baseURL`、`antigravity.userAgent` 和 `antigravity.onboard` 分别控制 API 地址、客户端标识和账号初始化。默认客户端标识与桌面客户端一致（`antigravity/hub/<版本> (aidev_client; os_type=<系统>; arch=<架构>; cl=<n>)`，版本 `2.34.0`）；上游按它决定下发哪些模型（旧标识拿不到分档位的 Gemini 3.8 Flash，Gemini 4 Argon 也只对 `hub` 2.23.0 及以上下发），除非需要固定为别的值，否则 `userAgent` 留空即可。账号无权使用的条目（标记为 `disabled` 或 `*-disabled` 占位模型，例如尚未开通 Argon 的账号收到的 `gemini-4-argon-disabled`）不会出现在模型选择器中。此路由使用 Antigravity OAuth 与 v1internal 项目封装，独立于 Gemini CLI。

Muse Code 复用 Muse CLI 自己的登录方式：在 `auth.meta.com` 走设备码流程（CLI 的公开 client id）拿到 Meta 身份 token，再到 `api.meta.ai/muse-code/key` 换取请求用的 Model API key。身份 token 会保留下来，每天重新签发一次 key（签发是幂等的，不会轮换 CLI 正在用的 key）。同一个签发响应还会返回账号邮箱、订阅档位以及 5 小时/每周用量窗口。请求格式与 CLI 一致（`reasoning.summary: auto`、加密推理、`store: false`、prompt-cache key，以及 CLI 的 user agent 和 `x-client-id`/会话请求头）；推理等级为 `minimal` 到 `max`（默认 `high`）。带工具调用的回合会把已完成的推理项存进该回合的回放状态，下一轮在对应 function call 之前回传，且只回传给相同模型和账号；如果 Meta 以 HTTP 400 拒绝，会去掉推理项重试一次。模型列表来自 CLI 使用的 `api.meta.ai/muse-code/models`（含上下文/输出上限、输入模态、推理档、是否隐藏）。Meta 会在部分网络（包括一些商用代理出口）屏蔽 Muse：在这类网络上目录返回为空（此时使用内置的 Muse Wonder 1.0 / Spark 1.3 / Spark 1.2 目录，并只警告一次），部分模型的请求会时不时被以 404 `model_not_found` 拒绝。每一次这样的拒绝，还会让 Meta 在几分钟内对整个账号、在所有网络上间歇性地拒绝该模型——其他设备、干净 VPS 上的官方 Muse CLI 也不例外（已用同一个 key 实测验证；读取目录或成功的请求不会触发）。因此在目录为空的网络上遇到 `model_not_found` 会立即以 `MUSE_NETWORK_BLOCKED` 失败：不重试，也不冷却账号池成员；之后五分钟内的请求会先重新检查目录再决定是否发送，避免再次被拒。在能列出目录的网络上，404 说明账号还在恢复：插件会就地重试（约 7 秒），仍失败则报为可重试的服务端错误，让 harness 继续重试。请让 `api.meta.ai` 走 Meta 不屏蔽的网络（VPS 或住宅出口，或插件代理设置）；切换后的几分钟内仍可能间歇性出现 404。TLS 和 HTTP/2 指纹不是原因：CLI 本身使用 rustls 上的 HTTP/1.1，在被屏蔽的网络上同样会被拒绝。

**客户端声明(attestation)。** 当请求声明了较多工具、却没有带上 Muse CLI 自己的内置工具声明时,Meta 会用 `403 client_attestation_denied`(「This API key is billed to a Muse Code subscription, and this request does not carry Muse Code's builtin tool declarations」)拒绝订阅计费的 key。因此每个带工具的请求都会在自有工具之前,原样携带 Muse Code 内置的 `muse` 命名空间声明——即 `src/providers/muse-builtin-tools.ts`,从已安装的 CLI(1.4.14)逐字提取;同时在 `instructions` 末尾加一段简短说明,让模型继续调用顶层的会话工具。若模型发出的命名空间调用在顶层也有同名工具(`muse.bash` → `bash`),会去掉前缀交给 harness;其他 `muse.*` 名称则按普通未知工具失败。声明、对外呈现的 CLI 版本与 user agent 需一起更新: Muse Code 改动工具声明后,用 `scripts/extract-muse-builtin-tools.mjs` 重新提取。

**中途停下。** Muse 有时会在一句进度说明（"现在按三档跑图生图："）之后直接结束这一轮，而不发出它刚宣告要做的工具调用。在接口层面这就是一个普通的 `completed` 响应——没有 `phase`、`end_turn` 或状态位能把它和真正的最终回答区分开——所以按"第一个没有工具调用的响应即结束本轮"工作的 harness 就停下来，等你输入"继续"。同一个请求原样回放，在长工具循环的某些节点上多数采样都会这样停，在另一些节点上只有百分之几；在系统提示里加持续工作的指令、或带上目录下发的 `temperature`/`top_p` 默认值，都没有改变这一点。因此这个路由替你手动做的那一步，只做一次：当工具循环中段的回复很短、只有文字、而且看起来不像最终回答（不是向你提问或征求意见，没有列表或代码，也没说"已完成"），或者对你消息的第一句回复只是在宣告接下来要做的动作（"我来创建并推送标签。"）时，会带着模型自己的这句话再请求一次，并附一条通知，问它是否宣告了还没执行的动作。回答里若有工具调用，就接在同一条助手消息后面（通知本身不会写进对话）；若只回文字，说明模型确实已经说完，这次回答直接丢弃、不会展示。这次追加请求是尽力而为——4xx 拒绝会立即放弃，网络断开或 5xx 会最多重试四次，仍失败时本轮方按模型原样结束——简短但完整的回答会多花一次被丢弃的请求。在已记录的会话里，所有提前停下的回复都不超过 110 个字符，而工具工作之后的真正回答都不少于 428 个字符。用 `museAutoContinue: false` 可以关闭。

Antigravity 为 Gemini 使用 `parametersJsonSchema`，为 Claude/GPT-OSS 使用兼容的 `parameters` 子集；本地 schema 引用会先展开，不修改 DSH 工具注册表。无法解析、循环引用及无法表达的自定义工具联合类型会在发送前报错。已识别的模型系列会在模型设置中提供推理等级，并转换为对应的推理预算；文本、推理和工具调用签名仅回放给相同 provider/model。兼容映射参考 [pi-antigravity](https://github.com/Rahularya01/pi-antigravity/tree/697858cafcf1faddf2ae898d2f053b2ff26c05e6)，离线测试不代表账号资格或在线 API 验收通过。

Antigravity 还会因为 `systemInstruction` 中出现特定的 DSH 固定系统提示段落而返回通用 `429 RESOURCE_EXHAUSTED`，即使账号额度几乎未动。插件因此只在 Antigravity 路由发送前等义改写已知的 DSH 身份开场、Web GUI 浏览器上下文句和 `@` 文件引用段；对话内容与工具声明保持原样。这是针对当前上游过滤规则的窄范围兼容改写——再遇到其他通用 429 时，仍应与最小对照请求逐项比较，不能直接当作额度重置问题。

未配置 `antigravity.baseURL` 时，生成请求及目录/项目查询先访问 daily；发生传输错误或 HTTP 404/502/503/504 时，在返回任何流内容前尝试 production。显式配置的地址保持固定。HTTP 400/401/403/429 和已取消请求不触发端点回退；账号初始化不会跨端点重复执行。

## 模型池

同一订阅下登录了**两个及以上账号**时,选择器显示该 provider **所有账号目录的并集**(按模型 id 去重)。照常在 Claude 组选 `claude-sonnet-5`、在 ChatGPT 组选 `gpt-5.4`——不会多出一个池分组,也不会换 model id。

- **共有模型**：至少两个账号的目录都列出的模型,在这些账号之间 failover(粘性、可按配额调度)。每个账号各自做一次目录发现,Plus 不会被拿去打 Pro 才有的模型。
- **单账号模型**：只有一个账号目录里有的模型,请求就打到那个账号。即使它不是默认账号,选择器里也会出现。
- **显式账号列表(`families`)**：覆盖某个目录模型的自动成员(仅同一 provider;跨 provider 的成员会被忽略)。可钉 `account`,省略则用默认账号。
  `account` 填 `status` 接口返回的稳定账号 key——Claude 是邮箱,Grok / Copilot / Antigravity 是登录名。Codex 的 key 同时包含 workspace 和用户(`["<workspace-id>","user","<user-id>"]`),因此 Codex 也可以直接填登录邮箱,或在该 workspace 只登录了一个用户时填 workspace ID;有歧义的引用不会解析到任何账号,以免打到别人的账号。
- **档位额外项(`tiers`,可选)**：额外的选择器条目,failover 可以跨模型;出现在首个成员所在的 provider 分组。不会自动创建。

成员选择按会话粘性(prompt 缓存不失效),可选策略:`priority`(按顺序取第一个健康成员)和 `quota_aware`(默认——按"必需消耗速率 = 剩余配额 / 距重置时间"给成员打分,快重置且剩余多的窗口优先被用掉而不是浪费;粘性成员除非被挑战者以 `switchMargin` 倍分差击败否则不换)。`quota_aware` 会把适用窗口已用 95%～不足 100% 的成员放到后备组，组内仍按消耗速率排序。**所有策略都会跳过任一适用窗口已知达到 100% 的成员，即使该 Codex 账号仍有付费 credits。** 本 fork 不启用自动付费兜底。当前健康候选全部满额时，停止请求并提示额度耗尽。展开的订阅用量面板会显示 credits 余额，并在当前显示的 Codex 账号均满额时提示。外部使用重置卡后，请点击对应账号的 **设置 → 订阅 → 刷新**（用量接口处于失败冷却时仍需等待）。这是基于缓存用量的尽力保护，不是账单硬上限：未知用量仍可用、缓存可能滞后，独立账号/直连及图片视频路由不受此模型账号池保护。在尚未输出内容时，空回复或传输错误会让账号池尝试下一个可用成员，不触发冷却。其他会话仍可使用刚才返回空回复的成员。额度耗尽和限流仍按供应方提供的重试提示或重置时间执行冷却（如有）；通常冷却整个账号，Claude 和 Antigravity 的模型级限额只冷却对应成员。瞬时服务端、超时和空回复不污染共享健康状态；仅 Codex 明确提供过载重试时间时冷却对应成员。Copilot 没有用量接口,恒为 0 分,自然充当最后的保底。

将 `pool.strategy` 设为 `quota_normalized` 可按窗口消耗进度选账号：用剩余额度比例除以窗口剩余时间比例（后者限制在 0.001 到 1 之间）。窗口总时长或重置时间未知时，仅按剩余额度比例评分，不根据距重置的时间猜测总时长。95% 后备、100% 排除（包括仍有付费 credits 的账号）及会话粘性规则不变。改回 `quota_aware` 或删除该设置即可恢复默认排序。

```yaml
- id: llm-subscriptions
  name: dsh-plugin-subscriptions
  config:
    pool:
      enabled: true                   # 默认开;需同一 provider ≥2 个账号
      strategy: quota_aware           # 或 priority / quota_normalized
      switchMargin: 2                 # quota_aware 的滞后切换倍率
      autoAccounts: true              # 把该 provider 各账号自动池到每个目录模型
      families:                       # 某个目录模型的显式账号列表(同一 provider)
        claude-sonnet-5:
          - { provider: claude, model: claude-sonnet-5 }                   # 默认账号
          - { provider: claude, account: bob@example.com, model: claude-sonnet-5 }
      tiers:                          # 可选的额外选择器条目
        smart:
          - { provider: claude, model: claude-sonnet-5 }
          - { provider: codex, model: gpt-5.6-sol }
          - { provider: grok, model: grok-4.6 }
```

### 等待限流窗口

明确的订阅额度耗尽会以 `QUOTA` 结束当前轮次，不等待窗口重置。普通限流仍是 `RATE_LIMIT`；当提供方告知可重试时间时，模型池按该时间冷却并尝试其他可用账号。

若 Antigravity 的生成请求只返回通用 HTTP 429，未说明订阅额度已耗尽，也没提供重试或重置时间，插件只让对应的账号和模型本地退避 15 秒，不再锁定五分钟。若其他账号均无法接手，DSH 可以退避后重试；重新发送前会再检查订阅用量。倒计时不是 Google 承诺的恢复时间。

只有能指明「是哪个窗口拒绝了这次请求」的信号才会被读取：Anthropic 的 `anthropic-ratelimit-unified-reset`、Codex 在 `usage_limit_reached` 上给出的秒数、xAI 在错误体里给出的延迟，或通用的 `retry-after`。各分桶的滚动快照（`anthropic-ratelimit-{requests,tokens,…}-reset`、`x-codex-*-reset-after-seconds`、`x-ratelimit-reset-*`）每个响应上都有，说不出是哪个桶拒绝的 —— 其中最早的那个往往正是还有余量的桶 —— 所以只带这些的 429 会通过插件的告警回调打印出相关 header 与响应体开头，而不是照着猜测把本轮(或池冷却)挂起。

读取只发生在 429 上。其他失败仍走各自的短本地退避:同样这些 header 也会出现在瞬时 500 上,在那里照办等于为一次一秒就恢复的过载把本轮挂满整个窗口。

有模型池时，真正在做等待这件事的其实是账号 failover：某个账号 429 了就按它自己披露的重开时刻冷却下来，请求立刻切到同 provider 的下一个账号 —— 不等待，也不丢本轮对话。只有**整个池**（所有账号）都在冷却时，adapter 才会上报一个 `RATE_LIMIT`，携带池里**最早**的重开时刻作为应等待的时长。单账号（没配池，或该 provider 只登了一个号）时，同样的披露时刻会被直接上报。

真正执行这段等待的是 [`@deepseek-ai/dsh-llm-retry`](https://www.npmjs.com/package/@deepseek-ai/dsh-llm-retry)，五条路由的重试策略都是为它写的：把它加进编排，否则不会有任何等待，关闭的窗口仍旧直接让本轮失败（如果池里还有别的健康账号，会先 failover 过去）。Copilot 当前使用通用的 `retry-after` 信号；GitHub 未识别的限流 header 会通过插件告警回调暴露出来，后续再添加 provider 专用解析器。

```yaml
- name: '@deepseek-ai/dsh-llm-retry'
```

```yaml
- name: dsh-plugin-subscriptions
  config:
    rateLimit:
      wait: false          # 默认关闭；true 才允许长时间等待 RATE_LIMIT
      maxWaitMs: 21600000   # 开启长等待时的单次上限：6 小时
```

默认最多重试 10 次，指数退避从 1 秒起步，带 20% 抖动，上限为 60 秒。服务商给出的等待时间超过当前上限时，本轮直接失败，不会提前重试。设为 `wait: true` 会提高限流等待和指数退避共用的上限，但不会让 `QUOTA` 变为可重试。

## 代理

DSH `v0.1.3-alpha.1` 新增宿主统一代理支持。建议在启动环境或 `$DSH_HOME/.env` 中配置 `HTTP_PROXY` / `HTTPS_PROXY`(或 `ALL_PROXY`)以及 `NO_PROXY`,重启 DSH,然后**关闭插件代理**。参见 [DSH 网络代理指南](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.1.3-alpha.1/docs/user/guide/network-proxy.zh.md)。环境变量中的代理凭据会被子命令继承,与插件私有配置文件的凭据边界不同;不会自动删除或迁移已有设置。

插件代理作为可选覆盖设置保留,用于仍受支持的旧版 DSH 以及仅订阅请求使用独立代理的场景。所有订阅相关请求 —— token 交换、模型 API 流式调用、用量查询、模型目录发现,以及 `x_search` / `image_generate` / `video_generate` 工具 —— 都可以使用。在 **设置 → 订阅 → 代理 → 配置…** 中设置:勾选启用,填写代理地址(`http://127.0.0.1:7890`)、可选用户名/密码,以及可选的逗号分隔绕过列表(如 `127.0.0.1`、`localhost`、`*.example.com`)。关闭或绕过插件代理后使用 DSH 的全局 fetch 路由,**不一定直连**;要求直连时还应配置宿主的 `NO_PROXY`。密码保存在 `~/.dsh/plugins/subscriptions/proxy.json`(权限 0600),不会回传给浏览器;「测试」按钮会用当前配置探测一次端点,显示 HTTP 状态码与耗时。

保存后立即对后续请求生效,无需重启。OAuth 授权页在浏览器中打开,走浏览器/系统自身的代理设置,不受此配置影响。

代理地址支持 `http://`、`https://`、`socks5://` 和 `socks5h://`(地址里的账号密码用作代理认证;socks5 由代理端解析目标域名)。

### 每个账号单独配置代理

每种订阅的每个账号都可以使用自己的代理,与上面的全局设置互不影响。在 **设置 → 订阅 → 管理…** 中,每个账号卡片都有一个 **代理** 输入框:

```
socks5://user:pass@proxy.example:1080
http://proxy.example:8080
```

该字段是明文输入框 —— 按输入原样显示、编辑并保存(含账号密码),存放在 `~/.dsh/plugins/subscriptions/provider-settings.json`(权限 0600)。该账号发出的所有请求都会走它:模型请求(账号池与独立入口)、令牌刷新、用量查询、按账号的模型目录发现、Codex 重置额度兑换、Claude 的 keychain 后台同步,以及该账号的工具调用(`x_search`、`video_generate`、`image_generate`,以及默认 Codex 账号的 `web_search`)。

唯一的例外是首次登录:OAuth 令牌交换发生在账号存在之前,因此仍走全局代理设置(或 DSH 自身的网络设置);OAuth 授权页照旧在浏览器中打开。

留空表示跟随全局代理设置(全局也关闭时使用 DSH 自身的网络设置)。填写了代理的账号不再读取全局的绕过列表 —— 为账号单独指定代理本身就是显式选择。代理不可用时该请求会直接失败,不会静默回退为直连。保存后下一个请求即生效,无需重启,也不影响已有会话与账号池。

#### 逐个账号测试代理能否拉取模型

每张账号卡片上还有一个 **测试拉取模型** 按钮:只给这一个账号发一次真实的模型目录请求,结果直接显示在卡片上(成功时是模型数量、耗时和实际走的线路,失败时是具体原因),用来单独确认“这个账号走自己的代理能不能拉取模型”。

- **用输入框里的当前值,不必先保存**:新填的代理地址通过一个临时隧道用于这一次测试,不会影响该账号正在使用的连接;地址格式不对会在发出请求前就报错。留空则表示这次测试明确不走账号代理,即使该账号已保存了代理。
- **每次只测一个账号**:不触碰其他账号、账号池和已有会话,所以一个账号代理不通不会被另一个账号“带过去”。
- **不读缓存、不写缓存**:每次都是真实请求,已缓存或内置的模型列表不会被当成成功;这次测试也不会改写已保存的模型列表(它们仍按启动时、每小时或“刷新模型列表”刷新)。
- **结果可核对**:成功时显示走的是账号代理还是 DSH 网络设置;失败时给出原因(`connect ECONNREFUSED`、不支持的代理协议、登录失效等),不会把“代理不通”和“账号掉线”混为一谈。令牌过期会在测试时按正常流程刷新一次。

## 相关插件

本插件只提供模型路由,审批策略由其他插件负责:

- [`dsh-plugin-auto-review`](https://github.com/delef/dsh-plugin-auto-review) —— 面向 DSH 工具审批的 provider 原生自动审查。它在本插件注册的 `codex` / `grok` 路由(或其他 DSH LLM adapter 的兼容路由)之上,通过 `ctx.llm.stream()` 复现 Codex Guardian 与 Grok 提权审查逻辑,不接触账号与凭据。安装:`dsh plugin --profile web add dsh-plugin-auto-review`。
- [`dsh-sidebar-session-provider-icon`](https://github.com/prgrmrwy/dsh-sidebar-session-provider-icon) —— 让本插件注册的路由在会话列表里一眼可分：在侧边栏每个会话标题前显示输入框当前选中模型的品牌 logo，不用打开会话就能认出它是 `codex`、`claude`、`grok`、`copilot` 还是聚合路由。数据取自 DSH 自己的模型选择状态，历史会话回退到最近一次请求。它复用宿主模型目录，不直接请求模型提供商。安装：`dsh plugin --profile web add dsh-sidebar-session-provider-icon`。

## 开发

```sh
pnpm install   # 开发基线：已发布的 DSH 0.2.1-rc.2 依赖
pnpm build     # tsc(lib/)+ tsdown(lib/client.js 浏览器 bundle)
pnpm test      # 编译后跑 node --test 单测
```

可选的离线浏览器检查：把 `PLAYWRIGHT_PATH` 指向已安装的 Playwright 包（`PLAYWRIGHT_CHROMIUM_EXECUTABLE` 可指定浏览器），先 `pnpm build`，再运行 `node test/client-bundle-browser.mjs`。它把构建好的 `lib/client.js` 原样加载到模拟 DSH `0.2.2` 模块表的页面上，驱动输入框下方的订阅用量胶囊：注册、定位、关闭和窗口缩放。`CLIENT_BUNDLE=<路径>` 可改测其他构建（例如已安装的副本）。测试只用合成账号和被拦截的浏览器路由，不需要 DSH 服务或凭据。

`node scripts/make-dist.mjs <输出目录>`(由 `dist.yml` 在 `pnpm build`、`pnpm test` 之后执行)组装 `dist` 分支的内容:`lib/`、`cordis.patch.yml`、文档,以及去掉 scripts、devDependencies 和 pnpm 配置的 manifest。

`prepare`(不带 `#dist` 的源码 git 安装时触发)执行 `tsdown.prepare.config.ts`:自包含打包两个面,所有 `@deepseek-ai/*` 依赖外部化 —— 运行时从 dsh 安装解析,保证不会引入第二份 cordis。

pnpm 的 package extension（位于 `pnpm-workspace.yaml`）为 Node 组件测试补齐已发布 UI primitives 的浏览器依赖；实际浏览器运行时仍由 DSH 提供这些库。

改了代码后 `pnpm build` 并重启 `dsh web` 生效。

### 发布

发布由 GitHub Actions（[`release.yml`](.github/workflows/release.yml)）完成，不在维护者本机执行。修改 `package.json` 的 `version` 并提交后，推送同名 tag：

```sh
git tag v0.9.8 && git push origin main v0.9.8
```

工作流会校验 tag 与 `package.json` 版本一致，用锁定的 lockfile 安装依赖，执行 `pnpm build` 和 `pnpm test`，通过 [npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers) 发布并附带 [provenance 证明](https://docs.npmjs.com/generating-provenance-statements)，最后创建带自动生成说明的 GitHub release。预发布版本（如 `0.10.0-rc.1`）发布到 `next` dist-tag。仓库中不保存任何 npm token：npm 通过 OIDC 对工作流鉴权，npm 包页面上的 provenance 可以将每个发布的 tarball 追溯到构建它的具体 commit 和工作流运行。

## 目录结构

- `src/index.ts` —— 插件入口:配置 schema、adapter 注册、登录态变更通告、RPC 接线
- `src/auth/` —— PKCE/JWT 工具、token 存储、OAuth 流程引擎(临时本地回调服务)、Claude Code 凭据读取器(Keychain/文件)、粘贴的 Claude 令牌解析器、`/subscriptions-auth` RPC 通道
- `src/providers/` —— 各 provider 的 OAuth 常量/换发/刷新 + `LlmAdapter` 实现，多账号 token 管理（`accounts.ts`），模型池（`pool.ts` + `pool-health.ts` / `pool-usage.ts` / `pool-family.ts`），以及 `rate-limit.ts`（限流重开时刻解析 + 重试策略）
- `src/translate/` —— dsh `Message[]` 与 OpenAI Responses / Anthropic Messages 格式互转,SSE → `StreamChunk`
- `src/tools/` —— `x_search`、`image_generate` 与 `video_generate`
- `src/client/` —— 设置 → 订阅页面(浏览器面,中英文,跟随明暗主题)
