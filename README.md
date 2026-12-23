# 能量迷宫

单人低多边形 3D 迷宫探索 Demo。沿固定遗迹通道收集 3 枚能量核心，在 8 分钟内抵达解锁后的出口。所有场景资产均由程序化几何体生成，无需账号、后端服务或音频。

## 操作

- `WASD`：相对当前视角移动
- 鼠标：第一人称环视
- `Shift`：加速
- `Esc`：暂停

点击“开始游戏”后授权鼠标控制。页面失焦或鼠标锁定释放会自动暂停；点击“继续游戏”恢复。暂停、胜利和超时界面均可重新开始，刷新页面会放弃当前单局。

## 技术栈

React 18 · TypeScript · Vite · Three.js · Tailwind CSS · i18next · Playwright

## 本地开发

环境要求：Node.js 18+、npm 9+，以及启用硬件加速的最新版桌面 Chrome 或 Edge。

```bash
npm install
npm run dev
```

默认访问 `http://localhost:5173`。首发面向桌面键鼠，不包含移动触控。

## 验证

```bash
npm run lint
npm run build
npx playwright test
```

Playwright 使用仓库 `playwright.config.ts` 中配置的系统 Chromium，不需要下载浏览器。生产文件输出到 `dist/`，Vite `base: './'` 支持 GitHub Pages 项目子路径部署。

## 项目结构

```text
src/
├── components/GameOverlay.tsx  # HUD、开始、暂停、结算与错误界面
├── game/maze.ts                # 固定迷宫与碰撞
├── game/gameReducer.ts         # 单局规则与状态
├── game/MazeEngine.ts          # Three.js 场景与输入
├── App.tsx                     # 生命周期与状态桥接
└── i18n.ts                     # 中英文文案
e2e/                            # 游戏规则与 Chromium 测试
```
