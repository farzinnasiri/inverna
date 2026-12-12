import { describe, expect, it } from 'vitest'
import { createCascade, isCascadeState, tapCell, tickCascade } from './cascade/engine'
import { createChime, isChimeState, launchBall, tickChime } from './chime/engine'
import { createDim, isDimState, press } from './dim/engine'
import { createDrift, isDriftState, moveDirection } from './drift/engine'
import { createHue, findHintPair, isHueState, swapTiles } from './hue/engine'
import { createKindle, isKindleState, move } from './kindle/engine'
import { createKumiko, isKumikoState, tapTile } from './kumiko/engine'
import { createLanterns, isLanternsState, turnPiece } from './lanterns/engine'
import { createNine, inputDigit, isNineState, selectCell, toggleNotesMode } from './nine/engine'
import { createPond, isPondState, tickPond } from './pond/engine'
import { createRally, isRallyState, serveNow, tickRally } from './rally/engine'
import { createSettle, getGhostY, hardDrop, isSettleState, tickSettle } from './settle/engine'
import { createThread, endPath, extendPath, isThreadState, startPath } from './thread/engine'
import { createWeave, isWeaveState, setCell } from './weave/engine'

/**
 * Game save guards against real JSON round-trips:
 * fresh saves must pass, mid-game saves must pass, and damaged saves must be rejected.
 */
type Json = any
const roundTrip = (v: unknown): Json => JSON.parse(JSON.stringify(v))

function game<T>(
  name: string,
  deal: (seed: number) => T,
  check: (v: unknown) => boolean,
  play: (state: T) => T,
  damage: (save: Json) => void,
) {
  return { name, deal, check, progress: (seed: number) => play(deal(seed)), damage }
}

const GAMES = [
  game('Kumiko', (seed) => createKumiko({ seed }), isKumikoState,
    s => {
      const band = s.bands[0]!
      const tile = band.tiles[0]!
      return tapTile(s, band.id, tile.r, tile.c)
    },
    (s) => (s.bands[0].roomLength = 4294967296)),
  game('Lanterns', (seed) => createLanterns({ seed }), isLanternsState,
    s => turnPiece(s, 0),
    (s) => (s.floors[1].entries = [(s.floors[0].exits[0] + 1) % 5])),
  game('Settle', (seed) => createSettle({ seed }), isSettleState,
    s => tickSettle(hardDrop(s), 300, 0),
    (s) => delete s.active.y),
  game('Hue', (seed) => createHue({ seed }), isHueState,
    s => swapTiles(s, ...findHintPair(s)!),
    (s) => (s.tiles[0] = null)),
  game('Thread', (seed) => createThread({ seed }), isThreadState,
    s => {
      const { a } = s.pairs[0]!
      return endPath(extendPath(startPath(s, a), { row: a.row, col: a.col === 0 ? 1 : a.col - 1 }))
    },
    (s) => (s.pairs[0] = null)),
  game('Weave', (seed) => createWeave({ seed }), isWeaveState,
    s => setCell(s, 0, 0, 1),
    (s) => (s.grid[0] = null)),
  game('Cascade', (seed) => createCascade({ seed, calm: 0 }), isCascadeState,
    s => tickCascade(tapCell(s, 3, 3), 50, 0),
    (s) => (s.board[0] = null)),
  game('Chime', (seed) => createChime({ seed, calm: 0 }), isChimeState,
    s => tickChime(launchBall(s), 30, 0),
    (s) => (s.bricks[0] = null)),
  game('Nine', (seed) => createNine({ seed }), isNineState,
    s => inputDigit(toggleNotesMode(selectCell(s, s.givens.indexOf(false))), 5),
    (s) => (s.notes[0] = null)),
  game('Ember', (seed) => createKindle({ seed }), isKindleState,
    s => move(move(s, 'left'), 'up'),
    (s) => (s.history = [{}])),
  game('Drift', (seed) => createDrift({ seed, calm: 0 }), isDriftState,
    s => moveDirection(moveDirection(s, 'left'), 'up'),
    (s) => (s.tiles[0] = s.tiles[1])),
  game('Rally', (seed) => createRally({ seed }), isRallyState,
    s => tickRally(serveNow(s), 30, 0),
    (s) => delete s.ball.vx),
  game('Pond', (seed) => createPond({ seed, calm: 0, aspect: 1.6 }), isPondState,
    s => tickPond(s, 100, 0),
    (s) => delete s.plans),
  game('Dim', (seed) => createDim({ seed, calm: 0 }), isDimState,
    s => press(s, 0),
    (s) => (s.lights = s.lights.map((_: number, i: number) => (i === 0 ? 1 : 0)))),
]

describe('game deals and saves', () => {
  it('replays a deal from its seed and varies the deal for different seeds', () => {
    for (const { name, deal } of GAMES) {
      const first = deal(12345)
      expect(first, name).toEqual(deal(12345))
      expect(first, name).not.toEqual(deal(54321))
    }
  })

  it('accepts fresh and in-progress saves after JSON storage and rejects damaged saves', () => {
    for (const { name, deal, progress, check, damage } of GAMES) {
      const fresh = roundTrip(deal(2))
      const played = roundTrip(progress(2))
      expect(check(fresh), name).toBe(true)
      expect(played, name).not.toEqual(fresh)
      expect(check(played), name).toBe(true)
      damage(played)
      expect(check(played), name).toBe(false)
    }
  })

  it('Settle bounds the ghost search even when the piece position is NaN', () => {
    const s = roundTrip(createSettle({ seed: 1 }))
    s.active.y = Number.NaN
    expect(() => getGhostY(s)).not.toThrow()
  })
})
