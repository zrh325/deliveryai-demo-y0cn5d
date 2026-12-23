import { CORES, TOTAL_CORES } from './maze'

export const ROUND_DURATION_MS = 8 * 60 * 1000
const FEEDBACK_DURATION_MS = 3200
const CORE_IDS = new Set(CORES.map((core) => core.id))

export type GamePhase = 'loading' | 'ready' | 'playing' | 'paused' | 'victory' | 'timeout' | 'error'
export type PauseReason = 'manual' | 'focus' | 'pointer'
export type GameError = 'resource' | 'graphics'

export interface FrameEvents {
  collectedIds: string[]
  atExit: boolean
}

export interface GameState {
  phase: GamePhase
  hasStarted: boolean
  remainingMs: number
  collected: string[]
  atExit: boolean
  feedback: 'core' | 'unlocked' | null
  feedbackRemainingMs: number
  feedbackCount: number
  pauseReason: PauseReason | null
  error: GameError | null
}

export type GameAction =
  | { type: 'READY' }
  | { type: 'START' }
  | { type: 'RESUME' }
  | { type: 'PAUSE'; reason: PauseReason }
  | { type: 'FRAME'; deltaMs: number; events: FrameEvents }
  | { type: 'ERROR'; error: GameError }

export const initialGameState: GameState = {
  phase: 'loading',
  hasStarted: false,
  remainingMs: ROUND_DURATION_MS,
  collected: [],
  atExit: false,
  feedback: null,
  feedbackRemainingMs: 0,
  feedbackCount: 0,
  pauseReason: null,
  error: null,
}

function freshRound(): GameState {
  return {
    ...initialGameState,
    phase: 'paused',
    hasStarted: true,
    pauseReason: 'pointer',
  }
}

export function gameReducer(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case 'READY':
      return { ...initialGameState, phase: 'ready' }
    case 'START':
      return freshRound()
    case 'RESUME':
      if (state.phase !== 'paused' || !state.hasStarted) return state
      return { ...state, phase: 'playing', pauseReason: null, feedbackRemainingMs: state.feedbackRemainingMs }
    case 'PAUSE':
      if (state.phase === 'playing') return { ...state, phase: 'paused', pauseReason: action.reason }
      if (state.phase === 'paused' && action.reason === 'pointer') return { ...state, pauseReason: 'pointer' }
      return state
    case 'ERROR':
      return { ...initialGameState, phase: 'error', error: action.error }
    case 'FRAME': {
      if (state.phase !== 'playing') return state

      const newlyCollected = action.events.collectedIds.filter((id) => CORE_IDS.has(id) && !state.collected.includes(id))
      const collected = [...state.collected, ...newlyCollected].slice(0, TOTAL_CORES)
      const collectedCount = collected.length
      const atExit = action.events.atExit

      // Exit contact wins when it happens in the same update that reaches zero.
      if (atExit && collectedCount === TOTAL_CORES && state.remainingMs > 0) {
        return {
          ...state,
          phase: 'victory',
          collected,
          atExit,
          feedback: newlyCollected.length > 0 ? 'unlocked' : state.feedback,
          feedbackCount: collectedCount,
          feedbackRemainingMs: 0,
        }
      }

      const remainingMs = Math.max(0, state.remainingMs - Math.max(0, action.deltaMs))
      if (remainingMs === 0) {
        return {
          ...state,
          phase: 'timeout',
          remainingMs,
          collected,
          atExit,
          feedback: null,
          feedbackRemainingMs: 0,
        }
      }

      const hasNewCore = newlyCollected.length > 0
      const feedbackRemainingMs = hasNewCore
        ? FEEDBACK_DURATION_MS
        : Math.max(0, state.feedbackRemainingMs - Math.max(0, action.deltaMs))
      return {
        ...state,
        remainingMs,
        collected,
        atExit,
        feedback: feedbackRemainingMs > 0
          ? hasNewCore ? (collectedCount === TOTAL_CORES ? 'unlocked' : 'core') : state.feedback
          : null,
        feedbackRemainingMs,
        feedbackCount: hasNewCore ? collectedCount : state.feedbackCount,
      }
    }
    default:
      return state
  }
}

export function formatRemainingTime(remainingMs: number): string {
  const seconds = Math.ceil(Math.max(0, remainingMs) / 1000)
  const minutes = Math.floor(seconds / 60)
  return `${String(minutes).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}
