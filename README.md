# nudge

在任意页面上点一个元素，把它变成 zeus board 上的一张卡。

nudge 是一个 Chrome / Edge Manifest V3 扩展。它只做一件事：**把「我看到这里不对」变成一个带代码级锚点的 issue**。截图、批注、挑一个指派对象在 nudge 里完成；看板流转、执行、验收发生在 [zeus](https://github.com/bayernjf/zeus) 的 board 里。nudge 只读取 zeus 的参与者名册，不维护自己的名册。

## 它是什么

- 点选元素，抓 `selector`、组件栈、源码位置、计算样式 + 可见视口截图
- 选中后直接在页面里弹出批注卡：写备注、验收、挑指派，点「建卡」就落卡，不换标签页
- 需要画框 / 箭头 / 文字时，从批注卡进**独立标签页的大图编辑器**
- 支持连续标注：建完一张卡点「再标一个」，接着选下一个元素
- 可选指派：下拉从 `GET /api/v1/board/participants` 拉 zeus 的 agent / 岗位，留空即不分配
- 点「建卡」→ `POST /api/v1/board/tasks` → 卡片出现在 zeus 看板上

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

使用：点扩展图标（或按 `Alt+Shift+N`，或在页面右键选「用 nudge 批注此元素」）→ 在页面上点一个元素 → 页面内批注卡填备注/验收/指派 → 「建卡」。
需要画框、箭头、长截图标注时，点批注卡上的「编辑器微调」进入大图编辑器。

## 连接 zeus

在扩展设置页里填（工具栏图标右键 →「nudge 设置…」，或 `chrome://extensions` 的扩展详情 →「扩展程序选项」）：

| 字段 | 说明 |
|---|---|
| zeus 地址 | 留空即可，扩展默认就是 `http://127.0.0.1:8787`。本机 zeus 走 launchd `com.bayjf.zeus.tier0.serve`，`data/tier0-serve.sh` 里 `ZEUS_PORT=8787`，与 zeus 的 `DEFAULT_HTTP_PORT` 一致。2026-12-15 端口整改前它在 8790，那时才必须手填 |
| zeus token | 需要 `zeus:board:write` scope |
| 默认 repo | 卡片上标记的目标仓，可留空 |

没配置 token 时「创建卡片」会明确报错，不会静默失败。

## 分发（Tier 0：只给本机）

nudge 当前**没有上架 Chrome 商店，也不做 `.crx` 内部分发**，只以「加载未打包扩展」的方式在本机使用。原因：Tier 0 阶段只有一台机器、一个使用者；上架要开发者账号和审核，`.crx` 还被 Chrome 限制成只能企业策略安装，绕一圈不解决任何真实问题。

装法就是上面「快速开始」里的三步：`npm run build` → `chrome://extensions` 开发者模式 → 加载 `dist/`。

升级：改完代码重新 `npm run build`，回 `chrome://extensions` 点该扩展的「重新加载」。换机器时把仓库拷过去重做这三步即可；`dist/` 里没有需要迁移的状态，token 与新机器无关地重填一次就行。

什么时候再谈分发：出现第二个使用者，或需要在不带终端的机器上用。那时优先 Chrome 商店（自动更新 + 正常权限模型），`.crx` 仍是最后选项。

## 锚点是怎么来的

降级链，取第一个可用的：

1. `data-testid` / `data-test-id` / `data-test` / `data-qa` / `data-cy` / `data-e2e`
2. 看起来稳定的 `id`（排除 React 的 `:r1a:`、UUID、长数字串、组件库生成的 id）
3. 最近的有锚点祖先 + 子路径
4. 从 `body` 起的有限深度位置路径

组件栈和源码位置由 MAIN-world 探针读取 React fiber 得到。`_debugSource`（文件名 + 行号）**只在开发构建里存在**，生产构建会降级到只有组件名。

## 已知限制：截图需要一次用户手势

`chrome.tabs.captureVisibleTab` 只认**用户刚调用过扩展**（点工具栏图标或按快捷键）授予的 `activeTab`，这是 Chrome 的硬规则。后果分两种：

- **真机**：你点图标进来点选，授权成立，图正常落 `~/Downloads/nudge`。
- **自动化**（Playwright 用 `--load-extension` 加载本扩展）：没有任何用户手势，截图 API 一律拒绝。此时卡片照建，只是没图，状态栏会说明原因。这不是缺陷，也不打算为它加 `<all_urls>`（审核面变大只为测试方便）。自动化回归请以「无图建卡」为基线。

## 文档

- [`AGENTS.md`](./AGENTS.md) — 工程硬约束、验证命令
- [`handoff.md`](./handoff.md) — 当前状态与活跃待办
- [`docs/README.md`](./docs/README.md) — 文档地图

## 状态

`0.2.0`：点选 → 页面内批注卡 → 建卡为主线，全屏编辑器降级为「编辑器微调」；工具栏图标直接进入选取，popup 改为设置页；连续标注、右键菜单入口、截图随卡落 `~/Downloads/nudge`。建卡链路已与 zeus 真机联调（201、看板可见、截图路径随卡走），指派下拉接 `GET /api/v1/board/participants`，请求体有契约测试守护（见 handoff 的 ND-01/02/04/08）。
