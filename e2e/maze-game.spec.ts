import { expect, test } from '@playwright/test'

async function startGame(page: import('@playwright/test').Page) {
  await page.goto('/')
  await page.getByTestId('start-game').click()
  await expect.poll(() => page.evaluate(() => !!document.pointerLockElement)).toBe(true)
  await expect(page.getByText('能量核心 0/3')).toBeVisible()
}

test.describe('REQ-001 游戏入口与鼠标控制', () => {
  test('REQ-001.1/1.3/1.4: 旧 hash 仅显示游戏，开始后进入第一人称单局', async ({ page }) => {
    await page.goto('/#/menu')
    await expect(page.getByRole('heading', { name: '能量迷宫' })).toBeVisible()
    await expect(page.getByText('收集 3 枚能量核心，在 8 分钟内抵达出口。')).toBeVisible()
    await expect(page.getByText('WASD 移动', { exact: true })).toBeVisible()
    await expect(page.getByText('火锅点单')).toHaveCount(0)
    await page.getByTestId('start-game').click()
    await expect.poll(() => page.evaluate(() => !!document.pointerLockElement)).toBe(true)
    await expect(page.getByText('能量核心 0/3')).toBeVisible()
    await expect(page.getByText('出口未解锁', { exact: true })).toBeVisible()
    await expect(page.getByTestId('game-canvas')).toBeVisible()
    await expect(page.getByTestId('game-timer')).toHaveText(/0[78]:\d{2}/)
  })

  test('REQ-007.1/7.3/7.5: Esc 与鼠标释放暂停，点击继续恢复', async ({ page }) => {
    await startGame(page)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('heading', { name: '游戏已暂停' })).toBeVisible()
    await expect(page.getByTestId('game-timer')).toBeVisible()
    await page.getByTestId('resume-game').click()
    await expect.poll(() => page.evaluate(() => !!document.pointerLockElement)).toBe(true)
    await expect(page.getByRole('heading', { name: '游戏已暂停' })).toHaveCount(0)
    await page.evaluate(() => document.exitPointerLock())
    await expect(page.getByRole('heading', { name: '游戏已暂停' })).toBeVisible()
    await expect(page.getByText('点击继续以启用鼠标视角')).toBeVisible()
  })

  test('REQ-007.2/8.2: 失焦自动暂停，重新开始恢复 0/3 与新倒计时', async ({ page }) => {
    await startGame(page)
    await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    await expect(page.getByRole('heading', { name: '游戏已暂停' })).toBeVisible()
    await page.getByTestId('restart-game').click()
    await expect.poll(() => page.evaluate(() => !!document.pointerLockElement)).toBe(true)
    await expect(page.getByText('能量核心 0/3')).toBeVisible()
    await expect(page.getByRole('heading', { name: '游戏已暂停' })).toHaveCount(0)
    await expect(page.getByTestId('game-timer')).toHaveText(/0[78]:\d{2}/)
  })
})

test.describe('REQ-009 图形与资源异常反馈', () => {
  test('REQ-009.3: WebGL 不可用时显示图形能力说明', async ({ page }) => {
    await page.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (type: string, ...args: unknown[]) {
        if (['webgl', 'webgl2', 'experimental-webgl'].includes(type)) return null
        return getContext.call(this, type, ...args)
      } as typeof getContext
    })
    await page.goto('/')
    await expect(page.getByRole('alert')).toHaveText('当前浏览器无法启动 3D 场景，请使用最新版 Chrome 或 Edge，并启用硬件加速。')
    await expect(page.getByRole('button', { name: '重新加载' })).toBeVisible()
  })

  test('REQ-009.1/9.2: 图形上下文丢失显示资源错误，重新加载恢复 Ready', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByTestId('start-game')).toBeVisible()
    await page.getByTestId('game-canvas').evaluate((canvas) => {
      canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }))
    })
    await expect(page.getByRole('alert')).toHaveText('游戏资源加载失败，请重试。')
    await page.getByRole('button', { name: '重新加载' }).click()
    await expect(page.getByTestId('start-game')).toBeVisible()
    await expect(page.getByRole('alert')).toHaveCount(0)
  })
})

test.describe('NFR-002 桌面视口', () => {
  for (const viewport of [{ width: 1366, height: 768 }, { width: 1920, height: 1080 }]) {
    test(`NFR-002: ${viewport.width}×${viewport.height} Ready 与 HUD 完整可见`, async ({ page }) => {
      await page.setViewportSize(viewport)
      await startGame(page)
      const timer = await page.getByTestId('game-timer').boundingBox()
      const cores = await page.getByText('能量核心 0/3').boundingBox()
      expect(timer).not.toBeNull()
      expect(cores).not.toBeNull()
      expect(timer!.x).toBeGreaterThanOrEqual(0)
      expect(timer!.x + timer!.width).toBeLessThanOrEqual(viewport.width)
      expect(timer!.y + timer!.height).toBeLessThanOrEqual(viewport.height)
      expect(cores!.x + cores!.width).toBeLessThan(timer!.x)
      await page.keyboard.press('Escape')
      await expect(page.getByTestId('resume-game')).toBeInViewport()
      await expect(page.getByTestId('restart-game')).toBeInViewport()
    })
  }
})
