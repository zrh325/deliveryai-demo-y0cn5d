import { test, expect } from '@playwright/test'
import {
  FIXED_STEP, UPGRADE_DEFINITIONS, WORLD_SIZE, chooseUpgrade, createGame,
  experienceForNextLevel, normalizeMovement, stepGame, type Enemy, type GameState,
} from '../src/game/engine'

function enemy(game: GameState, overrides: Partial<Enemy> = {}): Enemy {
  return {
    id: game.nextEntityId++, kind: 'ice', x: game.player.x + 60, y: game.player.y,
    radius: 18, hp: 100, maxHp: 100, speed: 42, damage: 8, xp: 1, score: 10,
    hitFlashFor: 0, enraged: false, attackCooldown: 0, ...overrides,
  }
}

function advance(game: GameState, seconds: number) {
  const steps = Math.ceil(seconds / FIXED_STEP)
  for (let index = 0; index < steps && game.phase === 'running'; index++) stepGame(game, { x: 0, y: 0 }, FIXED_STEP)
}

test.describe('沸点守卫战 - 核心规则', () => {
  test('REQ-003: 斜向移动归一化、反向抵消并限制战场边界', () => {
    const diagonal = normalizeMovement({ x: 1, y: 1 })
    expect(diagonal.x).toBeCloseTo(Math.SQRT1_2)
    expect(diagonal.y).toBeCloseTo(Math.SQRT1_2)
    const negativeDiagonal = normalizeMovement({ x: -1, y: 1 })
    expect(negativeDiagonal.x).toBeCloseTo(-Math.SQRT1_2)
    expect(negativeDiagonal.y).toBeCloseTo(Math.SQRT1_2)
    expect(normalizeMovement({ x: 0, y: 0 })).toEqual({ x: 0, y: 0 })
    const game = createGame()
    game.player.x = WORLD_SIZE - game.player.radius
    stepGame(game, { x: 1, y: 0 }, 1)
    expect(game.player.x).toBe(WORLD_SIZE - game.player.radius)
  })

  test('REQ-005: 首次刷怪为 1.40 秒，暂停不推进游戏时间', () => {
    const game = createGame()
    advance(game, 1.3)
    expect(game.enemies).toHaveLength(0)
    advance(game, 0.2)
    expect(game.enemies).toHaveLength(1)
    const elapsed = game.elapsed
    game.phase = 'paused'
    stepGame(game, { x: 1, y: 0 }, 10)
    expect(game.elapsed).toBe(elapsed)
    expect(game.enemies).toHaveLength(1)
  })

  test('REQ-005: 普通敌人达到 40 个时跳过生成且不补发', () => {
    const game = createGame()
    game.enemies = Array.from({ length: 40 }, () => enemy(game, { x: 0, y: 0, speed: 0 }))
    game.spawnCooldown = 0.01
    stepGame(game, { x: 0, y: 0 }, FIXED_STEP)
    expect(game.enemies).toHaveLength(40)
    expect(game.spawnCooldown).toBeGreaterThan(1)
  })

  test('REQ-004/006: 自动攻击击杀得分、掉落经验并触发三选一', () => {
    const game = createGame()
    game.enemies.push(enemy(game, { hp: 12, maxHp: 24, speed: 0 }))
    advance(game, 0.8)
    expect(game.kills).toBe(1)
    expect(game.killScore).toBe(10)
    expect(game.orbs).toHaveLength(0)
    expect(game.experience).toBe(1)
    game.orbs.push({ id: game.nextEntityId++, x: game.player.x, y: game.player.y, value: 5, radius: 7 })
    stepGame(game, { x: 0, y: 0 }, FIXED_STEP)
    expect(game.phase).toBe('levelUp')
    expect(game.level).toBe(2)
    expect(new Set(game.upgradeChoices).size).toBe(3)
    expect(game.upgradeChoices).toHaveLength(3)
  })

  test('REQ-006: 强化火力立即生效，连升不会合并', () => {
    const game = createGame()
    game.orbs.push({ id: game.nextEntityId++, x: game.player.x, y: game.player.y, value: 14, radius: 7 })
    stepGame(game, { x: 0, y: 0 }, FIXED_STEP, () => 0.999)
    expect(game.phase).toBe('levelUp')
    expect(game.level).toBe(2)
    expect(game.experience).toBe(experienceForNextLevel(2))
    const damage = game.player.damage
    expect(chooseUpgrade(game, 'power', () => 0.999)).toBe(true)
    expect(game.player.damage).toBe(damage + 4)
    expect(game.phase).toBe('levelUp')
    expect(game.level).toBe(3)
    const nextChoice = game.upgradeChoices[0]
    expect(chooseUpgrade(game, nextChoice)).toBe(true)
    expect(game.phase).toBe('running')
  })

  test('REQ-006: 全部升级满级后每级奖励 200 分且不弹卡', () => {
    const game = createGame()
    UPGRADE_DEFINITIONS.forEach(({ id, maxLevel }) => { game.upgrades[id] = maxLevel })
    game.orbs.push({ id: game.nextEntityId++, x: game.player.x, y: game.player.y, value: 14, radius: 7 })
    stepGame(game, { x: 0, y: 0 }, FIXED_STEP)
    expect(game.phase).toBe('running')
    expect(game.level).toBe(3)
    expect(game.bonusScore).toBe(400)
    expect(game.upgradeChoices).toHaveLength(0)
  })

  test('REQ-006: 六类升级均直接修改对应能力', () => {
    const game = createGame()
    const initial = { ...game.player }
    const cases = [
      { id: 'power' as const, verify: () => expect(game.player.damage).toBe(initial.damage + 4) },
      { id: 'haste' as const, verify: () => expect(game.player.attackInterval).toBeCloseTo(initial.attackInterval - 0.06) },
      { id: 'multishot' as const, verify: () => expect(game.player.projectileCount).toBe(initial.projectileCount + 1) },
      { id: 'speed' as const, verify: () => expect(game.player.speed).toBe(initial.speed + 18) },
      { id: 'shield' as const, verify: () => { expect(game.player.maxHp).toBe(initial.maxHp + 20); expect(game.player.hp).toBe(initial.hp + 20) } },
      { id: 'magnet' as const, verify: () => expect(game.player.pickupRadius).toBe(initial.pickupRadius + 40) },
    ]
    for (const item of cases) {
      game.phase = 'levelUp'
      game.upgradeChoices = [item.id]
      expect(chooseUpgrade(game, item.id)).toBe(true)
      item.verify()
    }
  })

  test('REQ-004/006: 多重火花优先不同次近目标，不足时攻击最近目标', () => {
    const game = createGame()
    game.player.projectileCount = 3
    const nearest = enemy(game, { x: game.player.x + 40, speed: 0 })
    const second = enemy(game, { x: game.player.x + 90, speed: 0 })
    game.enemies.push(nearest, second)
    stepGame(game, { x: 0, y: 0 }, FIXED_STEP)
    expect(game.projectiles).toHaveLength(3)
    expect(game.projectiles.map((projectile) => projectile.targetId)).toEqual([nearest.id, second.id, nearest.id])
  })

  test('REQ-004: 受伤后的 0.65 秒内不会重复扣血', () => {
    const game = createGame()
    game.enemies.push(enemy(game, { x: game.player.x, y: game.player.y, speed: 0 }))
    stepGame(game, { x: 0, y: 0 }, 0.1)
    expect(game.player.hp).toBe(92)
    stepGame(game, { x: 0, y: 0 }, 0.1)
    expect(game.player.hp).toBe(92)
    stepGame(game, { x: 0, y: 0 }, 0.6)
    expect(game.player.hp).toBe(84)
  })

  test('REQ-007: 05:00 生成唯一首领并停止普通刷怪', () => {
    const game = createGame()
    game.elapsed = 299.99
    game.spawnCooldown = 0
    stepGame(game, { x: 0, y: 0 }, 0.02)
    expect(game.bossSpawned).toBe(true)
    expect(game.enemies.filter((item) => item.kind === 'boss')).toHaveLength(1)
    advance(game, 2)
    expect(game.enemies.filter((item) => item.kind !== 'boss')).toHaveLength(0)
    expect(game.enemies.filter((item) => item.kind === 'boss')).toHaveLength(1)
  })

  test('REQ-007: 首领范围攻击先锁定预警，离开后可躲避', () => {
    const game = createGame()
    game.elapsed = 300
    stepGame(game, { x: 0, y: 0 }, FIXED_STEP)
    advance(game, 3.1)
    expect(game.bossWarning).not.toBeNull()
    const locked = { x: game.bossWarning!.x, y: game.bossWarning!.y }
    expect(locked).toEqual({ x: 360, y: 360 })
    game.player.x = 600
    const hp = game.player.hp
    advance(game, 1.1)
    expect(game.player.hp).toBe(hp)
    expect(game.bossWarning).toBeNull()
  })

  test('REQ-007: 首领半血后立即狂暴并缩短后续攻击间隔', () => {
    const game = createGame()
    game.elapsed = 300
    stepGame(game, { x: 0, y: 0 }, FIXED_STEP)
    const boss = game.enemies.find((item) => item.kind === 'boss')!
    boss.hp = 2001
    boss.attackCooldown = 6
    game.projectiles.push({ id: game.nextEntityId++, targetId: boss.id, x: boss.x, y: boss.y, vx: 0, vy: 0, damage: 1, radius: 5, life: 1 })
    stepGame(game, { x: 0, y: 0 }, FIXED_STEP)
    expect(boss.hp).toBe(2000)
    expect(boss.enraged).toBe(true)
    expect(boss.attackCooldown).toBeLessThanOrEqual(4)
    expect(game.notice).toBe('enraged')
  })

  test('REQ-007/009: 首领死亡优先于玩家死亡和超时，胜利只结算一次', () => {
    const game = createGame()
    game.elapsed = 300
    stepGame(game, { x: 0, y: 0 }, FIXED_STEP)
    const boss = game.enemies.find((item) => item.kind === 'boss')!
    boss.hp = 12
    game.player.hp = 0
    game.player.damage = 12
    game.killScore = 100
    game.bonusScore = 200
    game.elapsed = 599.99
    game.projectiles.push({ id: game.nextEntityId++, targetId: boss.id, x: boss.x, y: boss.y, vx: 0, vy: 0, damage: 12, radius: 5, life: 1 })
    stepGame(game, { x: 0, y: 0 }, 0.02)
    expect(game.phase).toBe('victory')
    expect(game.result?.finalScore).toBe(2300)
    const result = game.result
    stepGame(game, { x: 0, y: 0 }, 10)
    expect(game.result).toBe(result)
  })

  test('REQ-007/009: 10:00 首领仍存活则失败并按失败公式计分', () => {
    const game = createGame()
    game.elapsed = 599.99
    game.killScore = 40
    game.bonusScore = 200
    stepGame(game, { x: 0, y: 0 }, 0.02)
    expect(game.phase).toBe('defeat')
    expect(game.result?.durationSec).toBe(600)
    expect(game.result?.finalScore).toBe(840)
    expect(game.result?.bossDefeated).toBe(false)
  })
})
