import { describe, expect, it } from 'vitest'
import {
  MIN_NEIGHBOR_DELTA_E,
  PALETTES,
  createHue,
  findHintPair,
  generateGradientGrid,
  hexToOklab,
  isSolved,
  minAdjacentDistance,
  nextPuzzle,
  oklabToHex,
  restartPuzzle,
  swapTiles,
  type HueState,
} from './engine'

describe('Hue engine', () => {
  it('keeps every curated palette bit-exact in OKLab, low-chroma (C<=0.11), and ΔE>=0.04 between neighbours', () => {
    expect(new Set(PALETTES.map((p) => p.id)).size).toBe(PALETTES.length)
    for (const p of PALETTES) {
      for (const hex of [p.corners.tl, p.corners.tr, p.corners.bl, p.corners.br]) {
        expect(oklabToHex(hexToOklab(hex))).toBe(hex.toLowerCase())
      }
      const grid = generateGradientGrid(p.corners, 5, 6)
      expect([grid[0], grid[4], grid[25], grid[29]]).toEqual([
        p.corners.tl.toLowerCase(),
        p.corners.tr.toLowerCase(),
        p.corners.bl.toLowerCase(),
        p.corners.br.toLowerCase(),
      ])
      for (const hex of grid) {
        const lab = hexToOklab(hex)
        expect(Math.hypot(lab.a, lab.b)).toBeLessThanOrEqual(0.11)
      }
      expect(minAdjacentDistance(grid, 5, 6)).toBeGreaterThanOrEqual(MIN_NEIGHBOR_DELTA_E)
    }
  })

  it('shuffles with >=60% displacement, keeps pinned anchors immutable, and rejects invalid swaps', () => {
    for (let seed = 1; seed <= 15; seed++) {
      const s = createHue({ seed, calm: 0 })
      expect(s.solved).toBe(false)
      const movable = s.tiles.map((t, i) => ({ t, i })).filter(({ t }) => !t.pinned)
      expect(movable.filter(({ t, i }) => t.id !== i).length / movable.length).toBeGreaterThanOrEqual(0.6)
    }

    const s = createHue({ seed: 42, calm: 0 })
    const pin = s.tiles.findIndex((t) => t.pinned)
    const mov = s.tiles.findIndex((t) => !t.pinned)
    expect(swapTiles(s, pin, mov)).toBe(s)
    expect(swapTiles(s, mov, pin)).toBe(s)
    expect(swapTiles(s, mov, mov)).toBe(s)
    expect(swapTiles(s, -1, mov)).toBe(s)
    expect(swapTiles(s, 1.5, mov)).toBe(s)
  })

  it('solves via hint swaps, ignores post-solve swaps, and recognizes colour-equivalent solutions', () => {
    let s = createHue({ seed: 21, calm: 0.8 })
    let steps = 0
    while (!s.solved && steps < 50) {
      const pair = findHintPair(s)!
      expect(pair).not.toBeNull()
      s = swapTiles(s, pair[0], pair[1])
      steps++
    }
    expect(s.solved).toBe(true)
    expect(findHintPair(s)).toBeNull()
    const movable = s.tiles.map((t, i) => (t.pinned ? -1 : i)).filter((i) => i >= 0)
    expect(swapTiles(s, movable[0]!, movable[1]!)).toBe(s)

    // Colour-equivalent tiles count as solved regardless of tile id order.
    const base = createHue({ seed: 3, calm: 0.85 })
    const same = '#d98e45'
    const [a, b] = base.tiles.map((t, i) => (t.pinned ? -1 : i)).filter((i) => i >= 0)
    const equiv: HueState = {
      ...base,
      targetColors: base.targetColors.map(() => same),
      tiles: base.tiles.map((t, idx) => ({ ...t, color: same, id: idx === a ? b! : idx === b ? a! : idx })),
      solved: false,
    }
    expect(isSolved(equiv)).toBe(true)
  })

  it('shrinks boards with calm on nextPuzzle and restarts cleanly', () => {
    const hard = createHue({ seed: 99, calm: 0 })
    const mid = nextPuzzle(hard, 0.55)
    const calm = nextPuzzle(mid, 0.85)
    expect([hard.cols, hard.rows]).toEqual([5, 6])
    expect([mid.cols, mid.rows]).toEqual([4, 5])
    expect([calm.cols, calm.rows]).toEqual([4, 4])
    expect(mid.paletteId).not.toBe(hard.paletteId)

    const mov = hard.tiles.map((t, i) => (t.pinned ? -1 : i)).filter((i) => i >= 0)
    const moved = swapTiles(hard, mov[0]!, mov[1]!)
    const restarted = restartPuzzle(moved)
    expect(restarted.moves).toBe(0)
    expect(restarted.tiles.map((t) => t.id)).toEqual(hard.tiles.map((t) => t.id))
  })
})
