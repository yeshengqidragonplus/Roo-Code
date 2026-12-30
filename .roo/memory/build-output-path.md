# 打包输出路径

## 0.0.8 重打（2026-12-28，SHA 9b939b641）

修复高信任下 Windows 路径闭引号与输出重定向误判；群组安全审核使用独立子进程，避免普通派单接管会话。相关测试 164 项通过、4 项跳过，类型检查、全仓库 lint 和构建通过。审核子进程使用模拟模型验证，未实测真实模型。已核对 `bin/qcode-0.0.8.vsix`（39,725,005 bytes）版本、Webview 完整 SHA `9b939b641b2c8fdfe24cd3ea5b3cd6851fe41099` 及 `extension/dist/workers/commandReviewer.js`（5,266 bytes）和扩展引用。VSIX SHA-256：`196231194BE0B45372D53BFCE3C57AD470FF9DFABAFCD07D025D3F1CE2084A42`。

## 0.0.8 重打（2026-12-28，SHA 111bcb242）

高信任分层解析 CMD 循环及内嵌 PowerShell，补充读取失败诊断；模式可单独选择并行命令。后端 67 项、界面 18 项测试通过，类型检查、全仓库 lint 和构建通过。已核对 `bin/qcode-0.0.8.vsix`（39,720,638 bytes）的版本 `0.0.8`、Webview 完整 SHA `111bcb24266c88134b11c202328295d8fbaa7b17`、中英文界面中的工具标识及扩展端 `execute_commands_parallel`。VSIX SHA-256：`FE6DC9FA484E163C096680E88465ACE34AA55FA0E415F6A669B5E2160D2F003C`。

## 0.0.8 重打（2026-12-27，SHA 36cd524e0）

高信任支持 PowerShell 多脚本解析、分批检查和 2–4 条独立命令逐条审批后并行执行，修复 Windows 无 WMIC 时的终端异常。相关测试通过 156 项、跳过 4 项，后端类型检查、全仓库 lint 和构建通过。已核对 `bin/qcode-0.0.8.vsix`（39,719,287 bytes）的版本 `0.0.8` 及 Webview 完整 SHA `36cd524e0dfcebb9abd423f6c2d7fa05bb72516f`。VSIX SHA-256：`8437AF9656DDFDC4DB614380FA76A0240475EABD0808EFBBA92DD185F0B90146`。

## 0.0.8 重打（2026-12-23，SHA 246c80103）

补齐 web_search 与 web_fetch 原生参数解析，自动搜索使用 Bing，不自动回退到计费 API。104 项相关测试、后端类型检查、全仓库 lint 及构建通过，未实测外网。已核对 `bin/qcode-0.0.8.vsix`（39,712,858 bytes）包内版本 `0.0.8` 和 Webview 完整 SHA `246c801038baf2f006410bf2e7df034d213243ba`。VSIX SHA-256：`71F8F365AB7AF5BB5B3BEB2E8280F8F7FB2292319FB7E70E0226A8AAE63852AC`。

## 0.0.8 重打（2026-12-23，SHA 171814be3）

按模式选择可切换目标，未选择时省略 MODES 和切换工具，追问选项遵守相同名单。后端 96 项、界面 13 项测试通过，两端类型检查、全仓库 lint 和构建通过。VSIX 为 39,712,561 bytes，包内版本 `0.0.8`，Webview 已核对 `switchModeSlugs` 和完整 SHA `171814be3581f6f65fe993d46198f2001044c807`。VSIX SHA-256：`A2F217BFDF26E74D8D3E07FD2E52C043076C992151B59A3C47EB2AE34D36D39C`。

## 0.0.8 重打（2026-12-02，SHA 5b8f9c63d）

包含第四档独立的命令和显式脚本本地检查，减少 PowerShell 嵌套内联 Python 等命令的误拦截；明确脚本无法读取或命中 `rm`、Git 强推时等待人工。验证：相关后端测试 147 项通过、4 项跳过，后端类型检查及全仓库 lint 通过；VSIX 非空（39,709,081 bytes），包内版本为 `0.0.8`，Webview 包含完整 SHA `5b8f9c63d8ceef69a1aedf86136e0277376a8244`；VSIX SHA-256 为 `15C46F40DC2C5534CDE9F44B52DD1697E4426C57658F8C1D2F42BE9F6197FC5B`。构建使用 Node 22.22.3，项目建议 Node 20.19.2；待安装及真实会话验证。文本检查不构成系统隔离，可能漏掉间接调用。

## 0.0.8 重打（2026-12-01，SHA d87c3ba47）

包含第四档高信任审批及风险确认，命令和可读取脚本中的 `rm`、Git 强推等待人工；无法确认的脚本亦需人工，检查不能代替系统隔离。验证：后端测试 147 项通过、4 项跳过，界面测试 4 项通过，两端类型检查及全仓库 lint 通过；VSIX 非空（39,707,431 bytes），包内版本为 `0.0.8`，Webview 包含完整 SHA `d87c3ba478fb66f4dd01598c9ed14f1f95e1f702` 和第四档标识；VSIX SHA-256 为 `942C994FF3FE540B74005DD5F1B51DF3AAB76B593FC9B1F6E192713452C64E29`。构建使用 Node 22.22.3，项目建议 Node 20.19.2；待安装及真实会话验证。

## 0.0.8 重打（2026-11-29，SHA c85f7e8ff）

包含：项目外 AIMind 知识源按项目和 Mode 授权、受限的 recall 结构化工具、程序指纹验证与撤销、同知识库查询队列。验证：后端测试 76 项、界面测试 31 项通过，两端类型检查及全仓库 lint 通过；VSIX 非空（39,705,265 bytes），包内版本为 `0.0.8`，`extension/webview-ui/build/assets/index.js` 含完整 SHA `c85f7e8ff34c54c75d422a120ccc487bdb93704b`；VSIX SHA-256 为 `82ED9737A07F91F9D95CF48FF50AFE931BA3771D408F95650619F0BC59F712CA`。构建使用 Node 22.22.3，项目建议 Node 20.19.2；当前终端未找到 AIMind 程序，待安装后进行真实知识库查询验证。查询可能更新知识库热度，执行程序不属于系统沙盒。

## 0.0.8（2026-11-29，SHA 1d472b08d）

包含：三档审批入口、群组命令安全评分与可配置阈值、项目路径及受保护文件检查、危险命令人工审批和保守脚本分析。验证：后端相关测试 157 项通过、4 项跳过，界面测试 32 项通过，类型检查及全仓库 lint 通过；悬空符号链接等路径测试另行通过。VSIX 非空（39,696,448 bytes），包内版本为 `0.0.8`，`extension/webview-ui/build/assets/index.js` 含完整 SHA `1d472b08df5d6dd578331a9814aa451103b6f029`；VSIX SHA-256 为 `CC1F3EAF6C5F5F127E0888C82EA86098CCDA72785DED14FD94318C3D469FE233`。构建使用 Node 22.22.3，工具提示项目推荐 Node 20.19.2；待安装及真实会话验证。第三档不是系统沙盒，无法确认的命令需人工处理。

## 0.0.7 重打（2026-11-16，SHA a675f4b87）

包含：组合命令与可识别脚本逐项审核、审核前采集脚本内容及变更复核、未通过或不确定原因展示，以及脚本采集失败诊断日志。验证：相关测试 147 项通过、4 项跳过；类型检查及全仓库 lint 通过。VSIX 非空（39,686,704 bytes），包内版本为 `0.0.7`，`extension/webview-ui/build/assets/index.js` 含完整 SHA `a675f4b87495d0e6f51a3132c53b0beb75d2fdae`，后端含逐项审核指令和采集日志。待安装及真实审核模型验证。

## 0.0.7 重打（2026-11-16，SHA 80635c979）

包含：将更多命令和可取得的脚本内容交给群组审核员判断，展示审核结论及无效格式回复，并对未捕获脚本、项目外目录保留人工审批。验证：相关测试 144 项通过、4 项跳过；类型检查及全仓库 lint 通过。VSIX 非空（39,682,495 bytes），包内版本为 `0.0.7`，`extension/webview-ui/build/assets/index.js` 含完整 SHA `80635c979fc81e6f5d6d526351d2adaadf9f1f8b`，后端含新版审核指令。待安装及真实审核模型验证。

## 0.0.7 重打（2026-11-15，SHA ea69fa3e5）

包含：完全信任不可用或写入失败时保留当前命令审批，支持继续选择允许一次或拒绝；普通模式旧审批不显示完全信任入口。验证：后端测试 130 项通过、4 项跳过，界面测试 29 项通过，两端类型检查和全仓库 lint 通过。VSIX 非空（39,681,172 bytes），包内版本为 `0.0.7`，`extension/webview-ui/build/assets/index.js` 含完整 SHA `ea69fa3e5304bd6ef4d3a529e5fd19667edf82f5`，前后端均包含回退消息。待安装及远程会话验证。

## 0.0.7 重打（2026-11-15，SHA bf3958fcd）

包含：命令审批及工具执行路径的脱敏诊断日志，用于区分权限、忽略规则、审批决策、界面响应和终端启动问题。验证：相关测试 134 项通过、4 项跳过；类型检查和 lint 通过。VSIX 非空（39,680,404 bytes），包内版本为 `0.0.7`，`extension/webview-ui/build/assets/index.js` 含完整 SHA `bf3958fcda14746077355fb482facac8608ce611`，扩展后端含 `[command-approval]` 诊断标记。待安装及远程会话复现验证。

## 0.0.7 重打（2026-11-14，SHA 9ffa899f4）

包含：会话安全审核独立开关、未信任命令人工审批回退、复杂 PowerShell 命令审核说明和审核失败原因展示。验证：后端相关测试 233 项通过、10 项跳过；界面测试 31 项通过；两端类型检查和提交钩子 lint 通过。VSIX 非空（39,679,356 bytes），包内版本为 `0.0.7`，`extension/webview-ui/build/assets/index.js` 含完整 SHA `9ffa899f475cba022e665555fe975038526de208`。待安装及真实会话验证。

## 0.0.7 重打（2026-11-13，SHA 79f877d73）

包含：修复手动智能压缩按钮依赖历史对象而无响应、当前历史条目同步及压缩异常反馈。验证：VSIX 非空（39,675,181 bytes），包内版本为 `0.0.7`，`extension/webview-ui/build/assets/index.js` 含完整 SHA `79f877d7340c4c0c3c51e4599cb9fb35a4d32e59`。待安装及实际会话验证。

## 0.0.7 重打（2026-11-13，SHA 601fffbe5）

包含：脚本安全审核结论及风险展示、脚本与实际工作目录绑定的新版信任指纹、旧版信任记录默认失效。验证：VSIX 非空（39,674,490 bytes），包内版本为 `0.0.7`，`extension/webview-ui/build/assets/index.js` 含完整 SHA `601fffbe53ad1cb8494c69b03a1cbf23d8563acc`。待安装及实际界面、真实审核模型验证。

## 0.0.7 重打（2026-11-06，SHA 27212ef7e）

包含：会话定时恢复和 API 请求定时重试，绑定原会话与提示并保留草稿。验证：VSIX 非空（39,670,671 bytes），包内版本为 `0.0.7`，`extension/webview-ui/build/assets/index.js` 含完整 SHA `27212ef7e36ef05911ab1422e17bc207bd25224c`。待安装及实际界面验证。

## 0.0.7 重打（2026-11-06，SHA 90ed7a1f9）

包含：已有会话多轮定时发送、会话和问题绑定校验、失败后恢复消息。验证：VSIX 非空（39,669,241 bytes），包内版本为 `0.0.7`，`extension/webview-ui/build/assets/index.js` 含完整 SHA `90ed7a1f94cba06d5e476500c056e67d25e78c20`。待安装及实际界面验证。

## 0.0.7（2026-11-06，SHA 8c9334d12）

包含：历史图片缩略图修复、群组审核同事与会话选择代答、定时启动任务。验证：VSIX 非空（39,667,698 bytes），包内版本为 `0.0.7`，`extension/webview-ui/build/assets/index.js` 含完整 SHA `8c9334d12ab2d8bbcaffd17d50762a3fc7d1ee3e`。待安装及实际界面验证。

## 0.0.6 重打（2026-09-30，第十四次，SHA a4cb037c4）

包含：历史图片缩略图 CSP 修复（`a4cb037c4`）——允许 Webview 加载 VS Code `asWebviewUri` 在桌面端生成的 HTTPS 资源地址，避免文件存在且链接可打开、但 `<img>` 被 CSP 拦截而显示破图。验证：VSIX 非空（39,655,472 bytes），其 `extension/webview-ui/build/assets/index.js` 含完整 SHA `a4cb037c437c7e010e2a84b398f368ab9d439408`。待安装。

## 0.0.6 重打（2026-09-30，第十三次，SHA 845493010）

包含：历史图片缩略图在扩展重启后仍可恢复（`5598d44c0`）——从旧 Webview URL 中提取内容寻址图片文件名，重新生成当前 Webview 可访问的 URI；以及 Webview 构建禁用 Turbo 缓存（`845493010`），确保每次 VSIX 都嵌入当前提交 SHA。验证：VSIX 非空（39,655,500 bytes），其 `extension/webview-ui/build/assets/index.js` 含完整 SHA `8454930102c5a57b861a30cd22481fa95a218c10`。待安装。

## 0.0.6 重打（2026-09-28，第十二次，SHA c4d1e57a2）

包含：当前项目的完整模式迁移导出（`c4d1e57a2`）——新增 `qcode-all-modes-export.yaml`，汇总 17 个自定义 Mode，并内嵌 7 个 Mode 的专属规则，供其他项目一次导入。验证：VSIX 非空（39,654,326 bytes），其 `extension/webview-ui/build/assets/index.js` 含完整 SHA `c4d1e57a2b0b752b628c2e213d23ed867e9dd8e7`。待安装。

## 0.0.6 重打（2026-09-05，第十一次，SHA 364c619ca）

包含：已注入 Skill 的斜杠调用去重（`364c619ca`）——当当前 Mode（群组时为负责人 Mode）已将某 Skill 注入系统提示词时，用户再次输入 `/skill-name` 会保留“已加载”提示而不重复附加 Skill 完整指令；未注入的 Skill 继续按需展开。验证：VSIX 非空（39,653,736 bytes），其 `extension/webview-ui/build/assets/index.js` 含完整 SHA `364c619ca8fa1c8d6f3ffb6c2c5306a35a3064fa`。已安装待测试。

## 0.0.6 重打（2026-09-05，第十次，SHA 1de4b8ed5）

包含：Skills 分配多选交互修复（`1de4b8ed5`）——点击 Skill 的名称、说明或复选框都会正确切换当前 Mode 的 `injectedSkillNames`；MCP 多选保持原有行为不变。验证：VSIX 的 `extension/webview-ui/build/assets/index.js` 含完整 SHA `1de4b8ed5b51ca890818d69052d525fd4b2cde0c`。已安装待测试。

## 0.0.6 重打（2026-09-05，第九次，SHA 83d895f72）

包含：Mode 级 Skills 渐进式展开（`injectedSkillNames`）——只有该 Mode 分配的 Skill 元数据进入系统提示词；模型加载 Skill 与 `run_slash_command` 回退路径都受分配名单限制；用户输入 `/skill-name` 则在所有 Mode 中全局可执行。移除了旧 Skill→Mode 配置入口，统一改由 Mode 的“主动可用 Skills”多选设置。验证：VSIX 的 `extension/webview-ui/build/assets/index.js` 含完整 SHA `83d895f7293c70d3773f14170ef715e57370562f`。已安装待测试。

- 打包输出目录：`bin/`（项目根目录下）
- VSIX 文件命名：`qcode-<version>.vsix`
- 打包命令（在 `src/` 目录执行）：`npx vsce package --no-dependencies`
- 打包后复制到 bin 目录：`cp src/qcode-<version>.vsix bin/`
- 版本号在 `src/package.json` 的 `version` 字段

## 0.0.6 重打（2026-09-04 第九次，SHA da9d458e5）

包含：系统提示词按需注入已分配 MCP 服务器列表（da9d458e5——新增 `sections/mcp-servers.ts` `getMcpServersSection`，复用 `isServerVisibleToMode` 过滤，在 Tool Use Guidelines 与 CAPABILITIES 之间拼接 server 列表及 `mcp--server--tool` 可调用名；mode 含 mcp 组且有可见 server 才注入）+ 文档同步（system-prompt-assembly 段落表新增第 6 段、mcp-mode-visibility-design §4.3 标记已实现）。验证：webview index.js 含完整 SHA `da9d458e5...`；extension.js 含 `assigned to the current mode`（新 section 文案）。已安装（`qcode.qcode@0.0.6`）。

## 0.0.6 重打（2026-09-04 第八次，SHA 7b53d0365）

包含：模式切换解耦修复（7b53d0365——handleModeSwitch 先落内存 `_taskMode` 再持久化，事件监听/落盘失败不再回弹 UI）+ 此前 7ebe4c6af 全部内容。验证：webview index.js 含完整 SHA `7b53d0365...`；extension.js 含 `TaskModeSwitched listener failed`。已安装（`qcode.qcode@0.0.6`）。

## 0.0.6 重打（2026-09-02 第七次，SHA 7ebe4c6af）

包含：专家专线会话 Phase 1-4（0209c30ae）+ roomodes 群组配置修正（863ba82ef）+ MCP 资源工具导入路径大小写修复（7ebe4c6af，TS1261 已清零）。验证：webview index.js 含完整 SHA `7ebe4c6af...`；extension.js 含 `expert-line` + `line-queue.json` + `cancelLineRequest`。已安装（`qcode.qcode@0.0.6`）。

## 0.0.6 重打（2026-08-30 第六次，SHA bb3ea7fae）

包含：专家/群组提示词分层重构（bb3ea7fae）——专家模式 roleDefinition 自包含、群组主程定位移入 workgroup.instructions、专家模式跳过 MODES 列表 + hidden 过滤 + lead 排除出同事列表、同事专属技能 modeSlugs 白名单。验证：webview index.js 含 SHA `bb3ea7fae`；extension.js 含 `WORKGROUP COLLEAGUES` + `WORKGROUP RULES` + `You are working as`。已安装。

## 历史

- 0.0.6（2026-08-28）：web_search 免费 Bing HTML 后端（auto 优先免费，无需 API key）
- 0.0.5（2026-07-08）：群组模式阶段 1-5 + 历史对话图片缩略图修复
- 0.0.4：内存优化 2-C + 权限审批 L1

## 0.0.6 打包实操（2026-08-28）

1. commit 功能（067c10348）→ commit 版本号+文档（ebb8ffe83）
2. `cd webview-ui && pnpm run build`（注入 SHA）
3. `cd packages/build && pnpm run build`
4. `cd src && npx vsce package --no-dependencies` → `src/qcode-0.0.6.vsix`
5. `copy src\qcode-0.0.6.vsix bin\`，删除 src 下的 vsix
6. 验证：解包检查 `extension/webview-ui/build/assets/index.js` 含完整 SHA `ebb8ffe83` 和 bing 代码（注意要精确匹配 `index.js` 而非 `.map`）
7. 安装：`code --install-extension bin\qcode-0.0.6.vsix --force`

## 0.0.6 重打（2026-08-28 第二次，SHA 9c3884a3d）

同日重打，包含：占位图固化修复（9c3884a3d）、共享文件库+GC（b4164f4ab）、删除确认面板（2a8b51074）、web-researcher 落盘协议（0897913dc）。验证要点：webview index.js 含完整 SHA；extension.js 含 `returning raw path for`（修复层1日志文案，常量名会被 esbuild 压缩不能直接搜）+ `gcSharedFiles`；webview 含 `requestTaskArtifacts`。

## 0.0.6 重打（2026-08-29 第五次，SHA c1b8b25e4）

包含：per-mode 项目规则/项目记忆注入开关（c1b8b25e4，ModeConfig.useProjectRules/useProjectMemory + ModesView 两个新勾选框 + 6 个同事模式全关三开关）。验证：webview index.js 含 SHA `c1b8b25e4` + `useProjectRules`；extension.js 含 `modeUseProjectRules` + `modeUseProjectMemory`。已安装。

## 0.0.6 重打（2026-08-29 第四次，SHA c6df0ec13）

包含：per-mode AGENTS.md 注入开关（81de58158，ModeConfig.useAgentRules + ModesView 勾选框 + 6 个同事模式关闭）、questions.hasQuestion 品牌文案 Roo→QCode（c6df0ec13，18 语言）。验证：webview index.js 含 SHA `c6df0ec13` + `QCode has a question`（无 Roo 版）；extension.js 含 `modeUseAgentRules`。已安装。

## 0.0.6 重打（2026-08-29 第三次，SHA 6466f3e6c）

包含：历史列表缩略图破图修复（587bc7397，localResourceRoots 随 customStoragePath 配置走 + 裸路径自愈）、品牌文案 Roo said→QCode said（6466f3e6c）。验证用 PowerShell `System.IO.Compression.ZipFile` 解包（本机无 adm-zip）：webview index.js 含 SHA `6466f3e6c` + `QCode said`；extension.js 含 `getStorageBasePath` + `isBareFilePath`。已 `code --install-extension` 安装。

## 0.0.6 重打（2026-08-29 第四次，SHA 764adfe6b）

包含：移除 Roo Code 最终版本公告弹窗（764adfe6b）——删除 Announcement 组件、宿主侧 latestAnnouncementId/didShowAnnouncement/shouldShowAnnouncement 全链路、18 个 locale 的 announcement/versionIndicator 键；VersionIndicator 改为纯展示 span（点击不再弹窗）。验证：webview index.js 含 SHA `764adfe6b` 且无 `finalRelease|announcement` 字符串。已安装。

## 0.0.8 重打（2026-12-29，SHA ef064133c）

包含：High Trust 最终复核状态同步、当前审批消息按钮收起、审批回归测试类型修复。验证：`bin/qcode-0.0.8.vsix` 非空（39,725,181 字节），使用 PowerShell ZIP API 检查 `extension/webview-ui/build/assets/index.js` 含完整 SHA `ef064133c898a9583d3809c85222fba0f5b74772`。已安装到本机 VS Code。

## 踩坑

1. **`--out ../bin` 陷阱**：vsce 把 `../bin` 当输出文件名，在仓库根生成了一个名为 `bin` 的 39.6MB ZIP 文件（不是目录）。需手动重命名为 `bin/qcode-0.0.5.vsix`。脚本里 `mkdirp ../bin && vsce package --out ../bin` 会先建目录所以正常，手敲命令时要注意。
2. **本机内存压力**：16G 物理内存长期只剩 2-9G 时，pre-commit lint、vitest、vite build、esbuild 全部随机 OOM 崩溃（`Fatal process out of memory: Zone` / exit 0xC0000409）。等内存回升后重试即可成功。commit 可用 `--no-verify` 绕过（lint 已单独验证通过的前提下）。
3. **验证 SHA 注入**：解压 VSIX 检查 `extension/webview-ui/build/assets/index.js` 中是否包含完整 commit hash 字符串。
4. **PowerShell ConvertTo-Json 改 package.json 会重排全文件格式**（tab→空格、缩进变化），diff 污染。用 node 单行正则替换只改 version 一行。
# 0.0.8 重打（2026-12-30，SHA d45ae21cf）

修复嵌套 Git 仓库导致存档点整体禁用的问题。主项目存档点会跳过嵌套仓库，恢复时保护其文件和工作树状态，并补充多语言提示及回归测试。验证：存档点相关测试 67 项通过，提交钩子全仓库 lint 通过，VSIX 构建成功；`bin/qcode-0.0.8.vsix` 非空（39,724,858 字节），包内版本为 `0.0.8`，`extension/webview-ui/build/assets/index.js` 已核对包含完整 SHA `d45ae21cf4a17cbdb36b1dab661ee7934089a981`。VSIX SHA-256：`BDA6E46A1502E853825A82BF6A0896619D6FD5FCAB88946A918C35C3B441C436`。已安装到本机 VS Code。

