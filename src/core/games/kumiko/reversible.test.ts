import { expect, it } from 'vitest'
import {
  advancePattern,
  createKumiko,
  DEFAULT_NIGHT_CONTEXT,
  restoreKumiko,
  takeEvents,
  tapTile,
} from './engine'
import { generateNextBand, turnsToCanonical } from './generator'
import { analyzeBand } from './strands'
import type { KumikoState, TileKind } from './types'

it('lets the player break the trapped middle ring, finish the outer shape and reconsider the finish', () => {
  const { band } = generateNextBand({
    seed: 4,
    rngStep: 7,
    bandId: 8,
    worldRowBase: 0,
    challenge: 0.55,
    allowCrests: false,
    bandsSinceCrest: 0,
    recentCrests: [],
    discoveredCrests: [], room: 0, roomLength: 5,
  })
  const pieces: [number, number, number, TileKind, number][] = [
    [0, 0, 6, 'miter', 0],
    [0, 1, 10, 'miter', 3],
    [0, 2, 10, 'miter', 3],
    [0, 3, 12, 'miter', 3],
    [1, 0, 3, 'arc', 2],
    [1, 1, 12, 'arc', 2],
    [1, 2, 6, 'arc', 0],
    [1, 3, 9, 'arc', 0],
    [2, 1, 3, 'arc', 0],
    [2, 2, 9, 'arc', 3],
  ]
  band.tiles = pieces.map(([r, c, mask, kind, turns]) => ({
    ...band.tiles[0]!,
    r,
    c,
    worldRow: 2 - r,
    kind,
    baseMask: mask,
    canonicalMask: mask,
    turns,
  }))
  let s: KumikoState = { ...createKumiko({ seed: 4 }), bands: [band], nextBandId: 9, nextWorldRow: 3 }
  const turn = (r: number, c: number) => {
    s = tapTile(s, 8, r, c)
  }
  turn(1, 1)
  turn(1, 2)
  turn(2, 2)
  expect(analyzeBand(s.bands[0]!).strands.filter((p) => p.closed)).toHaveLength(4)
  turn(1, 1)
  expect(analyzeBand(s.bands[0]!).strands.every((p) => !p.closed)).toBe(true)
  for (const t of s.bands[0]!.tiles) for (let i = 0; i < turnsToCanonical(t); i++) turn(t.r, t.c)
  expect(s.bands[0]!.solved).toBe(true)
  turn(1, 1)
  expect(advancePattern(s, 8)).toBe(s)
  turn(1, 1)
  turn(1, 1)
  turn(1, 1)
  const next = advancePattern(s, 8)
  expect(next.patternsAdvanced).toBe(1)
  expect(advancePattern(next, 8)).toBe(next)
})

it('keeps the two strands of a crossover independent when one loop is open', () => {
  const band = createKumiko({ seed: 1 }).bands[0]!
  const template = band.tiles[0]!
  // A northeast loop returns to the twin. Its southwest strand ends in empty space.
  band.tiles = [
    [1, 1, 15],
    [0, 1, 6],
    [0, 2, 12],
    [1, 2, 9],
  ].map(([r, c, mask], i) => ({
    ...template,
    r: r!,
    c: c!,
    turns: 0,
    baseMask: mask!,
    canonicalMask: mask!,
    canonicalParity: 0,
    kind: i === 0 ? 'twin' : 'arc',
  }))
  const ring = analyzeBand(band)
  expect(ring.complete).toBe(false)
  expect(ring.strands.filter((s) => s.tile === 0).map((s) => s.closed)).toEqual([true, false])
  band.tiles[0]!.turns = 1
  expect(analyzeBand(band).strands.every((s) => !s.closed)).toBe(true)
})

it('rejects a damaged save whose loose ends cannot meet even in the authored orientation', () => {
  const state = createKumiko({ seed: 9 })
  const band = state.bands[0]!
  expect(restoreKumiko({ ...state, bands: [{ ...band, tiles: band.tiles.slice(1) }] })).toBeNull()
})

it('offers wind-down when a new knot closes and never requires advancing first', () => {
  const context = { ...DEFAULT_NIGHT_CONTEXT, calm: 0.85, eveningKind: 'past' } as const
  const state = createKumiko({ seed: 9, context })
  state.knotsClosed = 2
  state.elapsedMs = 106_800
  Object.assign(state.pacing, {
    baselineTapMs: 320,
    lastKnotMs: 87_000,
    sleepyKnots: 1,
    knotGapsMs: [20_000, 20_000],
    taps: Array.from({ length: 12 }, (_, i) => ({ atMs: 90_000 + i * 1_400, overshoot: true })),
  })

  const band = state.bands[0]!
  const gap = band.tiles.find((tile) => tile.turns === 3)!
  const { state: closed, events } = takeEvents(tapTile(state, band.id, gap.r, gap.c, context, 108_000))
  expect(closed.bands[0]?.solved).toBe(true)
  expect(closed.patternsAdvanced).toBe(0)
  expect(events.map((event) => event.type)).toEqual(['knot', 'handoff'])

  let reopened = closed
  for (let i = 1; i <= 4; i++) reopened = tapTile(reopened, band.id, gap.r, gap.c, context, 108_000 + i * 400)
  expect(reopened.bands[0]?.solved).toBe(true)
  expect(reopened.knotsClosed).toBe(closed.knotsClosed)
  expect(reopened.pacing.lastKnotMs).toBe(closed.pacing.lastKnotMs)
  expect(reopened.events.some((event) => event.type === 'handoff')).toBe(false)
})

it('keeps the old motif in the visible weave across advances and a save round trip', () => {
  let state = createKumiko({ seed: 9 })
  for (let i = 0; i < 5; i++) {
    const band = state.bands[0]!
    for (const tile of band.tiles) {
      for (let turn = 0; turn < turnsToCanonical(tile); turn++) {
        state = tapTile(state, band.id, tile.r, tile.c)
      }
    }
    const finished = state.bands[0]!
    state = advancePattern(takeEvents(state).state, band.id)
    expect(state.recentBands?.at(-1)).toEqual(finished)
    expect(state.bands[0]?.worldRowBase).toBe(finished.worldRowBase + finished.tall)
    expect(restoreKumiko(JSON.parse(JSON.stringify(state)))).toEqual(state)
  }
  expect(state.recentBands?.map((band) => band.id)).toEqual([1, 2, 3, 4, 5])
})
