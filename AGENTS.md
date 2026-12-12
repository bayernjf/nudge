# AGENTS.md — nudge 项目指令

本文档供在本仓库工作的 AI coding agents 使用。修改代码前先读本文档，并保持它与实际项目同步。

## 项目概览

nudge 是一个 Chrome / Edge Manifest V3 扩展，用原生 TypeScript、HTML、CSS 开发，**不使用前端框架，不使用打包器**。

- 包管理器：npm
- 语言：TypeScript（strict，`noUncheckedIndexedAccess`、`noUnusedLocals`、`noUnusedParameters`）
- 运行环境：Chrome / Edge MV3
- 后台：ES Module service worker
- 构建：`tsc` + `cp`，产物 `dist/`，不提交到 Git
- 定位：zeus board 的建卡前端，不是看板本体

## 项目结构

```text
nudge/
├── src/
│   ├── manifest.json        # MV3 权限、后台、popup、快捷键
│   ├── background.ts        # service worker：图标/快捷键/菜单注入 picker、截图落盘、建卡
│   ├── content.ts           # 自包含的选取器 + 锚点抓取（ESM，可被测试 import）
│   ├── content-boot.js      # classic script 引导，dynamic import content.js
│   ├── injected-main.js     # MAIN world：读 React fiber（isolated world 读不到）
│   ├── popup.html/.ts/.css  # 扩展设置页（options_ui）：连接设置、最近捕获、编辑器入口
│   ├── editor.html/.ts/.css # 全屏批注编辑器：画布 + 表单（批注/验收/指派）+ 建卡
│   └── capture.ts           # Capture/Settings 模型、storage 读写、卡片正文与请求体拼装
├── tests/                   # node:test，import dist/*.js 的纯函数（含 card 契约）
├── docs/
├── .github/workflows/ci.yml
├── handoff.md
├── package.json
└── tsconfig.json
```

## 常用命令

```bash
npm install
npm run typecheck    # tsc --noEmit
npm run build        # clean + tsc + 复制静态资源到 dist/
npm test             # build + node --test
```

## 硬约束

1. **不引入打包器。** 构建只有 `tsc` + `cp`。需要新依赖时先问：能不能用平台 API 解决。
2. **`content.ts` 必须自包含。** 它被 classic script 通过 dynamic import 加载，顶层 `import` 会让注入失败。可以 `export`，但不能 `import`。
3. **React fiber 只能在 MAIN world 读。** content script 运行在 isolated world，`el.__reactFiber$…` 在那里不可见。任何 fiber 读取都必须走 `injected-main.js` + `postMessage`。
4. **`content.js` 必须在 `web_accessible_resources` 里。** 否则 dynamic import 会被拦。
5. **锚点必须走稳定性降级链。** 新增加的选择器策略要保证「不会因为一次构建就失效」，并在 `tests/` 里补纯函数用例。
6. **失败不许静默。** 建卡、注入、存储失败都要在 `#status` 里看得见。
7. **批注分两层，都不要再塞回 popup。** 页面内卡（content.ts 的 shadow DOM）只做文本字段 + 指派 + 提交；像素级画布标注只属于 editor.html。Chrome popup 上限 800×600，340px 宽度下 2716px 的截图只剩 ~11% 缩放，框选精度不可用；popup 现在仅是设置页，不参与选取与批注。
8. **建卡请求体只能出自 `buildCreateCardBody()`。** zeus 会静默丢弃 `CreateBoardTaskInput` 白名单外的字段，不要绕过它拼 body，也不要把 `repo`/`screenshot` 提为顶层字段。`capture.ts` 里的 `CARD_FIELDS`、`BOARD_STATUSES`、`PARTICIPANT_TYPES` 是 zeus 契约镜像，zeus 侧改动后要同步并跑 `tests/card.test.js`。
9. **指派是选填。** 从 `GET /api/v1/board/participants` 拉列表，默认「不分配」；拉取失败只在字段旁提示，不得阻塞建卡。不要给 assignee 加必填校验。

## Git

遵循 `bayjf/docs/GIT-CONVENTION.md`：

- `main` 纯生产，禁止直接 commit / push；只通过 `dev → main` PR 合入
- `dev` 日常开发，可直接提交推送
- 提交信息用英文 Conventional Commits，subject ≤ 50 字符，body 写 Why / What / Impact
- push 前 `git pull --rebase origin dev`

## 验证门禁

push 前至少：

```bash
npm run typecheck && npm run build && npm test
```

CI 跑同样三条。
