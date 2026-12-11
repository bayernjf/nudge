# Handoff — nudge

> 更新时间：2026-12-11

## 待办登记（标准）

> 本段是本仓唯一活跃待办入口。最近同步：2026-12-11

<!-- tier:todos v1 -->
| id | title | status | priority | owner | next | evidence | updated |
|---|---|---|---|---|---|---|---|
| ND-01 | 与 zeus 真机联调建卡 | open | p1 | self | 配 token 后建一张真卡，确认返回 201 且看板可见 | `src/background.ts` | 2026-12-11 |
| ND-02 | assignee 下拉接 /participants | open | p2 | self | popup 拉 `GET /api/v1/board/participants`，选填 | — | 2026-12-11 |
| ND-03 | 截图与画布批注 | open | p2 | self | `captureVisibleTab` + canvas 覆盖层，图随卡上传或存本地路径 | — | 2026-12-11 |
| ND-04 | 建卡请求契约测试 | open | p3 | self | 用 zeus 的 `CreateBoardTaskInput` 校验请求体，防字段漂移 | — | 2026-12-11 |
<!-- /tier:todos -->

## 当前状态

`0.1.0` 骨架已跑通，**未与 zeus 真机联调**。

已验证：

- `npm run typecheck` 通过
- `npm run build` 通过，产出 `dist/`（manifest、popup、注入脚本齐全）
- `npm test` 7/7 通过（`isStableId` 6 例 + `cssEscapeAttr` 1 例）

已实现：

- 元素点选与高亮（content.ts）
- 锚点抓取：selector 降级链、组件栈、源码位置、计算样式、视口/DPR/主题
- MAIN-world React fiber 探针（`injected-main.js`）
- 建卡请求（`POST /api/v1/board/tasks`，status 固定 `backlog`）
- 连接设置（zeus 地址 / token / 默认 repo）持久化到 `chrome.storage.local`

未实现：

- 截图与画布批注（ND-03）
- assignee 选择（ND-02）
- 建卡成功后自动打开看板

## 文档地图

见 [`docs/README.md`](./docs/README.md)。工程约束见 [`AGENTS.md`](./AGENTS.md)。

## 最近变更

| 日期 | 变更 | 提交 |
|---|---|---|
| 2026-12-11 | 初始骨架：MV3 + 点选 + 锚点 + 建卡链路 | `9889330` |
| 2026-12-11 | 默认 zeus 端口校正为 8787（与 `DEFAULT_HTTP_PORT` 一致） | 本次 |

## 归档惯例

- 本文件最多保留 5 条「最近变更」，更早的移入 `docs/archive/handoff-<yyyy-mm>.md`。
- 归档只读，不再回填；当前状态以本文件为准。
