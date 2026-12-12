# nudge handoff 归档 — 2026-12

> 归档只读，不再回填。当前状态以 [`../handoff.md`](../handoff.md) 为准。

## 移出「最近变更」的条目

| 日期 | 变更 | 提交 |
|---|---|---|
| 2026-12-11 | 初始骨架：MV3 + 点选 + 锚点 + 建卡链路 | `9889330` |
| 2026-12-11 | 默认 zeus 端口校正为 8787（与 `DEFAULT_HTTP_PORT` 一致） | `b57e545` |
| 2026-12-11 | 可见视口截图 + 画布批注（框/箭头/文字/撤销/清空）与持久化 | `b94782a` |
| 2026-12-12 | 修批注被 storage round-trip 清空；补 `acceptance` 字段与输入防抖持久化 | `de5054c` |
| 2026-12-12 | 批注从 popup 搬到独立 editor 标签页（popup 340px 下截图仅 ~11% 缩放） | `5fae217` |
| 2026-12-12 | 编辑器加原始尺寸缩放（键 0）与专注模式（键 F） | `a93f456` |
| 2026-12-12 | 修正 ND-01 的截图核对项（伪问题 → 真缺口），登记 service credential TTL 900s、hub/zeus 验签前置与建卡目标端口 | `1064cc8` |
| 2026-12-12 | 截图落盘并在卡片正文写入本地路径（A 方案）；删除 background 里重复的 `repo:` 追加 | `e46083c` |
| 2026-12-12 | 建卡 body 抽成 `buildCreateCardBody` 进 `capture.ts`；worker 复用 capture 的设置读取，新增 `nudge.list-participants` | `da66c56` |
| 2026-12-12 | editor 侧栏加「指派」下拉，默认不分配，失败标红不阻塞建卡（ND-02） | `2010081` |
| 2026-12-12 | 建卡请求契约测试：字段白名单、backlog/assignee 形状、与 zeus 契约的漂移比对（ND-04） | `416305b` |
| 2026-12-12 | 建卡成功后自动打开看板（ND-06）：`boardUrl()` + `autoOpenBoard` 设置，popup 加开关 | `c8e95ae` |
| 2026-12-12 | 卡片正文只保留 repo 展示名并强制隔离 worktree，修复绝对路径诱导绕过 worktree（ND-07） | `6637dd0` |
| 2026-12-12 | 文档同步：README 更新入口与页面内批注主线，AGENTS 改写硬约束 7（批注分层），handoff 登记 ND-08 | `28a3bbd` |
| 2026-12-12 | 选取器提示边缘化：2px 顶部状态线 + DevTools 式元素标签 + 右下角退出圆点 + 一次性快捷键 toast + crosshair 光标；同时修复子元素 `all:initial` 让父级 `visibility:hidden` 失效、提示条被截进 capture 的问题（改为 `display:none`） | `119f371` |
| 2026-12-12 | 交互重构（ND-08）：图标 / Alt+Shift+N / 右键菜单直达选取，popup 改 `options_ui` 设置页，页面内 shadow DOM 批注卡直接建卡并支持连续标注，「编辑器微调」保留画布入口；截图落 `Downloads/nudge` 且 `captureVisibleTab` 失败不再丢 capture | `56ce6fe` |
| 2026-12-12 | 修选取器退出圆点被当成选取目标：capture 阶段点击监听吞掉 overlay 内部点击，给 `#__nudge_root > button` 建卡；改为跳过 overlay 内目标，退出按钮正常生效 | `ecb2b63` |
| 2026-12-12 | 批注可选中拖动：新增「选择」工具（默认，V），命中测试支持矩形内部 / 箭头线段 / 文字包围盒，选中显示蓝虚线框+四角把手，拖动整块平移，Delete 删除、Esc 取消选中；Playwright 实测 rect +40/+30、text +60/+40、arrow −50/+45 全部逐像素准确 | `2cf64ba` |
| 2026-12-12 | 修文字工具输入框不跟点击点：`#textInput` 绝对定位在 `.board-wrap` 上，却只按 canvas 自身矩形算偏移，画布居中留白（示例 44×88px）没算进去；改为叠加 stage 偏移，Playwright 探针实测 delta 1px | `fa33210` |
| 2026-12-13 | 页面内批注卡操作区重排：头部只留品牌与右上关闭 ✕，「编辑」入口并入底栏，与建卡 / 继续选取并排 | `56f7c2d` |
| 2026-12-13 | 修 Esc 穿透：选取态与批注卡的 Esc 只 `preventDefault` 没停传播，页面自己的 Esc（关详情面板等）照常触发；改挂 `window` capture 并 `stopPropagation` + `stopImmediatePropagation`。Playwright 对照：旧版页面收到 1 次，新版 0 次 | `94a6a7f` |
| 2026-12-13 | 批注卡底栏定为三键等宽居中：`建卡` / `标注` / `继续选取`（`flex: 1 1 0`），「编辑」改名「标注」 | `4f690ba` |
| 2026-12-13 | 批注卡移到浏览器右上（`right:24px;top:24px`），高度上限 `calc(100vh - 48px)` 并内置细滚动条，出现动效改为自上向下 | `79e31a5` |
| 2026-12-13 | 任意工具下鼠标悬停即可拖动已有批注（矩形/箭头/文字），选中矩形四角可拖拽改尺寸（对角锚定）；文字输入框按 padding/边框与绘制字号校正，光标落在点击像素、回车不跳位 | `2270684` |
| 2026-12-13 | 批注卡「指派」改为可搜索下拉：原生 `select` 换成 combobox（浮层搜索框 + 列表 + ↑↓/Enter/Esc），浮层 `position:fixed` 定位避开卡片滚动裁切；真机验证 3 个可选、搜「文档」过滤到 1 条、回车回填 | `6c9b6a6` |
| 2026-12-13 | 批注卡底栏二字标签改为严格等宽：`建卡` `标注` 换成 `.spread`（`inline-flex` + `justify-content:space-between` + `width:4em`），两字占满四字宽；Playwright 实测三键按钮 103.09/103.10/103.09、标签墨宽 47.28/47.28/47.28，视觉与真机截图一致 | `0a1d0d8` |
