import { describe, expect, it } from 'vitest'
import { createCascade, isCascadeState, tapCell, tickCascade } from './cascade/engine'
import { createChime, isChimeState, launchBall, tickChime } from './chime/engine'
import { createDim, isDimState, press } from './dim/engine'
import { createHue, isHueState, swapTiles } from './hue/engine'
import { createKindle, isKindleState, move } from './kindle/engine'
import { createKumiko, isKumikoState } from './kumiko/engine'
import { createLanterns, isLanternsState } from './lanterns/engine'
import { createNine, inputDigit, isNineState, selectCell, toggleNotesMode } from './nine/engine'
import { createPond, isPondState, tickPond } from './pond/engine'
import { createRally, isRallyState, serveNow, tickRally } from './rally/engine'
import { createSettle, getGhostY, hardDrop, isSettleState, tickSettle } from './settle/engine'
import { createThread, endPath, extendPath, isThreadState, startPath } from './thread/engine'
import { createWeave, isWeaveState, setCell } from './weave/engine'

/**
 * Each game's save check, against what it actually reads back from storage.
 * A fresh game must pass (an over-strict check would throw away every save),
 * and each damage below once got through and crashed or froze the game.
 */
type Json = any
const roundTrip = (v: unknown): Json => JSON.parse(JSON.stringify(v))

const games: { name: string; fresh: () => unknown; check: (v: unknown) => boolean; damage: (s: Json) => void }[] = [
  { name: 'Kumiko', fresh: () => createKumiko({ seed: 1 }), check: isKumikoState, damage: (s) => (s.bands[0].roomLength = 4294967296) },
  {
    name: 'Lanterns',
    fresh: () => createLanterns({ seed: 1 }),
    check: isLanternsState,
    damage: (s) => (s.floors[1].entries = [(s.floors[0].exits[0] + 1) % 5]),
  },
  { name: 'Settle', fresh: () => createSettle({ seed: 1 }), check: isSettleState, damage: (s) => delete s.active.y },
  { name: 'Hue', fresh: () => createHue({ seed: 1 }), check: isHueState, damage: (s) => (s.tiles[0] = null) },
  { name: 'Thread', fresh: () => createThread({ seed: 1 }), check: isThreadState, damage: (s) => (s.pairs[0] = null) },
  { name: 'Weave', fresh: () => createWeave({ seed: 1 }), check: isWeaveState, damage: (s) => (s.grid[0] = null) },
  { name: 'Cascade', fresh: () => createCascade({ seed: 1, calm: 0 }), check: isCascadeState, damage: (s) => (s.board[0] = null) },
  { name: 'Chime', fresh: () => createChime({ seed: 1, calm: 0 }), check: isChimeState, damage: (s) => (s.bricks[0] = null) },
  { name: 'Nine', fresh: () => createNine({ seed: 1 }), check: isNineState, damage: (s) => (s.notes[0] = null) },
  { name: 'Ember', fresh: () => createKindle({ seed: 1 }), check: isKindleState, damage: (s) => (s.history = [{}]) },
  { name: 'Rally', fresh: () => createRally({ seed: 1 }), check: isRallyState, damage: (s) => delete s.ball.vx },
  { name: 'Pond', fresh: () => createPond({ seed: 1, calm: 0, aspect: 1.6 }), check: isPondState, damage: (s) => delete s.plans },
  {
    name: 'Dim',
    fresh: () => createDim({ seed: 1, calm: 0 }),
    check: isDimState,
    // Only the top-left light on: no set of presses puts it out.
    damage: (s) => (s.lights = s.lights.map((_: number, i: number) => (i === 0 ? 1 : 0))),
  },
]

describe('saved games', () => {
  for (const g of games) {
    it(`${g.name}: a fresh game passes its save check`, () => {
      expect(g.check(roundTrip(g.fresh()))).toBe(true)
    })

    it(`${g.name}: a damaged save is turned away, not loaded`, () => {
      const s = roundTrip(g.fresh())
      g.damage(s)
      expect(g.check(s)).toBe(false)
    })
  }

  // Saves are written mid-game, with pieces moving, undo steps and marks.
  it('a game in progress passes its save check', () => {
    const run = <T,>(s: T, steps: number, f: (s: T, i: number) => T) => Array.from({ length: steps }).reduce<T>((acc, _, i) => f(acc, i), s)
    const mid: [string, unknown, (v: unknown) => boolean][] = [
      ['Settle', run(createSettle({ seed: 2 }), 6, (s) => tickSettle(hardDrop(s), 300, 0)), isSettleState],
      ['Hue', run(createHue({ seed: 2 }), 4, (s, i) => swapTiles(s, i, i + 5)), isHueState],
      ['Thread', (() => {
        const t = createThread({ seed: 2 })
        const p = t.pairs[0]!
        return endPath(extendPath(startPath(t, p.a), { row: p.a.row, col: Math.min(t.size - 1, p.a.col + 1) }))
      })(), isThreadState],
      ['Weave', run(createWeave({ seed: 2 }), 5, (s, i) => setCell(s, i % s.rows, i % s.cols, 1)), isWeaveState],
      ['Cascade', run(tapCell(createCascade({ seed: 2, calm: 0 }), 3, 3), 10, (s) => tickCascade(s, 50, 0)), isCascadeState],
      ['Chime', run(launchBall(createChime({ seed: 2, calm: 0 })), 60, (s) => tickChime(s, 30, 0)), isChimeState],
      ['Nine', inputDigit(toggleNotesMode(selectCell(createNine({ seed: 2 }), createNine({ seed: 2 }).givens.indexOf(false))), 5), isNineState],
      ['Ember', run(createKindle({ seed: 2 }), 6, (s, i) => move(s, (['left', 'up', 'right', 'down'] as const)[i % 4]!)), isKindleState],
      ['Rally', run(serveNow(createRally({ seed: 2 })), 60, (s) => tickRally(s, 30, 0)), isRallyState],
      ['Dim', run(createDim({ seed: 2, calm: 0 }), 3, (s, i) => press(s, i * 7)), isDimState],
      ['Pond', run(createPond({ seed: 2, calm: 0, aspect: 1.6 }), 40, (s) => tickPond(s, 100, 0)), isPondState],
    ]
    for (const [name, state, check] of mid) expect([name, check(roundTrip(state))]).toEqual([name, true])
  })

  // A piece with no position used to loop forever looking for where it lands.
  it('Settle finds where a piece lands even from a nonsense position', () => {
    const s = roundTrip(createSettle({ seed: 1 }))
    s.active.y = Number.NaN
    expect(() => getGhostY(s)).not.toThrow()
  })
})
