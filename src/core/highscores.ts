import type { GameId } from './games/catalog'

export type ScoreDirection = 'higher' | 'lower'

export interface HighScoreSpec {
  readonly mode: ScoreDirection
  /**
   * `record`: the best one round has done ("Best · 12 lines").
   * `total`: a running count across rounds ("12 puzzles solved"), never called a best.
   */
  readonly kind: 'record' | 'total'
  /** The game's own unit, plural and singular. */
  readonly unit: string
  readonly unitSingular: string
}

export interface HighScoreEntry {
  readonly value: number
  readonly updatedAt: number
}

/**
 * Keyed by game, or `game:variant` for games whose boards differ in size
 * (Drift 3×3 and 4×4), so one size's record never
 * stands for another's.
 */
export type HighScoreTable = Partial<Record<string, HighScoreEntry>>

export const scoreKey = (gameId: GameId, variant?: string): string => (variant ? `${gameId}:${variant}` : gameId)

export const EMPTY_HIGH_SCORES: HighScoreTable = {}

/**
 * Canonical personal-best definition for all 14 games.
 * Keeps every game's record authentic (e.g. fewer moves in 15-puzzle,
 * higher score in 2048/Breakout/Cascade, longest rally in Pong).
 */
export const HIGH_SCORE_SPECS: Record<GameId, HighScoreSpec> = {
  kumiko: { mode: 'higher', kind: 'record', unit: 'knots', unitSingular: 'knot' },
  settle: { mode: 'higher', kind: 'record', unit: 'lines', unitSingular: 'line' },
  cascade: { mode: 'higher', kind: 'record', unit: 'points', unitSingular: 'point' },
  hue: { mode: 'lower', kind: 'record', unit: 'moves', unitSingular: 'move' },
  thread: { mode: 'higher', kind: 'total', unit: 'puzzles solved', unitSingular: 'puzzle solved' },
  kindle: { mode: 'higher', kind: 'record', unit: 'points', unitSingular: 'point' },
  pond: { mode: 'higher', kind: 'record', unit: 'paintings', unitSingular: 'painting' },
  drift: { mode: 'lower', kind: 'record', unit: 'moves', unitSingular: 'move' },
  nine: { mode: 'higher', kind: 'total', unit: 'puzzles solved', unitSingular: 'puzzle solved' },
  weave: { mode: 'higher', kind: 'total', unit: 'pictures woven', unitSingular: 'picture woven' },
  dim: { mode: 'higher', kind: 'total', unit: 'boards cleared', unitSingular: 'board cleared' },
  lanterns: { mode: 'higher', kind: 'record', unit: 'floors', unitSingular: 'floor' },
  rally: { mode: 'higher', kind: 'record', unit: 'hits', unitSingular: 'hit' },
  chime: { mode: 'higher', kind: 'record', unit: 'points', unitSingular: 'point' },
}

export function isBetterScore(gameId: GameId, candidate: number, currentBest: number | null): boolean {
  if (!Number.isFinite(candidate) || candidate <= 0) return false
  const clean = Math.floor(candidate)
  if (clean <= 0) return false
  if (currentBest === null) return true
  const spec = HIGH_SCORE_SPECS[gameId]
  return spec.mode === 'higher' ? clean > currentBest : clean < currentBest
}

export function bestFor(table: HighScoreTable, gameId: GameId, variant?: string): number | null {
  const entry = table[scoreKey(gameId, variant)]
  return entry && Number.isFinite(entry.value) && entry.value > 0 ? entry.value : null
}

/** The record set most recently in any size of a game (for Play's tiles). */
export function latestBest(table: HighScoreTable, gameId: GameId): number | null {
  let latest: HighScoreEntry | null = null
  for (const [key, entry] of Object.entries(table)) {
    if (!entry || !(key === gameId || key.startsWith(`${gameId}:`))) continue
    if (!Number.isFinite(entry.value) || entry.value <= 0) continue
    if (!latest || entry.updatedAt > latest.updatedAt) latest = entry
  }
  return latest ? latest.value : null
}

export function recordScore(
  table: HighScoreTable,
  gameId: GameId,
  candidate: number,
  nowMs: number,
  variant?: string,
): { table: HighScoreTable; isNewBest: boolean; best: number | null } {
  const current = bestFor(table, gameId, variant)
  if (!isBetterScore(gameId, candidate, current)) {
    return { table, isNewBest: false, best: current }
  }
  const value = Math.floor(candidate)
  return {
    table: {
      ...table,
      [scoreKey(gameId, variant)]: { value, updatedAt: nowMs },
    },
    isNewBest: true,
    best: value,
  }
}

function formatNumber(n: number): string {
  return Math.floor(n).toLocaleString('en-US')
}

/** A value in the game's own unit: "1 line", "12 lines", "2,048 points". */
export function formatScoreValue(gameId: GameId, value: number): string {
  const spec = HIGH_SCORE_SPECS[gameId]
  const n = Math.floor(value)
  return `${formatNumber(n)} ${n === 1 ? spec.unitSingular : spec.unit}`
}

/**
 * The one way a game's best is said, everywhere: "Best · 12 lines" for a
 * record ("New best · 12 lines" when it was just set), and the plain count for
 * a running total ("12 puzzles solved"), which is never "new".
 */
export function describeBest(gameId: GameId, value: number, isNew = false): string {
  const text = formatScoreValue(gameId, value)
  if (HIGH_SCORE_SPECS[gameId].kind === 'total') return text
  return `${isNew ? 'New best' : 'Best'} · ${text}`
}
