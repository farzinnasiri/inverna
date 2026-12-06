import { describe, expect, it } from 'vitest'
import { GAP_CAP_MS, isStuck, notePause, noteProgress, noteTouch, STUCK_PACE, STUCK_START, stuckAfterMs, type StuckState } from './stuck'

/** Touches every `every` ms for `ms`, starting at `from`. */
function tap(s: StuckState, from: number, ms: number, every: number): StuckState {
  let out = s
  for (let t = from; t <= from + ms; t += every) out = noteTouch(out, t)
  return out
}

/** Steps on the board, each after `ms` of steady tapping. */
function stepsEvery(s: StuckState, ms: number, count: number): StuckState {
  let out = s
  for (let i = 1; i <= count; i++) {
    out = notePause(tap(out, 0, ms, Math.min(5_000, ms / 2)))
    out = noteProgress(out, out.puzzle!, (out.best ?? 0) + 1)
  }
  return out
}

const lanterns = STUCK_PACE.lanterns
const nine = STUCK_PACE.nine
const start = noteProgress(STUCK_START, 'p1', 10)

describe('stuck', () => {
  it('offers help after trying a while with nothing new solved', () => {
    expect(isStuck(tap(start, 0, lanterns.firstMs, 5_000), lanterns)).toBe(true)
  })

  // One wait for every game offered help mid-sudoku, where minutes between digits is normal.
  it('waits longer in a sudoku than in Lanterns', () => {
    const s = tap(start, 0, 2 * 60_000, 5_000)
    expect(isStuck(s, lanterns)).toBe(true)
    expect(isStuck(s, nine)).toBe(false)
  })

  // A slow, steady solver isn't stuck at a pause a quick one would be.
  it('follows their own pace once they have made a few steps', () => {
    const quick = stepsEvery(start, 15_000, 4)
    const slow = stepsEvery(start, 90_000, 4)
    expect(stuckAfterMs(quick, nine)).toBe(nine.minMs)
    expect(stuckAfterMs(slow, nine)).toBe(Math.min(nine.maxMs, 90_000 * 4))
    expect(stuckAfterMs(slow, nine)).toBeGreaterThan(stuckAfterMs(quick, nine))
  })

  it('keeps their pace within the game’s bounds', () => {
    expect(stuckAfterMs(stepsEvery(start, 1_000, 4), lanterns)).toBe(lanterns.minMs)
    expect(stuckAfterMs(stepsEvery(start, 5 * 60_000, 4), lanterns)).toBe(lanterns.maxMs)
  })

  // Without the new-best reset, a player solving steadily would be offered help too.
  it('a new best starts the clock again', () => {
    let s = tap(start, 0, lanterns.firstMs - 10_000, 5_000)
    s = noteProgress(s, 'p1', 11)
    s = tap(s, lanterns.firstMs, 30_000, 5_000)
    expect(isStuck(s, lanterns)).toBe(false)
  })

  // Moving pieces out of place and back isn't getting anywhere.
  it('going back to an old best is not progress', () => {
    let s = tap(start, 0, lanterns.firstMs / 2, 5_000)
    s = noteProgress(s, 'p1', 8)
    s = noteProgress(s, 'p1', 10)
    s = tap(s, lanterns.firstMs / 2 + 5_000, lanterns.firstMs / 2, 5_000)
    expect(isStuck(s, lanterns)).toBe(true)
  })

  // Thinking, or dozing with the phone in hand, isn't being stuck.
  it('long still gaps count for at most half a minute each', () => {
    const s = tap(start, 0, 10 * 60_000, 2 * 60_000)
    expect(s.tryingMs).toBeLessThanOrEqual(5 * GAP_CAP_MS)
    expect(isStuck(s, lanterns)).toBe(false)
  })

  it('needs enough touches, not only time', () => {
    const few = tap(start, 0, lanterns.maxMs, GAP_CAP_MS)
    expect(few.touches).toBeLessThan(lanterns.touches)
    expect(isStuck(few, lanterns)).toBe(false)
  })

  it('time paused does not count', () => {
    let s = tap(start, 0, 60_000, 5_000)
    s = notePause(s)
    s = noteTouch(s, 60 * 60_000)
    expect(s.tryingMs).toBe(60_000)
  })

  it('a new board starts over, pace and all', () => {
    const s = noteProgress(stepsEvery(start, 15_000, 4), 'p2', 0)
    expect(s.steps).toEqual([])
    expect(isStuck(s, lanterns)).toBe(false)
  })
})
