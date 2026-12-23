import { expect, test } from '@playwright/test'
import {
  CORES,
  CELL_SIZE,
  EXIT,
  MAZE_LAYOUT,
  PLAYER_RADIUS,
  SPAWN,
  canOccupy,
  gridToWorld,
  isWall,
  moveWithCollisions,
} from '../src/game/maze'
import {
  ROUND_DURATION_MS,
  formatRemainingTime,
  gameReducer,
  initialGameState,
  type GameState,
} from '../src/game/gameReducer'

function playingState(overrides: Partial<GameState> = {}): GameState {
  return { ...initialGameState, phase: 'playing', hasStarted: true, ...overrides }
}

test.describe('REQ-002 固定迷宫与碰撞', () => {
  test('REQ-002.1/2.3: 固定布局中的出生点、三枚核心和出口均可达', () => {
    expect(CORES).toHaveLength(3)
    expect(new Set(CORES.map((core) => core.id)).size).toBe(3)
    const queue = [SPAWN]
    const visited = new Set([`${SPAWN.col},${SPAWN.row}`])
    for (let index = 0; index < queue.length; index += 1) {
      const point = queue[index]
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const col = point.col + dx
        const row = point.row + dy
        const key = `${col},${row}`
        if (isWall(col, row) || visited.has(key)) continue
        visited.add(key)
        queue.push({ col, row })
      }
    }
    for (const target of [...CORES, EXIT]) expect(visited.has(`${target.col},${target.row}`)).toBe(true)
    expect(MAZE_LAYOUT[SPAWN.row][SPAWN.col]).toBe('S')
  })

  test('REQ-002.5: 墙体与场景边界拒绝穿透，支路允许移动', () => {
    const spawn = gridToWorld(SPAWN)
    expect(canOccupy(spawn.x, spawn.z)).toBe(true)
    expect(canOccupy(gridToWorld({ col: 0, row: 0 }).x, gridToWorld({ col: 0, row: 0 }).z)).toBe(false)

    let position = spawn
    for (let step = 0; step < 100; step += 1) position = moveWithCollisions(position, -0.1, 0)
    const westernBoundary = gridToWorld({ col: 0, row: 1 }).x + CELL_SIZE / 2 + PLAYER_RADIUS
    expect(position.x).toBeGreaterThanOrEqual(westernBoundary - 0.0001)
    expect(canOccupy(position.x - 0.1, position.z)).toBe(false)

    const moved = moveWithCollisions(spawn, 0.5, 0)
    expect(moved.x).toBeCloseTo(spawn.x + 0.5)
  })
})

test.describe('REQ-001/004/005/006/007/008 单局状态机', () => {
  test('REQ-001.4/1.6: 新局等待鼠标控制，取得控制后才从 08:00 开始', () => {
    const ready = gameReducer(initialGameState, { type: 'READY' })
    const waiting = gameReducer(ready, { type: 'START' })
    expect(waiting).toMatchObject({ phase: 'paused', hasStarted: true, remainingMs: ROUND_DURATION_MS, collected: [] })
    const frozen = gameReducer(waiting, { type: 'FRAME', deltaMs: 5000, events: { collectedIds: [], atExit: false } })
    expect(frozen.remainingMs).toBe(ROUND_DURATION_MS)
    const playing = gameReducer(frozen, { type: 'RESUME' })
    expect(playing.phase).toBe('playing')
    expect(formatRemainingTime(playing.remainingMs)).toBe('08:00')
  })

  test('REQ-004.1/4.3/4.4: 接触收集去重，非法 ID 与超过上限的计数被拒绝', () => {
    let state = playingState()
    const [first, second, third] = CORES.map((core) => core.id)
    for (const id of [first, first, 'unknown-core', second, third]) {
      state = gameReducer(state, { type: 'FRAME', deltaMs: 100, events: { collectedIds: [id], atExit: false } })
    }
    expect(state.collected).toEqual([first, second, third])
    expect(state.feedback).toBe('unlocked')
    expect(state.feedbackCount).toBe(3)
  })

  test('REQ-005.2/5.3/5.4: 锁定出口不获胜，集齐后进入出口才胜利', () => {
    const locked = gameReducer(
      playingState({ collected: CORES.slice(0, 2).map((core) => core.id) }),
      { type: 'FRAME', deltaMs: 100, events: { collectedIds: [], atExit: true } },
    )
    expect(locked.phase).toBe('playing')
    expect(locked.atExit).toBe(true)

    const unlocked = gameReducer(
      playingState({ collected: CORES.map((core) => core.id) }),
      { type: 'FRAME', deltaMs: 100, events: { collectedIds: [], atExit: true } },
    )
    expect(unlocked.phase).toBe('victory')
    expect(unlocked.collected).toHaveLength(3)
  })

  test('REQ-005.5/6.4: 同帧出口优先于超时，结算后时间和收集冻结', () => {
    const victory = gameReducer(
      playingState({ collected: CORES.map((core) => core.id), remainingMs: 50 }),
      { type: 'FRAME', deltaMs: 100, events: { collectedIds: [], atExit: true } },
    )
    expect(victory).toMatchObject({ phase: 'victory', remainingMs: 50 })
    expect(gameReducer(victory, { type: 'FRAME', deltaMs: 100, events: { collectedIds: [], atExit: false } })).toBe(victory)

    const timeout = gameReducer(
      playingState({ collected: [CORES[0].id, CORES[1].id], remainingMs: 50 }),
      { type: 'FRAME', deltaMs: 100, events: { collectedIds: [CORES[2].id], atExit: false } },
    )
    expect(timeout).toMatchObject({ phase: 'timeout', remainingMs: 0, collected: [CORES[0].id, CORES[1].id, CORES[2].id] })
    expect(formatRemainingTime(timeout.remainingMs)).toBe('00:00')
    expect(gameReducer(timeout, { type: 'FRAME', deltaMs: 100, events: { collectedIds: [], atExit: true } })).toBe(timeout)
  })

  test('REQ-007.1/7.2/7.5/7.6: 暂停不计时，继续保留进度，重开完整重置', () => {
    const progressed = gameReducer(
      playingState(),
      { type: 'FRAME', deltaMs: 2000, events: { collectedIds: [CORES[0].id], atExit: false } },
    )
    const paused = gameReducer(progressed, { type: 'PAUSE', reason: 'focus' })
    const frozen = gameReducer(paused, { type: 'FRAME', deltaMs: 10000, events: { collectedIds: [CORES[1].id], atExit: true } })
    expect(frozen).toBe(paused)
    const resumed = gameReducer(frozen, { type: 'RESUME' })
    expect(resumed).toMatchObject({ phase: 'playing', remainingMs: ROUND_DURATION_MS - 2000, collected: [CORES[0].id] })

    const restarted = gameReducer(resumed, { type: 'START' })
    expect(restarted).toMatchObject({
      phase: 'paused',
      remainingMs: ROUND_DURATION_MS,
      collected: [],
      atExit: false,
      feedback: null,
      feedbackRemainingMs: 0,
      pauseReason: 'pointer',
    })
  })
})
