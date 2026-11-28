import { describe, expect, it } from 'vitest'
import {
  climb,
  createLanterns,
  hintPiece,
  isLanternsState,
  landingOf,
  lightFloor,
  turnPiece,
  turnsHome,
  type LanternsState,
} from './engine'

/** Turn every piece of the floor being lit back to its authored way. */
function lightIt(state: LanternsState): LanternsState {
  let cur = state
  cur.floors[0]!.pieces.forEach((p, i) => {
    for (let k = turnsHome(p); k > 0; k--) cur = turnPiece(cur, i)
  })
  return cur
}

describe('Lanterns', () => {
  it('opens one turn from lit, then every floor can be lit and passes its light up to the next', () => {
    for (const windDown of [0, 0.4, 0.9]) {
      let state = createLanterns({ seed: 99, windDown })
      const first = state.floors[0]!
      expect(first.pieces.reduce((n, p) => n + turnsHome(p), 0)).toBe(1)
      for (let i = 0; i < 12; i++) {
        const [floor, next] = state.floors as [LanternsState['floors'][0], LanternsState['floors'][0]]
        // The light leaves this floor exactly where the next one takes it in.
        expect(next.entries).toEqual(floor.exits)
        expect(lightFloor(floor).solved).toBe(false)
        state = lightIt(state)
        expect(lightFloor(state.floors[0]!).solved).toBe(true)
        state = climb(state)
      }
      expect(state.floorsLit).toBe(12)
    }
  })

  it('lights only what the light can reach: one piece turned away darkens everything past it', () => {
    let state = lightIt(createLanterns({ seed: 7 }))
    const lit = lightFloor(state.floors[0]!)
    expect(lit.dist.every((d) => d !== undefined)).toBe(true)
    // The lit piece nearest the source that a turn changes (a four-way piece looks the same any way round).
    const order = state.floors[0]!.pieces.map((p, i) => ({ p, i, d: lit.dist[i]! })).sort((a, b) => a.d - b.d)
    const entry = order.find(({ p }) => p.base !== 15)!.i
    state = { ...state, floors: [{ ...state.floors[0]!, pieces: state.floors[0]!.pieces.map((p, i) => (i === entry ? { ...p, turns: (p.turns + 1) % 4 } : p)) }, state.floors[1]!] }
    const after = lightFloor(state.floors[0]!)
    expect(after.solved).toBe(false)
    expect(after.dist.filter((d) => d !== undefined).length).toBeLessThan(lit.dist.length)
  })

  it('walks the light up a floor one hint at a time, never more turns than the floor needs', () => {
    let state = createLanterns({ seed: 2024 })
    for (let i = 0; i < 3; i++) state = climb(lightIt(state))
    const needed = state.floors[0]!.pieces.reduce((n, p) => n + turnsHome(p), 0)
    let hints = 0
    while (!lightFloor(state.floors[0]!).solved && hints <= needed) {
      state = turnPiece(state, hintPiece(state)!)
      hints++
    }
    expect(lightFloor(state.floors[0]!).solved).toBe(true)
    expect(hints).toBeLessThanOrEqual(needed)
  })

  it('keeps a lit floor lit until it climbs, and restores a saved tower as it was', () => {
    const state = lightIt(createLanterns({ seed: 5 }))
    expect(turnPiece(state, 0)).toBe(state)
    const saved = JSON.parse(JSON.stringify(climb(state)))
    expect(isLanternsState(saved)).toBe(true)
    expect(saved.floorsLit).toBe(1)
  })

  it('rejects a save whose floor could never be lit, and the old memory-pairs save', () => {
    const state = JSON.parse(JSON.stringify(createLanterns({ seed: 5 })))
    state.floors[0].pieces[0].base = 15
    expect(isLanternsState(state)).toBe(false)
    expect(isLanternsState({ version: 1, cards: [] })).toBe(false)
    // The first tower's save, from before floors learned how hard to be.
    const old = JSON.parse(JSON.stringify(createLanterns({ seed: 5 })))
    old.version = 2
    expect(isLanternsState(old)).toBe(false)
  })

  it('has no levels: a clean, quick player is dealt bigger floors than one leaning on hints', () => {
    const play = (clean: boolean) => {
      let state = createLanterns({ seed: 31 })
      const talls: number[] = []
      for (let i = 0; i < 16; i++) {
        const floor = state.floors[0]!
        talls.push(floor.tall)
        if (clean) state = lightIt(state)
        else while (!lightFloor(state.floors[0]!).solved) state = turnPiece(state, hintPiece(state)!, { hint: true })
        state = climb(state, { ms: clean ? floor.par * 900 : floor.par * 9000, windDown: 0 })
      }
      return { state, late: talls.slice(8).reduce((a, b) => a + b, 0) }
    }
    const quick = play(true)
    const helped = play(false)
    expect(quick.state.challenge).toBeGreaterThan(helped.state.challenge)
    expect(quick.late).toBeGreaterThan(helped.late)
  })

  it('eases every floor off as the night winds down, whatever it has learned', () => {
    const play = (windDown: number) => {
      let state = createLanterns({ seed: 8 })
      let tall = 0
      for (let i = 0; i < 16; i++) {
        if (i >= 8) tall += state.floors[0]!.tall
        state = climb(lightIt(state), { ms: 500, windDown })
      }
      return tall
    }
    expect(play(1)).toBeLessThan(play(0))
  })

  it('groups floors into landings of five', () => {
    expect([1, 5, 6, 10, 11].map(landingOf)).toEqual([0, 0, 1, 1, 2])
  })
})
