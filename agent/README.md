# 亚马逊运营 Agent · 本地服务

这个 Agent 是 **亚马逊运营工具箱** 的本地执行部分；销售计划网页在 `agent.html`，数据连接中心在 `data-connections.html`，AI Skills 前置配置在 `skills.html` / `ads-relaunch.html`，HTTP 服务在 `agent/server.py`。销售计划与 Listing 使用独立只读采集层；广告再投放页面不再依赖本机 Agent，页面设置保存在浏览器本地，Codex 通过当前会话已连接的领星 MCP 读取数据并执行 Skill，Campaign Registry 与执行历史由 Skill 写入本机配置文件。

销售计划与 Listing 任务仍采用只读采集和分析，不通过本地 Agent 写入飞书或 Amazon。Ads Relaunch 页面不再依赖本机 Agent：用户在浏览器填写店铺名称（也可留空让 Codex 识别默认/唯一店铺）、Marketplace 和广告规则，页面将可编辑设置保存在当前浏览器并生成 Codex 指令。Codex 通过当前会话已连接的领星 MCP 核实真实 store_id、读取广告数据并执行已安装的 Skill。Campaign Registry 与执行历史由 Skill 写入本机配置文件，供后续任务读取和复用。

## 数据连接中心（无模型）

- 打开工作台「数据连接」页面，启动本机 `agent/start-agent.bat` 并输入终端生成的配对码。
- 领星：读取 Codex 本机配置中的 `yb-lingxing` Streamable HTTP MCP，使用固定只读店铺列表工具验证连接并列出当前授权店铺；这一步不调用 Codex 模型，也不要求登录模型服务。
- 飞书：通过当前 Windows 用户已登录的 `lark-cli` 执行 `auth status` 和 `wiki +space-list`，验证 user 身份并确认「至拓-运营」知识库可见；不使用 App Secret，不在网页保存飞书凭证。
- 页面只展示连接状态、授权店铺和知识库定位结果。领星与飞书互相独立，任一来源失败不会阻断另一来源的状态检查。
- 当前所有连接检查均为只读；不会写入、修改或删除飞书工作表，也不会自动修改销售计划。后续计划/实际销量核对需在确认各产品销售计划表结构后另行实现。

## 数据连接中心故障排查

- **本机 Agent 无法连接**：确认已双击 `agent/start-agent.bat`，终端仍在运行；重新复制本次启动生成的配对码。每次重启 Agent 都会生成新配对码。
- **领星未检测到 / 店铺读取失败**：确认 Codex 桌面版或 CLI 已安装，且本机 Codex 配置中启用了 `yb-lingxing` MCP。这里不需要运行 Codex 模型任务；但 MCP 自身的登录授权仍须有效。
- **飞书 CLI 未检测到**：确认当前 Windows 用户已安装 `lark-cli`，并且本机命令行可以执行 `lark-cli auth status --json --verify`。
- **飞书已授权但「至拓-运营」未定位**：检查当前 user 身份是否有该知识库的访问权限，以及知识库名称是否完全一致；页面不会用其它知识库代替目标知识库。
- **一个数据源失败**：领星和飞书独立检查。可以先修复失败的一侧，再单独点击「重新检查连接」；不需要重新安装或重连另一侧。
- **浏览器提示本地网络访问**：允许受信任的 GitHub Pages 页面访问 `127.0.0.1`。Agent 仍只监听本机回环地址，不要改成公网监听。

## 统一 MCP 接入层与只读采集边界

- Agent 启动时自动读取 Codex 中全部已配置 MCP Server（包括 stdio、streamable HTTP 等受支持传输），并为每个 Server 独立执行 MCP `initialize` 与 `tools/list`。所有发现的工具及完整 `inputSchema` 都进入统一 Registry，不按读/写/删过滤。
- 工具名保留 Server 命名空间，模型调用名格式为 `mcp__<server>__<tool>`；`GET /api/mcp`、`GET /api/mcp/tools` 可查看完整清单，`POST /api/mcp/refresh` 和 `POST /api/mcp/reconnect` 支持动态刷新/重连。清单可分页检索，但分页只影响返回量，不影响调用能力。
- `POST /api/mcp/call` 和 `POST /api/mcp/tool-call` 是统一调用入口，后者提供 OpenAI-compatible function tool-call 分发。高风险工具仍会出现在清单和模型 tools 中，但实际执行前返回 `confirmation_required`，确认后才调用；不会通过隐藏工具规避风险控制。
- 每个 MCP Server 独立记录 `connected`、`stale`、`disabled` 或 `error` 状态。单个 Server 连接失败只影响该 Server，并在 `/api/health` 与 `/api/mcp` 独立报告，不阻断其它 MCP。
- 当前旧的领星/飞书采集器仍为销售计划的业务兼容路径，只选择该流程需要的只读调用来生成权威证据；这不是统一 Registry 的工具白名单，也不会删掉领星、西柚或未来 MCP 的其它工具。

- 销售计划的领星兼容采集流程仍固定走 `help → search → action`，并只为该只读业务流程选择 `erp_listing`、`get_fba_stock_list`、`query_fba_valid_list`、`query_product_performance_asin_lists` 等已验证调用；这只约束该流程的证据计算，不约束统一 MCP Registry 的注册、模型工具清单或其它工具调用。销量工具分别执行完整自然月和最近30个已结束自然日查询，二者不会互相替代。
- 领星响应先按父/子 ASIN、SKU、MSKU、FNSKU 规范化并做目标范围过滤，再进入分析快照；接口返回的其他产品行会标记 `out_of_scope_response` 并排除。字段、接口和去重风险见 [FIELD_MAPPING.md](FIELD_MAPPING.md)。
- 飞书只允许 `auth status`、`wiki +space-list`、`wiki +node-list`、`sheets +workbook-info`、`sheets +table-get`，并对每条命令的 flags 再做固定白名单检查。命令通过参数数组执行，不经过 shell，也不接受网页或模型提供的命令文本。
- `+table-get` 遇到重复表头的 validation/exit 2 时，自动使用只读 `--no-header` 位置列模式重试并标记待核对；单个表格失败不会再抹掉其他已成功读取的表格。CLI 固定在用户主目录运行，并关闭更新/Skill 通知，确保 stdout 只用于 JSON。
- 飞书标题或表格内容精确匹配当前 ASIN/产品名时才标记为 `target`；只命中其他“销售计划/库存/利润”表时标记为 `reference`，仅保留结构元数据，业务数值在采集层即移除。目标工作簿按工作表逐一读取并保留隐藏状态；SKU 映射也只扫描 `target` 表，禁止把其他产品数值用于当前计划。
- 利润数据只从已授权的现有飞书销售计划/利润表读取；当前不会用一个缺少产品筛选条件的领星利润接口批量拉取数据。
- 采集快照只保存在当前任务内存中。MCP HTTP 头、飞书授权信息、Cookie、API Key 和资源 token 不进入模型提示、浏览器响应或日志。
- 任一来源缺失或失败时，页面显示来源状态；两边均不可用时会把计划标记为 blocked，并清空库存和月目标，禁止模型补数。

## 权威计算边界

- `sales_plan_engine.py` 在 Codex 启动前建立 SKU 级七类库存台账、批次去重、自然月历史覆盖和到货时点约束。缺字段、跨店铺、日期错位、无批次的多种在途同时为正或规划期包含已开始月份但没有同口径实际销量时，确定目标保持为空。
- 95% 等消化目标逐 SKU 计算；月度比例取自同 SKU 去年同期自然月占比，整数余数使用稳定的最大余数法。早期月份不得借用未来到货，单 SKU 不得借用其他 SKU 库存。
- Codex 只解释宿主证据。浏览器中的库存、月目标和 SKU 分配由后端使用 `planning_evidence` 覆盖模型数值，模型无法扩大库存或自行补目标。
- 领星先按请求 ASIN 查询 Listing，再按识别到的父 ASIN（或把请求值作为父 ASIN候选）分页展开全部子体；库存和自然月产品表现随后按完整父体范围查询。每个查询分别标记 `ok`、`empty_response`、`interface_failed`、`field_missing` 或 `possibly_truncated`。
- 数字 `0` 只有在已有记录明确返回对应字段时才标记 `reported_zero`；空响应、接口错误和字段缺失绝不转换成 0。库存仍按销售计划 Skill 逐 SKU 核对 FBA/AWD/在途字段，字段不全或批次无法去重时保持待核对。
- 历史销量使用产品表现接口的自然月维度，并机械检查是否覆盖每个规划月份对应的去年同期月份；缺任一自然月会标记 `period_incomplete`，不会用 Listing 的近 7/14/30 天字段替代。

## Windows 首次安装

1. 从你控制的 GitHub 仓库下载完整项目代码（`git clone` 或 `Code → Download ZIP`）。不要只保存网页文件。
2. 安装 Python 3.10+ 和飞书 `lark-cli`，在当前 Windows 用户中登录 Codex 与飞书 `user` 身份。**支持自动发现 Windows Codex 桌面版** `%LOCALAPPDATA%\OpenAI\Codex\bin\*\codex.exe`，无需将带版本号的目录添加到 PATH；也支持独立安装的 Codex CLI。
3. 在 Codex 中注册并验证 `yb-lingxing` MCP；确认自己的 `~/.codex/skills/feishu-amazon-sales-plan/SKILL.md` 可读取。执行 `powershell -ExecutionPolicy Bypass -File .\agent\install-skill.ps1`，脚本会安装项目附带的销售计划、Amazon Ads Relaunch 和关键词研究三个 Skill；已有同名 Skill 默认保留不覆盖。需要单独更新广告 Skill 时使用 `-UpdateAdsSkill`；更新销售计划 Skill 时使用 `-UpdateSalesPlanSkill`；更新关键词研究 Skill 时使用 `-UpdateKeywordResearchSkill`，避免覆盖其他已定制的 Skill。
4. 双击项目里的 `agent/start-agent.bat`。如果电脑没有安装 Python Launcher，也可以在项目根目录执行 `python agent/server.py`。
5. 终端会显示一段随机**本机配对码**，只粘贴到你自己打开的 [销售计划 Agent 网页](https://dora-lou.github.io/amazon-variation-merge-tool/agent.html) 中，点击「连接 Agent」。
6. 在网页选择现有商品库的父 ASIN 或手动输入 ASIN，填写月份、目标和要求，点击「生成只读预览」。页面会列出领星、飞书各自的读取状态。

在 Windows PowerShell 验证环境（不要粘贴任何令牌或密钥）：

```powershell
python --version
lark-cli --version
# Codex 桌面版不在 PATH 时，启动 Agent 后用网页连接状态确认发现成功。
# 可选：使用 CODEX_BIN 环境变量指定 Codex CLI 可执行文件的完整路径。
```

如果浏览器提示「允许访问本地网络」，需要允许自己打开的受信任网站访问 `127.0.0.1`；如果被企业设备策略禁止，需要在获授权的个人设备上测试。不要为了绕过限制将 Agent 绑定到 `0.0.0.0` 或开放公网端口。

## 本机安全约束

- 后台**只监听 `127.0.0.1:8765`**，不会发布到公网或公司局域网。
- 仅接受来自本站 `https://dora-lou.github.io` 和本机允许来源的浏览器请求；创建任务必须提供当前进程启动时生成的随机配对码。
- 配对码仅保存在当前浏览器标签页会话存储中，关闭后可清除；每次重启 Agent 会更换配对码。
- 后台不保存 Token、MCP 密钥、Cookie 或原始广告报表。Ads Relaunch 配置保存在 `%LOCALAPPDATA%\AmazonOperationsWorkspace\context\ads_relaunch_config.json`，包含全局规则、ASIN 专属否定词/否定商品、Campaign ID/Ad Group ID Registry 和执行摘要；不保存认证信息。销售计划预览任务仍只在内存保留最近几次，重启服务后任务记录消失。
- 销售计划/Listing 的本地 `codex exec` 保留 `--sandbox read-only`、`--ask-for-approval never` 和 `--ephemeral`，并用本次进程级 `--ignore-user-config` 隔离全局 MCP 配置；该只读业务流程只分析已采集的 JSON。统一 MCP Registry 使用全部已配置 Server，独立执行前确认保护。Ads Relaunch Skill 仍可在用户授权下创建 SP 广告；业务写入不从统一工具清单中隐藏。
- 每次分析前会以独立进程检查 CLI 版本、`exec --help` 中的必需参数和 `codex login status`。网页只显示固定诊断码：`CODEX_CLI_ARGUMENTS`、`CODEX_AUTHENTICATION`、`CODEX_INPUT_SIZE`、`CODEX_MODEL_CALL`、`CODEX_OUTPUT_SCHEMA`、`CODEX_OUTPUT_FORMAT`、`CODEX_SERVICE` 或 `CODEX_RUNTIME`；原始 stdout/stderr、请求头和凭证不会返回网页。
- 宿主采集层可以暂存较大的完整响应，但传给模型前会生成有体积上限的分析副本。发生截断时来源状态强制改为 `partial`，页面提示人工核对，任何被省略内容都不能当作 0；其他产品的 `reference` 表格数值在送模前直接移除。
- 不要在公共 GitHub 仓库上传公司 ASIN、库存、利润、客户数据、私钥、OAuth 凭证或 Codex 的个人登录文件。离职后只迁移有权保留的通用代码与个人资料；公司数据连接需依法停用。

## Ads Relaunch 前置配置

1. 确认 Codex 桌面版已连接可用的领星 MCP，并已安装 `amazon-ads-search-term-relaunch` Skill。
2. 打开 AI Skills →「广告出单词二次投放」。**不需要启动本机 Agent，也不需要输入配对码。**
3. 店铺名称可以手动填写；留空时，Codex 会先读取本机已确认的默认店铺，再尝试从领星 MCP 识别唯一的 US 店铺。若存在多个候选，Codex 才会请用户确认。真实 store_id 必须由 MCP 核实，不能猜测。
4. Marketplace 当前固定为 US。配置统计天数、去重窗口、匹配方式订单区间、Campaign 结构、每个 Campaign 日预算、Bid 系数/上下限、命名、ASIN 专属排除广告和否定规则。
5. 「保存规则（当前浏览器）」将页面可编辑设置保存在当前浏览器；换浏览器或电脑时，可用「导出设置备份 / 导入设置备份」迁移这些规则。
6. 点击「生成并复制 Codex 指令」，粘贴到 Codex 执行。Skill 从 `%LOCALAPPDATA%\\AmazonOperationsWorkspace\\context\\ads_relaunch_config.json` 读取历史 Campaign Registry 和执行记录，并在成功执行后更新同一文件，供后续复用。
7. 如果 Codex 无法访问本机配置文件，必须明确说明历史 Registry 未读取；不得猜测历史 Campaign ID 或将名称相似的广告当作 Skill Campaign。

当前页面的「建议再次运行间隔」只保存用户希望的运行频率，不会自动创建 Windows/Codex 定时任务。第一阶段只创建/追加关键词广告，不自动提高无曝光 Bid，也不按点击阈值暂停关键词；这些属于后续优化阶段。

## 迁移到另一台电脑

下载相同仓库代码 → 安装 Python/Codex/lark-cli → 重新连接个人有权访问的领星 MCP 和飞书账号 → 安装或核对 Skill → 启动 `start-agent.bat`。**不需要重新编写 Agent**；飞书里的既有计划是否可见，取决于新账号的真实访问权限。

商品库仍保存在网页 IndexedDB 中，若要跨电脑使用，需要通过原商品库的备份/恢复功能迁移你有权保存的数据；本地任务记录目前不会自动同步。

## 测试与开发

```powershell
python -m unittest discover -s agent -p "test_*.py" -v
```

自动化测试使用模拟 MCP/飞书响应，不需要领星和飞书认证。实际生产联调需要在用户自己的电脑执行，依次检查 `/api/health`、只读领星和飞书调用、库存字段映射、结构化输出。修改代码后通过 GitHub 更新；不要将凭证写入 `.py`、配置或 Git 日志。

接口：`GET /api/health`（公开健康状态）、`GET /api/auth`（验证配对码）、`GET /api/feishu/status`（只读检查飞书 user 授权与目标知识库）、`GET /api/mcp` / `GET /api/mcp/tools`（完整 Server/工具清单）、`POST /api/mcp/refresh` / `POST /api/mcp/reconnect`（动态发现/重连）、`POST /api/mcp/call` / `POST /api/mcp/tool-call`（统一调用及 function tool-call 分发）、`GET /api/mcp/logs` / `GET /api/mcp/logs/{id}`（脱敏调用日志）、`POST /api/jobs/preview`（排队只读预览）、`GET /api/jobs/{id}`（查看进度/结果）、`GET/POST /api/ads/config`（读写本机 Ads Skill 配置）。MCP 接口仍受本机来源和 Agent 配对码保护，高风险调用需要确认。

