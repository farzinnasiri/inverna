import { describe, expect, it } from 'vitest'
import {
  PIECE_COLORS,
  PUZZLES,
  boardFillPercent,
  cancelActivePath,
  clearBoard,
  countConnectedPairs,
  countFilledCells,
  createThread,
  endPath,
  extendPath,
  isAllPairsConnected,
  isInBounds,
  isOrthogonallyAdjacent,
  nextPuzzle,
  sameCell,
  startPath,
  undo,
  type ThreadPuzzle,
  type ThreadState,
} from './engine'

function playSolution(state: ThreadState, puzzle: ThreadPuzzle): ThreadState {
  let s = state
  for (const pair of puzzle.pairs) {
    s = startPath(s, pair.solution[0]!)
    for (let i = 1; i < pair.solution.length; i++) s = extendPath(s, pair.solution[i]!)
    s = endPath(s)
  }
  return s
}

describe('Thread engine', () => {
  it('validates and solves every curated puzzle with 100% non-overlapping grid coverage', () => {
    expect(new Set(PUZZLES.map((p) => p.id)).size).toBe(PUZZLES.length)
    for (const puzzle of PUZZLES) {
      const cells = new Set<string>()
      const colors = new Set<string>()
      for (const pair of puzzle.pairs) {
        expect(PIECE_COLORS).toContain(pair.color)
        expect(colors.has(pair.color)).toBe(false)
        colors.add(pair.color)
        expect(pair.solution.length).toBeGreaterThanOrEqual(3)
        expect(sameCell(pair.a, pair.solution[0]!)).toBe(true)
        expect(sameCell(pair.b, pair.solution.at(-1)!)).toBe(true)
        for (let i = 0; i < pair.solution.length; i++) {
          const cell = pair.solution[i]!
          expect(isInBounds(puzzle.size, cell)).toBe(true)
          if (i > 0) expect(isOrthogonallyAdjacent(pair.solution[i - 1]!, cell)).toBe(true)
          const key = `${cell.row},${cell.col}`
          expect(cells.has(key)).toBe(false)
          cells.add(key)
        }
      }
      expect(cells.size).toBe(puzzle.size * puzzle.size)
      const solved = playSolution(createThread({ seed: 42, puzzleId: puzzle.id }), puzzle)
      expect(solved.solved).toBe(true)
      expect(boardFillPercent(solved)).toBe(100)
    }
  })

  it('handles path drawing, fast jumps, backtracking, endpoint stops, blocked dots, cutting, and mid-path trim', () => {
    const puzzle = PUZZLES.find((p) => p.id === '5x5-1')!
    let s = createThread({ seed: 7, puzzleId: puzzle.id })
    // Straight jump + diagonal ignore + blocked foreign dot at (1,0).
    s = startPath(s, { row: 0, col: 0 })
    expect(extendPath(s, { row: 1, col: 0 }).paths.ember).toEqual([{ row: 0, col: 0 }])
    s = extendPath(s, { row: 0, col: 3 })
    expect(s.paths.ember).toHaveLength(4)
    expect(extendPath(s, { row: 1, col: 2 })).toBe(s)
    // Backtrack, then finish at (2,3) and verify overshoot is ignored.
    s = extendPath(s, { row: 0, col: 1 })
    expect(s.paths.ember).toHaveLength(2)
    s = extendPath(extendPath(s, { row: 0, col: 3 }), { row: 2, col: 3 })
    expect(extendPath(s, { row: 3, col: 3 }).paths.ember).toHaveLength(6)
    s = endPath(s)
    expect(countConnectedPairs(s)).toBe(1)

    // Intersecting another path cuts it right before the intersection cell.
    s = endPath(extendPath(startPath(s, { row: 1, col: 2 }), { row: 0, col: 2 }))
    expect(s.paths.ember).toEqual([{ row: 0, col: 0 }, { row: 0, col: 1 }])
    expect(countConnectedPairs(s)).toBe(0)

    // Starting mid-path trims the tail.
    s = endPath(extendPath(startPath(s, { row: 0, col: 0 }), { row: 0, col: 3 }))
    s = startPath(s, { row: 0, col: 1 })
    expect(s.paths.ember).toEqual([{ row: 0, col: 0 }, { row: 0, col: 1 }])
  })

  it('requires both all pairs connected AND 100% board fill to solve', () => {
    const p64 = PUZZLES.find((x) => x.id === '6x6-4')!
    let s = createThread({ seed: 1, puzzleId: p64.id })
    for (const color of ['ember', 'honey', 'rose'] as const) {
      const pair = p64.pairs.find((x) => x.color === color)!
      s = startPath(s, pair.solution[0]!)
      for (let i = 1; i < pair.solution.length; i++) s = extendPath(s, pair.solution[i]!)
      s = endPath(s)
    }
    s = endPath(extendPath(extendPath(startPath(s, { row: 2, col: 3 }), { row: 4, col: 3 }), { row: 4, col: 4 }))
    s = endPath(extendPath(extendPath(startPath(s, { row: 1, col: 4 }), { row: 1, col: 5 }), { row: 5, col: 5 }))
    expect(isAllPairsConnected(s)).toBe(true)
    expect(countFilledCells(s)).toBeLessThan(s.size * s.size)
    expect(s.solved).toBe(false)
  })

  it('supports cancelActivePath, undoable clearBoard, calm board sizing, and non-repeating puzzle cycling', () => {
    let s = createThread({ seed: 11, puzzleId: '5x5-1' })
    s = endPath(extendPath(startPath(s, { row: 0, col: 0 }), { row: 0, col: 3 }))
    s = cancelActivePath(extendPath(startPath(s, { row: 1, col: 0 }), { row: 3, col: 0 }))
    expect(s.paths.honey).toBeUndefined()
    s = clearBoard(s)
    expect(countFilledCells(s)).toBe(0)
    s = undo(s)
    expect(s.paths.ember).toHaveLength(4)

    const hard = createThread({ seed: 101, calm: 0 })
    const med = nextPuzzle(hard, 0.5)
    const easy = nextPuzzle(med, 0.8)
    expect([6, 7]).toContain(hard.size)
    expect(med.size).toBe(6)
    expect(easy.size).toBe(5)

    let cur = createThread({ seed: 99, calm: 0.8 })
    const seen = new Set([cur.puzzleId])
    for (let i = 0; i < 6; i++) {
      const prev = cur.puzzleId
      cur = nextPuzzle(cur, 0.8)
      expect(cur.puzzleId).not.toBe(prev)
      seen.add(cur.puzzleId)
    }
    expect(seen.size).toBe(7)
  })
})
