import { describe, expect, it } from 'vitest'
import { createDim, hint, litCount, nextPuzzle, press, restartPuzzle, solve } from './engine'

describe('Dim', () => {
  it('flips only the stone and its orthogonal neighbours, including at the edge', () => {
    const board = createDim({ seed: 3 })
    const changed = (index: number) => press(board, index).lights.flatMap((v, i) => v !== board.lights[i] ? [i] : [])
    expect(changed(0)).toEqual([0, 1, 5])
    expect(changed(12)).toEqual([7, 11, 12, 13, 17])
    expect(press(press(board, 7), 7).lights).toEqual(board.lights)
  })

  it('deals smaller puzzles at bedtime and lets hints clear both sizes in par', () => {
    for (const seed of [1, 2, 3, 5, 6, 7, 8, 42, 777, 9001]) {
      const normal = createDim({ seed, calm: 0 })
      const calm = createDim({ seed, calm: 1 })
      expect(calm.size).toBeLessThan(normal.size)
      for (const board of [normal, calm]) {
        const label = `seed ${seed}, size ${board.size}`
        expect(board.solved, label).toBe(false)
        expect(litCount(board.lights), label).toBeGreaterThan(0)
        let state = board
        for (let n = 0; n < board.lights.length && !state.solved; n++) {
          const index = hint(state)
          expect(index, label).not.toBeNull()
          state = press(state, index!)
        }
        expect(state.solved, label).toBe(true)
        expect(litCount(state.lights), label).toBe(0)
        expect(state.moves, label).toBe(board.par)
      }
    }
  })

  it('reports boards that cannot be cleared', () => {
    // A single lit corner on 5×5 is outside the reachable set.
    const lights = new Array(25).fill(0)
    lights[0] = 1
    expect(solve(lights, 5)).toBeNull()
  })

  it('ignores presses after the board is clear and restarts to the dealt board', () => {
    const board = createDim({ seed: 11 })
    const s = solve(board.lights, board.size)!.reduce(press, board)
    expect(s.solved).toBe(true)
    expect(press(s, 0)).toBe(s)
    expect(hint(s)).toBeNull()
    const again = restartPuzzle(s)
    expect(again.solved).toBe(false)
    expect(again.moves).toBe(0)
    expect(again.lights).toEqual(board.lights)
  })

  it('deals the next board deterministically', () => {
    const a = nextPuzzle(createDim({ seed: 12 }))
    const b = nextPuzzle(createDim({ seed: 12 }))
    expect(a.lights).toEqual(b.lights)
    expect(a.puzzleNumber).toBe(2)
  })
})
