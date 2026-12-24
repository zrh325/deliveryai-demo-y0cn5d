import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import {
  Accessibility, ArrowLeft, Flame, Gamepad2, Heart, Keyboard,
  Languages, Magnet, Pause, Play, RotateCcw, Shield, Snowflake, Sparkles,
  Trophy, Wind, Zap,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import {
  FIXED_STEP, UPGRADE_DEFINITIONS, chooseUpgrade as applyUpgrade,
  createGame, experienceForNextLevel, formatGameTime, getBoss, makeBestRecord,
  stepGame, type BestRecord, type GameState, type MoveInput, type UpgradeId,
} from '@/game/engine'
import { drawGame } from '@/game/renderer'
import { loadBestRecord, saveBestRecord } from '@/game/storage'

const MOVEMENT_KEYS: Record<string, MoveInput> = {
  KeyW: { x: 0, y: -1 }, ArrowUp: { x: 0, y: -1 },
  KeyS: { x: 0, y: 1 }, ArrowDown: { x: 0, y: 1 },
  KeyA: { x: -1, y: 0 }, ArrowLeft: { x: -1, y: 0 },
  KeyD: { x: 1, y: 0 }, ArrowRight: { x: 1, y: 0 },
}

const UPGRADE_ICONS = { power: Flame, haste: Zap, multishot: Sparkles, speed: Wind, shield: Shield, magnet: Magnet }

function copySnapshot(game: GameState): GameState {
  return { ...game, player: { ...game.player }, enemies: [...game.enemies], upgrades: { ...game.upgrades }, result: game.result ? { ...game.result } : null }
}

function upgradeDescription(t: TFunction, id: UpgradeId, game: GameState): string {
  const player = game.player
  if (id === 'power') return `${t('game.stats.damage')} ${player.damage} → ${player.damage + 4}`
  if (id === 'haste') return `${t('game.stats.interval')} ${player.attackInterval.toFixed(2)}s → ${Math.max(0.4, player.attackInterval - 0.06).toFixed(2)}s`
  if (id === 'multishot') return `${t('game.stats.projectiles')} ${player.projectileCount} → ${player.projectileCount + 1}`
  if (id === 'speed') return `${t('game.stats.speed')} ${player.speed} → ${player.speed + 18}`
  if (id === 'shield') return `${t('game.stats.max_hp')} ${player.maxHp} → ${player.maxHp + 20} · ${t('game.upgrades.shield.heal')}`
  return `${t('game.stats.pickup')} ${player.pickupRadius} → ${player.pickupRadius + 40}`
}

function BestRecordPanel({ record }: { record: BestRecord | null }) {
  const { t } = useTranslation()
  if (!record) return <p className="text-sm text-rice-200/60">{t('game.no_record')}</p>
  return (
    <div className="flex items-end justify-between gap-4">
      <div><p className="text-3xl font-extrabold text-amber-400">{record.bestScore.toLocaleString()}</p><p className="mt-1 text-xs text-rice-200/60">{t('game.best_score')}</p></div>
      <div className="text-right text-xs text-rice-200"><p>{t(`game.${record.bestResult}`)}</p><p className="mt-1">{formatGameTime(record.bestDurationSec)}</p></div>
    </div>
  )
}

interface GameViewProps {
  language: string
  elderly: boolean
  onToggleLanguage: () => void
  onToggleElderly: () => void
  onExit: () => void
}

export function GameView({ language, elderly, onToggleLanguage, onToggleElderly, onExit }: GameViewProps) {
  const { t } = useTranslation()
  const [initialStorage] = useState(loadBestRecord)
  const [best, setBest] = useState<BestRecord | null>(initialStorage.record)
  const [storageFailed, setStorageFailed] = useState(initialStorage.failed)
  const [snapshot, setSnapshot] = useState<GameState | null>(null)
  const [newRecord, setNewRecord] = useState(false)
  const [controls, setControls] = useState<'keyboard' | 'touch'>('keyboard')
  const [confirmAction, setConfirmAction] = useState<'restart' | 'exit' | null>(null)
  const [knob, setKnob] = useState({ x: 0, y: 0 })
  const gameRef = useRef<GameState | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const keysRef = useRef(new Set<string>())
  const joystickRef = useRef({ pointerId: -1, x: 0, y: 0 })
  const bestRef = useRef(best)
  const recordedRoundRef = useRef<number | null>(null)
  const storageWarningShownRef = useRef(initialStorage.failed)
  const confirmActionRef = useRef(confirmAction)
  confirmActionRef.current = confirmAction

  const warnStorage = useCallback(() => {
    if (storageWarningShownRef.current) return
    storageWarningShownRef.current = true
    setStorageFailed(true)
  }, [])

  const recordResult = useCallback((game: GameState) => {
    if (!game.result || recordedRoundRef.current === game.id) return
    recordedRoundRef.current = game.id
    const previous = bestRef.current
    if (!previous || game.result.finalScore > previous.bestScore) {
      const record = makeBestRecord(game.result)
      bestRef.current = record
      setBest(record)
      setNewRecord(true)
      if (!saveBestRecord(record)) warnStorage()
    }
  }, [warnStorage])

  const publish = useCallback(() => {
    const game = gameRef.current
    if (!game) return
    recordResult(game)
    setSnapshot(copySnapshot(game))
  }, [recordResult])

  const resetInput = useCallback(() => {
    keysRef.current.clear()
    joystickRef.current = { pointerId: -1, x: 0, y: 0 }
    setKnob({ x: 0, y: 0 })
  }, [])

  const startGame = useCallback(() => {
    resetInput()
    gameRef.current = createGame()
    recordedRoundRef.current = null
    setNewRecord(false)
    setConfirmAction(null)
    publish()
  }, [publish, resetInput])

  const pause = useCallback(() => {
    resetInput()
    if (gameRef.current?.phase === 'running') {
      gameRef.current.phase = 'paused'
      publish()
    }
  }, [publish, resetInput])

  const resume = useCallback(() => {
    resetInput()
    if (gameRef.current?.phase === 'paused') {
      gameRef.current.phase = 'running'
      setConfirmAction(null)
      publish()
    }
  }, [publish, resetInput])

  const selectUpgrade = useCallback((id: UpgradeId) => {
    if (gameRef.current && applyUpgrade(gameRef.current, id)) {
      resetInput()
      publish()
    }
  }, [publish, resetInput])

  const inRound = snapshot !== null

  useEffect(() => {
    if (!inRound) return
    const canvas = canvasRef.current
    if (!canvas) return
    const context = canvas.getContext('2d')
    if (!context) return
    let animationFrame = 0
    let lastTime = performance.now()
    let lastPublish = 0
    let accumulator = 0

    const resize = () => {
      const bounds = canvas.getBoundingClientRect()
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.max(1, Math.round(bounds.width * ratio))
      canvas.height = Math.max(1, Math.round(bounds.height * ratio))
    }
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    resize()

    const movementInput = (): MoveInput => {
      let x = joystickRef.current.x
      let y = joystickRef.current.y
      keysRef.current.forEach((code) => {
        const movement = MOVEMENT_KEYS[code]
        if (movement) { x += movement.x; y += movement.y }
      })
      return { x, y }
    }

    const frame = (now: number) => {
      const delta = Math.max(0, (now - lastTime) / 1000)
      lastTime = now
      const game = gameRef.current
      if (game) {
        if (game.phase === 'running') {
          accumulator += delta
          while (accumulator >= FIXED_STEP && game.phase === 'running') {
            stepGame(game, movementInput(), FIXED_STEP)
            accumulator -= FIXED_STEP
          }
        } else {
          accumulator = 0
        }
        drawGame(context, game)
        if (now - lastPublish >= 80 || game.phase !== 'running') {
          publish()
          lastPublish = now
        }
      }
      animationFrame = requestAnimationFrame(frame)
    }
    animationFrame = requestAnimationFrame(frame)

    const keyDown = (event: KeyboardEvent) => {
      const game = gameRef.current
      if (!game) return
      if (!event.repeat && (event.code === 'Escape' || event.code === 'KeyP') && confirmActionRef.current === null) {
        if (game.phase === 'running') pause()
        else if (game.phase === 'paused') resume()
        event.preventDefault()
        return
      }
      if (game.phase === 'levelUp' && ['Digit1', 'Digit2', 'Digit3', 'Numpad1', 'Numpad2', 'Numpad3'].includes(event.code)) {
        const index = Number(event.code.slice(-1)) - 1
        const choice = game.upgradeChoices[index]
        if (choice) selectUpgrade(choice)
        event.preventDefault()
        return
      }
      if (MOVEMENT_KEYS[event.code]) {
        if (game.phase === 'running') {
          keysRef.current.add(event.code)
          if (event.code.startsWith('Arrow')) event.preventDefault()
        }
      }
    }
    const keyUp = (event: KeyboardEvent) => {
      keysRef.current.delete(event.code)
      if (MOVEMENT_KEYS[event.code]?.x || MOVEMENT_KEYS[event.code]?.y) {
        if (event.code.startsWith('Arrow') && gameRef.current?.phase === 'running') event.preventDefault()
      }
    }
    const autoPause = () => { resetInput(); pause() }
    const visibilityChange = () => { if (document.hidden) autoPause() }
    window.addEventListener('keydown', keyDown)
    window.addEventListener('keyup', keyUp)
    window.addEventListener('blur', autoPause)
    document.addEventListener('visibilitychange', visibilityChange)
    return () => {
      cancelAnimationFrame(animationFrame)
      observer.disconnect()
      resetInput()
      window.removeEventListener('keydown', keyDown)
      window.removeEventListener('keyup', keyUp)
      window.removeEventListener('blur', autoPause)
      document.removeEventListener('visibilitychange', visibilityChange)
    }
  }, [inRound, pause, publish, resetInput, resume, selectUpgrade])

  const updateJoystick = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (joystickRef.current.pointerId !== event.pointerId) return
    const bounds = event.currentTarget.getBoundingClientRect()
    const dx = event.clientX - (bounds.left + bounds.width / 2)
    const dy = event.clientY - (bounds.top + bounds.height / 2)
    const max = bounds.width * 0.28
    const length = Math.hypot(dx, dy)
    const scale = length > max ? max / length : 1
    const x = dx * scale
    const y = dy * scale
    joystickRef.current.x = x / max
    joystickRef.current.y = y / max
    setKnob({ x, y })
  }

  const joystickDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (gameRef.current?.phase !== 'running') return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    joystickRef.current.pointerId = event.pointerId
    updateJoystick(event)
  }
  const joystickUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (joystickRef.current.pointerId !== event.pointerId) return
    resetInput()
  }

  if (!snapshot) {
    return (
      <div className="min-h-dvh bg-charcoal-900 text-rice-50 paper-noise">
        <GameHeader language={language} elderly={elderly} onToggleLanguage={onToggleLanguage} onToggleElderly={onToggleElderly} onBack={onExit} />
        <main className="mx-auto grid w-full max-w-6xl gap-8 px-5 py-8 sm:px-8 lg:grid-cols-[1.15fr_.85fr] lg:items-center lg:py-14">
          <section>
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs font-bold text-amber-400"><Flame size={15} />{t('game.badge')}</div>
            <h1 className="mt-6 text-4xl font-extrabold leading-tight sm:text-6xl">{t('game.title')}<span className="mt-2 block text-xl font-bold text-chili-100 sm:text-2xl">{t('game.subtitle')}</span></h1>
            <p className="mt-6 max-w-xl text-base leading-8 text-rice-200/80">{t('game.goal')}</p>
            <div className="mt-6 flex flex-wrap gap-2 text-xs font-semibold text-rice-200">
              {[t('game.feature_move'), t('game.feature_upgrade'), t('game.feature_boss')].map((feature) => <span key={feature} className="rounded-full bg-white/5 px-3 py-2">{feature}</span>)}
            </div>
            <Button onClick={startGame} className="mt-8 h-14 min-w-48 rounded-2xl px-8 text-base shadow-float"><Play size={20} fill="currentColor" />{t('game.start')}</Button>
            {storageFailed && <p role="status" className="mt-4 max-w-lg rounded-xl bg-amber-400/10 p-3 text-xs leading-5 text-amber-100">{t('game.storage_error')}</p>}
          </section>
          <aside className="rounded-3xl border border-white/10 bg-white/[.06] p-5 shadow-float backdrop-blur sm:p-6">
            <div className="flex rounded-xl bg-charcoal-900/60 p-1">
              <button onClick={() => setControls('keyboard')} className={`flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg px-3 text-sm font-bold ${controls === 'keyboard' ? 'bg-rice-100 text-charcoal-900' : 'text-rice-200'}`}><Keyboard size={17} />{t('game.keyboard')}</button>
              <button onClick={() => setControls('touch')} className={`flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg px-3 text-sm font-bold ${controls === 'touch' ? 'bg-rice-100 text-charcoal-900' : 'text-rice-200'}`}><Gamepad2 size={17} />{t('game.touch')}</button>
            </div>
            <div className="mt-5 rounded-2xl bg-charcoal-900/50 p-5">
              <p className="font-bold text-amber-400">{controls === 'keyboard' ? t('game.keyboard_title') : t('game.touch_title')}</p>
              <p className="mt-2 text-sm leading-7 text-rice-200">{controls === 'keyboard' ? t('game.keyboard_desc') : t('game.touch_desc')}</p>
              <p className="mt-3 text-xs leading-5 text-rice-200/60">{t('game.auto_attack')}</p>
            </div>
            <div className="mt-5 rounded-2xl border border-amber-400/20 bg-amber-400/5 p-5"><div className="mb-4 flex items-center gap-2 text-sm font-bold"><Trophy size={17} className="text-amber-400" />{t('game.local_best')}</div><BestRecordPanel record={best} /></div>
            <div className="mt-5 flex items-center gap-3 text-xs leading-5 text-rice-200/60"><Snowflake size={22} className="shrink-0 text-chili-100" /><p>{t('game.boss_hint')}</p></div>
          </aside>
        </main>
      </div>
    )
  }

  const game = snapshot
  const player = game.player
  const boss = getBoss(game)
  const neededExperience = experienceForNextLevel(game.level)
  const currentScore = game.killScore + game.bonusScore
  const result = game.result

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-charcoal-900 text-rice-50">
      <GameHeader language={language} elderly={elderly} onToggleLanguage={onToggleLanguage} onToggleElderly={onToggleElderly} />
      <main className="mx-auto grid w-full max-w-6xl min-h-0 flex-1 gap-4 overflow-y-auto p-2 sm:p-3 lg:grid-cols-[minmax(0,720px)_240px] lg:justify-center lg:overflow-hidden">
        <section className="mx-auto flex w-full min-w-0 flex-col">
          <div className="grid shrink-0 grid-cols-[1.2fr_1.2fr_1fr_1fr_auto] items-center gap-2 rounded-2xl border border-white/10 bg-white/[.06] px-3 py-2 text-xs sm:gap-4 sm:px-4">
            <div><div className="flex items-center gap-1 text-rice-200/60"><Heart size={12} />{t('game.hp')}</div><p className="mt-1 whitespace-nowrap font-bold"><span aria-label={t('game.hp')}>{Math.ceil(player.hp)}</span><span className="text-rice-200/40"> / {player.maxHp}</span></p><div className="mt-1 h-1 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-chili-500" style={{ width: `${player.hp / player.maxHp * 100}%` }} /></div></div>
            <div><div className="flex items-center gap-1 text-rice-200/60"><Sparkles size={12} />{t('game.level', { level: game.level })}</div><p className="mt-1 font-bold">{game.experience} / {neededExperience} XP</p><div className="mt-1 h-1 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-amber-400" style={{ width: `${Math.min(100, game.experience / neededExperience * 100)}%` }} /></div></div>
            <div><p className="text-rice-200/60">{t('game.score')}</p><p className="mt-1 font-bold text-amber-400">{currentScore}</p></div>
            <div><p className="text-rice-200/60">{t('game.time')}</p><time aria-label={t('game.time')} className="mt-1 block font-bold tabular-nums">{formatGameTime(game.elapsed)}</time></div>
            <Button variant="ghost" size="icon" onClick={pause} disabled={game.phase !== 'running'} className="h-11 w-11 text-rice-50 hover:bg-white/10" aria-label={t('game.pause')}><Pause size={19} /></Button>
          </div>
          {boss && <div className="mt-2 shrink-0 rounded-xl border border-chili-100/20 bg-chili-500/10 px-3 py-2"><div className="flex justify-between gap-3 text-xs font-bold"><span>{t('game.boss_name')}{boss.enraged ? ` · ${t('game.enraged')}` : ''}</span><span>{Math.ceil(boss.hp)} / {boss.maxHp}</span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-black/30"><div className="h-full bg-chili-100" style={{ width: `${boss.hp / boss.maxHp * 100}%` }} /></div></div>}
          <div className="relative mx-auto mt-2 aspect-square w-full max-w-[min(720px,calc(100dvh-16rem))] shrink-0 overflow-hidden rounded-2xl border-2 border-amber-400/30 bg-charcoal-900 shadow-float">
            <canvas ref={canvasRef} className="block h-full w-full" role="img" aria-label={t('game.arena')} />
            {game.notice && <div role="status" className="pointer-events-none absolute left-1/2 top-4 w-max max-w-[90%] -translate-x-1/2 rounded-full border border-amber-400/40 bg-charcoal-900/90 px-4 py-2 text-center text-xs font-bold text-amber-100 shadow-float sm:text-sm">{t(`game.notice_${game.notice}`)}</div>}
            {player.invulnerableFor > 0 && <span className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-white/85 px-2 py-1 text-[10px] font-bold text-charcoal-900">{t('game.invulnerable')}</span>}
          </div>
          <div className="mt-2 flex shrink-0 items-center justify-between gap-3 lg:hidden">
            <p className="hidden max-w-40 text-[10px] leading-4 text-rice-200/60 min-[380px]:block">{t('game.touch_desc')}</p>
            <div
              className="relative ml-auto h-28 w-28 shrink-0 touch-none select-none rounded-full border-2 border-rice-200/20 bg-white/[.07] shadow-inner"
              role="application" aria-label={t('game.joystick')}
              onPointerDown={joystickDown} onPointerMove={updateJoystick} onPointerUp={joystickUp} onPointerCancel={joystickUp} onLostPointerCapture={joystickUp}
            >
              <span className="absolute left-1/2 top-2 h-2 w-2 -translate-x-1/2 rounded-full bg-rice-200/30" /><span className="absolute bottom-2 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-rice-200/30" />
              <span className="absolute left-1/2 top-1/2 flex h-12 w-12 items-center justify-center rounded-full border border-amber-400/50 bg-amber-400/80 text-charcoal-900 shadow-lg" style={{ transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))` }}><Gamepad2 size={20} /></span>
            </div>
          </div>
        </section>
        <aside className="hidden min-h-0 flex-col gap-3 lg:flex">
          <div className="rounded-2xl border border-white/10 bg-white/[.06] p-4"><div className="flex items-center gap-2 text-sm font-bold text-amber-400"><Keyboard size={16} />{t('game.keyboard_title')}</div><p className="mt-2 text-xs leading-5 text-rice-200/60">WASD / ↑↓←→<br />Esc / P · {t('game.pause')}</p></div>
          <div className="min-h-0 overflow-y-auto rounded-2xl border border-white/10 bg-white/[.06] p-4"><p className="text-sm font-bold">{t('game.build')}</p><div className="mt-3 space-y-2">{UPGRADE_DEFINITIONS.map(({ id, maxLevel }) => { const Icon = UPGRADE_ICONS[id]; return <div key={id} className="flex items-center gap-2 rounded-xl bg-black/15 p-2 text-xs"><Icon size={15} className="shrink-0 text-amber-400" /><span className="min-w-0 flex-1 truncate">{t(`game.upgrades.${id}.name`)}</span><span className="font-bold">{game.upgrades[id]}/{maxLevel}</span></div> })}</div></div>
          <div className="rounded-2xl border border-amber-400/20 bg-amber-400/5 p-4 text-xs"><div className="flex items-center gap-2 font-bold text-amber-400"><Trophy size={15} />{t('game.local_best')}</div><div className="mt-3"><BestRecordPanel record={best} /></div></div>
        </aside>
      </main>
      {storageFailed && <p role="status" className="absolute bottom-2 left-2 z-10 hidden max-w-sm rounded-xl bg-amber-100 p-3 text-xs text-charcoal-900 shadow-float lg:block">{t('game.storage_error')}</p>}

      <Dialog open={game.phase === 'levelUp'} onOpenChange={() => undefined}>
        <DialogContent showClose={false} title={t('game.level_up')} className="md:max-w-3xl">
          <p className="mt-2 text-sm text-charcoal-500">{t('game.level_up_desc', { level: game.level })}</p>
          <div className="mt-5 grid gap-3 md:grid-cols-3">{game.upgradeChoices.map((id, index) => { const Icon = UPGRADE_ICONS[id]; return (
            <button key={id} onClick={() => selectUpgrade(id)} aria-label={`${index + 1}. ${t(`game.upgrades.${id}.name`)}`} aria-keyshortcuts={String(index + 1)} className="min-h-40 rounded-2xl border-2 border-charcoal-900/10 bg-white p-4 text-left shadow-sm transition hover:-translate-y-1 hover:border-chili-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chili-500">
              <div className="flex items-start justify-between"><span className="rounded-xl bg-chili-50 p-2 text-chili-500"><Icon size={22} /></span><kbd className="rounded-md bg-rice-100 px-2 py-1 text-xs text-charcoal-500">{index + 1}</kbd></div>
              <p className="mt-4 font-extrabold text-charcoal-900">{t(`game.upgrades.${id}.name`)}</p><p className="mt-1 text-xs font-semibold text-chili-600">Lv.{game.upgrades[id]} → Lv.{game.upgrades[id] + 1}</p><p className="mt-3 text-sm leading-6 text-charcoal-500">{upgradeDescription(t, id, game)}</p>
            </button>
          ) })}</div>
        </DialogContent>
      </Dialog>

      <Dialog open={game.phase === 'paused'} onOpenChange={() => undefined}>
        <DialogContent showClose={false} title={confirmAction ? t('game.confirm_title') : t('game.paused')}>
          {!confirmAction ? <>
            <p className="mt-2 text-sm text-charcoal-500">{t('game.paused_desc')}</p>
            <div className="mt-6 grid gap-3"><Button onClick={resume}><Play size={18} />{t('game.resume')}</Button><Button variant="outline" onClick={() => setConfirmAction('restart')}><RotateCcw size={17} />{t('game.restart')}</Button><Button variant="ghost" onClick={() => setConfirmAction('exit')}><ArrowLeft size={17} />{t('game.exit')}</Button></div>
            <p className="mt-5 rounded-xl bg-rice-100 p-3 text-xs leading-5 text-charcoal-500">{t('game.keyboard_desc')}</p>
          </> : <>
            <p className="mt-3 text-sm leading-6 text-charcoal-500">{confirmAction === 'restart' ? t('game.confirm_restart') : t('game.confirm_exit')}</p>
            <div className="mt-6 grid grid-cols-2 gap-3"><Button variant="outline" onClick={() => setConfirmAction(null)}>{t('game.cancel')}</Button><Button onClick={confirmAction === 'restart' ? startGame : onExit}>{t('game.confirm')}</Button></div>
          </>}
        </DialogContent>
      </Dialog>

      <Dialog open={game.phase === 'victory' || game.phase === 'defeat'} onOpenChange={() => undefined}>
        <DialogContent showClose={false} title={result ? t(`game.${result.outcome}`) : t('game.result')}>
          {result && <>
            <div className={`mt-4 rounded-2xl p-5 text-center ${result.outcome === 'victory' ? 'bg-amber-100' : 'bg-rice-100'}`}>
              {result.outcome === 'victory' ? <Trophy className="mx-auto text-amber-500" size={36} /> : <Flame className="mx-auto text-chili-500" size={36} />}
              {newRecord && <p className="mt-3 font-extrabold text-chili-600">{t('game.new_record')}</p>}
              <p className="mt-3 text-4xl font-extrabold text-charcoal-900">{result.finalScore.toLocaleString()}</p><p className="mt-1 text-xs text-charcoal-500">{t('game.final_score')}</p>
              {result.outcome === 'defeat' && result.durationSec >= 600 && <p className="mt-3 text-xs leading-5 text-charcoal-500">{t('game.timeout')}</p>}
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-xl bg-rice-100 p-3"><dt className="text-xs text-charcoal-500">{t('game.time')}</dt><dd className="mt-1 font-bold">{formatGameTime(result.durationSec)}</dd></div>
              <div className="rounded-xl bg-rice-100 p-3"><dt className="text-xs text-charcoal-500">{t('game.result_level')}</dt><dd className="mt-1 font-bold">{result.level}</dd></div>
              <div className="rounded-xl bg-rice-100 p-3"><dt className="text-xs text-charcoal-500">{t('game.kills')}</dt><dd className="mt-1 font-bold">{result.kills}</dd></div>
              <div className="rounded-xl bg-rice-100 p-3"><dt className="text-xs text-charcoal-500">{t('game.boss_defeated')}</dt><dd className="mt-1 font-bold">{t(result.bossDefeated ? 'game.yes' : 'game.no')}</dd></div>
            </dl>
            <div className="mt-4 rounded-xl border border-amber-400/30 bg-amber-100/50 p-4 text-charcoal-900"><p className="mb-2 text-xs font-bold">{t('game.local_best')}</p>{best ? <div className="flex justify-between text-sm"><span className="font-extrabold">{best.bestScore.toLocaleString()}</span><span>{t(`game.${best.bestResult}`)} · {formatGameTime(best.bestDurationSec)}</span></div> : <p className="text-sm">{t('game.no_record')}</p>}</div>
            {storageFailed && <p role="status" className="mt-3 text-xs leading-5 text-chili-600">{t('game.storage_error')}</p>}
            <div className="mt-5 grid gap-3"><Button onClick={startGame}><RotateCcw size={18} />{t('game.play_again')}</Button><Button variant="ghost" onClick={onExit}><ArrowLeft size={17} />{t('game.exit')}</Button></div>
          </>}
        </DialogContent>
      </Dialog>
    </div>
  )
}

function GameHeader({ language, elderly, onToggleLanguage, onToggleElderly, onBack }: { language: string; elderly: boolean; onToggleLanguage: () => void; onToggleElderly: () => void; onBack?: () => void }) {
  const { t } = useTranslation()
  return <header className="z-10 flex h-14 shrink-0 items-center gap-2 border-b border-white/10 bg-charcoal-900/95 px-3 sm:px-5">
    {onBack && <Button variant="ghost" size="icon" onClick={onBack} className="h-11 w-11 text-rice-100 hover:bg-white/10" aria-label={t('game.back')}><ArrowLeft size={19} /></Button>}
    <div className="flex min-w-0 items-center gap-2"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-chili-500 text-white"><Flame size={20} /></span><div className="min-w-0"><p className="truncate text-sm font-extrabold">{t('game.title')}</p><p className="hidden text-[10px] text-rice-200/40 sm:block">BOILING SURVIVAL</p></div></div>
    <div className="ml-auto flex gap-2"><Button variant="ghost" size="icon" onClick={onToggleElderly} className="h-11 w-11 text-rice-100 hover:bg-white/10" aria-label={elderly ? t('game.regular_mode') : t('game.elderly_mode')}><Accessibility size={18} className={elderly ? 'text-amber-400' : ''} /></Button><Button variant="ghost" size="sm" onClick={onToggleLanguage} className="h-11 text-rice-100 hover:bg-white/10" aria-label={t('common.aria_lang')}><Languages size={17} />{language === 'zh' ? 'EN' : '中'}</Button></div>
  </header>
}
