import { test, expect, type Page } from '@playwright/test'

// 字体不是业务断言对象；屏蔽第三方字体网络，避免其阻塞页面 load 事件。
test.beforeEach(async ({ page }) => {
  await page.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }))
})


const startButton = /开始游戏|Start Game/

async function finishCurrentRound(page: Page, touch = false) {
  for (let step = 0; step < 20; step++) {
    await page.clock.fastForward(600000)
    await expect(page.getByRole('dialog')).toBeVisible()
    const levelUp = page.getByRole('heading', { name: '选择一项升级' })
    if (await levelUp.isVisible()) {
      const choice = page.getByRole('dialog').getByRole('button').first()
      if (touch) await choice.tap()
      else await choice.click()
    } else {
      return
    }
  }
  throw new Error('对局在预期步数内未进入结算')
}

test.describe('沸点守卫战 - 浏览器主流程', () => {
  test('REQ-001: 未绑定桌台可通过 #/game 深链接进入并返回首页', async ({ page }) => {
    await page.goto('/#/game')
    await expect(page).toHaveURL(/#\/game$/)
    await expect(page.getByRole('heading', { name: /沸点守卫战/ })).toBeVisible()
    await expect(page.getByRole('button', { name: '开始游戏' })).toBeVisible()
    await expect(page.getByRole('button', { name: /A08/ })).toHaveCount(0)
    await page.getByRole('button', { name: '返回点单' }).click()
    await expect(page).toHaveURL(/#\/home$/)
  })

  test('REQ-001: 首页入口支持浏览器前进后退，点单顶栏入口保留桌台', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: '沸点守卫战' }).click()
    await expect(page).toHaveURL(/#\/game$/)
    await page.goBack()
    await expect(page).toHaveURL(/#\/home$/)
    await page.goForward()
    await expect(page).toHaveURL(/#\/game$/)
    await page.getByRole('button', { name: '返回点单' }).click()
    await page.getByRole('button', { name: /A08/ }).first().click()
    await page.getByRole('button', { name: '进入点餐' }).click()
    await page.getByRole('button', { name: '沸点守卫战' }).click()
    await page.getByRole('button', { name: '返回点单' }).click()
    await expect(page).toHaveURL(/#\/menu$/)
    await expect(page.getByRole('heading', { name: '鎏金番茄鸳鸯锅' })).toBeVisible()
  })

  test('REQ-002/003: 开局显示完整 HUD 与移动虚拟摇杆', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/#/game')
    await page.getByRole('button', { name: '开始游戏' }).click()
    await expect(page.getByRole('img', { name: /战场/ })).toBeVisible()
    await expect(page.getByLabel('生命', { exact: true })).toHaveText('100')
    await expect(page.getByLabel('时间', { exact: true })).toBeVisible()
    await expect(page.getByText('等级 1', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: '暂停游戏' })).toBeVisible()
    const joystick = page.getByRole('application', { name: '虚拟移动摇杆' })
    await expect(joystick).toBeVisible()
    const bounds = await joystick.boundingBox()
    expect(bounds?.width).toBeGreaterThanOrEqual(112)
    expect(bounds?.height).toBeGreaterThanOrEqual(112)
    if (bounds) {
      await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
      await page.mouse.down()
      await page.mouse.move(bounds.x + bounds.width * 0.8, bounds.y + bounds.height / 2)
      await page.mouse.up()
    }
    await page.setViewportSize({ width: 360, height: 740 })
    await expect(page.getByRole('img', { name: /战场/ })).toBeVisible()
    await expect(page.getByLabel('生命', { exact: true })).toHaveText(/\d+/)
  })

  test('REQ-008: 暂停、继续与重开确认形成完整闭环', async ({ page }) => {
    await page.goto('/#/game')
    await page.getByRole('button', { name: '开始游戏' }).click()
    await page.getByRole('button', { name: '暂停游戏' }).click()
    await expect(page.getByRole('heading', { name: '游戏已暂停' })).toBeVisible()
    await page.getByRole('button', { name: '继续游戏' }).click()
    await expect(page.getByRole('heading', { name: '游戏已暂停' })).not.toBeVisible()
    await page.keyboard.press('KeyP')
    await page.getByRole('button', { name: '重新开始' }).click()
    await expect(page.getByText('当前对局与局内升级将被清空，确定重新开始吗？')).toBeVisible()
    await page.getByRole('button', { name: '取消' }).click()
    await expect(page.getByRole('heading', { name: '游戏已暂停' })).toBeVisible()
    await page.getByRole('button', { name: '重新开始' }).click()
    await page.getByRole('button', { name: '确认', exact: true }).click()
    await expect(page.getByLabel('生命', { exact: true })).toHaveText('100')
    await expect(page.getByRole('heading', { name: '游戏已暂停' })).not.toBeVisible()
  })

  test('REQ-008: 窗口失焦自动暂停并清理持续输入', async ({ page }) => {
    await page.goto('/#/game')
    await page.getByRole('button', { name: '开始游戏' }).click()
    await page.keyboard.down('KeyD')
    await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    await page.keyboard.up('KeyD')
    await expect(page.getByRole('heading', { name: '游戏已暂停' })).toBeVisible()
    await page.getByRole('button', { name: '继续游戏' }).click()
    await expect(page.getByRole('heading', { name: '游戏已暂停' })).not.toBeVisible()
  })

  test('REQ-006: 数字键可选择升级并恢复战斗', async ({ page }) => {
    await page.clock.install()
    await page.goto('/#/game')
    await page.getByRole('button', { name: '开始游戏' }).click()
    await page.clock.fastForward(600000)
    await expect(page.getByRole('heading', { name: '选择一项升级' })).toBeVisible()
    await page.keyboard.press('Digit1')
    await expect(page.getByRole('heading', { name: '选择一项升级' })).not.toBeVisible()
    await expect(page.getByText('等级 2', { exact: true })).toBeVisible()
  })

  test('REQ-008: 退出未完成对局需要确认且不写入最佳纪录', async ({ page }) => {
    await page.goto('/#/game')
    await page.getByRole('button', { name: '开始游戏' }).click()
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: '退出游戏' }).click()
    await expect(page.getByText('当前对局不会保存，确定退出并返回点单吗？')).toBeVisible()
    await page.getByRole('button', { name: '确认', exact: true }).click()
    await expect(page).toHaveURL(/#\/home$/)
    expect(await page.evaluate(() => localStorage.getItem('boiling-survival-best-v1'))).toBeNull()
  })

  test('REQ-002: 开始页支持操作说明切换和中英文切换', async ({ page }) => {
    await page.goto('/#/game')
    await page.getByRole('button', { name: '触控', exact: true }).click()
    await expect(page.getByText('虚拟摇杆', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: '切换语言' }).click()
    await expect(page.getByRole('heading', { name: /Boiling Survival/ })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Start Game' })).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  })

  test('REQ-009: 损坏或不可用的本地存储不会阻断开局', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('boiling-survival-best-v1', '{broken')
    })
    await page.goto('/#/game')
    await expect(page.getByRole('status').filter({ hasText: '本地纪录不可用' })).toBeVisible()
    await page.getByRole('button', { name: '开始游戏' }).click()
    await expect(page.getByRole('img', { name: /战场/ })).toBeVisible()
  })

  test('REQ-009: 浏览器拒绝存储时仍可结算并重开，提示不重复', async ({ page }) => {
    await page.clock.install()
    await page.addInitScript(() => {
      Storage.prototype.getItem = () => { throw new DOMException('Denied', 'SecurityError') }
      Storage.prototype.setItem = () => { throw new DOMException('Denied', 'SecurityError') }
    })
    await page.goto('/#/game')
    await expect(page.getByRole('status').filter({ hasText: '本地纪录不可用' })).toHaveCount(1)
    await page.getByRole('button', { name: '开始游戏' }).click()
    await expect(page.getByRole('img', { name: /战场/ })).toBeVisible()
    await finishCurrentRound(page)
    await expect(page.getByRole('heading', { name: '守卫失败' })).toBeVisible()
    await expect(page.getByRole('status').filter({ hasText: '本地纪录不可用' })).toHaveCount(1)
    await page.getByRole('button', { name: '再玩一局' }).click()
    await expect(page.getByLabel('生命', { exact: true })).toHaveText('100')
    await expect(page.getByRole('status').filter({ hasText: '本地纪录不可用' })).toHaveCount(1)
  })

  test('REQ-009: 失败结算仅写入一次最佳纪录，再玩一局保留纪录', async ({ page }) => {
    await page.clock.install()
    await page.goto('/#/game')
    await page.getByRole('button', { name: startButton }).click()
    await finishCurrentRound(page)
    await expect(page.getByRole('heading', { name: '守卫失败' })).toBeVisible()
    await expect(page.getByText('最终得分', { exact: true })).toBeVisible()
    const record = await page.evaluate(() => JSON.parse(localStorage.getItem('boiling-survival-best-v1') || 'null'))
    expect(record).toMatchObject({ schemaVersion: 1, bestResult: 'defeat' })
    expect(record.bestScore).toBeGreaterThanOrEqual(0)
    await page.getByRole('button', { name: '再玩一局' }).click()
    await expect(page.getByLabel('生命', { exact: true })).toHaveText('100')
    expect(await page.evaluate(() => localStorage.getItem('boiling-survival-best-v1'))).toBe(JSON.stringify(record))
  })

  test('REQ-008: 暂停期间有效时间冻结，继续后不补算暂停时长', async ({ page }) => {
    await page.clock.install()
    await page.goto('/#/game')
    await page.getByRole('button', { name: '开始游戏' }).click()
    await page.clock.fastForward(2000)
    await page.getByRole('button', { name: '暂停游戏' }).click()
    const time = page.getByLabel('时间', { exact: true })
    const pausedTime = await time.textContent()
    await page.clock.fastForward(5000)
    await expect(time).toHaveText(pausedTime || '')
    await page.getByRole('button', { name: '继续游戏' }).click()
    await page.clock.fastForward(1000)
    await expect(time).not.toHaveText(pausedTime || '')
  })

  test('REQ-009: 较低成绩不覆盖最佳纪录，刷新后仍保留原纪录', async ({ page }) => {
    const original = { schemaVersion: 1, bestScore: 999999, bestResult: 'victory', bestDurationSec: 300 }
    await page.clock.install()
    await page.addInitScript((record) => {
      localStorage.setItem('boiling-survival-best-v1', JSON.stringify(record))
    }, original)
    await page.goto('/#/game')
    await page.getByRole('button', { name: '开始游戏' }).click()
    await finishCurrentRound(page)
    await expect(page.getByRole('heading', { name: '守卫失败' })).toBeVisible()
    await expect(page.getByText('新纪录！', { exact: true })).toHaveCount(0)
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('boiling-survival-best-v1') || 'null'))).toEqual(original)
    await page.reload()
    await expect(page.getByText('999,999', { exact: true })).toBeVisible()
  })
})

test.describe('沸点守卫战 - 移动触控闭环', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })

  test('REQ-002: 触控设备默认展示摇杆说明并可切换键盘说明', async ({ page }) => {
    await page.goto('/#/game')
    const instructions = page.locator('aside')
    await expect(instructions.getByText('拖动下方摇杆移动，松手即停。攻击自动进行，点击升级卡片完成构筑。', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: '键盘', exact: true }).tap()
    await expect(instructions.getByText(/使用 WASD 或方向键移动/)).toBeVisible()
  })

  test('REQ-003/006/007/008: 触控拖动、升级、失败结算和再玩一局完整可用', async ({ page }) => {
    await page.clock.install()
    await page.goto('/#/game')
    await page.getByRole('button', { name: '开始游戏' }).tap()
    const joystick = page.getByRole('application', { name: '虚拟移动摇杆' })
    const bounds = await joystick.boundingBox()
    expect(bounds).not.toBeNull()
    const knob = joystick.locator('span').last()
    const releasedTransform = await knob.getAttribute('style')
    if (bounds) {
      const client = await page.context().newCDPSession(page)
      const x = bounds.x + bounds.width / 2
      const y = bounds.y + bounds.height / 2
      await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] })
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + bounds.width * 0.3, y, id: 1 }] })
      expect(await knob.getAttribute('style')).not.toBe(releasedTransform)
      await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await expect(knob).toHaveAttribute('style', releasedTransform || '')
    }
    await finishCurrentRound(page, true)
    await expect(page.getByRole('heading', { name: '守卫失败' })).toBeVisible()
    await page.getByRole('button', { name: '再玩一局' }).tap()
    await expect(page.getByLabel('生命', { exact: true })).toHaveText('100')
  })
})
