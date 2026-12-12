import { describe, expect, it } from 'vitest'
import {
  MAX_UNDO,
  boxOf,
  colOf,
  countSolutions,
  createNine,
  eraseCell,
  getConflicts,
  getDigitCounts,
  getPeers,
  hintNine,
  inputDigit,
  isValidSolution,
  nextPuzzle,
  restartPuzzle,
  rowOf,
  selectCell,
  toggleNotesMode,
  undoNine,
} from './engine'

describe('Nine (Sudoku) engine', () => {
  it('generates uniquely-solvable puzzles across difficulties and eases givens with calm without crossing tiers', () => {
    for (const seed of [1, 17, 92]) {
      const clues = (difficulty: 'easy' | 'medium' | 'hard', calm = 0) => {
        const s = createNine({ seed, difficulty, calm })
        expect(isValidSolution(s.solution)).toBe(true)
        expect(countSolutions(s.values, 2)).toBe(1)
        expect(s.values.every((d, i) => d === (s.givens[i] ? s.solution[i] : 0))).toBe(true)
        return s.givens.filter(Boolean).length
      }
      const easy = clues('easy')
      const medium = clues('medium')
      const gentle = clues('medium', 1)
      expect(clues('hard')).toBeLessThan(medium)
      expect(gentle).toBeGreaterThan(medium)
      expect(gentle).toBeLessThan(easy)
    }
  })

  it('counts 0, 1, and 2+ solutions accurately on independent fixtures', () => {
    // Swapping all 1s and 2s gives a second solution, even if the puzzle
    // generator or its bank of completed boards changes.
    const full = Array.from('534678912672195348198342567859761423426853791713924856961537284287419635345286179', Number)
    const oneGap = [...full]
    oneGap[40] = 0
    expect(countSolutions(oneGap)).toBe(1)
    const broken = [...oneGap]
    broken[1] = broken[0]!
    expect(countSolutions(broken)).toBe(0)
    const twoWays = full.map(d => d === 1 || d === 2 ? 0 : d)
    expect(countSolutions(twoWays)).toBe(2)
  })

  it('protects givens, prunes peer notes on placement, and detects row/col/box conflicts', () => {
    let s = createNine({ seed: 7, calm: 0.2 })
    const givenIdx = s.givens.findIndex(Boolean)
    const selGiven = selectCell(s, givenIdx)
    const alt = (s.values[givenIdx]! % 9) + 1
    expect(inputDigit(selGiven, alt)).toBe(selGiven)
    expect(eraseCell(selGiven)).toBe(selGiven)

    // Pencil notes toggle & peer prune on placement.
    const emptyIdx = s.givens.findIndex((g) => !g)
    const peerIdx = getPeers(emptyIdx).find((p) => !s.givens[p])!
    const digit = s.solution[emptyIdx]!
    const other = (digit % 9) + 1
    s = inputDigit(inputDigit(toggleNotesMode(selectCell(s, peerIdx)), other), digit)
    expect(s.notes[peerIdx]).toEqual([digit, other].sort((a, b) => a - b))
    s = inputDigit(selectCell(toggleNotesMode(s), emptyIdx), digit)
    expect(s.notes[peerIdx]).toEqual([other])

    // Row, column, and box conflicts are detected.
    const base = createNine({ seed: 23, calm: 0.4 })
    const givenWhere = (e: number, same: (i: number) => boolean) => base.givens.findIndex((g, i) => g && i !== e && same(i))
    const e = base.givens.findIndex(
      (g, i) =>
        !g &&
        givenWhere(i, (j) => rowOf(j) === rowOf(i)) >= 0 &&
        givenWhere(i, (j) => colOf(j) === colOf(i)) >= 0 &&
        givenWhere(i, (j) => boxOf(j) === boxOf(i)) >= 0,
    )
    for (const peer of [
      givenWhere(e, (j) => rowOf(j) === rowOf(e)),
      givenWhere(e, (j) => colOf(j) === colOf(e)),
      givenWhere(e, (j) => boxOf(j) === boxOf(e)),
    ]) {
      const conflicts = getConflicts(inputDigit(selectCell(base, e), base.values[peer]!))
      expect(conflicts.has(e) && conflicts.has(peer)).toBe(true)
    }
  })

  it('caps undo at MAX_UNDO, reverts move & hint counts, and solves cleanly via hints + restart/next', () => {
    let s = createNine({ seed: 31, calm: 0.2 })
    const empties = s.givens.map((g, i) => (g ? -1 : i)).filter((i) => i >= 0)
    for (let k = 0; k < MAX_UNDO + 2; k++) s = inputDigit(selectCell(s, empties[k]!), s.solution[empties[k]!]!)
    expect(s.undoStack).toHaveLength(MAX_UNDO)

    const beforeUndo = s.moves
    s = undoNine(s)
    expect(s.moves).toBe(beforeUndo - 1)
    const hintsBefore = s.hintsUsed
    s = hintNine(s)
    expect(s.hintsUsed).toBe(hintsBefore + 1)
    expect(undoNine(s).hintsUsed).toBe(hintsBefore)

    // Hints solve an entire board cleanly.
    let easy = createNine({ seed: 44, calm: 0.9 })
    for (let guard = 0; !easy.solved && guard < 50; guard++) easy = hintNine(easy)
    expect(easy.solved).toBe(true)
    expect(getConflicts(easy).size).toBe(0)
    const counts = getDigitCounts(easy.values)
    for (let d = 1; d <= 9; d++) expect(counts[d]).toBe(9)

    expect(restartPuzzle(easy)).toMatchObject({ solved: false, moves: 0, hintsUsed: 0 })
    expect(nextPuzzle(easy, 0.2).puzzleNumber).toBe(easy.puzzleNumber + 1)
  })
})
