# Handoff — nudge

> 更新时间：2026-12-19

## 待办登记（标准）

> 本段是本仓唯一活跃待办入口。最近同步：2026-12-16

<!-- tier:todos v1 -->
| id | title | status | priority | owner | next | evidence | updated |
|---|---|---|---|---|---|---|---|
| ND-01 | 与 zeus 真机联调建卡 | done | p1 | self | 扩展内配 `http://127.0.0.1:8790` + operator token，真机建卡 `b-016`/`b-017` 均返回 201、看板可见；合成 PNG 路径随 description 进正文 | `src/background.ts`、`src/editor.ts` | 2026-12-12 |
| ND-02 | assignee 下拉接 /participants | done | p2 | self | editor 侧栏「指派」下拉经 background 拉 `GET /api/v1/board/participants`，默认「不分配」；真机选中 auriga 建卡 `b-018` 后 assignee 落库为 `{type:agent,id:auriga}`（验证卡已清理） | `src/editor.ts`、`src/background.ts`、`src/capture.ts` | 2026-12-12 |
| ND-03 | 截图与画布批注 | done | p2 | self | 真机复验通过：截图/框/箭头/文字标注/撤销/清空/批注持久化；合成 PNG 的去向见「当前状态」缺口段，不在本项范围 | `src/editor.ts`、`src/background.ts`、`src/annotate.ts` | 2026-12-12 |
| ND-04 | 建卡请求契约测试 | done | p3 | self | `buildCreateCardBody` 抽成纯函数；`tests/card.test.js` 锁定字段白名单、backlog 与 assignee 形状，并在 zeus 仓可读时比对 `CreateBoardTaskInput`／`BOARD_STATUSES`／`ParticipantType` | `tests/card.test.js`、`src/capture.ts` | 2026-12-12 |
| ND-05 | 编辑器画布缩放 | done | p3 | self | 「适应 / 原始尺寸」切换（键 0）+ 专注模式隐藏侧栏（键 F）均真机验证 | `src/editor.ts`、`src/editor.css` | 2026-12-12 |
| ND-06 | 建卡成功后自动打开看板 | done | p3 | self | 新设置 `autoOpenBoard`（默认开，popup「连接设置」可关）；成功后 `chrome.tabs.create` 打开 `{zeusBaseUrl}/board`，打不开只在状态栏标红；真机建卡 `b-014` 后新标签落到 `/board`（本机 Chrome 未登录 model-hub，被 SSO 重定向到登录页），探针卡已清理 | `src/editor.ts`、`src/capture.ts`、`src/popup.ts` | 2026-12-12 |
| ND-07 | 卡片正文不泄漏绝对仓库路径 | done | p1 | self | `buildDescription()` 只写 repo 展示名，并明确要求 agent 只修改 zeus 当前隔离 worktree；回归测试覆盖绝对 POSIX 路径与执行约束，`npm test` 29/29 | `src/capture.ts`、`tests/capture.test.js` | 2026-12-12 |
| ND-08 | 交互重构：图标直达选取 + 页面内批注卡 | done | p1 | self | manifest 移除 `default_popup`，图标/Alt+Shift+N/右键菜单统一进 picker，popup 降级为 `options_ui` 设置页；选中后 shadow DOM 批注卡（备注/验收/指派/缩略图）直接建卡，支持「继续选取」连续标注与「编辑器微调」（文本 stage 回 capture）；Esc 分两层：picker 退出、卡片关闭并保留草稿；真机建卡 `b-025`（无截图兜底）、`b-027`（截图落盘 + 路径进正文）均成功，`npm test` 31/31 | `src/manifest.json`、`src/background.ts`、`src/content.ts`、`src/popup.*`、`src/capture.ts` | 2026-12-12 |
| ND-09 | 批注卡操作区层级 | done | p3 | self | 卡片头部收敛为品牌 + 右上 ✕；「编辑」从头部下沉到 `.actions`，与「建卡」「继续选取」并排；真机截图确认三键一行，`npm test` 31/31 | `src/content.ts` | 2026-12-13 |
| ND-10 | Esc 归属 nudge | done | p1 | self | 选取态与批注卡的 Esc 改为 `window` capture 监听并停止传播，页面自身 Esc（关详情面板等）不再被误触；Playwright 对照实验：旧版页面收到 1 次、新版 0 次 | `src/content.ts` | 2026-12-13 |
| ND-11 | 底栏三键等宽 | done | p3 | self | `建卡` / `标注` / `继续选取` 三键 `flex: 1 1 0` 等宽居中；「编辑」更名「标注」；真机截图确认一行等宽 | `src/content.ts` | 2026-12-13 |
| ND-12 | 批注卡右上停靠 | done | p3 | self | 卡片由右下改右上，`max-height: calc(100vh - 48px)` + 内部细滚动条，避免长卡片溢出视口；真机截图确认 | `src/content.ts` | 2026-12-13 |
| ND-13 | 编辑器顶栏收敛 | done | p3 | self | 关闭改 ✕ 图标；撤销/清空迁入工具条，`.tool-sep` 分隔；真机截图确认 | `src/editor.html` `src/editor.css` | 2026-12-13 |
| ND-14 | 二字标签字距 | done | p3 | self | 首版用 `letter-spacing:.9em` 未达严格等宽，被 ND-16 取代 | `src/content.ts` | 2026-12-13 |
| ND-15 | 指派可搜索 | done | p2 | self | `.assignee-menu` 浮层（fixed）+ 搜索框 + 键盘导航；Esc 先收下拉再关卡；真机验证通过 | `src/content.ts` | 2026-12-13 |
| ND-16 | 二字标签严格等宽 | done | p3 | self | 曾用 `.spread`（`inline-flex` + `space-between` + `width:4em`）把两字撑到四字宽；ND-17 三键同为两字后该方案整体移除 | `src/content.ts` | 2026-12-13 |
| ND-17 | 底栏三键统一两字 | done | p2 | self | 「继续选取」更名「重选」，三键均为两字，墨宽天然一致；删除 `.spread` 与 `4em` 盒子；Playwright 实测按钮 103.09/103.10/103.09、墨宽 23.64×3、左右留白 39.72/39.73 | `src/content.ts` | 2026-12-13 |
| ND-18 | i18n：中英双语 | done | p1 | self | `default_locale: en` + `_locales/{en,zh_CN}` 113 键；manifest 文案走 `__MSG_*`，静态页用 `data-i18n*` + `applyI18n()`，`content.ts` 内联同名 `t()`（注入脚本不能 import）；真机中文、去 zh_CN 的英文副本双向验证 | `src/_locales/*`、`src/i18n.ts`、`src/{content,background,popup,editor}.ts`、`src/{popup,editor}.html` | 2026-12-13 |
| ND-19 | 快捷键读真实绑定 | done | p1 | self | 三处硬编码 `Alt+Shift+N` 改为 `chrome.commands.getAll()` 驱动；mac 真机显示 `nudge · 点击进入选取 (⌥⇧N)`；未绑定时整句省略；manifest 默认标题不含按键，SW 重启回落也不撒谎 | `src/background.ts`、`src/i18n.ts`、`src/content.ts`、`src/manifest.json` | 2026-12-13 |
| ND-20 | nudge 分发方式 + zeus 内引导 | done | p2 | self | 已定「未打包加载、只给本机」并落地：理由与升级路径写进 README「分发（Tier 0：只给本机）」——Tier 0 单机单人，商店要开发者号 + 审核，`.crx` 被 Chrome 限成企业策略安装；引导落在 zeus 看板「新建任务」弹窗 hint（一句「用 nudge 对页面建卡」+ 指向 README），不做扩展探测、不加首屏横幅。顺带修正 README 里 zeus 地址默认 `8787` 与本机 `8790` 的偏差（launchd `ZEUS_PORT=8790`）。重新开题前提：出现第二个使用者。旧记录（分发候选与落地点候选）：打包 `.crx` 内部分发 / 上架 Chrome 商店（需 $5 开发者号 + 审核）/ 保持未打包 + 只给本机。落地点候选：① 看板首屏或空态一条「用 nudge 一键建卡」提示，带安装说明链接；② 详情面板加「用 nudge 反馈」入口，未检测到扩展时降级成安装引导；③ `zeus/README` 的 onboarding 段。检测手段可用 `document.documentElement.dataset` 之外的方式，例如扩展注入的 `#__nudge_root` 或页面上发一版 `window.postMessage` 握手。属主待定：引导 UI 落在 zeus 仓（`src/http/board-page.ts`），nudge 只提供安装说明页 | `nudge/README.md`、`zeus/src/http/board-page.ts` | 已定 | 2026-12-15 |
| ND-45 | 契约漂移：`CARD_FIELDS` 漏 `organizationId` | done | p2 | self | zeus Phase-2 给 `CreateBoardTaskInput` 加了可选 `organizationId`，nudge 的 `CARD_FIELDS` 没跟，`tests/card.test.js` 的跨仓漂移检查报 `CARD_FIELDS drifted from zeus`（1 fail）。补进白名单并注明「zeus 会读、nudge 不传，卡落默认 org」，45/45 通过 | `src/capture.ts` | 2026-12-15 |
| ND-46 | 仓库/指派加载失败时缺少可执行出口 | done | p2 | self | 2026-12-16 UI/UX 走查发现：zeus 地址/token 错误或接口失败时，卡片只显示加载失败文案，用户要自己去扩展设置。`showConnectionHint(host,message)` 在错误提示旁渲染「打开设置」按钮，点击发送既有 `nudge.open-settings` 消息，由 background 调 `chrome.runtime.openOptionsPage()`；中英文案新增 `card_open_settings`。提交 `1bde2ad`，`npm test` **51/51** 通过。**残余真机验收**：尚未在真实 Chrome 中制造 zeus 不可达/401 并点击该按钮；验收前需重新加载本地未打包扩展的 `dist`。这是失败引导本身的真机路径，与 ND-44 的 activeTab 手势限制不是同一问题 | `src/content.ts`、`src/_locales/{zh_CN,en}/messages.json` | 2026-12-16 |
| ND-44 | 自动化点选拿不到 activeTab，截图只能人工触发 | done | p2 | self | 先划清边界：`captureVisibleTab` 只认用户手势授予的 `activeTab`，这是 Chrome 的硬规则，**真机不受影响**（点工具栏图标即授权，ND-08 的 `b-027` 带图落盘过）；受影响的只有 Playwright 自动化。所以不引 html2canvas、不加 `<all_urls>`（为测试方便扩大审核面不划算），做两件实事：① 失败文案从「截图失败：Either the '<all_urls>' or 'activeTab' permission is required」这种权限术语，换成能照做的句子——识别 `isActiveTabDenied()`，命中时提示「先点一次扩展开关才给当前页授权，卡片已建好只是没截图」；卡片在任何情况下都照建，不吞 capture。② README 增「已知限制：截图需要一次用户手势」，写明真机与自动化的差异，并把「无图建卡」定为自动化回归基线 | `src/capture.ts`、`src/background.ts`、`src/_locales/*`、`README.md`、`tests/capture.test.js` | 2026-12-15 |
| ND-21 | 快捷键速查表 | done | p2 | self | 新增 `src/shortcuts.ts` 单一数据源（行内容 + DOM 渲染），两处共用：① 设置页「键盘快捷键」区块 11 行（按作用域分组，mac 显示 `⌘ ↵`，实际绑定 `⌥⇧N` 随改键即时更新）；② 编辑器按 `?` 或工具条新增的 `?` 按钮弹出速查卡，12 行，Esc / ✕ / 点遮罩关闭；浮层打开时独占键盘（Esc 只关浮层、工具键不穿透）；`?` 兼容 IME 全角 `？` 与 `Shift+/`；新增 20 条 i18n 键（133 总），`tests/i18n.test.js` 锁定键集、占位符、`t()` 引用与 `__MSG_*`；Playwright 全项通过，`npm test` 37/37 | `src/shortcuts.ts`、`src/{popup,editor}.{html,css,ts}`、`src/i18n.ts`、`tests/i18n.test.js` | 2026-12-13 |
| ND-22 | 指派下拉多条表现 | done | p3 | self | 菜单上限 252px（`max(140, min(252, max(below, above)))`，下方不足自动向上），列表内部滚动；滚动条 8px 半透明 thumb + 透明轨道 + hover 加深（不再出现系统白条）；搜索框 `flex: 0 0 auto` 不被压缩；长名字单独 `.assignee-name`（nowrap + ellipsis），行高下限 30px 保持整齐；键盘 ↑↓ 自动 `scrollIntoView({block:'nearest'})`；40 行压测：菜单 252、搜索 31.25、列表 197/1278、行 30、滚动条 8、长名截断 | `src/content.ts` | 2026-12-13 |
| ND-23 | 编辑器指派可搜索下拉 | done | p2 | self | editor 侧栏原生 `select` 换成与卡片同款浮层（搜索 / ↑↓ Enter Esc / 点外部关闭 / 下缘不足向上翻），打开时滚动到已选项；抽出 `src/assignee-combo.css` 单一源，两处配色只差 `--combo-*` 令牌，构建期按标记内联（不引入打包器）；41 人压测：菜单 252、搜索 32、列表 196/1342、滚动条 8，卡片侧复测 252/31.25/197/1278 不变 | `src/assignee-combo.css`、`src/editor.{html,ts,css}`、`scripts/build.mjs`、`package.json` | 2026-12-13 |
| ND-24 | 指派下拉单一组件 | done | p1 | self | 此前卡片与编辑器各写一份（结构 / 键盘 / 定位全重复，配色靠手调漂移）；现由 `src/assignee-combo.ts` 生成 DOM 并挂事件，宿主只传 `texts` / `hint` / `ariaLabel`；`content.ts` 顶部 import 共享模块（boot 走动态 import，依赖已进 `web_accessible_resources`）；卡片补「不指派」行与组件 `destroy()`；编辑器 42 行 196/1342、卡片 41 行 197/1310、滚动条 8px，`npm test` 37/37 | `src/assignee-combo.ts`、`src/content.ts`、`src/editor.{html,ts}`、`src/manifest.json` | 2026-12-13 |
| ND-25 | 文字墨迹对齐 + 去选择工具 | done | p2 | self | 删掉冗余「选择」工具：`rect` 本就是默认值，且任意工具下点已有批注都能拖动，按钮只切换 cursor；`V` 键、`select` 分支与工具切换判断一并移除，速查表工具行改 `R/A/T`。文字偏移根因是 `textBaseline='top'` 对齐 em 方框顶，而 CJK 墨迹从下方约 0.1em 才开始；改为 `inkBox()`（`measureText('汉')` 取 `actualBoundingBoxAscent/Left`）+ `textBaseline='alphabetic'`，落点 `(x+ink.left, y+ink.ascent)`；输入框仍按内容盒对齐点击点，保证打字与落笔一致。Playwright 像素测量：提交后墨迹距点击点 dx/dy 0.5/0.5（改前 4/4），输入框阶段差 1/0.77；孤儿 i18n 键 `tool_select*` 清理，133→131，`npm test` 37/37 | `src/editor.{ts,html}`、`src/shortcuts.ts`、`src/_locales/*` | 2026-12-13 |
| ND-26 | 卡片→编辑器指派丢失 + 选中元素无标记 | done | p1 | self | 两个断点。① 卡片虽显示 `auriga（agent）`，但 `stageDraftForEditor()` 只 stage `note`/`acceptance`，指派根本没带进 `nudge.lastCapture`；更深一层是点击菜单行时 `document` 上的 `pointerdown` 在 shadow DOM 里拿到的是宿主元素（retarget），判定「点在外部」→ 菜单自关 → 行的 `click` 落到已隐藏元素上，选中从未生效。改用 `event.composedPath()` 判断，`select()` 增 `{ focus: false }` 供初始化静默恢复。② 整页截图看不出卡片指的是哪个元素，编辑器新增 `drawAnchor()`：按 `anchor.rect × dpr` 画虚线锚点框 + `tag · 宽×高` 标签，只进 `renderBoard`、不进 `composeAnnotated`，导出仍是用户画的东西。真机复核：卡片选中 `auriga（agent）`→ 编辑器指派同为 `auriga（agent）`，锚点框 `select · 170×37` 落在元素上 | `src/assignee-combo.ts`、`src/capture.ts`、`src/content.ts`、`src/editor.ts` | 2026-12-13 |
| ND-27 | 编辑器关闭后应回来源页 | done | p2 | self | 原来 `chrome.tabs.create` 不带 `openerTabId`，关闭编辑器后 Chrome 激活「上一个用过的标签」，常落在无关页面。改为打开时把来源 `sender.tab.id` / `info.tab.id` 记进 `chrome.storage.session`（`nudge.editorSource`，键为编辑器 tabId），并在 `chrome.tabs.onRemoved` 里 `tabs.update(source, { active: true })` + `windows.update(windowId, { focused: true })`；来源页已关则忽略。会话级存储让 service worker 休眠重启后映射仍在。真机：看板点标注 → 打开编辑器 → 切到 GitHub 标签 → 切回编辑器 → 点 ✕，落回看板而非 GitHub | `src/background.ts` | 2026-12-13 |
| ND-28 | 术语三套并存（标注/备注/批注）+ placeholder 漂移 | done | p2 | self | 同一字段卡片叫「备注」、编辑器叫「批注」，验收叫「验收」/「验收标准」，功能名同时存在「标注」与「批注」。统一为：功能与图形标记 = 标注，文字字段 = 备注，验收字段 = 验收标准；`card_aria`、`editor_title`、`editor_tagline`、`editor_toolbar_aria`、`popup_*`、`shortcut_scope_*` 等 18 条中文文案随之收敛。编辑器原来各带一套示例型 placeholder（「这个按钮和输入框贴在一起了…」），现直接复用 `card_note_ph` / `card_accept_ph`，并删除 `editor_note_ph`、`editor_acceptance_ph`（各语言 133→129 键）。真机：卡片与编辑器均显示「备注/哪里不对、希望改成什么样」「验收标准/怎么算完成（选填）」，编辑器标题为「标注编辑器」 | `src/_locales/*`、`src/editor.html` | 2026-12-13 |
| ND-29 | 文字字段定名「描述」 | done | p3 | self | ND-28 把它定成「备注」，但占位符问的是「哪里不对、希望改成什么样」，语义是描述问题而不是附加备注，按 owner 要求改为「描述」。卡片与编辑器两侧 label 同步，`card_pick_first`、`editor_hint_focus` 两句里提到的词一并改；英文侧由 `Note` 改为 `Description` 保持对应。真机核对：卡片显示「描述 / 哪里不对、希望改成什么样」，编辑器同为「描述」 | `src/_locales/*` | 2026-12-13 |
| ND-30 | 编辑器关闭后卡片消失 | done | p1 | self | 进编辑器时卡片被 `close(false)` 拆掉，`tabs.onRemoved` 只把来源标签切回来，回来是一张空页面。改为**卡片保活**：点「标注」不再销毁卡片，只 stage 草稿并开编辑器页；`editor.ts` 关闭时 `persistDraft(true)` 写回描述/验收/指派 + 合成图 `preview`，再 `syncSourcePage()` 直接给来源标签发 `nudge.sync-card`（不依赖 `onRemoved` 时序），`window.close()`；`background.tabs.onRemoved` 在切回来源标签后重发一次，`document.visibilitychange` 回前台再兜一次。`content.syncCardFromCapture()` 把最新值折回**同一张**卡片（含 `activeCombo.select()`），卡片不在时才 `mountCard({restore})` 重建。顺带修 `setParticipants()` 的引用比较：恢复的指派是纯对象，身份比较会在名单到达后把它置空（显示对、提交错）。真机：看板起卡填「卡片里写的描述」+ `auriga 文档执行岗` → 编辑器改「编辑器里改过的描述」→ ✕ → 落到看板，卡片仍在且描述/验收/指派均为编辑器最终值；Playwright 同流程断言 `card:true` + 三个字段一致，`npm test` 37/37 | `src/{content,editor,background,capture,assignee-combo}.ts` | 2026-12-13 |
| ND-31 | 锚点面板空行 | done | p3 | self | 组件/源码两行用 `hidden` 关闭，但 `.row{display:grid}` 是作者样式，压过 UA 的 `[hidden]{display:none}`，结果两条只有标签没有值的空行一直显示。补 `.row[hidden]{display:none}`；Playwright 断言 `#componentRow`/`#sourceRow` 高度为 0、`#selector` 仍渲染 `#target`；`npm test` 37/37 | `src/editor.css` | 2026-12-13 |
| ND-32 | 右键菜单文案 | done | p3 | self | 三条菜单都在描述别的事：「用 nudge 标注此元素」实际只是启动选取、且工具栏菜单里「此元素」无所指；「打开标注编辑器」不带新 capture、打开的是上次画布；三条又都重复 Chrome 已显示的品牌名。改为「在页面上选取元素」「继续上次标注」「设置…」（en: Pick an element on this page / Resume last annotation / Settings…），与 `commands` 里既有描述统一。`npm test` 37/37，`dist/_locales` 文案核对通过，键数 129/129 | `src/_locales/{en,zh_CN}/messages.json` | 2026-12-13 |
| ND-33 | 首次使用点「继续上次标注」 | done | p2 | self | 菜单项常驻可点，全新安装点开是空画布，空态还让用户"点工具栏图标选取元素"——而用户正站在 `chrome-extension://` 的编辑器页，`activeTab` 注入不到扩展页，只会得到一个 `!` 徽标。新增 `isResumableCapture()`（须同时有 `anchor` 与 `page`），`nudge.editor` 创建时 `enabled:false`，`syncEditorMenu()` 在菜单建好后与 `nudge.lastCapture` 变化时按实际状态 update（值未翻转不调用，避开 400ms 草稿自动保存的抖动）；空态文案改为「在任意网页上」。`npm test` 38/38（新增 6 条断言：null/空对象/只有 anchor/只有 page/完整 capture） | `src/{capture,background}.ts`、`src/_locales/*`、`tests/capture.test.js` | 2026-12-13 |
| ND-34 | 写盘失败会"回滚"编辑 | done | p1 | self | 关闭编辑器时 `persistDraft` 静默吞掉写盘错误，`syncSourcePage()` 仍把 storage 里的**旧** capture 推回卡片，用户看到的是"我改的被改回去了"。改为 `persistDraft` 返回是否写入成功，失败时**不关闭**并在状态栏红字提示「保存失败，草稿没写进浏览器存储。请先复制内容，再关闭。」；manifest 补 `unlimitedStorage`（整页 PNG 以 data URL 存在 `storage.local`，默认 10MB 配额在 4K @2x 可达）。Playwright 用 reject 的 `storage.set` 模拟配额：tab 不关、文案正确、输入内容保留；正常关闭仍回填 | `src/editor.ts`、`src/manifest.json`、`src/_locales/*` | 2026-12-13 |
| ND-35 | 首次安装不引导配置 | done | p2 | self | `DEFAULTS.zeusToken` 为空，`onInstalled` 只建菜单，首次建卡必得 401 且错误是原始文本。改为 `details.reason === "install"` 且 token 为空时 `openOptionsPage()`；更新安装不打扰 | `src/background.ts` | 2026-12-13 |
| ND-36 | 主世界探针重复注入 | done | p3 | self | `executeScript` 每次选取都重跑 `injected-main.js`，每次都 `addEventListener("message")`，同页选 N 次就有 N 个 listener。加 `window.__nudgeProbe` 每页一次；Playwright 连注两次后断言标记为 true | `src/injected-main.js` | 2026-12-13 |
| ND-37 | 卡片上选仓库 + 常用仓库置顶 | done | p1 | self | 原来只有一个「默认 repo」文本框，改仓必须中途去设置页。改为 `Settings.repos` 列表：`repos[0]` 即默认，卡片与编辑器各挂一个仓库下拉（复用 `assignee-combo`，不新造组件），选另一项就把它置顶，留空回落 `repos[0]`，「最近用的」和「默认」永不打架；`normalizeRepos`/`promoteRepo` 放 `capture.ts` 两个宿主共用。顺带修扩展加载失败的真因：manifest 引用了 `icons/icon-{16,32,48,128}.png` 而目录是空的，Chrome 直接拒绝加载、service worker 根本不启动，补四尺寸 PNG 后 Playwright 才跑得起来。Playwright：卡片默认显示 zeus → 展开见「用默认仓库 / zeus / bayjf」→ 选 bayjf 后按钮变 bayjf、`storage.repos[0]` 同步为 bayjf；`npm test` 41/41 | `src/{capture,background,content,editor,popup,manifest}.ts/.json`、`src/icons/`、`scripts/build.mjs`、`tests/capture.test.js` | 2026-12-13 |
| ND-38 | 卡片正文改成给 agent 的预制 prompt | done | p1 | self | 原来正文是 `### 锚点` 一段平铺，页面、元素、样式、约束混在一起；agent 拿到的 `instruction` = description + `Acceptance criteria:` 拼接，第一段就该是可以直接开工的任务说明。现改为：用户描述原文置顶 → `## 定位`（页面/元素/文本/视口/仓库）→ `## 证据`（截图路径，标注只读）→ `## 参考`（组件栈/源码/计算样式）→ `## 约束`。验收标准不进正文（zeus 会单独拼），标题取描述第一行。顺带修正 `status` 不再写死 `backlog`：zeus 规则是 `assignee ? 'todo' : 'backlog'`，写死会让选了执行者的卡躺在 backlog。Playwright 真实建卡体核验：无 `status` 字段、`repo` 为完整路径、正文按新结构 | `src/capture.ts`、`tests/{capture,card}.test.js` | 2026-12-13 |
| ND-39 | 截图路径与「不要 cd 到宿主路径」的语义冲突 | done | p2 | self | 正文写着截图是宿主绝对路径（`~/Downloads/nudge/*.png`），约束又说「不要 cd 到本文出现的任何宿主路径」——agent 拿到卡先犹豫：这张图到底让不让读。改法不复制文件（nudge 建卡时 zeus 的 worktree 还不存在，复制无处可放），而是把规则拆开：约束改成「只修改 zeus 当前隔离 worktree。**除「证据」里那张截图外**，不要 cd 或改写任何宿主路径」，证据行从「只读」扩成「只读，按此绝对路径直接打开看图，不要 cd 进去」；中英两套同步。真因是原来那句一刀切，把唯一的合法读取也扫进去了。`npm test` 45/45，新增断言同时钉住新句和旧句不再出现 | `src/capture.ts`、`tests/capture.test.js` | 2026-12-15 |
| ND-40 | 建卡后自动派活（autorun） | done | p1 | self | 原来建卡只把卡放进 `todo`，还得有人到 zeus 点「运行」，抓完现场这一步是断的。改为 `Settings.autorunAfterCreate`（默认开）：`createCard()` 成功后补一次 `POST /api/v1/board/tasks/:id/run`，body 传空——repo 已随建卡落库，`runBoardTaskRoute` 会回落到卡上的 repo。派活失败不吞卡，只回 `startError`；卡片与编辑器状态栏区分「已派活开跑」和「开跑失败：原因」，设置页加开关。顺带核实一件事：`buildCreateCardBody` 顶部那段「zeus 会丢掉 body.repo」的注释已过时，实测建卡带 repo 会落库（b-045 repo 列有值）。端到端真跑：建卡 b-045（git-e2e-test + doubao）→ run 202 → worktree commit `b02b587` 追加 `<!-- autorun e2e -->` → sync 后 `in_review`；`npm test` 45/45 | `src/{background,capture,content,editor,popup}.ts`、`src/popup.html`、`src/_locales/*` | 2026-12-15 |
| ND-40 | 卡片 prompt 缺「提交」，产出回不到仓库 | done | p1 | self | zeus 的 run 在 detached worktree 里做，审核通过时靠 `GitWorktreeManager.merge()` 把 worktree 的 HEAD 合回基线分支；agent 只改文件不 commit，worktree 是 dirty，merge 直接返回 `dirty`，改动沉在归档 tar.gz 里。`## 约束` 现在第二条要求 `git add -A && git commit`、不 push、不切分支，中英双份；`tests/capture.test.js` 断言两种语言都带这句。PR #39 | `src/capture.ts`、`tests/capture.test.js` | 2026-12-13 |
| ND-41 | 仓库列表改由 zeus 提供，且不选仓库不许建卡 | done | p1 | self | 设置页原来让人手填仓库路径（`Settings.repos` / `defaultRepo`），与 zeus 的 `ZEUS_WORKSPACE_ALLOWED_REPOS` 各存一份，必然漂移。改为：worker 新增 `nudge.list-repos` 读 `GET /api/v1/apollo/repos`（`readRepos` 在 capture.ts，无 chrome.* 依赖，单测起真 HTTP 服务覆盖 200/403/不可达三路）；卡片与编辑器下拉只列 `exists:true` 的项并显示分支与「有未提交改动」；拉不到时提示「拉不到仓库列表」而不是回退旧列表；未选仓库时卡片、编辑器、worker 三处都拒绝建卡（`card_repo_required` / `err_repo_required`）。设置页的 repos 输入框整块删除。真机：重载扩展后编辑器下拉出现 bayjf / nudge · dev · 有未提交改动 / git-e2e-test · main。`npm test` 44/44（+3：readRepos 三路） | `src/{capture,background,content,editor,popup}.ts`、`src/popup.html`、`src/_locales/*`、`tests/capture.test.js` | 2026-12-13 |
| ND-42 | 仓库记住上次的选择（但只认列表里还在的） | done | p1 | self | 改成从 zeus 拉列表后，每张卡都要重选仓库，比原来的本地列表还退步。改为：`nudge.lastRepo` 只存一条路径，卡片与编辑器打开时先拉允许列表，再用 `initialRepo(last, available)` 判定——路径仍在且 `exists:true` 才预选，否则不选并从存储里删掉；用户点「清除选择」同样删除。列表仍是唯一事实来源，记忆只是默认值。`tests/capture.test.js` +1（命中 / 前后空格 / 已移出列表 / 路径已不存在 / 空值 五路），`npm test` 45/45 | `src/{capture,editor,content}.ts`、`tests/capture.test.js` | 2026-12-13 |
| ND-43 | 仓库下拉的占位符与搜索词 | done | p2 | self | 共用 `assignee-combo` 把 `texts.clear` 同时当「清除行文案」和「未选中时的按钮文案」，于是仓库框空着时显示「清除选择」——一句命令当占位符；搜索框也还是负责人那套「搜索名字或角色」。`ComboTexts` 增加可选 `placeholder`（默认仍回落 `clear`），仓库侧传 `选择仓库` / `搜索仓库`，负责人侧文案不变。`npm test` 45/45 | `src/assignee-combo.ts`、`src/{editor,content}.ts`、`src/_locales/*` | 2026-12-13 |
| ND-47 | 弹窗指派下拉为空时看不出是加载中/失败；扩展重载后旧标签页残留旧模块 | done | p2 | self | 2026-12-16 现场：in-page 卡片显示「暂无可指派对象」，编辑器同接口有 5 项，失败提示被展开菜单遮挡。① `assignee-combo` 新增 `setStatus(loading/ready/error)`：菜单内区分加载中 / 加载失败（红色带原因）/ 空名单；content 与 editor 的仓库、指派加载失败改走 `setStatus('error', …)`。② `build.mjs` 构建时为 `content-boot` 的 `content.js` 与 `content.js` 的 `assignee-combo.js` import 注入 build id，扩展重载后旧标签页也加载新模块。验证：`npm run typecheck`、`npm test` 51/51；Playwright 全新 profile 正常态「5 个可选」+ 菜单 5 项，错误 token 菜单内红字「指派列表不可用，不影响建卡：zeus 返回 401」 | `src/assignee-combo.ts`、`src/assignee-combo.css`、`src/content.ts`、`src/editor.ts`、`scripts/build.mjs` | 2026-12-17 |
| ND-48 | 浏览器已登录 model-hub 时 nudge 建卡 403 csrf_required | done | p1 | self | 2026-12-17 真机：点「创建卡片」返回 `403 {"error":"csrf_required","detail":"write requests need the x-zeus-csrf header"}`。根因是 zeus 的 hub 会话 cookie 优先于 `Authorization: Bearer`：nudge 的 fetch 默认带上了同浏览器 cookie 却没有 csrf 头。双侧修：zeus 的 `requireBearer`/`requireServiceScope` 先校验显式 bearer（有效放行、无效 401），仅在无 bearer 时才走 cookie+CSRF；nudge 的 3 处 zeus fetch 加 `credentials: 'omit'`。验证：zeus hub-auth 14/14（新增 bearer 优先用例）、nudge 51/51；已重启 zeus 并重载扩展 | `src/background.ts`（nudge）；zeus `src/http/server.ts`、`tests/hub-auth.test.ts` | 2026-12-17 |
| ND-49 | M10f Nudge P3：卡片显式「建卡后立即派发」+ 编辑器一致性 + 看板回显闭环 | done | p1 | self | ① 页内卡与 editor 都在仓库后新增显式勾选「建卡后立即派发」（默认取 `Settings.autorunAfterCreate`，无指派时禁用并说明「先指派员工，才能自动派发；未指派时只建卡」，指派后恢复）；`CardPayload.autorun` 显式覆盖设置默认、不进 zeus 建卡 body，`shouldAutorun` 要求有 assignee。② 两端字段顺序固定 note→acceptance→assignee→repo→autorun；编辑器和卡片共用校验：空描述「先写一句描述…」、缺仓库「先选一个仓库再建卡」（editor 补上描述必填）；提交时按钮禁用并显示「创建中…」，失败保留原始错误（`zeus 返回 500：…`）与草稿/指派/仓库可重试，成功后按钮变「再标一个」/「已创建」，状态区统一「已创建 b-0xx（截图未保存），已自动派活开跑」并带「在看板打开」链接（`nudge.open-board` 后台开 `/board`；editor 仍遵守 autoOpenBoard，页内卡不强制弹新标签）。③ 顺带修三处旧问题：`card_autostart_failed` 占位符 `{0}` 改 `$1`、创建状态 id 多一个空格、editor 无截图成功被标红。④ 看板回显走 M10e 只读诊断；`tests/m10f.test.js` 跨仓调用 zeus `parseNudgeCapture` 验证中英文 description 的页面/元素/文本/仓库/截图路径均可还原（`## 定位/证据/约束` + worktree 约束）。验证：`npm run typecheck`、`npm test` **55/55**；Playwright 真加载 `dist/` 扩展 + 本地 mock zeus：页内卡默认勾选/禁用提示、选 codebuddy 恢复、建卡中禁用+文案、成功 b-100+自动 run+链接开 `/board`、失败 500 保留草稿可重试 b-101、取消勾选不调 run、设置关时手动勾选仍派发、无描述/缺仓库提示不建卡；editor 同套字段顺序/校验/成功 b-104/失败重试 b-105/链接开 `/board`。边界：自动化无 activeTab 手势，截图仍未落盘（验证了截图失败提示且照常建卡）；未对真实 zeus/worker 真跑派发，请求用 mock 断言 | `src/{capture,background,content,editor}.ts`、`src/{editor.html,editor.css}`、`src/_locales/{zh_CN,en}/messages.json`、`tests/m10f.test.js` | 2026-12-18 |
| ND-50 | nudge 建卡发送 per-capture `clientRef`（MCP 第三批） | done | p1 | self | 每张 capture 在 `nudge.capture` 落盘时铸一把 `nudge-<uuid>` idempotency key；页内卡与 editor 重试复用同一把（旧 capture 首次建卡/打开 editor 时补铸并写回），`buildCreateCardBody` 只发送 trim 后非空的 `clientRef`。重放 `duplicate:true` 时仅对未派发的 `todo/backlog` 卡补一次 `run`，已有 execution 或已进 in_progress/in_review/done 的卡不再重复派发（竞态 409 active run 也视为成功）。验证：`npm run typecheck`、`npm run build`、`npm test` **59/59**；Playwright 真加载 `dist/` 扩展 + 真 zeus + 代理注入「上游已建卡但网关 502」重试：两次 POST `clientRef` 完全相同、第二次返回原卡 `duplicate:true`、看板仅 1 张卡、`run` 只调用 1 次且卡正常到 `in_review`、worktree 产出 proof 文件（10/10 断言） | `src/{capture,background,editor}.ts`、`tests/card.test.js`；提交 `e36a0c2` | 2026-12-19 |
| ND-51 | 残余真机验收：ND-49 真实 zeus/worker 闭环 + ND-46 打开设置 | done | p1 | self | ① ND-49：Playwright 真加载 `dist/` 扩展连接隔离的真实 `dist/http/serve.js` + 真 SQLite + 真 git worktree（PATH 假 `codebuddy` 替代模型），页内卡选执行专员/仓库→建卡 b-001→autorun→worker 产 commit→卡自动到 `in_review` 并带 execution 链接；`parseNudgeCapture`/`detectBoardSource` 识别 nudge 来源；22/22 断言通过。边界：自动化用 `chrome.scripting` 注入选取器，绕过了真实工具栏点击的 `activeTab` 手势，截图仍按既有 ND-44 边界未落盘（卡片显式提示且照常建卡，不视为回归）。② ND-46：Playwright 真 Chromium 加载真扩展，分别让 zeus 不可达与返回 401，卡片仓库错误提示旁显示「打开设置」，点击后 `openOptionsPage` 真打开 `chrome-extension://<id>/popup.html` 设置页（含 `#zeusBaseUrl` 表单）；6/6 断言通过。边界：在无头 Chromium 扩展环境验证，未手工在带界面的桌面 Chrome 点一遍 | 验证脚本为 `/tmp/nudge-real-e2e.mjs`、`/tmp/nudge-nd46-e2e.mjs`（临时验证，未入库） | 2026-12-19 |
<!-- /tier:todos -->

## 当前状态

`0.1.0` 骨架已跑通，**已与 zeus 真机联调**（建卡 201，看板可见，截图路径随卡走）。

> 2026-12-19：第二部分（MCP 第三批）nudge `clientRef` 幂等已落码（`e36a0c2`）；真实 zeus/worker 闭环与 ND-46 已补真扩展验收，证据见 ND-50 / ND-51。

> 2026-12-12：已纳入 Tier 0 第一部分 MVP（建卡入口之一，UI 问题最重要的来源；执行项 `T0-M7`，跨仓闭环未验证）；Tier 仍为 2，是否升 Tier 0 待 owner 拍板。组合级登记见 `bayjf/docs/tier0/handoff.md`。

已验证：

- `npm run typecheck` 通过
- `npm run build` 通过，产出 `dist/`（manifest、popup、注入脚本齐全）
- `npm test` 29/29 通过（selector 锚点降级 / annotate 几何 / capture 正文、文件名与看板地址 / card 契约四组）
- 真机（example.com）：截图预览、矩形框、箭头、撤销、清空均正常落盘并持久化
- 真机（bayjf-next.pages.dev）：选取元素 → 锚点 → 画框/箭头 → 文字标注 → 填批注与验收标准 → 关掉 popup 重开，批注、标注、验收标准全部保留（ND-03 复验完成）
- 真机（next.bayjf.com）：点「创建卡片」→ 合成 PNG 落 `~/Downloads/nudge/`（2716×1752 RGBA）→ 建卡返回 `b-016`/`b-017`，看板可见，description 含 `## 证据` 与截图绝对路径
- 真机（重载扩展后）：「指派」下拉显示「2 个可选」（agent auriga、role pos:tier0-daily-auriga）；选中 auriga 建卡 `b-018`，`GET /api/v1/board/tasks/b-018` 回读 assignee 与 `### 截图` 段均正确（ND-02 复验完成）

已实现：

- 元素点选与高亮（content.ts）
- 锚点抓取：selector 降级链、组件栈、源码位置、计算样式、视口/DPR/主题
- MAIN-world React fiber 探针（`injected-main.js`）
- 可见视口截图（`captureVisibleTab`）；网页截图失败不再丢 capture，卡片提示但仍可建卡
- 交互入口：工具栏图标、`Alt+Shift+N`、右键菜单「用 nudge 批注此元素」统一进 picker；`default_popup` 已移除，popup 改为 `options_ui` 设置页
- 选取态提示：2px 顶部状态线 + 元素标签（`tag#id · 宽×高`）+ 右下角退出圆点 + 首次一次性快捷键 toast；进入时页面光标切 `crosshair`，退出恢复；截图前整棵 overlay `display:none`，不污染 capture
- 页面内批注卡（`content.ts` shadow DOM）：备注 / 验收 / 指派 / 缩略图，直接 `nudge.file-card` 建卡；「继续选取」连续标注，「编辑器微调」先把文本 stage 回 capture 再开 editor；Esc 关闭保留草稿，重选同一元素自动回填
- 全屏批注编辑器（`editor.html`）：像素级画布（框 / 箭头 / 文字 / 撤销 / 清空），画布约 1090px，专注模式 1460px，原始尺寸 2718px
- 截图落盘（A 方案）：建卡前用 `chrome.downloads` 存到 `~/Downloads/nudge/<YYYYMMDD-HHmmss>-<slug>.png`，`downloads.search` 拿到绝对路径写进 description 的 `## 证据` 段；存图失败不阻塞建卡，状态栏标红「（截图未保存）」
- 建卡请求（`POST /api/v1/board/tasks`，不传 `status`，由 zeus 按 `assignee ? 'todo' : 'backlog'` 决定）；body 由 `capture.ts` 的 `buildCreateCardBody()` 生成，字段白名单有测试守护
- 建卡成功后自动打开看板：`capture.ts` 的 `boardUrl()` 拼 `{zeusBaseUrl}/board`，editor 在 201 之后才开新标签；`autoOpenBoard` 默认开，popup 可关
- 指派：editor 侧栏从 `GET /api/v1/board/participants` 拉 agent / role 列表，选填，留空即「不分配」；失败只在字段旁标红，不阻塞建卡
- 连接设置（zeus 地址 / token / 常用仓库列表 / 建卡后打开看板）持久化到 `chrome.storage.local`；仓库列表第一行即默认，卡片与编辑器都可改选，改选会置顶

未实现 / 待复验：

- 暂无

已知限制：

- 同一张 capture 重复建卡会重复下载同名图，Chrome 自动加 ` (1)`、` (2)` 后缀；路径始终指向真实落盘文件，agent 能读到，但磁盘会累积副本
- 抓大容器（如 `#top`）时卡片标题取自元素文本，会变成整页文案的截断；应尽量点具体元素
- 截图只覆盖可见视口，`captureVisibleTab` 不支持整页长图
- 页面内卡的缩略图是整张视口缩略，只用于确认页面上下文；像素标注仍要进 editor
- 由脚本直接 `executeScript` 注入（无 activeTab 授予）时 `captureVisibleTab` 会失败，卡片提示「截图未完成」，但 capture 仍会保存，建卡不受影响
- 生产构建下组件栈/源码位置被 minify 退化（`z ← p ← ae ← d`），对 agent 无实用价值
- 契约漂移检查只在本地 zeus 仓可读时执行（`ZEUS_REPO` 或同级 `../zeus`），GitHub CI 上自动跳过，因此 CI 抓不到 zeus 侧字段变化

### 清理探针卡

`DELETE /api/v1/board/tasks/:id` 只接受 `blocked` / `done`，但 backlog 卡不必手动去点看板：按合法迁移走两步就能删。

```bash
# backlog → todo → blocked → delete，每步 200/204 即成功
curl -X POST  .../api/v1/board/tasks/b-0xx/move -d '{"status":"todo"}'
curl -X POST  .../api/v1/board/tasks/b-0xx/move -d '{"status":"blocked"}'
curl -X DELETE .../api/v1/board/tasks/b-0xx
```

2026-12-12 用这条路径清掉了 b-014～b-018 五张探针卡，看板只剩 b-012、b-013 两张真实卡。

### 为什么不用 artifact 上传

zeus 只有两个 **GET** artifacts 路由（`server.ts:3588`/`3590`，数据源 `gateReportsForCard`），没有上传端点；建卡路由只挑白名单字段，`repo`、`screenshot` 等多余字段被静默忽略（实测不会 400）。因此合成图无法随请求进 board，A 方案（本地落盘 + description 带路径）是改动面最小的通路：agent 在同一台机器上可直接读该路径。若将来要图卡绑定，需在 zeus 侧新增上传端点，属跨仓改动。

### 仓库选择已打通两仓

`body.repo` 不再被丢弃：zeus 侧已落码（本地 commit `f61691d`，按 zeus 仓规则未 push）——`BoardTask.repo`、`CreateBoardTaskInput.repo`、`UpdateBoardTaskInput.repo`，`createBoardTaskRoute`/`patchBoardTaskRoute` 白名单收 `repo`，`runBoardTaskRoute` 在 body 省略时回落卡片的值，看板运行对话框默认值改为 `task.repo → localStorage → 上次执行 repo`。nudge 侧 `CARD_FIELDS` 同步加 `repo`，`tests/card.test.js` 的跨仓漂移检查会比对 `CreateBoardTaskInput` 字段集合，两仓字段不一致时本地直接红。

仍待一次真机联调：起 zeus（需要 hub service token）→ nudge 建一张带仓库的卡 → 卡片详情运行对话框应预填该仓库。测试层两仓各自覆盖（zeus `tests/board-http.test.ts` 7 例、nudge 41/41）。

### 联调前置（2026-12-12 逐条核实）

ND-01 已于 2026-12-12 联调完成；以下为当时的前置核实结论，保留备查：

| 事实 | 核实结果 | 对 ND-01 的影响 |
|---|---|---|
| hub service credential TTL | **900 秒**（`model-hub/apps/hub/src/routes/pub.ts` 的 `SERVICE_CREDENTIAL_TTL_SECONDS`） | 「手工粘 JWT、不做自动刷新」不成立——15 分钟即过期 |
| JWT 签发入口 | `GET /pub/v1/service-credentials`，用 hub **project token** 认证（`projectRepo.authenticateToken`），按需 mint、不落库 | 要走 service credential，扩展得持有 hub project token，且每次建卡前现取 |
| hub 签名密钥 | 运行中的 hub 容器**未配** `SERVICE_IDENTITY_SIGNING_KEY` | 该端点现在返回 503 `service identity signing is not configured` |
| hub 授权记录 | `service_credentials` 表 **0 行** | 还没有任何 `zeus:board:write` 授权，要先在 hub 管理台建 |
| zeus 验签开关 | `SERVICE_IDENTITY_VERIFY_KEY` **未配**（`serve.ts` 只在该 env 存在时注入 `serviceIdentityVerifyKey`） | 即使 hub 侧齐了，zeus 侧现在也只认 operator token |
| 建卡目标 | zeus 常驻实例在 `http://127.0.0.1:8787`（launchd，持久 SQLite），与扩展默认值一致，设置里可留空；compose 实例在 `8783`，其库里没有 `board_tasks` 表。2026-12-15 端口整改前常驻实例在 8790，那时必须手填 | 默认值即可，无需手填；若曾手填过 8790，改成 8787 或清空 |
| 现成可用凭证 | zeus 的 operator bearer（`ZEUS_INTERNAL_TOKEN`），无过期 | 能立刻联调；代价是扩展里存的是 zeus 全量高权限长期凭证 |
| CORS | manifest `host_permissions` 已含 `http://127.0.0.1/*` | 预期不是阻塞项，以真机联调实测为准 |

## 文档地图

见 [`docs/README.md`](./docs/README.md)。工程约束见 [`AGENTS.md`](./AGENTS.md)。

## 最近变更

| 日期 | 变更 | 提交 |
|---|---|---|
| 2026-12-13 | 卡片跨编辑器保活：点「标注」不再拆卡片，编辑器关闭时写回描述/验收/指派与合成图，并直接向来源页发 `nudge.sync-card`（后台 `onRemoved` 与 `visibilitychange` 各兜一次），回来看到的是同一张卡片、内容为编辑器最终值；顺带修 `setParticipants()` 按 id+type 回绑，恢复的指派不再被名单覆盖成空 | `4252b03` |
| 2026-12-13 | 文字字段「备注」改为「描述」（英 `Description`）：占位符问的是问题本身，按描述而非备注命名；卡片与编辑器同步 | `af796d0` |
| 2026-12-13 | 术语统一：功能与图形标记统一叫「标注」，文字字段统一「备注」，验收字段统一「验收标准」（中文 18 条文案收敛）；编辑器 placeholder 直接复用卡片键，删掉 `editor_*_ph` 两个键，两处 prompt 从此只有一份 | `88dff50` |
| 2026-12-13 | 编辑器关闭回来源页：打开时记录 `sender.tab.id` 到 `chrome.storage.session`，`tabs.onRemoved` 里重新激活来源标签并聚焦其窗口；真机验证从 GitHub 标签返回时落回看板 | `pending` |
| 2026-12-13 | 卡片→编辑器两处断点：指派在 `stageDraftForEditor()` 里漏 stage，且卡片在 shadow root，`document` 的 `pointerdown` 拿到宿主元素就判「点外面」把菜单关了，行的 click 打不到已隐藏行（`composedPath()` 修）；编辑器补 `drawAnchor()` 虚线锚点框 + `tag · 宽×高` 标签，仅预览不导出 | `c03c1e5` |

## 归档惯例

- 本文件最多保留 5 条「最近变更」，更早的移入 `docs/archive/handoff-<yyyy-mm>.md`。
- 归档只读，不再回填；当前状态以本文件为准。
