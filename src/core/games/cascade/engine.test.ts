import { describe, expect, it } from 'vitest'
import {
  ALL_COLORS,
  MAX_RIPPLE_DELAY_MS,
  MAX_UNDO,
  WOBBLE_DURATION_MS,
  boardSettling,
  createCascade,
  findCluster,
  hasPlayableCluster,
  nextBoard,
  remainingTiles,
  restartBoard,
  stripEphemeralForSave,
  tapCell,
  tickCascade,
  undoCascade,
  type CascadeColor,
  type CascadeState,
  type StandingTile,
} from './engine'

function makeCustomState(grid: (CascadeColor | null)[][], seed = 42): CascadeState {
  let id = 1
  const board: (StandingTile | null)[][] = grid.map((r, ri) =>
    r.map((color, ci) => (color ? { id: id++, color, row: ri, col: ci, x: ci, y: ri, vx: 0, vy: 0 } : null)),
  )
  return {
    rows: grid.length,
    cols: grid[0]!.length,
    colors: [...ALL_COLORS],
    board,
    falling: [],
    score: 0,
    cleared: 0,
    clustersCleared: 0,
    boardsCleared: 0,
    boardComplete: false,
    wobble: null,
    undo: [],
    initialGrid: grid.map((r) => r.slice()),
    rngState: seed,
    nextId: id,
    lastTapCount: 0,
    lastTapEventId: 0,
    lastAutoReleaseCount: 0,
    lastCompleteEventId: 0,
  }
}

describe('Cascade engine', () => {
  it('always deals playable boards that shrink and use fewer colours as calm rises', () => {
    const low = createCascade({ seed: 101, calm: 0.1 })
    const high = createCascade({ seed: 101, calm: 0.9 })
    expect(high.rows * high.cols).toBeLessThan(low.rows * low.cols)
    expect(high.colors.length).toBeLessThan(low.colors.length)
    for (let seed = 1; seed <= 15; seed++) {
      for (const calm of [0, 0.5, 0.9]) {
        const s = createCascade({ seed: seed * 7919, calm })
        expect(hasPlayableCluster(s)).toBe(true)
        expect(remainingTiles(s)).toBe(s.rows * s.cols)
      }
    }
  })

  it('clears orthogonal clusters, collapses vertically, compacts empty columns left, and wobbles lone tiles', () => {
    const state = makeCustomState([
      ['ochre', 'clay', 'straw', 'bone'],
      ['clay', 'clay', 'bone', 'bone'],
      ['sage', 'clay', 'straw', 'ochre'],
    ])
    const next = tapCell(state, 1, 1)
    expect(next.falling).toHaveLength(4)
    expect(next.score).toBe(12)
    expect(next.falling.every((f) => f.delayMs <= MAX_RIPPLE_DELAY_MS)).toBe(true)
    expect(next.board[1]![0]?.color).toBe('ochre')
    expect(next.board[0]![1]?.color).toBe('straw')
    expect(next.board[0]![3]).toBeNull()

    // Wobble on a lone tile clears after WOBBLE_DURATION_MS.
    const lone = makeCustomState([['clay', 'ochre', 'ochre'], ['straw', 'bone', 'sage']])
    let w = tapCell(lone, 0, 0)
    expect(w.wobble?.id).toBe(lone.board[0]![0]!.id)
    for (let t = 0; t < WOBBLE_DURATION_MS + 80; t += 80) w = tickCascade(w, 80, 0)
    expect(w.wobble).toBeNull()
  })

  it('settles standing tiles quickly so taps unblock while debris still falls, then prunes falling debris', () => {
    let s = createCascade({ seed: 7, calm: 0.7 })
    for (let r = s.rows - 1; r >= 0 && s.cleared === 0; r--) {
      for (let c = 0; c < s.cols && s.cleared === 0; c++) {
        if (findCluster(s, r, c).length >= 2) s = tapCell(s, r, c)
      }
    }
    let elapsed = 0
    while (boardSettling(s) && elapsed < 2000) {
      s = tickCascade(s, 16, 0.7)
      elapsed += 16
    }
    expect(boardSettling(s)).toBe(false)
    expect(elapsed).toBeLessThan(800)
    expect(s.falling.length).toBeGreaterThan(0)

    for (let i = 0; i < 150; i++) s = tickCascade(s, 20, 0.7)
    expect(s.falling).toHaveLength(0)
    expect(tickCascade(s, 16, 0.7)).toBe(s)
  })

  it('auto-releases remaining isolated stragglers when no playable clusters remain', () => {
    const state = makeCustomState([
      ['clay', 'clay', 'ochre'],
      ['straw', null, null],
    ])
    const next = tapCell(state, 0, 0)
    expect(next).toMatchObject({ boardComplete: true, boardsCleared: 1, lastAutoReleaseCount: 2, cleared: 4, score: 2 })
    expect(next.falling).toHaveLength(4)
    expect(remainingTiles(next)).toBe(0)
  })

  it('supports MAX_UNDO restoration, clean restart/nextBoard, and ephemeral stripping for save', () => {
    let s = createCascade({ seed: 777, calm: 0 })
    const snaps: { score: number; tiles: number }[] = []
    while (snaps.length < MAX_UNDO + 2 && !s.boardComplete) {
      let moved = false
      for (let r = 0; r < s.rows && !moved; r++) {
        for (let c = 0; c < s.cols && !moved; c++) {
          if (findCluster(s, r, c).length >= 2) {
            snaps.push({ score: s.score, tiles: remainingTiles(s) })
            s = tapCell(s, r, c)
            moved = true
          }
        }
      }
      if (!moved) break
    }
    expect(s.undo).toHaveLength(MAX_UNDO)
    expect(stripEphemeralForSave(s)).toMatchObject({ falling: [], wobble: null })

    const restarted = restartBoard(s)
    expect(restarted).toMatchObject({ score: 0, cleared: 0, undo: [] })
    expect(nextBoard({ ...s, boardsCleared: 3 }, 0.8)).toMatchObject({ boardsCleared: 3, cols: 7, rows: 9 })

    for (let i = 0; i < MAX_UNDO; i++) {
      const exp = snaps[snaps.length - 1 - i]!
      s = undoCascade(s)
      expect(s.score).toBe(exp.score)
      expect(remainingTiles(s)).toBe(exp.tiles)
    }
    expect(undoCascade(s)).toBe(s)
  })
})
