import { expect, test, type Page } from '@playwright/test'
import {
  CORES,
  EXIT,
  MAZE_LAYOUT,
  SPAWN,
  isWall,
  type GridPoint,
} from '../src/game/maze'

const MILLISECONDS_PER_CELL = 800

type Direction = 'KeyW' | 'KeyA' | 'KeyS' | 'KeyD'

function findPath(start: GridPoint, target: GridPoint): GridPoint[] {
  const queue = [start]
  const previous = new Map<string, GridPoint | null>([[`${start.col},${start.row}`, null]])
  for (let index = 0; index < queue.length; index += 1) {
    const point = queue[index]
    if (point.col === target.col && point.row === target.row) {
      const path: GridPoint[] = []
      let cursor: GridPoint | null = point
      while (cursor) {
        path.unshift(cursor)
        cursor = previous.get(`${cursor.col},${cursor.row}`) ?? null
      }
      return path
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const next = { col: point.col + dx, row: point.row + dy }
      const key = `${next.col},${next.row}`
      if (isWall(next.col, next.row) || previous.has(key)) continue
      previous.set(key, point)
      queue.push(next)
    }
  }
  throw new Error(`No legal maze path from ${start.col},${start.row} to ${target.col},${target.row}`)
}

function directionBetween(from: GridPoint, to: GridPoint): Direction {
  if (to.col === from.col + 1 && to.row === from.row) return 'KeyW'
  if (to.col === from.col - 1 && to.row === from.row) return 'KeyS'
  if (to.row === from.row + 1 && to.col === from.col) return 'KeyD'
  if (to.row === from.row - 1 && to.col === from.col) return 'KeyA'
  throw new Error(`Path contains a non-adjacent step: ${JSON.stringify({ from, to })}`)
}

async function openReadyGame(page: Page) {
  const time = new Date('2026-01-01T00:00:00Z')
  await page.clock.install({ time })
  await page.clock.pauseAt(time)
  await page.goto('/')
  await page.clock.runFor(50)
  await expect(page.getByTestId('start-game')).toBeVisible()
}

async function startGame(page: Page) {
  await page.getByTestId('start-game').click()
  await expect.poll(() => page.evaluate(() => !!document.pointerLockElement)).toBe(true)
  await expect(page.getByText('能量核心 0/3', { exact: true })).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

async function followPath(page: Page, path: GridPoint[]) {
  let index = 0
  while (index < path.length - 1) {
    const direction = directionBetween(path[index], path[index + 1])
    let end = index + 1
    while (end < path.length - 1 && directionBetween(path[end], path[end + 1]) === direction) end += 1
    const duration = (end - index) * MILLISECONDS_PER_CELL
    await page.keyboard.down(direction)
    // Leave one rendered frame at the target timestamp so Three.Clock observes the elapsed delta.
    await page.clock.fastForward(duration - 16)
    await page.clock.runFor(16)
    await page.keyboard.up(direction)
    index = end
  }
}

test.describe('REQ-004/005/006/008 完整单局浏览器闭环', () => {
  test('REQ-004.1/5.3/5.4/8.2: 合法探索收集三枚核心，抵达出口获胜并重开', async ({ page }) => {
    test.setTimeout(120000)
    await openReadyGame(page)
    await startGame(page)

    let position: GridPoint = SPAWN
    for (const [index, core] of CORES.entries()) {
      await followPath(page, findPath(position, core))
      position = core
      await expect(page.getByText(`能量核心 ${index + 1}/3`, { exact: true })).toBeVisible()
    }
    await expect(page.getByText('出口已解锁', { exact: true })).toBeVisible()
    expect(MAZE_LAYOUT[EXIT.row][EXIT.col]).toBe('E')

    await followPath(page, findPath(position, EXIT))
    await expect(page.getByRole('heading', { name: '探索成功' })).toBeVisible()
    await expect(page.getByText('本次收集：3/3')).toBeVisible()
    await expect(page.getByRole('heading', { name: '时间耗尽' })).toHaveCount(0)
    const remaining = await page.getByTestId('game-timer').textContent()
    await page.clock.fastForward(5000)
    await expect(page.getByTestId('game-timer')).toHaveText(remaining ?? '')

    await page.getByTestId('restart-game').click()
    await expect.poll(() => page.evaluate(() => !!document.pointerLockElement)).toBe(true)
    await expect(page.getByText('能量核心 0/3', { exact: true })).toBeVisible()
    await expect(page.getByText('出口未解锁', { exact: true })).toBeVisible()
    await expect(page.getByTestId('game-timer')).toHaveText('08:00')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('REQ-006.3/6.4/8.1: 倒计时归零进入唯一超时结果并可重开', async ({ page }) => {
    await openReadyGame(page)
    await startGame(page)
    // Cross the deadline with a second frame so Three.Clock and React both observe it.
    await page.clock.fastForward(8 * 60 * 1000 - 16)
    await page.clock.runFor(32)

    await expect(page.getByRole('heading', { name: '时间耗尽' })).toBeVisible()
    await expect(page.getByText('本次收集：0/3')).toBeVisible()
    await expect(page.getByTestId('game-timer')).toHaveText('00:00')
    await expect(page.getByRole('heading', { name: '探索成功' })).toHaveCount(0)
    await page.clock.fastForward(5000)
    await expect(page.getByTestId('game-timer')).toHaveText('00:00')

    await page.getByTestId('restart-game').click()
    await expect.poll(() => page.evaluate(() => !!document.pointerLockElement)).toBe(true)
    await expect(page.getByText('能量核心 0/3', { exact: true })).toBeVisible()
    await expect(page.getByTestId('game-timer')).toHaveText('08:00')
  })
})
