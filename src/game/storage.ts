import type { BestRecord } from './engine'

export const BEST_RECORD_KEY = 'boiling-survival-best-v1'

function isBestRecord(value: unknown): value is BestRecord {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return record.schemaVersion === 1
    && typeof record.bestScore === 'number' && Number.isInteger(record.bestScore) && record.bestScore >= 0
    && (record.bestResult === 'victory' || record.bestResult === 'defeat')
    && typeof record.bestDurationSec === 'number' && Number.isInteger(record.bestDurationSec)
    && record.bestDurationSec >= 0 && record.bestDurationSec <= 600
}

export function loadBestRecord(): { record: BestRecord | null; failed: boolean } {
  try {
    const stored = localStorage.getItem(BEST_RECORD_KEY)
    if (stored === null) return { record: null, failed: false }
    const parsed: unknown = JSON.parse(stored)
    return isBestRecord(parsed) ? { record: parsed, failed: false } : { record: null, failed: true }
  } catch {
    return { record: null, failed: true }
  }
}

export function saveBestRecord(record: BestRecord): boolean {
  try {
    localStorage.setItem(BEST_RECORD_KEY, JSON.stringify(record))
    return true
  } catch {
    return false
  }
}
