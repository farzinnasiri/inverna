import { describe, expect, it } from 'vitest'
import {
  GRID_SIZE,
  MAX_UNDO,
  createKindle,
  fourSpawnProbability,
  isStuck,
  makeRoom,
  move,
  undoKindle,
  type KindleState,
  type Tile,
} from './engine'

function stateFromMatrix(rows: number[][], overrides: Partial<KindleState> = {}): KindleState {
  const tiles: Tile[] = []
  let nextId = 1
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (rows[r]![c]! > 0) tiles.push({ id: nextId++, value: rows[r]![c]!, row: r, col: c })
    }
  }
  const bestTile = tiles.reduce((m, t) => Math.max(m, t.value), 0)
  return {
    tiles,
    score: 0,
    bestTile,
    moves: 0,
    reached2048: bestTile >= 2048,
    stuck: isStuck(tiles),
    moveSeq: 0,
    lastMergeMax: 0,
    justReached2048: false,
    nextId,
    rngState: 123456,
    history: [],
    ...overrides,
  }
}

function toMatrix(tiles: readonly Tile[], excludeNew = false): number[][] {
  const m = Array.from({ length: GRID_SIZE }, () => Array<number>(GRID_SIZE).fill(0))
  for (const t of tiles) if (!excludeNew || !t.isNew) m[t.row]![t.col] = t.value
  return m
}

describe('Kindle (Ember) engine', () => {
  it('slides and merges accurately in all 4 directions, enforcing single-merge-per-turn and no-op identity', () => {
    const s = stateFromMatrix([
      [2, 2, 4, 0],
      [2, 2, 2, 2],
      [4, 2, 2, 0],
      [0, 0, 8, 8],
    ])
    const left = move(s, 'left', 0)
    expect(toMatrix(left.tiles, true)).toEqual([
      [4, 4, 0, 0],
      [4, 4, 0, 0],
      [4, 4, 0, 0],
      [16, 0, 0, 0],
    ])
    expect(left.score).toBe(32)
    expect(left.tiles.filter((t) => t.isNew)).toHaveLength(1)

    expect(toMatrix(move(stateFromMatrix([[2, 2, 2, 0], [0, 4, 4, 0], [0, 0, 0, 0], [8, 0, 0, 0]]), 'right', 0).tiles, true)).toEqual([
      [0, 0, 2, 4],
      [0, 0, 0, 8],
      [0, 0, 0, 0],
      [0, 0, 0, 8],
    ])
    expect(toMatrix(move(stateFromMatrix([[2, 0, 4, 0], [2, 8, 0, 0], [2, 8, 4, 0], [0, 0, 0, 0]]), 'up', 0).tiles, true)).toEqual([
      [4, 16, 8, 0],
      [2, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ])
    expect(toMatrix(move(stateFromMatrix([[2, 0, 0, 4], [2, 0, 0, 0], [2, 0, 0, 4], [0, 0, 0, 0]]), 'down', 0).tiles, true)).toEqual([
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [2, 0, 0, 0],
      [4, 0, 0, 8],
    ])

    const locked = stateFromMatrix([[2, 4, 8, 16], [32, 0, 0, 0], [64, 0, 0, 0], [128, 0, 0, 0]])
    expect(move(locked, 'left', 0)).toBe(locked)
    expect(move(locked, 'up', 0)).toBe(locked)
  })

  it('preserves tile IDs, records non-recursive mergedFrom, and continues play past 2048', () => {
    const s = stateFromMatrix([[2, 0, 0, 2], [0, 0, 8, 0], [0, 0, 0, 0], [0, 0, 0, 0]])
    const [tA, tB, tC] = s.tiles
    const next = move(s, 'left', 0)
    expect(next.tiles.find((t) => t.value === 8)?.id).toBe(tC!.id)
    expect(next.tiles.find((t) => t.value === 4 && !t.isNew)?.mergedFrom).toEqual([
      { id: tA!.id, value: 2, row: 0, col: 0 },
      { id: tB!.id, value: 2, row: 0, col: 3 },
    ])
    const next2 = move(next, 'down', 0)
    for (const tile of next2.tiles) if (tile.mergedFrom) expect(tile.mergedFrom[0].mergedFrom).toBeUndefined()

    const milestone = stateFromMatrix([[1024, 1024, 0, 0], [2048, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], { reached2048: false, bestTile: 1024 })
    const hit = move(milestone, 'left', 0)
    expect(hit).toMatchObject({ reached2048: true, justReached2048: true, bestTile: 2048 })
    expect(move(hit, 'up', 0)).toMatchObject({ reached2048: true, justReached2048: false, bestTile: 4096 })
  })

  it('restores boards accurately through undo capped at MAX_UNDO', () => {
    let s = createKindle({ seed: 77, calm: 0.2 })
    const dirs = ['left', 'up', 'right', 'down'] as const
    const snaps: { score: number; moves: number; matrix: number[][] }[] = []
    for (let i = 0; i < 60 && snaps.length < MAX_UNDO + 4; i++) {
      const next = move(s, dirs[i % 4]!, 0.2)
      if (next !== s) {
        snaps.push({ score: s.score, moves: s.moves, matrix: toMatrix(s.tiles) })
        s = next
      }
    }
    expect(s.history).toHaveLength(MAX_UNDO)
    for (let k = 0; k < MAX_UNDO; k++) {
      const exp = snaps[snaps.length - 1 - k]!
      s = undoKindle(s)
      expect(s).toMatchObject({ score: exp.score, moves: exp.moves })
      expect(toMatrix(s.tiles)).toEqual(exp.matrix)
    }
    expect(undoKindle(s)).toBe(s)
  })

  it('detects stuck boards and extinguishes the 2 lowest tiles via undoable makeRoom', () => {
    const stuck = stateFromMatrix(
      [
        [2, 4, 8, 16],
        [32, 64, 128, 256],
        [512, 1024, 4, 2],
        [8, 16, 32, 64],
      ],
      { score: 9400, moves: 85 },
    )
    expect(stuck.stuck).toBe(true)
    expect(move(stuck, 'left', 0)).toBe(stuck)

    const unstuck = makeRoom(stuck)
    expect(unstuck).toMatchObject({ stuck: false, score: 9400, moves: 85 })
    expect(unstuck.tiles).toHaveLength(14)
    expect(unstuck.extinguished?.map((t) => t.value)).toEqual([2, 2])
    expect(makeRoom(unstuck)).toBe(unstuck)
    expect(undoKindle(unstuck)).toMatchObject({ stuck: true, tiles: expect.any(Array) })
    expect(undoKindle(unstuck).tiles).toHaveLength(16)
  })

  it('spawns fewer 4-tiles as calm rises', () => {
    expect(fourSpawnProbability(1)).toBeLessThan(fourSpawnProbability(0))
    expect(fourSpawnProbability(-5)).toBe(fourSpawnProbability(0))
    expect(fourSpawnProbability(5)).toBe(fourSpawnProbability(1))
    const sample = (calm: number) => {
      let fours = 0
      for (let i = 0; i < 400; i++) {
        for (const t of createKindle({ seed: 10_000 + i, calm }).tiles) if (t.value === 4) fours++
      }
      return fours
    }
    expect(sample(1)).toBeLessThan(sample(0))
  })
})
