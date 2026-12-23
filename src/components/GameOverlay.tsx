import {
  Diamond,
  DoorOpen,
  Gauge,
  Hourglass,
  LoaderCircle,
  LockKeyhole,
  MousePointer2,
  Move,
  Pause,
  Play,
  RotateCcw,
  Timer,
  TriangleAlert,
  Trophy,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { TOTAL_CORES } from '@/game/maze'
import { formatRemainingTime, type GameState } from '@/game/gameReducer'

interface GameOverlayProps {
  state: GameState
  onStart: () => void
  onResume: () => void
  onRestart: () => void
  onReload: () => void
}

export function GameOverlay({ state, onStart, onResume, onRestart, onReload }: GameOverlayProps) {
  const { t } = useTranslation()
  const count = state.collected.length
  const unlocked = count === TOTAL_CORES
  const showHud = state.hasStarted && state.phase !== 'error'
  const lockedExitHint = state.atExit && !unlocked && state.phase === 'playing'
  const showFeedback = state.phase === 'playing' && state.feedback && state.feedbackRemainingMs > 0

  return (
    <div className="pointer-events-none absolute inset-0 z-10 select-none">
      {showHud && (
        <header className="absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-4 sm:p-6">
          <div className="min-w-0 rounded-2xl border border-white/10 bg-slate-950/75 px-4 py-3 text-white shadow-2xl backdrop-blur-md sm:px-5">
            <div className="mb-2 flex items-center gap-2 text-xs font-bold tracking-wide text-cyan-100/80">
              <Diamond size={13} aria-hidden="true" />
              {t('game.hud.cores', { count })}
            </div>
            <div className="flex gap-1.5" aria-hidden="true">
              {Array.from({ length: TOTAL_CORES }, (_, index) => (
                <span key={index} className={`h-1.5 w-8 rounded-full transition-colors sm:w-12 ${index < count ? 'bg-cyan-300 shadow-[0_0_12px_rgba(103,232,249,.7)]' : 'bg-white/15'}`} />
              ))}
            </div>
          </div>

          <div className={`rounded-2xl border px-4 py-2.5 text-center shadow-2xl backdrop-blur-md sm:px-6 ${state.remainingMs <= 60000 ? 'border-rose-300/40 bg-rose-950/80 text-rose-100' : 'border-white/10 bg-slate-950/75 text-white'}`}>
            <div className="flex items-center justify-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.2em] opacity-60">
              <Timer size={12} aria-hidden="true" />{t('game.hud.time')}
            </div>
            <div data-testid="game-timer" className="font-mono text-2xl font-semibold tabular-nums tracking-wider sm:text-3xl">
              {formatRemainingTime(state.remainingMs)}
            </div>
          </div>

          <div className={`hidden items-center gap-2 rounded-2xl border px-4 py-3 text-sm font-semibold shadow-2xl backdrop-blur-md min-[900px]:flex ${unlocked ? 'border-emerald-300/30 bg-emerald-950/80 text-emerald-100' : 'border-white/10 bg-slate-950/75 text-slate-200'}`}>
            {unlocked ? <DoorOpen size={18} aria-hidden="true" /> : <LockKeyhole size={18} aria-hidden="true" />}
            {t(unlocked ? 'game.hud.exitUnlocked' : 'game.hud.exitLocked')}
          </div>
        </header>
      )}

      {state.phase === 'playing' && (
        <>
          <div className="absolute left-1/2 top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 opacity-80" aria-hidden="true">
            <span className="absolute left-1/2 top-0 h-1.5 w-px -translate-x-1/2 bg-white" />
            <span className="absolute bottom-0 left-1/2 h-1.5 w-px -translate-x-1/2 bg-white" />
            <span className="absolute left-0 top-1/2 h-px w-1.5 -translate-y-1/2 bg-white" />
            <span className="absolute right-0 top-1/2 h-px w-1.5 -translate-y-1/2 bg-white" />
          </div>
          <div className="absolute bottom-5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-white/10 bg-slate-950/65 px-4 py-2 text-[11px] font-medium tracking-wide text-white/70 backdrop-blur-md sm:bottom-6">
            {t('game.controls.title')}
          </div>
        </>
      )}

      {(lockedExitHint || showFeedback) && (
        <div role="status" aria-live="polite" className={`absolute left-1/2 top-[26%] max-w-[calc(100%-2rem)] -translate-x-1/2 rounded-xl border px-5 py-3 text-center text-sm font-semibold text-white shadow-2xl backdrop-blur-lg ${unlocked ? 'border-emerald-200/30 bg-emerald-950/85' : 'border-cyan-200/20 bg-slate-950/85'}`}>
          {lockedExitHint
            ? t('game.feedback.lockedExit', { count: TOTAL_CORES - count })
            : t(state.feedback === 'unlocked' ? 'game.feedback.unlocked' : 'game.feedback.core', { count: state.feedbackCount })}
        </div>
      )}

      {state.phase === 'loading' && (
        <OverlayPanel labelledBy="loading-title">
          <LoaderCircle className="mx-auto animate-spin text-cyan-300" size={40} aria-hidden="true" />
          <h1 id="loading-title" className="mt-5 text-2xl font-bold text-white">{t('game.title')}</h1>
          <p role="status" className="mt-3 text-sm text-slate-300">{t('game.loading')}</p>
          <p className="mt-5 text-xs leading-5 text-slate-400">{t('game.objective')}</p>
        </OverlayPanel>
      )}

      {state.phase === 'ready' && (
        <div className="pointer-events-auto absolute inset-0 flex items-center justify-center overflow-y-auto bg-gradient-to-r from-slate-950/90 via-slate-950/65 to-slate-950/35 p-4 backdrop-blur-[2px] sm:p-8">
          <section aria-labelledby="ready-title" className="w-full max-w-2xl rounded-[2rem] border border-white/15 bg-slate-950/80 p-6 shadow-2xl sm:p-9">
            <div className="flex items-center gap-3 text-[10px] font-bold uppercase tracking-[0.25em] text-cyan-300">
              <span className="h-px w-8 bg-cyan-300" />{t('game.kicker')}
            </div>
            <h1 id="ready-title" className="mt-4 text-4xl font-black tracking-tight text-white sm:text-5xl">{t('game.title')}</h1>
            <p className="mt-5 max-w-xl text-base font-semibold leading-7 text-slate-100 sm:text-lg">{t('game.objective')}</p>
            <p className="mt-2 text-sm leading-6 text-slate-400">{t('game.briefing')}</p>

            <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <ControlItem icon={<Move size={19} />} label={t('game.controls.move')} />
              <ControlItem icon={<MousePointer2 size={19} />} label={t('game.controls.look')} />
              <ControlItem icon={<Gauge size={19} />} label={t('game.controls.sprint')} />
              <ControlItem icon={<Pause size={19} />} label={t('game.controls.pause')} />
            </div>

            <div className="mt-6 flex flex-col gap-4 border-t border-white/10 pt-6 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                <span>{t('game.single')}</span><span>{t('game.fixed')}</span><span>{t('game.visual')}</span>
              </div>
              <Button data-testid="start-game" onClick={onStart} className="h-12 shrink-0 rounded-xl bg-cyan-300 px-6 text-slate-950 shadow-[0_0_28px_rgba(103,232,249,.2)] hover:bg-cyan-200 focus-visible:ring-cyan-200">
                <Play size={18} fill="currentColor" aria-hidden="true" />{t('game.buttons.start')}
              </Button>
            </div>
          </section>
        </div>
      )}

      {state.phase === 'paused' && (
        <OverlayPanel labelledBy="pause-title">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-cyan-200/20 bg-cyan-300/10 text-cyan-200">
            <Pause size={26} aria-hidden="true" />
          </div>
          <h2 id="pause-title" className="mt-5 text-3xl font-bold text-white">{t('game.pause.title')}</h2>
          <p className="mt-3 text-sm text-slate-400">{t('game.pause.description')}</p>
          {state.pauseReason === 'pointer' && <p className="mt-2 text-sm font-medium text-cyan-200">{t('game.pause.pointerHint')}</p>}
          <div className="mt-7 grid gap-3">
            <Button data-testid="resume-game" onClick={onResume} className="h-12 bg-cyan-300 text-slate-950 hover:bg-cyan-200 focus-visible:ring-cyan-200">
              <Play size={18} fill="currentColor" aria-hidden="true" />{t('game.buttons.resume')}
            </Button>
            <Button data-testid="restart-game" onClick={onRestart} variant="ghost" className="h-11 text-slate-300 hover:bg-white/10 hover:text-white">
              <RotateCcw size={17} aria-hidden="true" />{t('game.buttons.restart')}
            </Button>
          </div>
        </OverlayPanel>
      )}

      {(state.phase === 'victory' || state.phase === 'timeout') && (
        <OverlayPanel labelledBy="result-title">
          <div className={`mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border ${state.phase === 'victory' ? 'border-emerald-200/30 bg-emerald-300/10 text-emerald-200' : 'border-rose-200/30 bg-rose-300/10 text-rose-200'}`}>
            {state.phase === 'victory' ? <Trophy size={31} aria-hidden="true" /> : <Hourglass size={30} aria-hidden="true" />}
          </div>
          <h2 id="result-title" className="mt-5 text-3xl font-bold text-white">
            {t(state.phase === 'victory' ? 'game.result.success' : 'game.result.timeout')}
          </h2>
          <p className="mt-3 text-sm text-slate-300">
            {t(state.phase === 'victory' ? 'game.result.successDescription' : 'game.result.timeoutDescription')}
          </p>
          <p className="mt-4 font-mono text-lg font-semibold text-cyan-200">{t('game.result.collected', { count })}</p>
          <Button data-testid="restart-game" onClick={onRestart} className="mt-7 h-12 w-full bg-cyan-300 text-slate-950 hover:bg-cyan-200 focus-visible:ring-cyan-200">
            <RotateCcw size={18} aria-hidden="true" />{t('game.buttons.restart')}
          </Button>
        </OverlayPanel>
      )}

      {state.phase === 'error' && (
        <OverlayPanel labelledBy="error-title">
          <TriangleAlert className="mx-auto text-rose-300" size={42} aria-hidden="true" />
          <h2 id="error-title" className="mt-5 text-2xl font-bold text-white">{t('game.title')}</h2>
          <p role="alert" className="mt-4 text-sm leading-6 text-slate-300">{t(state.error === 'graphics' ? 'game.errors.graphics' : 'game.errors.resource')}</p>
          <Button onClick={onReload} className="mt-7 h-12 w-full bg-rose-300 text-rose-950 hover:bg-rose-200 focus-visible:ring-rose-200">
            <RotateCcw size={18} aria-hidden="true" />{t('game.buttons.reload')}
          </Button>
        </OverlayPanel>
      )}
    </div>
  )
}

function OverlayPanel({ children, labelledBy }: { children: React.ReactNode; labelledBy: string }) {
  return (
    <div className="pointer-events-auto absolute inset-0 flex items-center justify-center overflow-y-auto bg-slate-950/70 p-4 backdrop-blur-md">
      <section role="dialog" aria-modal="true" aria-labelledby={labelledBy} className="w-full max-w-md rounded-[2rem] border border-white/15 bg-slate-950/90 p-7 text-center shadow-2xl sm:p-9">
        {children}
      </section>
    </div>
  )
}

function ControlItem({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <div className="flex min-h-20 flex-col items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.045] px-2 py-3 text-center text-[11px] font-semibold text-slate-200">
      <span className="text-cyan-200" aria-hidden="true">{icon}</span>{label}
    </div>
  )
}
