# 锚点设计

> 状态：active ｜ 最后更新：2026-12-11

## 要解决的问题

一张卡片如果只有截图和一句「这个按钮太挤」，接手的人（或 agent）得先猜是哪个按钮。锚点的作用是**让卡在几天后仍然可定位**，而不是让截图更好看。

## 抓什么

| 字段 | 来源 | 为什么 |
|---|---|---|
| `selector` | 降级链 | 让 agent 能 `document.querySelector` 到同一个元素 |
| `tag` | `tagName` | 便宜的确认信息 |
| `text` | `textContent` 截断 160 字 | 人肉确认「是不是这个」 |
| `attrs` | 白名单（id / name / role / aria-label / placeholder / href / data-testid） | 语义锚点 |
| `rect` | `getBoundingClientRect` | 截图裁剪与视觉确认 |
| `styles` | 14 个计算属性 | 间距、字号、颜色这类抱怨的可核对值 |
| `component.stack` | React fiber 上溯 | 告诉 agent 改哪个组件，而不是改哪个 div |
| `component.source` | fiber `_debugSource` | 文件 + 行号，**仅开发构建** |

## selector 降级链

1. `data-testid` / `data-test-id` / `data-test` / `data-qa` / `data-cy` / `data-e2e`
2. 稳定的 `id`
3. 最近的有锚点祖先 + 子路径（最多上溯 6 层）
4. 从 `body` 起的有限深度位置路径（最多 12 层）

### 「稳定 id」的判定

以下视为不稳定：

- React 的 `:r1a:` 形式
- UUID 形状
- 含 4 位以上连续数字（`card-1234567`）
- 组件库生成：库前缀 + 实例数字（`react-select-3-input`、`mui-42`）

判定逻辑在 `src/content.ts` 的 `isStableId()`，用例在 `tests/selector.test.js`。

## 为什么组件信息要 MAIN world

content script 运行在 isolated world，和页面共享 DOM 但**不共享 JS 堆**。React 18 把 fiber 挂在 DOM 节点的 expando 属性（`__reactFiber$…`）上，那个属性在 isolated world 里读不到。

所以：

- `injected-main.js` 以 `world: 'MAIN'` 注入，负责读 fiber
- 两边通过 `window.postMessage` 通信，超时 250ms 后返回 `null`
- 找不到 fiber（不是 React 页面）时，锚点降级为 selector + 样式

## `_debugSource` 的边界

`_debugSource` 由 Babel 的 dev 插件写入，**生产构建会剥离**。所以：

- 本地开发页面 → 有文件名和行号
- 线上生产页面 → 只有组件名，且名字可能被 minify

这不是 bug，是构建方式的客观限制。卡片里不要假装有源码位置。

## 为什么截图不塞进 description

zeus 的 board card `description` 是字符串，没有二进制附件字段。base64 塞进去会让列表接口一起变胖，看板上也渲染不出来。

当前策略：`description` 只放文本锚点，截图走 ND-03 单独解决（本地路径或未来的上传端点）。
