/**
 * Stuck: someone has been trying a puzzle for a while and getting nowhere, so
 * the game's Hint can be offered (core/hints lights it). Pure: time comes in
 * as arguments.
 *
 * Progress is the game's own count of how solved the board is (cells right,
 * pieces lit). Only a new best for this board counts as getting somewhere:
 * moving pieces around and back isn't. Each new best starts the clock again.
 *
 * How long is too long depends on the puzzle and the person. A sudoku can go
 * minutes between digits and be going fine; Lanterns lights a piece every few
 * turns. So each game has its own pace (`STUCK_PACE`): a first guess, and the
 * shortest and longest wait. Once they've made a few steps on this board, the
 * wait follows their own pace: a few times their usual time between steps,
 * kept within the game's bounds.
 *
 * Only time spent trying counts. Each gap between touches adds at most half a
 * minute, so thinking, a pause, or dozing off with the phone in hand isn't
 * being stuck (dozing off is the moon's job, core/sleepiness). It also takes a
 * number of touches: they're trying, not just looking.
 */

export interface StuckPace {
  /** The wait before any steps on this board tell us their pace. */
  firstMs: number
  /** Their own pace never brings the wait under this… */
  minMs: number
  /** …or over this. */
  maxMs: number
  /** Touches since the last step, at least: they're trying. */
  touches: number
}

/** Per game: how far apart steps come in a normal game of it. */
export const STUCK_PACE = {
  // Pieces light every few turns; a floor rarely takes more than a minute or two.
  lanterns: { firstMs: 75_000, minMs: 45_000, maxMs: 3 * 60_000, touches: 15 },
  // Fewer lights is the only progress, and it comes in jumps.
  dim: { firstMs: 2 * 60_000, minMs: 60_000, maxMs: 4 * 60_000, touches: 15 },
  // A swap is two taps; a tile clicks into place every few swaps.
  hue: { firstMs: 2 * 60_000, minMs: 60_000, maxMs: 4 * 60_000, touches: 12 },
  // Lines solve in bursts with thinking between.
  weave: { firstMs: 3 * 60_000, minMs: 90_000, maxMs: 6 * 60_000, touches: 12 },
  // A digit can take minutes to find, and the hard ones longer.
  nine: { firstMs: 4 * 60_000, minMs: 2 * 60_000, maxMs: 8 * 60_000, touches: 10 },
} as const satisfies Record<string, StuckPace>

/** The wait is this many times their usual time between steps. */
export const PACE_FACTOR = 4
/** Steps on this board before their own pace is used. */
export const PACE_STEPS = 3
/** Steps remembered: recent enough to follow them as the board gets harder. */
const KEEP_STEPS = 8
/** The most one gap between touches adds. */
export const GAP_CAP_MS = 30_000

export interface StuckState {
  /** The board being tracked; a new one starts over. */
  puzzle: string | null
  /** The most solved it has been. */
  best: number | null
  /** Time spent trying since the last new best. */
  tryingMs: number
  /** Touches since the last new best. */
  touches: number
  lastTouchAt: number | null
  /** Trying time each recent step on this board took, oldest first. */
  steps: number[]
}

export const STUCK_START: StuckState = { puzzle: null, best: null, tryingMs: 0, touches: 0, lastTouchAt: null, steps: [] }

/** The board's progress now: a new board starts over; a new best is a step, and starts the clock again. */
export function noteProgress(s: StuckState, puzzle: string, value: number): StuckState {
  if (s.puzzle !== puzzle) return { ...STUCK_START, puzzle, best: value }
  if (s.best !== null && value <= s.best) return s
  // A step that took no trying (a hint, a cascade of lights) says nothing about their pace.
  const steps = s.tryingMs > 0 ? [...s.steps, s.tryingMs].slice(-KEEP_STEPS) : s.steps
  return { ...s, best: value, tryingMs: 0, touches: 0, steps }
}

export function noteTouch(s: StuckState, at: number): StuckState {
  const gap = s.lastTouchAt === null ? 0 : Math.min(GAP_CAP_MS, Math.max(0, at - s.lastTouchAt))
  return { ...s, tryingMs: s.tryingMs + gap, touches: s.touches + 1, lastTouchAt: at }
}

/** Paused, a sheet, the app in the background: the time away isn't trying. */
export function notePause(s: StuckState): StuckState {
  return s.lastTouchAt === null ? s : { ...s, lastTouchAt: null }
}

/** How long without a step counts as stuck, for this game and this person on this board. */
export function stuckAfterMs(s: StuckState, pace: StuckPace): number {
  if (s.steps.length < PACE_STEPS) return pace.firstMs
  const sorted = [...s.steps].sort((a, b) => a - b)
  const median = sorted[Math.floor(sorted.length / 2)]!
  return Math.min(pace.maxMs, Math.max(pace.minMs, median * PACE_FACTOR))
}

export function isStuck(s: StuckState, pace: StuckPace): boolean {
  return s.best !== null && s.tryingMs >= stuckAfterMs(s, pace) && s.touches >= pace.touches
}
