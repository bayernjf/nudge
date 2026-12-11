# Handoff — nudge

> 更新时间：2026-12-12

## 待办登记（标准）

> 本段是本仓唯一活跃待办入口。最近同步：2026-12-12

<!-- tier:todos v1 -->
| id | title | status | priority | owner | next | evidence | updated |
|---|---|---|---|---|---|---|---|
| ND-01 | 与 zeus 真机联调建卡 | open | p1 | self | 配 token 后建一张真卡，确认返回 201 且看板可见；同时核对合成 PNG 是否被 board 接收 | `src/background.ts` | 2026-12-12 |
| ND-02 | assignee 下拉接 /participants | open | p2 | self | popup 拉 `GET /api/v1/board/participants`，选填 | — | 2026-12-11 |
| ND-03 | 截图与画布批注 | done | p2 | self | 真机复验通过：截图/框/箭头/文字标注/撤销/清空/批注持久化；合成 PNG 随卡核对移交 ND-01 | `src/editor.ts`、`src/background.ts`、`src/annotate.ts` | 2026-12-12 |
| ND-04 | 建卡请求契约测试 | open | p3 | self | 用 zeus 的 `CreateBoardTaskInput` 校验请求体，防字段漂移 | — | 2026-12-11 |
| ND-05 | 编辑器画布缩放 | done | p3 | self | 「适应 / 原始尺寸」切换（键 0）+ 专注模式隐藏侧栏（键 F）均真机验证 | `src/editor.ts`、`src/editor.css` | 2026-12-12 |
<!-- /tier:todos -->

## 当前状态

`0.1.0` 骨架已跑通，**未与 zeus 真机联调**。

已验证：

- `npm run typecheck` 通过
- `npm run build` 通过，产出 `dist/`（manifest、popup、注入脚本齐全）
- `npm test` 11/11 通过（selector 7 例 + annotate 几何 4 例）
- 真机（example.com）：截图预览、矩形框、箭头、撤销、清空均正常落盘并持久化
- 真机（bayjf-next.pages.dev）：选取元素 → 锚点 → 画框/箭头 → 文字标注 → 填批注与验收标准 → 关掉 popup 重开，批注、标注、验收标准全部保留（ND-03 复验完成）

已实现：

- 元素点选与高亮（content.ts）
- 锚点抓取：selector 降级链、组件栈、源码位置、计算样式、视口/DPR/主题
- MAIN-world React fiber 探针（`injected-main.js`）
- 可见视口截图（`captureVisibleTab`），批注随 capture 持久化，可合成单张 PNG
- 全屏批注编辑器（`editor.html`）：popup 只负责抓取与入口，批注在独立标签页做（框 / 箭头 / 文字 / 撤销 / 清空），画布约 1090px，专注模式 1460px，原始尺寸 2718px
- 建卡请求（`POST /api/v1/board/tasks`，status 固定 `backlog`）
- 连接设置（zeus 地址 / token / 默认 repo）持久化到 `chrome.storage.local`

未实现 / 待复验：

- 合成截图随卡被 board 接收（待 ND-01 联调核对；zeus 当前无 artifact 上传端点）
- assignee 选择（ND-02）
- 建卡成功后自动打开看板

## 文档地图

见 [`docs/README.md`](./docs/README.md)。工程约束见 [`AGENTS.md`](./AGENTS.md)。

## 最近变更

| 日期 | 变更 | 提交 |
|---|---|---|
| 2026-12-11 | 初始骨架：MV3 + 点选 + 锚点 + 建卡链路 | `9889330` |
| 2026-12-11 | 默认 zeus 端口校正为 8787（与 `DEFAULT_HTTP_PORT` 一致） | `b57e545` |
| 2026-12-11 | 可见视口截图 + 画布批注（框/箭头/文字/撤销/清空）与持久化 | `b94782a` |
| 2026-12-12 | 修批注被 storage round-trip 清空；补 `acceptance` 字段与输入防抖持久化；旧数据空值兜底 | `de5054c` |
| 2026-12-12 | 批注从 popup 搬到独立 editor 标签页（popup 340px 下截图仅 ~11% 缩放，框选精度不可用） | `5fae217` |
| 2026-12-12 | 编辑器加原始尺寸缩放（键 0）与专注模式（键 F） | `a93f456` |

## 归档惯例

- 本文件最多保留 5 条「最近变更」，更早的移入 `docs/archive/handoff-<yyyy-mm>.md`。
- 归档只读，不再回填；当前状态以本文件为准。
