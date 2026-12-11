# nudge

在任意页面上点一个元素，把它变成 zeus board 上的一张卡。

nudge 是一个 Chrome / Edge Manifest V3 扩展。它只做一件事：**把「我看到这里不对」变成一个带代码级锚点的 issue**。截图、批注、挑一个指派对象在 nudge 里完成；看板流转、执行、验收发生在 [zeus](https://github.com/bayernjf/zeus) 的 board 里。nudge 只读取 zeus 的参与者名册，不维护自己的名册。

## 它是什么

- 点选元素，抓 `selector`、组件栈、源码位置、计算样式 + 可见视口截图
- 在**独立标签页的大图**上画框 / 箭头 / 文字（popup 只有 340px，放不下 2716px 宽的截图）
- 写一句批注，可选填验收标准
- 可选指派：下拉从 `GET /api/v1/board/participants` 拉 zeus 的 agent / 岗位，留空即不分配
- 点「创建卡片」→ `POST /api/v1/board/tasks` → 卡片出现在 zeus 看板上

## 它不是什么

- 不是看板。没有状态机、没有自己的 assignee 名册（只读取 zeus 的）、没有执行。
- 不是客户反馈系统。没有多人协作、没有账号体系。
- 不是推理网关。不碰模型、不碰用量。

## 快速开始

```bash
npm install
npm run build        # 产出 dist/
```

然后在 Chrome 打开 `chrome://extensions` → 开启「开发者模式」→「加载已解压的扩展程序」→ 选 `dist/`。

使用：点扩展图标 → 「开始选取」→ 在页面上点一个元素 → 「打开批注编辑器」→ 在大图上批注、填批注与验收标准 → 「创建卡片」。
也可以直接用快捷键 `Alt+Shift+N` 进入选取模式。

## 连接 zeus

在 popup 的「连接设置」里填：

| 字段 | 说明 |
|---|---|
| zeus 地址 | 默认 `http://127.0.0.1:8787`（zeus 的 `DEFAULT_HTTP_PORT`），按实际端口改 |
| zeus token | 需要 `zeus:board:write` scope |
| 默认 repo | 卡片上标记的目标仓，可留空 |

没配置 token 时「创建卡片」会明确报错，不会静默失败。

## 锚点是怎么来的

降级链，取第一个可用的：

1. `data-testid` / `data-test-id` / `data-test` / `data-qa` / `data-cy` / `data-e2e`
2. 看起来稳定的 `id`（排除 React 的 `:r1a:`、UUID、长数字串、组件库生成的 id）
3. 最近的有锚点祖先 + 子路径
4. 从 `body` 起的有限深度位置路径

组件栈和源码位置由 MAIN-world 探针读取 React fiber 得到。`_debugSource`（文件名 + 行号）**只在开发构建里存在**，生产构建会降级到只有组件名。

## 文档

- [`AGENTS.md`](./AGENTS.md) — 工程硬约束、验证命令
- [`handoff.md`](./handoff.md) — 当前状态与活跃待办
- [`docs/README.md`](./docs/README.md) — 文档地图

## 状态

`0.1.0`：点选 + 锚点抓取 + 可见视口截图 + 全屏批注编辑器已通；建卡链路已与 zeus 真机联调（201、看板可见、截图路径随卡走），指派下拉接 `GET /api/v1/board/participants`，请求体有契约测试守护（见 handoff 的 ND-01/02/04）。
