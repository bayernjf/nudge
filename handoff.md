# Handoff — nudge

> 更新时间：2026-12-12

## 待办登记（标准）

> 本段是本仓唯一活跃待办入口。最近同步：2026-12-12

<!-- tier:todos v1 -->
| id | title | status | priority | owner | next | evidence | updated |
|---|---|---|---|---|---|---|---|
| ND-01 | 与 zeus 真机联调建卡 | done | p1 | self | 扩展内配 `http://127.0.0.1:8790` + operator token，真机建卡 `b-016`/`b-017` 均返回 201、看板可见；合成 PNG 路径随 description 进正文 | `src/background.ts`、`src/editor.ts` | 2026-12-12 |
| ND-02 | assignee 下拉接 /participants | open | p2 | self | popup 拉 `GET /api/v1/board/participants`，选填 | — | 2026-12-11 |
| ND-03 | 截图与画布批注 | done | p2 | self | 真机复验通过：截图/框/箭头/文字标注/撤销/清空/批注持久化；合成 PNG 的去向见「当前状态」缺口段，不在本项范围 | `src/editor.ts`、`src/background.ts`、`src/annotate.ts` | 2026-12-12 |
| ND-04 | 建卡请求契约测试 | open | p3 | self | 用 zeus 的 `CreateBoardTaskInput` 校验请求体，防字段漂移 | — | 2026-12-11 |
| ND-05 | 编辑器画布缩放 | done | p3 | self | 「适应 / 原始尺寸」切换（键 0）+ 专注模式隐藏侧栏（键 F）均真机验证 | `src/editor.ts`、`src/editor.css` | 2026-12-12 |
<!-- /tier:todos -->

## 当前状态

`0.1.0` 骨架已跑通，**已与 zeus 真机联调**（建卡 201，看板可见，截图路径随卡走）。

已验证：

- `npm run typecheck` 通过
- `npm run build` 通过，产出 `dist/`（manifest、popup、注入脚本齐全）
- `npm test` 20/20 通过（selector 锚点降级 / annotate 几何 / capture 正文与文件名三组）
- 真机（example.com）：截图预览、矩形框、箭头、撤销、清空均正常落盘并持久化
- 真机（bayjf-next.pages.dev）：选取元素 → 锚点 → 画框/箭头 → 文字标注 → 填批注与验收标准 → 关掉 popup 重开，批注、标注、验收标准全部保留（ND-03 复验完成）
- 真机（next.bayjf.com）：点「创建卡片」→ 合成 PNG 落 `~/Downloads/nudge/`（2716×1752 RGBA）→ 建卡返回 `b-016`/`b-017`，看板可见，description 含 `### 截图` 与绝对路径

已实现：

- 元素点选与高亮（content.ts）
- 锚点抓取：selector 降级链、组件栈、源码位置、计算样式、视口/DPR/主题
- MAIN-world React fiber 探针（`injected-main.js`）
- 可见视口截图（`captureVisibleTab`），批注随 capture 持久化，可合成单张 PNG
- 全屏批注编辑器（`editor.html`）：popup 只负责抓取与入口，批注在独立标签页做（框 / 箭头 / 文字 / 撤销 / 清空），画布约 1090px，专注模式 1460px，原始尺寸 2718px
- 截图落盘（A 方案）：建卡前用 `chrome.downloads` 存到 `~/Downloads/nudge/<YYYYMMDD-HHmmss>-<slug>.png`，`downloads.search` 拿到绝对路径写进 description 的 `### 截图` 段；存图失败不阻塞建卡，状态栏标红「（截图未保存）」
- 建卡请求（`POST /api/v1/board/tasks`，status 固定 `backlog`）
- 连接设置（zeus 地址 / token / 默认 repo）持久化到 `chrome.storage.local`

未实现 / 待复验：

- assignee 选择（ND-02）
- 建卡成功后自动打开看板

已知限制：

- 同一张 capture 重复建卡会重复下载同名图，Chrome 自动加 ` (1)`、` (2)` 后缀；路径始终指向真实落盘文件，agent 能读到，但磁盘会累积副本
- 抓大容器（如 `#top`）时卡片标题取自元素文本，会变成整页文案的截断；应尽量点具体元素
- 截图只覆盖可见视口，`captureVisibleTab` 不支持整页长图
- 生产构建下组件栈/源码位置被 minify 退化（`z ← p ← ae ← d`），对 agent 无实用价值

### 为什么不用 artifact 上传

zeus 只有两个 **GET** artifacts 路由（`server.ts:3588`/`3590`，数据源 `gateReportsForCard`），没有上传端点；建卡路由只挑白名单字段，`repo`、`screenshot` 等多余字段被静默忽略（实测不会 400）。因此合成图无法随请求进 board，A 方案（本地落盘 + description 带路径）是改动面最小的通路：agent 在同一台机器上可直接读该路径。若将来要图卡绑定，需在 zeus 侧新增上传端点，属跨仓改动。

### 联调前置（2026-12-12 逐条核实）

ND-01 已于 2026-12-12 联调完成；以下为当时的前置核实结论，保留备查：

| 事实 | 核实结果 | 对 ND-01 的影响 |
|---|---|---|
| hub service credential TTL | **900 秒**（`model-hub/apps/hub/src/routes/pub.ts` 的 `SERVICE_CREDENTIAL_TTL_SECONDS`） | 「手工粘 JWT、不做自动刷新」不成立——15 分钟即过期 |
| JWT 签发入口 | `GET /pub/v1/service-credentials`，用 hub **project token** 认证（`projectRepo.authenticateToken`），按需 mint、不落库 | 要走 service credential，扩展得持有 hub project token，且每次建卡前现取 |
| hub 签名密钥 | 运行中的 hub 容器**未配** `SERVICE_IDENTITY_SIGNING_KEY` | 该端点现在返回 503 `service identity signing is not configured` |
| hub 授权记录 | `service_credentials` 表 **0 行** | 还没有任何 `zeus:board:write` 授权，要先在 hub 管理台建 |
| zeus 验签开关 | `SERVICE_IDENTITY_VERIFY_KEY` **未配**（`serve.ts` 只在该 env 存在时注入 `serviceIdentityVerifyKey`） | 即使 hub 侧齐了，zeus 侧现在也只认 operator token |
| 建卡目标 | 默认 `http://127.0.0.1:8787` **无监听**；Tier0 真身是 launchd `8790`（持久 SQLite）；compose 实例在 `8783`，其库里没有 `board_tasks` 表 | 扩展设置里地址须填 `http://127.0.0.1:8790` |
| 现成可用凭证 | zeus 的 operator bearer（`ZEUS_INTERNAL_TOKEN`），无过期 | 能立刻联调；代价是扩展里存的是 zeus 全量高权限长期凭证 |
| CORS | manifest `host_permissions` 已含 `http://127.0.0.1/*` | 预期不是阻塞项，以真机联调实测为准 |

## 文档地图

见 [`docs/README.md`](./docs/README.md)。工程约束见 [`AGENTS.md`](./AGENTS.md)。

## 最近变更

| 日期 | 变更 | 提交 |
|---|---|---|
| 2026-12-12 | 修批注被 storage round-trip 清空；补 `acceptance` 字段与输入防抖持久化；旧数据空值兜底 | `de5054c` |
| 2026-12-12 | 批注从 popup 搬到独立 editor 标签页（popup 340px 下截图仅 ~11% 缩放，框选精度不可用） | `5fae217` |
| 2026-12-12 | 编辑器加原始尺寸缩放（键 0）与专注模式（键 F） | `a93f456` |
| 2026-12-12 | 修正 ND-01 的截图核对项（伪问题 → 真缺口），登记 service credential TTL 900s、hub/zeus 验签前置与建卡目标端口 | `1064cc8` |
| 2026-12-12 | 截图落盘并在卡片正文写入本地路径（A 方案）；删除 background 里重复的 `repo:` 追加 | `e46083c` |

## 归档惯例

- 本文件最多保留 5 条「最近变更」，更早的移入 `docs/archive/handoff-<yyyy-mm>.md`。
- 归档只读，不再回填；当前状态以本文件为准。
