import { useCallback, useEffect, useReducer, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { GameOverlay } from '@/components/GameOverlay'
import { MazeEngine } from '@/game/MazeEngine'
import { gameReducer, initialGameState, type FrameEvents, type GameError, type PauseReason } from '@/game/gameReducer'

interface EngineCallbacks {
  onReady: () => void
  onError: (error: GameError) => void
  onFrame: (deltaMs: number, events: FrameEvents) => void
  onPause: (reason: PauseReason) => void
  onControlAcquired: () => void
}

export default function App() {
  const { t, i18n } = useTranslation()
  const [state, dispatch] = useReducer(gameReducer, initialGameState)
  const hostRef = useRef<HTMLDivElement>(null)
  const engineRef = useRef<MazeEngine | null>(null)
  const callbacksRef = useRef<EngineCallbacks | null>(null)

  callbacksRef.current = {
    onReady: () => dispatch({ type: 'READY' }),
    onError: (error) => dispatch({ type: 'ERROR', error }),
    onFrame: (deltaMs, events) => dispatch({ type: 'FRAME', deltaMs, events }),
    onPause: (reason) => dispatch({ type: 'PAUSE', reason }),
    onControlAcquired: () => dispatch({ type: 'RESUME' }),
  }

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let cancelled = false
    const initializationFrame = requestAnimationFrame(() => {
      if (cancelled) return
      try {
        engineRef.current = new MazeEngine(host, {
          onReady: () => callbacksRef.current?.onReady(),
          onError: (error) => callbacksRef.current?.onError(error),
          onFrame: (deltaMs, events) => callbacksRef.current?.onFrame(deltaMs, events),
          onPause: (reason) => callbacksRef.current?.onPause(reason),
          onControlAcquired: () => callbacksRef.current?.onControlAcquired(),
        })
      } catch {
        host.replaceChildren()
        dispatch({ type: 'ERROR', error: 'graphics' })
      }
    })
    return () => {
      cancelled = true
      cancelAnimationFrame(initializationFrame)
      engineRef.current?.dispose()
      engineRef.current = null
    }
  }, [])

  useEffect(() => {
    const engine = engineRef.current
    if (!engine) return
    engine.setPhase(state.phase)
    engine.setCollected(state.collected)
    if (state.phase === 'victory' || state.phase === 'timeout' || state.phase === 'error') engine.releaseControl()
  }, [state.phase, state.collected])

  useEffect(() => {
    document.documentElement.lang = i18n.language === 'zh' ? 'zh-CN' : 'en'
    document.title = t('game.title')
    document.querySelector('meta[name="description"]')?.setAttribute('content', t('game.meta'))
  }, [i18n.language, t])

  const startRound = useCallback(() => {
    const engine = engineRef.current
    if (!engine) return
    engine.reset()
    engine.setPhase('paused')
    dispatch({ type: 'START' })
    engine.requestControl()
  }, [])

  const resumeRound = useCallback(() => {
    const engine = engineRef.current
    if (!engine) return
    engine.setPhase('paused')
    dispatch({ type: 'PAUSE', reason: 'pointer' })
    engine.requestControl()
  }, [])

  return (
    <main className="fixed inset-0 overflow-hidden bg-slate-950">
      <div ref={hostRef} className="absolute inset-0" />
      <GameOverlay
        state={state}
        onStart={startRound}
        onResume={resumeRound}
        onRestart={startRound}
        onReload={() => window.location.reload()}
      />
    </main>
  )
}
