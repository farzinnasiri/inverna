import { describe, expect, it } from 'vitest'
import {
  canSlideTile,
  createDrift,
  isSolvable,
  isSolved,
  moveDirection,
  nextPuzzle,
  restartPuzzle,
  slideTile,
  solvedTiles,
  type DriftState,
} from './engine'

function makeState(size: 3 | 4, tiles: number[], overrides: Partial<DriftState> = {}): DriftState {
  return { size, tiles: tiles.slice(), initialTiles: tiles.slice(), moves: 0, puzzleNumber: 1, solved: isSolved(tiles), rngState: 987654, ...overrides }
}

describe('Drift engine', () => {
  it('deals solvable non-solved permutations for 4×4 and calm 3×3 boards, and rejects unsolvable parity', () => {
    for (let seed = 1; seed <= 20; seed++) {
      for (const [calm, size] of [[0, 4], [0.7, 3]] as const) {
        const s = createDrift({ seed: seed * 7919, calm })
        expect(s.size).toBe(size)
        expect(s.solved).toBe(false)
        expect(isSolvable(s.tiles, size)).toBe(true)
        expect(s.tiles.slice().sort((a, b) => a - b)).toEqual(Array.from({ length: size * size }, (_, i) => i))
      }
    }
    expect(isSolvable([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 15, 14, 0], 4)).toBe(false)
    expect(isSolvable([1, 2, 3, 4, 5, 6, 8, 7, 0], 3)).toBe(false)
    expect(nextPuzzle(createDrift({ seed: 101, calm: 0.2 }), 0.65).size).toBe(3)
  })

  it('slides single tiles, full row/column segments, and ignores invalid or post-solve taps', () => {
    const row = makeState(4, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 0], { solved: false })
    const right = slideTile(row, 12)
    expect(right.tiles.slice(12, 16)).toEqual([0, 13, 14, 15])
    const left = slideTile(right, 14)
    expect(left.tiles.slice(12, 16)).toEqual([13, 14, 0, 15])

    const col = makeState(4, [1, 2, 0, 4, 5, 6, 3, 8, 9, 10, 7, 12, 13, 14, 11, 15])
    const up = slideTile(col, 14)
    expect([up.tiles[2], up.tiles[6], up.tiles[10], up.tiles[14]]).toEqual([3, 7, 11, 0])

    const near = makeState(3, [1, 2, 3, 4, 5, 6, 7, 0, 8])
    expect(slideTile(near, 0)).toBe(near)
    expect(slideTile(near, -1)).toBe(near)
    const solved = slideTile(near, 8)
    expect(solved).toMatchObject({ solved: true, tiles: solvedTiles(3), moves: 1 })
    expect(slideTile(solved, 7)).toBe(solved)
  })

  it('supports 4-way directional swipes and clean restart', () => {
    const center = makeState(3, [1, 2, 3, 4, 0, 5, 6, 7, 8])
    const left = moveDirection(center, 'left')
    expect(left.tiles).toEqual([1, 2, 3, 4, 5, 0, 6, 7, 8])
    expect(moveDirection(left, 'left')).toBe(left)
    expect(moveDirection(center, 'right').tiles).toEqual([1, 2, 3, 0, 4, 5, 6, 7, 8])
    expect(moveDirection(center, 'up').tiles).toEqual([1, 2, 3, 4, 7, 5, 6, 0, 8])
    expect(moveDirection(center, 'down').tiles).toEqual([1, 0, 3, 4, 2, 5, 6, 7, 8])

    const start = createDrift({ seed: 777, calm: 0 })
    const moved = slideTile(start, start.tiles.findIndex((_, i) => canSlideTile(start, i)))
    expect(restartPuzzle(moved)).toMatchObject({ tiles: start.initialTiles, moves: 0, solved: false })
  })
})
