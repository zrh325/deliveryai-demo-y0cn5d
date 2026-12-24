import { test, expect, type Page } from '@playwright/test'

// 使用实际引擎与 Canvas 渲染器构造 40 个普通敌人的固定压力场景。
// 伤害设为 0、玩家保持无敌仅为维持 60 秒实体规模，不参与功能规则断言。
async function measureStress(page: Page, durationMs = 60000) {
  return page.evaluate(async (duration) => {
    const enginePath = '/src/game/engine.ts'
    const rendererPath = '/src/game/renderer.ts'
    const engine = await import(/* @vite-ignore */ enginePath)
    const renderer = await import(/* @vite-ignore */ rendererPath)
    const game = engine.createGame()
    game.player.damage = 0
    game.player.invulnerableFor = Number.POSITIVE_INFINITY
    game.spawnCooldown = Number.POSITIVE_INFINITY
    const stats = {
      ice: { radius: 18, hp: 24, speed: 42, damage: 8, xp: 1, score: 10 },
      wind: { radius: 14, hp: 12, speed: 78, damage: 6, xp: 1, score: 15 },
      rock: { radius: 23, hp: 72, speed: 26, damage: 14, xp: 3, score: 30 },
    }
    const kinds = ['ice', 'wind', 'rock'] as const
    game.enemies = Array.from({ length: engine.MAX_ENEMIES }, (_, index) => {
      const angle = index / engine.MAX_ENEMIES * Math.PI * 2
      const kind = kinds[index % kinds.length]
      return {
        id: game.nextEntityId++, kind,
        x: engine.WORLD_SIZE / 2 + Math.cos(angle) * 300,
        y: engine.WORLD_SIZE / 2 + Math.sin(angle) * 300,
        ...stats[kind], maxHp: stats[kind].hp,
        hitFlashFor: 0, enraged: false, attackCooldown: 0,
      }
    })

    const size = Math.max(1, Math.min(720, window.innerWidth - 16, window.innerHeight - 16))
    const ratio = Math.min(window.devicePixelRatio || 1, 2)
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(size * ratio)
    canvas.height = Math.round(size * ratio)
    canvas.style.cssText = `position:fixed;inset:0;width:${size}px;height:${size}px;z-index:9999`
    document.body.appendChild(canvas)
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas 2D context unavailable')

    let frames = 0
    let distanceTravelled = 0
    let accumulator = 0
    const started = performance.now()
    let previous = started
    await new Promise<void>((resolve) => {
      const frame = (now: number) => {
        accumulator += Math.max(0, (now - previous) / 1000)
        previous = now
        while (accumulator >= engine.FIXED_STEP && game.phase === 'running') {
          const beforeX = game.player.x
          const beforeY = game.player.y
          const direction = Math.floor(game.elapsed / 2) % 4
          const inputs = [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }]
          engine.stepGame(game, inputs[direction], engine.FIXED_STEP)
          distanceTravelled += Math.hypot(game.player.x - beforeX, game.player.y - beforeY)
          accumulator -= engine.FIXED_STEP
        }
        renderer.drawGame(context, game)
        frames += 1
        if (now - started >= duration) resolve()
        else requestAnimationFrame(frame)
      }
      requestAnimationFrame(frame)
    })
    const ended = performance.now()
    canvas.remove()
    return {
      frames,
      durationMs: ended - started,
      averageFps: frames * 1000 / (ended - started),
      enemyCount: game.enemies.length,
      phase: game.phase,
      distanceTravelled,
      userAgent: navigator.userAgent,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      devicePixelRatio: window.devicePixelRatio,
    }
  }, durationMs)
}

test.beforeEach(async ({ page }) => {
  await page.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }))
})

test.describe('沸点守卫战 - NFR 性能预算', () => {
  test('NFR-001: 1280×720 桌面 Chromium 40 敌人 60 秒平均帧率不低于 50 FPS', async ({ page, browser }) => {
    test.setTimeout(90000)
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.goto('/#/game')
    const metrics = await measureStress(page)
    await test.info().attach('desktop-performance.json', { body: JSON.stringify({ ...metrics, browserVersion: browser.version() }, null, 2), contentType: 'application/json' })
    console.log(`NFR-001 desktop: ${metrics.averageFps.toFixed(2)} FPS, ${metrics.durationMs.toFixed(0)} ms, Chromium ${browser.version()}`)
    expect(metrics.durationMs).toBeGreaterThanOrEqual(60000)
    expect(metrics.enemyCount).toBe(40)
    expect(metrics.phase).toBe('running')
    expect(metrics.distanceTravelled).toBeGreaterThan(0)
    expect(metrics.averageFps).toBeGreaterThanOrEqual(50)
  })

  test('NFR-002: 390×844 移动模拟 Chromium 40 敌人 60 秒平均帧率不低于 30 FPS', async ({ page, browser }) => {
    test.setTimeout(90000)
    test.info().annotations.push({ type: 'environment', description: 'Chromium mobile viewport emulation; not a physical Android or iOS device' })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/#/game')
    const metrics = await measureStress(page)
    await test.info().attach('mobile-performance.json', { body: JSON.stringify({ ...metrics, browserVersion: browser.version(), environment: 'mobile viewport emulation' }, null, 2), contentType: 'application/json' })
    console.log(`NFR-002 mobile emulation: ${metrics.averageFps.toFixed(2)} FPS, ${metrics.durationMs.toFixed(0)} ms, Chromium ${browser.version()}`)
    expect(metrics.durationMs).toBeGreaterThanOrEqual(60000)
    expect(metrics.enemyCount).toBe(40)
    expect(metrics.phase).toBe('running')
    expect(metrics.distanceTravelled).toBeGreaterThan(0)
    expect(metrics.averageFps).toBeGreaterThanOrEqual(30)
  })
})
