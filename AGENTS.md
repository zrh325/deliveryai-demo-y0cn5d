# AGENTS.md

> 供 AI 编码 Agent 阅读的仓库事实与约定。通用测试规范见 [docs/agent-testing.md](docs/agent-testing.md)，GitHub Pages 发布核验见 [docs/agent-release.md](docs/agent-release.md)。

## 项目概述

能量迷宫（`core-maze-demo`）是单人低多边形 3D 迷宫探索 Demo。React SPA 与游戏规则均在浏览器内存中运行，不依赖后端 API；`server/` 仅为可选健康检查 Express 应用，不参与游戏链路。

唯一产品体验为固定关卡：收集 3 枚能量核心，在 8 分钟内抵达已解锁出口。包含 Loading、Ready、Playing、Paused、Victory、Timeout、Error 状态，不保留旧点单流程，也不提供账号、存档、音频、多人、移动触控或后端排行。

## 技术栈

React 18 · TypeScript ~5.6 · Vite 6 · Three.js · Tailwind CSS 3.4 · lucide-react · i18next（中/英）· Playwright。React `useReducer` 管理单局状态；Three.js 直接管理 WebGL 场景、第一人称输入与碰撞；资产均为程序化几何体；ESM；路径别名 `@` → `src/`。

## 目录结构

```text
src/
├── main.tsx                    # React 入口
├── App.tsx                     # React 状态机与 Three.js 生命周期桥接
├── i18n.ts                     # 中英文游戏文案
├── index.css                   # 全局布局与基础样式
├── components/
│   ├── GameOverlay.tsx         # Ready/HUD/暂停/胜负/错误界面
│   └── ui/button.tsx           # CVA Button
├── game/
│   ├── maze.ts                 # 固定地图、核心坐标、网格转换与碰撞
│   ├── gameReducer.ts          # 倒计时、收集、胜负、暂停与重置规则
│   └── MazeEngine.ts           # Three.js 场景、渲染循环、键鼠和 Pointer Lock
└── lib/utils.ts                # cn 类名工具
e2e/maze-logic.spec.ts          # 地图可达、碰撞与单局状态机测试
e2e/maze-game.spec.ts           # Chromium 主流程、异常与桌面视口测试
```

## 编码约定

- 游戏规则优先放在可独立测试的 `gameReducer.ts` / `maze.ts`，渲染对象放在 `MazeEngine.ts`，不要在 UI 组件复制规则。
- 新单局必须完整重置角色、视角、核心、出口、输入、提示和倒计时；只有 Playing 且 Pointer Lock 有效时推进游戏。
- 同一更新周期内已解锁出口与倒计时归零同时发生时，Victory 优先。
- 组件样式使用 Tailwind 类名，不使用 CSS Modules / styled-components；按钮复用 CVA `Button`，图标使用 lucide-react。
- 新增 UI 文案在 `src/i18n.ts` 的 zh/en 两处同步添加，按 `game.` 功能分组；不新增生产埋点事件。
- 游戏资产默认使用基本几何体或程序化材质。引入外部资产前必须记录可核验许可，不引入音频。
- `localStorage` 访问必须 `try/catch`，不可用时降级内存态；不保存单局进度或最佳纪录。
- 保持 Vite `base: './'`，游戏不得依赖后端 API 或绝对资源路径。

## 验证命令

| 命令 | 作用 |
| --- | --- |
| `npm ci` / `npm install` | 安装依赖（缺 `node_modules` 时先装） |
| `npm run build` | `tsc -b && vite build`，产物到 `dist/` |
| `npm run lint` | ESLint，零警告通过 |
| `npx tsc -b --noEmit` | 仅类型检查 |
| `npx playwright test` | 状态机、碰撞及 Chromium E2E，webServer 自动拉起 `npm run dev` |

E2E 浏览器路径、报告与执行规范见 [docs/agent-testing.md](docs/agent-testing.md)。NFR-003 的 1080p / 60 秒 / 平均 30 FPS 验收必须记录实际桌面 CPU、GPU、内存、OS 和浏览器版本；无环境记录的 headless 结果不能替代该项量化验收。

## 不要做

- 不恢复点单、购物车、订单、结算或旧 hash 视图。
- 不引入额外 UI 库、设计系统、音频系统或另一套 3D 框架。
- 不新增账号、后端 API、排行榜、云存档、多关卡或随机地图。
- 不修改 `server/`（仅健康检查，无业务逻辑）。
- 不用无上下文的 whole-file 样式重写、依赖升级或全局状态迁移扩大变更范围。
