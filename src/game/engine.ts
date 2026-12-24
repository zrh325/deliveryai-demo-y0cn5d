export const WORLD_SIZE = 720
export const FIXED_STEP = 1 / 60
export const MAX_ENEMIES = 40

export type GamePhase = 'running' | 'paused' | 'levelUp' | 'victory' | 'defeat'
export type EnemyKind = 'ice' | 'wind' | 'rock' | 'boss'
export type UpgradeId = 'power' | 'haste' | 'multishot' | 'speed' | 'shield' | 'magnet'
export type Notice = 'boss' | 'enraged' | null

export interface Point { x: number; y: number }
export interface MoveInput { x: number; y: number }

export interface Player extends Point {
  radius: number
  hp: number
  maxHp: number
  speed: number
  damage: number
  attackInterval: number
  attackRange: number
  projectileCount: number
  pickupRadius: number
  attackCooldown: number
  invulnerableFor: number
  hurtFlashFor: number
}

export interface Enemy extends Point {
  id: number
  kind: EnemyKind
  radius: number
  hp: number
  maxHp: number
  speed: number
  damage: number
  xp: number
  score: number
  hitFlashFor: number
  enraged: boolean
  attackCooldown: number
}

export interface Projectile extends Point {
  id: number
  targetId: number
  vx: number
  vy: number
  damage: number
  radius: number
  life: number
}

export interface ExperienceOrb extends Point {
  id: number
  value: number
  radius: number
}

export interface FloatingText extends Point {
  id: number
  text: string
  tone: 'damage' | 'score' | 'heal'
  life: number
  maxLife: number
}

export interface BossWarning extends Point {
  radius: number
  remaining: number
  total: number
}

export interface GameResult {
  outcome: 'victory' | 'defeat'
  finalScore: number
  durationSec: number
  level: number
  kills: number
  bossDefeated: boolean
  remainingHp: number
}

export interface GameState {
  id: number
  phase: GamePhase
  elapsed: number
  player: Player
  enemies: Enemy[]
  projectiles: Projectile[]
  orbs: ExperienceOrb[]
  floatingTexts: FloatingText[]
  nextEntityId: number
  spawnCooldown: number
  level: number
  experience: number
  upgrades: Record<UpgradeId, number>
  upgradeChoices: UpgradeId[]
  killScore: number
  bonusScore: number
  kills: number
  bossWarning: BossWarning | null
  bossSpawned: boolean
  notice: Notice
  noticeRemaining: number
  result: GameResult | null
  finalized: boolean
}

export interface BestRecord {
  schemaVersion: 1
  bestScore: number
  bestResult: 'victory' | 'defeat'
  bestDurationSec: number
}

export interface UpgradeDefinition {
  id: UpgradeId
  maxLevel: number
}

export const UPGRADE_DEFINITIONS: UpgradeDefinition[] = [
  { id: 'power', maxLevel: 5 },
  { id: 'haste', maxLevel: 5 },
  { id: 'multishot', maxLevel: 2 },
  { id: 'speed', maxLevel: 3 },
  { id: 'shield', maxLevel: 3 },
  { id: 'magnet', maxLevel: 3 },
]

const ENEMY_STATS = {
  ice: { hp: 24, speed: 42, damage: 8, xp: 1, score: 10, radius: 18 },
  wind: { hp: 12, speed: 78, damage: 6, xp: 1, score: 15, radius: 14 },
  rock: { hp: 72, speed: 26, damage: 14, xp: 3, score: 30, radius: 23 },
} as const

let nextRoundId = 1

export function createGame(): GameState {
  return {
    id: nextRoundId++,
    phase: 'running',
    elapsed: 0,
    player: {
      x: WORLD_SIZE / 2,
      y: WORLD_SIZE / 2,
      radius: 18,
      hp: 100,
      maxHp: 100,
      speed: 180,
      damage: 12,
      attackInterval: 0.7,
      attackRange: 320,
      projectileCount: 1,
      pickupRadius: 80,
      attackCooldown: 0,
      invulnerableFor: 0,
      hurtFlashFor: 0,
    },
    enemies: [],
    projectiles: [],
    orbs: [],
    floatingTexts: [],
    nextEntityId: 1,
    spawnCooldown: 1.4,
    level: 1,
    experience: 0,
    upgrades: { power: 0, haste: 0, multishot: 0, speed: 0, shield: 0, magnet: 0 },
    upgradeChoices: [],
    killScore: 0,
    bonusScore: 0,
    kills: 0,
    bossWarning: null,
    bossSpawned: false,
    notice: null,
    noticeRemaining: 0,
    result: null,
    finalized: false,
  }
}

export function experienceForNextLevel(level: number): number {
  return 5 + 4 * (level - 1)
}

export function normalizeMovement(input: MoveInput): MoveInput {
  const x = Math.sign(input.x)
  const y = Math.sign(input.y)
  if (x === 0 && y === 0) return { x: 0, y: 0 }
  const length = Math.hypot(x, y)
  return { x: x / length, y: y / length }
}

export function formatGameTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

export function getBoss(game: GameState): Enemy | undefined {
  return game.enemies.find((enemy) => enemy.kind === 'boss' && enemy.hp > 0)
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function clampPlayer(player: Player) {
  player.x = Math.max(player.radius, Math.min(WORLD_SIZE - player.radius, player.x))
  player.y = Math.max(player.radius, Math.min(WORLD_SIZE - player.radius, player.y))
}

function addFloatingText(game: GameState, point: Point, text: string, tone: FloatingText['tone']) {
  game.floatingTexts.push({ id: game.nextEntityId++, x: point.x, y: point.y, text, tone, life: 0.7, maxLife: 0.7 })
}

function spawnEnemy(game: GameState, random: () => number) {
  const roll = random()
  let kind: Exclude<EnemyKind, 'boss'> = 'ice'
  if (game.elapsed >= 180) kind = roll < 0.45 ? 'ice' : roll < 0.8 ? 'wind' : 'rock'
  else if (game.elapsed >= 60) kind = roll < 0.7 ? 'ice' : 'wind'
  const stats = ENEMY_STATS[kind]
  const edge = Math.floor(random() * 4)
  const along = random() * WORLD_SIZE
  const offset = stats.radius + 4
  const point = edge === 0 ? { x: along, y: -offset }
    : edge === 1 ? { x: WORLD_SIZE + offset, y: along }
      : edge === 2 ? { x: along, y: WORLD_SIZE + offset }
        : { x: -offset, y: along }
  if (distance(point, game.player) < 120) return
  game.enemies.push({ id: game.nextEntityId++, kind, ...point, ...stats, maxHp: stats.hp, hitFlashFor: 0, enraged: false, attackCooldown: 0 })
}

function spawnBoss(game: GameState) {
  if (game.bossSpawned) return
  game.bossSpawned = true
  game.enemies.push({
    id: game.nextEntityId++, kind: 'boss', x: WORLD_SIZE / 2, y: -54,
    radius: 46, hp: 4000, maxHp: 4000, speed: 30, damage: 20, xp: 0, score: 0,
    hitFlashFor: 0, enraged: false, attackCooldown: 3,
  })
  game.notice = 'boss'
  game.noticeRemaining = 2.5
}

function spawnInterval(elapsed: number): number {
  if (elapsed < 60) return 1.4
  if (elapsed < 180) return 1
  return 0.8
}

function moveEnemy(enemy: Enemy, player: Player, dt: number) {
  const dx = player.x - enemy.x
  const dy = player.y - enemy.y
  const length = Math.hypot(dx, dy)
  if (length > 0) {
    const speed = enemy.kind === 'boss' && enemy.enraged ? 39 : enemy.speed
    enemy.x += dx / length * speed * dt
    enemy.y += dy / length * speed * dt
  }
}

function damagePlayer(game: GameState, damage: number) {
  const player = game.player
  if (player.invulnerableFor > 0 || player.hp <= 0) return
  player.hp = Math.max(0, Math.min(player.maxHp, player.hp - damage))
  player.invulnerableFor = 0.65
  player.hurtFlashFor = 0.22
  addFloatingText(game, { x: player.x, y: player.y - 24 }, `-${damage}`, 'damage')
}

function fireAtTargets(game: GameState) {
  const player = game.player
  const targets = game.enemies
    .filter((enemy) => enemy.hp > 0 && distance(player, enemy) <= player.attackRange)
    .sort((a, b) => distance(player, a) - distance(player, b) || a.id - b.id)
  if (!targets.length) {
    player.attackCooldown = 0
    return
  }
  for (let index = 0; index < player.projectileCount; index++) {
    const target = targets[index] ?? targets[0]
    const dx = target.x - player.x
    const dy = target.y - player.y
    const length = Math.hypot(dx, dy) || 1
    game.projectiles.push({
      id: game.nextEntityId++, targetId: target.id, x: player.x, y: player.y,
      vx: dx / length * 540, vy: dy / length * 540,
      damage: player.damage, radius: 5, life: 1.5,
    })
  }
  player.attackCooldown = player.attackInterval
}

function updateProjectiles(game: GameState, dt: number) {
  const retained: Projectile[] = []
  for (const projectile of game.projectiles) {
    const target = game.enemies.find((enemy) => enemy.id === projectile.targetId)
    if (!target || target.hp <= 0) continue
    const dx = target.x - projectile.x
    const dy = target.y - projectile.y
    const length = Math.hypot(dx, dy) || 1
    projectile.vx = dx / length * 540
    projectile.vy = dy / length * 540
    projectile.x += projectile.vx * dt
    projectile.y += projectile.vy * dt
    projectile.life -= dt
    const hit = game.enemies.find((enemy) => enemy.hp > 0 && distance(projectile, enemy) <= projectile.radius + enemy.radius)
    if (hit) {
      hit.hp = Math.max(0, hit.hp - projectile.damage)
      hit.hitFlashFor = 0.12
      addFloatingText(game, { x: hit.x, y: hit.y - hit.radius }, `-${projectile.damage}`, 'damage')
      if (hit.kind === 'boss') {
        if (hit.hp > 0 && hit.hp <= hit.maxHp / 2 && !hit.enraged) {
          hit.enraged = true
          game.notice = 'enraged'
          game.noticeRemaining = 2.5
          hit.attackCooldown = Math.min(hit.attackCooldown, 4)
        }
      } else if (hit.hp === 0) {
        game.kills += 1
        game.killScore += hit.score
        game.orbs.push({ id: game.nextEntityId++, x: hit.x, y: hit.y, value: hit.xp, radius: 7 })
        addFloatingText(game, { x: hit.x, y: hit.y - 12 }, `+${hit.score}`, 'score')
      }
      continue
    }
    if (projectile.life > 0 && projectile.x >= -30 && projectile.x <= WORLD_SIZE + 30 && projectile.y >= -30 && projectile.y <= WORLD_SIZE + 30) retained.push(projectile)
  }
  game.projectiles = retained
  game.enemies = game.enemies.filter((enemy) => enemy.hp > 0)
}

function updateOrbs(game: GameState, dt: number) {
  const retained: ExperienceOrb[] = []
  for (const orb of game.orbs) {
    const dx = game.player.x - orb.x
    const dy = game.player.y - orb.y
    const length = Math.hypot(dx, dy)
    if (length <= game.player.pickupRadius && length > 0) {
      orb.x += dx / length * 340 * dt
      orb.y += dy / length * 340 * dt
    }
    if (distance(orb, game.player) <= game.player.radius + orb.radius) {
      game.experience += orb.value
    } else {
      retained.push(orb)
    }
  }
  game.orbs = retained
}

function updateBossAttack(game: GameState, boss: Enemy, dt: number) {
  boss.attackCooldown -= dt
  if (game.bossWarning) {
    game.bossWarning.remaining -= dt
    if (game.bossWarning.remaining <= 0) {
      const warning = game.bossWarning
      game.bossWarning = null
      if (distance(game.player, warning) <= warning.radius) damagePlayer(game, 25)
    }
  } else if (boss.attackCooldown <= 0) {
    const warningDuration = boss.enraged ? 0.8 : 1
    game.bossWarning = { x: game.player.x, y: game.player.y, radius: 72, remaining: warningDuration, total: warningDuration }
    boss.attackCooldown = boss.enraged ? 4 : 6
  }
}

function prepareLevelUp(game: GameState, random: () => number) {
  while (game.experience >= experienceForNextLevel(game.level)) {
    game.experience -= experienceForNextLevel(game.level)
    game.level += 1
    const available = UPGRADE_DEFINITIONS.filter(({ id, maxLevel }) => game.upgrades[id] < maxLevel).map(({ id }) => id)
    if (!available.length) {
      game.bonusScore += 200
      continue
    }
    for (let index = available.length - 1; index > 0; index--) {
      const other = Math.floor(random() * (index + 1))
      ;[available[index], available[other]] = [available[other], available[index]]
    }
    game.upgradeChoices = available.slice(0, 3)
    game.phase = 'levelUp'
    return
  }
}

export function chooseUpgrade(game: GameState, id: UpgradeId, random: () => number = Math.random) {
  if (game.phase !== 'levelUp' || !game.upgradeChoices.includes(id)) return false
  const definition = UPGRADE_DEFINITIONS.find((item) => item.id === id)
  if (!definition || game.upgrades[id] >= definition.maxLevel) return false
  game.upgrades[id] += 1
  const player = game.player
  if (id === 'power') player.damage += 4
  if (id === 'haste') player.attackInterval = Math.max(0.4, player.attackInterval - 0.06)
  if (id === 'multishot') player.projectileCount = Math.min(3, player.projectileCount + 1)
  if (id === 'speed') player.speed += 18
  if (id === 'shield') {
    player.maxHp += 20
    player.hp = Math.min(player.maxHp, player.hp + 20)
  }
  if (id === 'magnet') player.pickupRadius += 40
  game.upgradeChoices = []
  game.phase = 'running'
  prepareLevelUp(game, random)
  return true
}

function finishGame(game: GameState, outcome: 'victory' | 'defeat') {
  if (game.finalized) return
  const durationSec = Math.min(600, Math.floor(game.elapsed))
  const base = game.killScore + game.bonusScore
  const finalScore = outcome === 'victory'
    ? base + 2000 + Math.floor(game.player.hp) * 5 + Math.max(0, 600 - durationSec) * 2
    : base + durationSec
  game.phase = outcome
  game.finalized = true
  game.result = {
    outcome, finalScore, durationSec, level: game.level, kills: game.kills,
    bossDefeated: outcome === 'victory', remainingHp: Math.floor(game.player.hp),
  }
  game.upgradeChoices = []
  game.bossWarning = null
}

export function stepGame(game: GameState, input: MoveInput, dt: number, random: () => number = Math.random) {
  if (game.phase !== 'running' || dt <= 0) return
  game.elapsed = Math.min(600, game.elapsed + dt)
  const player = game.player
  player.invulnerableFor = Math.max(0, player.invulnerableFor - dt)
  player.hurtFlashFor = Math.max(0, player.hurtFlashFor - dt)
  game.noticeRemaining = Math.max(0, game.noticeRemaining - dt)
  if (game.noticeRemaining === 0) game.notice = null
  game.floatingTexts.forEach((text) => { text.life -= dt; text.y -= 24 * dt })
  game.floatingTexts = game.floatingTexts.filter((text) => text.life > 0)
  game.enemies.forEach((enemy) => { enemy.hitFlashFor = Math.max(0, enemy.hitFlashFor - dt) })

  const movement = normalizeMovement(input)
  player.x += movement.x * player.speed * dt
  player.y += movement.y * player.speed * dt
  clampPlayer(player)

  if (game.elapsed >= 300) spawnBoss(game)
  else {
    game.spawnCooldown -= dt
    if (game.spawnCooldown <= 0) {
      const alive = game.enemies.filter((enemy) => enemy.kind !== 'boss').length
      if (alive < MAX_ENEMIES) spawnEnemy(game, random)
      game.spawnCooldown = spawnInterval(game.elapsed)
    }
  }

  for (const enemy of game.enemies) {
    moveEnemy(enemy, player, dt)
    if (distance(enemy, player) <= enemy.radius + player.radius) damagePlayer(game, enemy.damage)
  }

  const boss = getBoss(game)
  if (boss) updateBossAttack(game, boss, dt)

  player.attackCooldown -= dt
  if (player.attackCooldown <= 0) fireAtTargets(game)
  updateProjectiles(game, dt)
  updateOrbs(game, dt)

  // Victory deliberately wins ties against death, timeout and level-up.
  if (game.bossSpawned && !game.enemies.some((enemy) => enemy.kind === 'boss')) {
    finishGame(game, 'victory')
  } else if (player.hp <= 0 || game.elapsed >= 600) {
    finishGame(game, 'defeat')
  } else {
    prepareLevelUp(game, random)
  }
}

export function makeBestRecord(result: GameResult): BestRecord {
  return { schemaVersion: 1, bestScore: result.finalScore, bestResult: result.outcome, bestDurationSec: result.durationSec }
}
