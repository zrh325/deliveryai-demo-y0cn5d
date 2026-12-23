import i18next from 'i18next'
import { initReactI18next } from 'react-i18next'

const resources = {
  zh: {
    translation: {
      game: {
        title: '能量迷宫',
        meta: '单人低多边形 3D 迷宫探索游戏',
        kicker: 'LOW-POLY EXPEDITION · 01',
        objective: '收集 3 枚能量核心，在 8 分钟内抵达出口。',
        briefing: '沿着遗迹通道寻找三色核心。核心集齐后，出口才会开启。',
        single: '单人探索',
        fixed: '固定关卡',
        visual: '纯视觉反馈',
        controls: {
          title: 'WASD 移动 · 鼠标环视 · Shift 加速 · Esc 暂停',
          move: 'WASD 移动',
          look: '鼠标环视',
          sprint: 'Shift 加速',
          pause: 'Esc 暂停',
        },
        hud: {
          cores: '能量核心 {{count}}/3',
          time: '剩余时间',
          exitLocked: '出口未解锁',
          exitUnlocked: '出口已解锁',
        },
        feedback: {
          core: '获得能量核心，当前 {{count}}/3',
          unlocked: '能量核心已集齐，出口已解锁',
          lockedExit: '出口未解锁，还需收集 {{count}} 枚能量核心',
        },
        pause: {
          title: '游戏已暂停',
          description: '当前进度与剩余时间已保留。',
          pointerHint: '点击继续以启用鼠标视角',
        },
        result: {
          success: '探索成功',
          successDescription: '你已完成本次迷宫探索。',
          timeout: '时间耗尽',
          timeoutDescription: '遗迹入口已关闭，再试一次吧。',
          collected: '本次收集：{{count}}/3',
        },
        loading: '正在加载 3D 场景…',
        errors: {
          resource: '游戏资源加载失败，请重试。',
          graphics: '当前浏览器无法启动 3D 场景，请使用最新版 Chrome 或 Edge，并启用硬件加速。',
        },
        buttons: {
          start: '开始游戏',
          resume: '继续游戏',
          restart: '重新开始',
          reload: '重新加载',
        },
      },
    },
  },
  en: {
    translation: {
      game: {
        title: 'Core Maze',
        meta: 'A single-player low-poly 3D maze expedition',
        kicker: 'LOW-POLY EXPEDITION · 01',
        objective: 'Collect 3 energy cores and reach the exit within 8 minutes.',
        briefing: 'Follow the ruin passages to find three colored cores. The exit opens only after all are collected.',
        single: 'Solo expedition',
        fixed: 'Fixed maze',
        visual: 'Visual feedback',
        controls: {
          title: 'WASD Move · Mouse Look · Shift Sprint · Esc Pause',
          move: 'WASD Move',
          look: 'Mouse Look',
          sprint: 'Shift Sprint',
          pause: 'Esc Pause',
        },
        hud: {
          cores: 'Energy cores {{count}}/3',
          time: 'Time remaining',
          exitLocked: 'Exit locked',
          exitUnlocked: 'Exit unlocked',
        },
        feedback: {
          core: 'Energy core collected: {{count}}/3',
          unlocked: 'All cores collected. The exit is unlocked',
          lockedExit: 'Exit locked. Collect {{count}} more energy core(s)',
        },
        pause: {
          title: 'Game paused',
          description: 'Your progress and remaining time are preserved.',
          pointerHint: 'Click continue to enable mouse look',
        },
        result: {
          success: 'Expedition complete',
          successDescription: 'You have completed this maze expedition.',
          timeout: 'Time is up',
          timeoutDescription: 'The ruin entrance has closed. Try again.',
          collected: 'Cores collected: {{count}}/3',
        },
        loading: 'Loading 3D scene…',
        errors: {
          resource: 'Game resources failed to load. Please try again.',
          graphics: 'This browser cannot start the 3D scene. Use the latest Chrome or Edge and enable hardware acceleration.',
        },
        buttons: {
          start: 'Start game',
          resume: 'Continue',
          restart: 'Restart',
          reload: 'Reload',
        },
      },
    },
  },
} as const

const STORAGE_KEY = 'i18nextLng'

function getInitialLanguage(): string {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored === 'zh' || stored === 'en') return stored
  } catch {
    // Fall back to Chinese when storage is unavailable.
  }
  return 'zh'
}

void i18next.use(initReactI18next).init({
  resources,
  lng: getInitialLanguage(),
  fallbackLng: 'zh',
  interpolation: { escapeValue: false },
})

export default i18next
