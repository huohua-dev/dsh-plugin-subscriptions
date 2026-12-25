# Fork 说明（huohua-dev/dsh-plugin-subscriptions）

[English](./fork.md) · [文档目录](./README.zh.md)

本 fork 跟随 [V1ki/dsh-plugin-subscriptions](https://github.com/V1ki/dsh-plugin-subscriptions)，另外增加了：

- **Meta Muse Code**（`muse` 路由）——设备码登录、按 Muse CLI 形态发送的 Responses API 请求、从 key 签发响应读取用量窗口，以及提前收尾保护（`museAutoContinue`）。
- **导入 Claude 令牌**——把 `claude setup-token`（`sk-ant-oat01-…`）令牌作为不可刷新的 Claude 账号导入。
- **Codex 导入 OpenAI API Key**——把 OpenAI 项目密钥（`sk-proj-…`）或服务账号密钥（`sk-svcacct-…`）作为 Codex 账号导入，经 `api.openai.com` 按 token 计费。
- **账号级代理与「测试拉取模型」**——见[账号与模型管理](./account-management.zh.md#逐个账号验证代理)。
- **账号池不消耗 Codex credits**——适用窗口已耗尽的账号无论 credits 余额多少都会被跳过（上游会把有 credits 的 Codex 账号留作最后兜底）；额度徽标会如实提示，余额为 0 时不显示。
- **瞬时失败不进入冷却**——没有 Codex 过载提示的 `SERVER`、`TIMEOUT`、`TRANSPORT` 错误和空响应只在当次请求内切换账号，不留冷却记录。因此上游的「记住失败账号（冷却）」开关（`pool.cooldown`，`0.11.0`）在本 fork 中只管限流、额度、凭证和套餐可用性这几类冷却。账号池耗尽时，等待即可恢复的成员优先于其他账号的凭证失败上报；额度耗尽即使在单账号池里也保留「已停止」提示。
- **限流等待需手动开启**——`rateLimit.wait` 默认 `false`；`QUOTA` 失败永不自动重试。
- **预构建 `dist` 分支**——用 `dsh plugin --profile web add github:huohua-dev/dsh-plugin-subscriptions#dist` 安装；[`dist.yml`](../.github/workflows/dist.yml) 在每次推送 `main` 时重建（树里带 `lib/` 和不含生命周期脚本的 `package.json`，pnpm 无需构建或授权）。

上游 `0.10.0` 用官方 **Google AI Ultra** 路由取代了 Google Antigravity，本 fork 随之调整。已保存的 `antigravity` 账号与设置会被忽略（保留在磁盘上，不再读取）。

## Meta Muse Code

`muse` 路由在 `api.meta.ai/muse-code/models` 非空时使用实时目录，否则使用内置 Muse Wonder / Spark 模型；请求走 `api.meta.ai/v1/responses` 的 Responses API；登录使用 Meta 设备码流程（在 `auth.meta.com` 确认显示的验证码）。用量（订阅档位与 5 小时/每周窗口）来自 `api.meta.ai/muse-code/key` 的签发响应；闲置账号不返回用量，点「刷新」会发一条极短请求激活窗口。

Muse Code 复用 Muse CLI 自己的登录方式：在 `auth.meta.com` 走设备码流程（CLI 的公开 client id）拿到 Meta 身份 token，再到 `api.meta.ai/muse-code/key` 换取请求用的 Model API key。身份 token 会保留下来，每天重新签发一次 key（签发是幂等的，不会轮换 CLI 正在用的 key）。同一个签发响应还会返回账号邮箱、订阅档位以及 5 小时/每周用量窗口。请求格式与 CLI 一致（`reasoning.summary: auto`、加密推理、`store: false`、prompt-cache key，以及 CLI 的 user agent 和 `x-client-id`/会话请求头）；推理等级为 `minimal` 到 `max`（默认 `high`）。带工具调用的回合会把已完成的推理项存进该回合的回放状态，下一轮在对应 function call 之前回传，且只回传给相同模型和账号；如果 Meta 以 HTTP 400 拒绝，会去掉推理项重试一次。模型列表来自 CLI 使用的 `api.meta.ai/muse-code/models`（含上下文/输出上限、输入模态、推理档、是否隐藏）。Meta 会在部分网络（包括一些商用代理出口）屏蔽 Muse：在这类网络上目录返回为空（此时使用内置的 Muse Wonder 1.0 / Spark 1.3 / Spark 1.2 目录，并只警告一次），部分模型的请求会时不时被以 404 `model_not_found` 拒绝。每一次这样的拒绝，还会让 Meta 在几分钟内对整个账号、在所有网络上间歇性地拒绝该模型——其他设备、干净 VPS 上的官方 Muse CLI 也不例外（已用同一个 key 实测验证；读取目录或成功的请求不会触发）。因此在目录为空的网络上遇到 `model_not_found` 会立即以 `MUSE_NETWORK_BLOCKED` 失败：不重试，也不冷却账号池成员；之后五分钟内的请求会先重新检查目录再决定是否发送，避免再次被拒。在能列出目录的网络上，404 说明账号还在恢复：插件会就地重试（约 7 秒），仍失败则报为可重试的服务端错误，让 harness 继续重试。请让 `api.meta.ai` 走 Meta 不屏蔽的网络（VPS 或住宅出口，或插件代理设置）；切换后的几分钟内仍可能间歇性出现 404。TLS 和 HTTP/2 指纹不是原因：CLI 本身使用 rustls 上的 HTTP/1.1，在被屏蔽的网络上同样会被拒绝。

**客户端声明(attestation)。** 当请求声明了较多工具、却没有带上 Muse CLI 自己的内置工具声明时,Meta 会用 `403 client_attestation_denied`(「This API key is billed to a Muse Code subscription, and this request does not carry Muse Code's builtin tool declarations」)拒绝订阅计费的 key。因此每个带工具的请求都会在自有工具之前,原样携带 Muse Code 内置的 `muse` 命名空间声明——即 `src/providers/muse-builtin-tools.ts`,从已安装的 CLI(1.4.14)逐字提取;同时在 `instructions` 末尾加一段简短说明,让模型继续调用顶层的会话工具。若模型发出的命名空间调用在顶层也有同名工具(`muse.bash` → `bash`),会去掉前缀交给 harness;其他 `muse.*` 名称则按普通未知工具失败。声明、对外呈现的 CLI 版本与 user agent 需一起更新: Muse Code 改动工具声明后,用 `scripts/extract-muse-builtin-tools.mjs` 重新提取。

**中途停下。** Muse 有时会在一句进度说明（"现在按三档跑图生图："）之后直接结束这一轮，而不发出它刚宣告要做的工具调用。在接口层面这就是一个普通的 `completed` 响应——没有 `phase`、`end_turn` 或状态位能把它和真正的最终回答区分开——所以按"第一个没有工具调用的响应即结束本轮"工作的 harness 就停下来，等你输入"继续"。同一个请求原样回放，在长工具循环的某些节点上多数采样都会这样停，在另一些节点上只有百分之几；在系统提示里加持续工作的指令、或带上目录下发的 `temperature`/`top_p` 默认值，都没有改变这一点。因此这个路由替你手动做的那一步，只做一次：当工具循环中段的回复很短、只有文字、而且看起来不像最终回答（不是向你提问或征求意见，没有列表或代码，也没说"已完成"），或者对你消息的第一句回复只是在宣告接下来要做的动作（"我来创建并推送标签。"）时，会带着模型自己的这句话再请求一次，并附一条通知，问它是否宣告了还没执行的动作。回答里若有工具调用，就接在同一条助手消息后面（通知本身不会写进对话）；若只回文字，说明模型确实已经说完，这次回答直接丢弃、不会展示。这次追加请求是尽力而为——4xx 拒绝会立即放弃，网络断开或 5xx 会最多重试四次，仍失败时本轮方按模型原样结束——简短但完整的回答会多花一次被丢弃的请求。在已记录的会话里，所有提前停下的回复都不超过 110 个字符，而工具工作之后的真正回答都不少于 428 个字符。用 `museAutoContinue: false` 可以关闭。

```yaml
    museAutoContinue: true             # Muse：模型宣告下一步后收尾时自动追问一次（默认开启）
```

**会话中途切换到 Muse。** Meta 每次请求都会检查整段历史，只要其中有一个工具调用不合它的规则就拒绝整个请求，不管那次调用是哪个模型发出的：调用 id 超过 64 个字符，或参数不是合法 JSON（HTTP 400 `` `arguments` must be valid JSON ``）。这两种情况都会在请求里修正，已保存的历史不改动。后一种来自 Claude 不带参数的工具调用，旧版本把它存成了空字符串。现在这类调用存为 `{}`；Responses 和 Chat Completions 路由在发送历史时，参数不是 JSON 对象的调用一律按 `{}` 发送，因此已经含有这种调用的旧会话也能继续。

## 导入 Claude 令牌

如果手里只有一个 `sk-ant-oat01-…` 令牌——`claude setup-token` 输出的长期令牌,或别人给你的 Claude 订阅令牌——可以在 **设置 → 订阅 → Claude → 导入令牌** 里粘贴。粘贴内容可以是裸令牌、带引号的令牌、`export CLAUDE_CODE_OAUTH_TOKEN=…`,或 `setup-token` 的整段输出,取其中的 `sk-ant-oat…` 令牌(一次只导入一个令牌,一段内容里出现多个不同令牌会被拒绝)。把令牌粘贴进浏览器登录的手动兜底框(*粘贴回调 URL、授权码或令牌*)同样会导入,并结束那次浏览器授权。

粘贴的令牌会成为一个普通的 Claude 账号并加入账号池,但有这些区别:

- **无法刷新。** `claude setup-token` 令牌约一年有效,没有 refresh token,插件不会为它们访问 OAuth 令牌端点。账号卡片显示 **令牌** 标记而不是过期时间(真实过期时间未知)。令牌过期或被撤销后,请求会带着 Anthropic 自己的 401 信息失败;退出该账号后再导入新令牌即可。从 Claude Code 凭据里复制出来的普通短期 access token 也能导入,但几小时内就会失效——这类请用 **导入 Claude Code** 或 **浏览器授权**。同时粘贴 access token 与 refresh token 会被拒绝并给出同样的建议。
- **没有用量和邮箱。** `setup-token` 令牌只有 `user:inference` 权限,资料和用量接口会拒绝它。账号以脱敏标识(`sk-ant-oat01-…ab12`)显示,用量区域会说明为什么没有额度;账号池把它当作没有额度信息的账号。能读取资料的令牌(普通登录的 access token)会显示邮箱和套餐,用量照常可用。校验没能完成(离线、走代理)的令牌会保留下来,权限范围记为未知:用量照常尝试,若返回 403 则显示为「没有额度信息」而不是报错。
- **只在导入时校验一次。** 一次 `GET /api/oauth/profile` 请求即可区分有效令牌(200;缺少资料权限时为 `permission_error` 类型的 403,`setup-token` 令牌就是如此)和已撤销或输错的令牌:`authentication_error` 类型的 401 会连同原因被拒绝,且不保存任何内容。其他回应——没有网络、5xx、不认识的 401 或 403——都会保留令牌,第一次请求时才见分晓。如果令牌被终端换行截成两段,只会读到前半段并被校验拒绝;请把令牌粘贴成一行。
- **不会替换其他登录。** 粘贴的令牌按令牌本身归档,重复导入同一个令牌是原地更新,也不会覆盖同一个人以邮箱归档、可刷新的登录。
- **请自己留一份。** `claude setup-token` 不会再次显示令牌;而本功能之前的插件版本不认识粘贴的令牌,下次写入 `auth.json` 时会把它们丢掉。
- **其他 Anthropic 密钥会被点名而不是误用。** API key(`sk-ant-api…`)、refresh token(`sk-ant-ort…`)和 claude.ai 会话密钥(`sk-ant-sid…`)会被拒绝并告知应当粘贴什么;以前它们会走到 OAuth 授权码交换,得到含糊的 `invalid_grant`。

## 导入 OpenAI API Key（Codex）

Codex 也可以使用 OpenAI Platform 的 API Key：[platform.openai.com/api-keys](https://platform.openai.com/api-keys) 中的**项目密钥**（`sk-proj-…`）或**服务账号密钥**（`sk-svcacct-…`）。在 **设置 → 订阅 → Codex → 导入 API Key** 里粘贴即可。粘贴内容可以是裸密钥、带引号的密钥、`export OPENAI_API_KEY=…` 或 `.env` 中的一行，取其中的密钥（一次只导入一个，一段内容里出现多个不同密钥会被拒绝）。把密钥粘贴进浏览器登录的手动兜底框（*粘贴回调 URL 或授权码*）同样会导入，并结束那次浏览器授权。管理员密钥（`sk-admin-…`）不能调用模型，会被拒绝并说明原因；其他 `sk-…` 字符串不会被识别。

API Key 会成为与 ChatGPT 登录并列的 Codex 账号，区别如下：

- **走公共 API，按 token 计费。** 请求发往 `https://api.openai.com/v1/responses`（同样的 Responses 请求，不带 `chatgpt-account-id` 请求头），而不是 ChatGPT 后端，与 Codex CLI 的 API Key 模式一致。`image_generate` 使用 `https://api.openai.com/v1/images/{generations,edits}`。这些都计入该密钥所属的 OpenAI 项目，不占用 ChatGPT 订阅。
- **独立的模型列表。** 目录来自 `GET /v1/models`，只保留编码代理能通过 Responses API 驱动的推理模型（GPT-5 及以后、o3/o4、`codex-…`），不列带日期的快照以及 audio、realtime、search、image、chat 变体。某个 ChatGPT 账号也列出的模型，会借用那份目录的显示名、上下文窗口和推理档位；其余模型使用内置默认值。没有模型读取权限的受限密钥（403）改列内置目录；**测试拉取模型** 仍会显示 403。
- **没有额度、不过期、不刷新。** 账号卡片显示 **API Key** 标记和脱敏标识（`sk-proj-…ab12`），而不是邮箱和过期时间，用量区域会说明没有订阅额度。插件从不刷新它：密钥被撤销后请求会带着 OpenAI 自己的 401 失败（不会重发），它的模型也会从选择器中消失，直到你退出该账号并导入新的密钥。
- **只在导入时校验一次。** 一次 `GET /v1/models` 请求即可区分可用和被拒的密钥：401 会连同 OpenAI 给出的原因被拒绝，且不保存任何内容。其他回应——403（受限密钥或地区限制）、429、5xx、没有网络——都会保留密钥，第一次请求时才见分晓。
- **账号池。** 它像其他账号一样加入 Codex 账号池。默认的 `quota_aware` 策略下，没有额度信息的账号得分为 0，因此排在仍有额度的 ChatGPT 账号之后（在接近用满的账号之前）；`priority` 策略按账号顺序，若希望先用订阅，就不要把它设为默认（★）。如不想让它参与账号池，在 **管理** 里关闭该账号的 **参与 LLM 账号池**。开启账号池时，`image_generate` 会先尝试所有订阅账号，再用 API Key。
- **没有极速模式、网页搜索和重置卡。** 在 API Key 上 `service_tier: "priority"` 是按价计费的优先处理，因此速度开关不会对它发送该字段。Codex `web_search` 依赖 ChatGPT 后端，由第一个 ChatGPT 登录提供；只登录了 API Key 时会被拒绝。重置卡和购买额度对 API Key 不存在。
- **未验证的组织。** 组织未完成验证时，OpenAI 会拒绝返回推理摘要（`param: "reasoning.summary"`）；此时插件会去掉摘要重发请求，并在重启前对该密钥一直不再请求摘要。部分模型的流式输出也可能要求验证，这类错误会按 OpenAI 原文显示。
- **不会替换其他登录。** 密钥按自身摘要（`api-key-…`）归档，重复导入同一个密钥是原地更新，也不会影响任何 ChatGPT 登录。
