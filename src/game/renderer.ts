import { WORLD_SIZE, getBoss, type Enemy, type GameState } from './engine'

const TAU = Math.PI * 2

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, fill: string) {
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, TAU)
  ctx.fillStyle = fill
  ctx.fill()
}

function polygon(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, sides: number, fill: string, rotation = 0) {
  ctx.beginPath()
  for (let index = 0; index < sides; index++) {
    const angle = rotation + index * TAU / sides
    const px = x + Math.cos(angle) * radius
    const py = y + Math.sin(angle) * radius
    if (index === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
}

function drawEnemy(ctx: CanvasRenderingContext2D, enemy: Enemy) {
  const fill = enemy.hitFlashFor > 0 ? '#fffdf8' : enemy.kind === 'ice' ? '#a8dff0' : enemy.kind === 'wind' ? '#d5f0df' : enemy.kind === 'rock' ? '#b6aa9b' : enemy.enraged ? '#e13b2b' : '#77b9d2'
  ctx.save()
  ctx.translate(enemy.x, enemy.y)
  if (enemy.kind === 'ice') {
    circle(ctx, 0, 0, enemy.radius, fill)
    ctx.strokeStyle = '#315c70'
    ctx.lineWidth = 2
    for (let index = 0; index < 3; index++) {
      ctx.rotate(Math.PI / 3)
      ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(9, 0); ctx.stroke()
    }
  } else if (enemy.kind === 'wind') {
    polygon(ctx, 0, 0, enemy.radius, 3, fill, -Math.PI / 2)
    ctx.strokeStyle = '#315c50'; ctx.lineWidth = 2
    ctx.beginPath(); ctx.arc(0, 1, 7, 0, Math.PI * 1.6); ctx.stroke()
  } else if (enemy.kind === 'rock') {
    polygon(ctx, 0, 0, enemy.radius, 6, fill, Math.PI / 6)
    ctx.strokeStyle = '#5f5b55'; ctx.lineWidth = 3
    ctx.beginPath(); ctx.moveTo(-9, -8); ctx.lineTo(1, 1); ctx.lineTo(-5, 12); ctx.moveTo(1, 1); ctx.lineTo(12, -5); ctx.stroke()
  } else {
    circle(ctx, 0, 0, enemy.radius + 7, enemy.enraged ? '#ffddd8' : '#d7eef5')
    circle(ctx, 0, 0, enemy.radius, fill)
    ctx.fillStyle = '#211f1c'
    ctx.fillRect(-34, -20, 68, 37)
    ctx.beginPath(); ctx.ellipse(0, -20, 34, 10, 0, 0, TAU); ctx.fill()
    ctx.fillStyle = '#f5b83f'
    ctx.fillRect(-25, -48, 8, 19); ctx.fillRect(-4, -55, 8, 26); ctx.fillRect(17, -48, 8, 19)
    ctx.fillStyle = '#fffdf8'
    ctx.font = 'bold 25px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('!', 0, 0)
    if (enemy.enraged) {
      ctx.strokeStyle = '#fff2c7'; ctx.lineWidth = 3; ctx.setLineDash([7, 6])
      ctx.beginPath(); ctx.arc(0, 0, enemy.radius + 12, 0, TAU); ctx.stroke()
    }
  }
  ctx.restore()
  if (enemy.kind !== 'boss' && enemy.hp < enemy.maxHp) {
    ctx.fillStyle = '#211f1c'; ctx.fillRect(enemy.x - 18, enemy.y - enemy.radius - 10, 36, 4)
    ctx.fillStyle = '#f5b83f'; ctx.fillRect(enemy.x - 18, enemy.y - enemy.radius - 10, 36 * enemy.hp / enemy.maxHp, 4)
  }
}

function drawPlayer(ctx: CanvasRenderingContext2D, game: GameState) {
  const { player } = game
  ctx.save()
  ctx.translate(player.x, player.y)
  if (player.invulnerableFor > 0) {
    ctx.strokeStyle = '#fff2c7'; ctx.lineWidth = 3; ctx.setLineDash([5, 4])
    ctx.beginPath(); ctx.arc(0, 0, player.radius + 9, 0, TAU); ctx.stroke()
  }
  const fill = player.hurtFlashFor > 0 ? '#fffdf8' : '#f5b83f'
  ctx.beginPath()
  ctx.moveTo(0, -27); ctx.bezierCurveTo(15, -12, 24, 0, 17, 15)
  ctx.bezierCurveTo(10, 30, -12, 29, -19, 14); ctx.bezierCurveTo(-26, -2, -9, -11, 0, -27)
  ctx.fillStyle = fill; ctx.fill()
  ctx.beginPath(); ctx.moveTo(1, -7); ctx.quadraticCurveTo(13, 8, 4, 18); ctx.quadraticCurveTo(-8, 14, 1, -7)
  ctx.fillStyle = '#e13b2b'; ctx.fill()
  circle(ctx, -6, 5, 2, '#211f1c'); circle(ctx, 7, 5, 2, '#211f1c')
  ctx.restore()
}

export function drawGame(ctx: CanvasRenderingContext2D, game: GameState) {
  const scaleX = ctx.canvas.width / WORLD_SIZE
  const scaleY = ctx.canvas.height / WORLD_SIZE
  ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0)
  ctx.fillStyle = '#292522'
  ctx.fillRect(0, 0, WORLD_SIZE, WORLD_SIZE)

  ctx.strokeStyle = 'rgba(243,230,208,.055)'
  ctx.lineWidth = 1
  for (let coordinate = 0; coordinate <= WORLD_SIZE; coordinate += 60) {
    ctx.beginPath(); ctx.moveTo(coordinate, 0); ctx.lineTo(coordinate, WORLD_SIZE); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(0, coordinate); ctx.lineTo(WORLD_SIZE, coordinate); ctx.stroke()
  }
  ctx.strokeStyle = 'rgba(245,184,63,.24)'; ctx.lineWidth = 5; ctx.strokeRect(3, 3, WORLD_SIZE - 6, WORLD_SIZE - 6)

  if (game.bossWarning) {
    const warning = game.bossWarning
    ctx.fillStyle = 'rgba(225,59,43,.23)'
    ctx.beginPath(); ctx.arc(warning.x, warning.y, warning.radius, 0, TAU); ctx.fill()
    ctx.strokeStyle = '#fff2c7'; ctx.lineWidth = 4; ctx.setLineDash([12, 8])
    ctx.beginPath(); ctx.arc(warning.x, warning.y, warning.radius, 0, TAU); ctx.stroke(); ctx.setLineDash([])
    ctx.fillStyle = '#fffdf8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = 'bold 28px sans-serif'
    ctx.fillText(`! ${Math.max(0, warning.remaining).toFixed(1)}`, warning.x, warning.y)
  }

  for (const orb of game.orbs) {
    polygon(ctx, orb.x, orb.y, orb.radius + 2, 4, '#f5b83f', Math.PI / 4)
    circle(ctx, orb.x, orb.y, 2.5, '#fffdf8')
  }
  for (const enemy of game.enemies) drawEnemy(ctx, enemy)
  for (const projectile of game.projectiles) {
    ctx.strokeStyle = 'rgba(245,184,63,.45)'; ctx.lineWidth = 4
    ctx.beginPath(); ctx.moveTo(projectile.x - projectile.vx * 0.018, projectile.y - projectile.vy * 0.018); ctx.lineTo(projectile.x, projectile.y); ctx.stroke()
    circle(ctx, projectile.x, projectile.y, projectile.radius, '#fff2c7')
  }
  drawPlayer(ctx, game)

  for (const text of game.floatingTexts) {
    ctx.globalAlpha = Math.max(0, text.life / text.maxLife)
    ctx.fillStyle = text.tone === 'score' ? '#f5b83f' : text.tone === 'heal' ? '#d5f0df' : '#fffdf8'
    ctx.font = 'bold 16px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(text.text, text.x, text.y)
  }
  ctx.globalAlpha = 1

  const boss = getBoss(game)
  if (boss && boss.enraged) {
    ctx.strokeStyle = 'rgba(225,59,43,.35)'; ctx.lineWidth = 12; ctx.strokeRect(6, 6, WORLD_SIZE - 12, WORLD_SIZE - 12)
  }
}
