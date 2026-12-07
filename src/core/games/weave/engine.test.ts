import { describe, expect, it } from 'vitest'
import {
  WEAVE_PUZZLES,
  clearWeave,
  computeClues,
  computeLineClue,
  countFilledCells,
  createWeave,
  isLineSatisfied,
  isWeaveSolved,
  nextPuzzle,
  parsePattern,
  restartPuzzle,
  setCell,
  toggleCell,
  undoWeave,
} from './engine'

function countNonogramSolutions(rowsClue: number[][], colsClue: number[][], size: number, cap = 3): number {
  const rowCands: number[][][] = rowsClue.map((clue) => {
    const out: number[][] = []
    for (let m = 0; m < 1 << size; m++) {
      const line = Array.from({ length: size }, (_, i) => (m >> i) & 1)
      if (JSON.stringify(computeLineClue(line)) === JSON.stringify(clue)) out.push(line)
    }
    return out
  })
  const grid: number[][] = []
  let count = 0
  const colOk = (final: boolean) => {
    for (let c = 0; c < size; c++) {
      const col = grid.map((r) => r[c]!)
      const clue = colsClue[c]!.filter((x) => x > 0)
      const runs = computeLineClue(col).filter((x) => x > 0)
      if (final) {
        if (JSON.stringify(runs) !== JSON.stringify(clue)) return false
        continue
      }
      const open = col[col.length - 1] === 1
      for (let k = 0; k < runs.length; k++) {
        if (k >= clue.length) return false
        if (k < runs.length - 1 || !open) { if (runs[k] !== clue[k]) return false }
        else if (runs[k]! > clue[k]!) return false
      }
    }
    return true
  }
  const rec = (r: number) => {
    if (count >= cap) return
    if (r === size) { if (colOk(true)) count++; return }
    for (const cand of rowCands[r]!) { grid.push(cand); if (colOk(false)) rec(r + 1); grid.pop() }
  }
  rec(0)
  return count
}

describe('Weave (Nonogram) engine', () => {
  it('verifies every curated pattern has valid bounds and a strictly unique solution', () => {
    expect(new Set(WEAVE_PUZZLES.map((p) => p.id)).size).toBe(WEAVE_PUZZLES.length)
    const report: string[] = []
    for (const p of WEAVE_PUZZLES) {
      expect(p.pattern).toHaveLength(p.size)
      const sol = parsePattern(p.pattern)
      const { rowClues, colClues } = computeClues(sol)
      if (countNonogramSolutions(rowClues, colClues, p.size) !== 1) report.push(p.id)
    }
    expect(report).toEqual([])
  }, 120_000)

  it('handles fill/mark strokes with single-stroke undo and undoable clear', () => {
    let s = createWeave({ seed: 10, calm: 0.8, puzzleId: 'heart' })
    s = toggleCell(s, 0, 0, 'mark')
    s = setCell(setCell(setCell(s, 1, 0, 1, { recordUndo: true }), 1, 1, 1, { recordUndo: false }), 1, 2, 1, { recordUndo: false })
    expect(s.grid[1]!.slice(0, 3)).toEqual([1, 1, 1])

    s = undoWeave(s)
    expect(s.grid[1]!.slice(0, 3)).toEqual([0, 0, 0])

    s = clearWeave(setCell(s, 2, 2, 1))
    expect(countFilledCells(s).filled).toBe(0)
    s = undoWeave(s)
    expect(s.grid[2]![2]).toBe(1)
    expect(s.grid[0]![0]).toBe(2)
  })

  it('detects completion by clue equivalence (ignoring marks), restarts, and scales size with calm', () => {
    let s = createWeave({ seed: 5, calm: 0.8, puzzleId: 'hourglass' })
    for (let r = 0; r < s.rows; r++) {
      for (let c = 0; c < s.cols; c++) if (!s.solved) s = setCell(s, r, c, s.solution[r]![c] === 1 ? 1 : 2)
    }
    expect(s.solved).toBe(true)
    expect(isLineSatisfied(s.grid[0]!, s.rowClues[0]!)).toBe(true)
    const alt = computeClues([[1, 0], [0, 1]])
    expect(isWeaveSolved([[0, 1], [1, 0]], alt.rowClues, alt.colClues)).toBe(true)
    expect(restartPuzzle(s)).toMatchObject({ solved: false, moves: 0 })

    const low = createWeave({ seed: 1, calm: 0.1 })
    const high = createWeave({ seed: 1, calm: 0.8 })
    expect([7, 8]).toContain(low.rows)
    expect(high.rows).toBe(5)
    expect(nextPuzzle(high, 0.8).puzzleId).not.toBe(high.puzzleId)
  })
})
