import { describe, expect, it } from 'vitest'
import {
  advancePattern,
  analyzeBand,
  closedLoopPaths,
  createKumiko,
  DEFAULT_NIGHT_CONTEXT,
  extendNight,
  finishesNight,
  hintTile,
  isKumikoState,
  nightProgress,
  restoreKumiko,
  takeEvents,
  tapTile,
  threadBelow,
  type KumikoState,
} from './engine'
import { GENTLE_CREST_TILES, generateNextBand, KUMIKO_COLS, panelShape, turnsToCanonical } from './generator'
import {
  contextSleepPrior,
  createPacing,
  initialChallenge,
  kumikoKinetics,
  recordKnotClosed,
  recordTap,
  sleepReading,
} from './pacing'
import { VERIFIED_CRESTS } from './patterns'
import { PORT_E, PORT_N, PORT_S, PORT_W, type KumikoNightContext, type TileKind } from './types'

const DIRS = [
  { bit: PORT_N, opp: PORT_S, dr: -1, dc: 0 },
  { bit: PORT_E, opp: PORT_W, dr: 0, dc: 1 },
  { bit: PORT_S, opp: PORT_N, dr: 1, dc: 0 },
  { bit: PORT_W, opp: PORT_E, dr: 0, dc: -1 },
] as const

/** Solve every open tile in a band to its canonical orientation via legal `tapTile` calls. */
function solveBandCanonically(state: KumikoState, bandId: number): KumikoState {
  let cur = state
  const band = cur.bands.find((b) => b.id === bandId)
  if (!band) return cur
  for (const tile of band.tiles) {
    const liveTile = cur.bands.find((b) => b.id === bandId)?.tiles.find((t) => t.r === tile.r && t.c === tile.c)
    if (!liveTile) continue
    for (let k = 0; k < turnsToCanonical(liveTile); k++) cur = tapTile(cur, bandId, tile.r, tile.c)
  }
  return cur
}

describe('Kumiko engine', () => {
  it('opens with a 1-turn centered loop, Shoji Light fill, queued mitered diamond, and clean hint convergence', () => {
    for (const seed of [1, 918273]) {
      for (const calm of [0, 1]) {
        const state = createKumiko({ seed, calm })
        expect(state.bands).toHaveLength(2)
        const first = state.bands[0]!
        expect(Math.min(...first.tiles.map((t) => t.c))).toBe(1)
        expect(Math.max(...first.tiles.map((t) => t.c))).toBe(3)
        const gap = first.tiles.find((tile) => turnsToCanonical(tile) > 0)!
        const next = tapTile(state, first.id, gap.r, gap.c)
        expect(next.bands[0]!.solved).toBe(true)
        const fills = closedLoopPaths(next.bands[0]!)
        expect(fills.length).toBeGreaterThan(0)
        expect(fills[0]!.startsWith('M ') && fills[0]!.endsWith('Z')).toBe(true)

        const second = advancePattern(next, first.id).bands[0]!
        expect(second.tiles.some((tile) => tile.kind === 'miter')).toBe(true)
        expect(second.tiles.reduce((n, tile) => n + turnsToCanonical(tile), 0)).toBe(2)
      }
    }

    let state = createKumiko({ seed: 404, calm: 0.25 })
    for (let step = 0; step < 3; step++) {
      state = advancePattern(takeEvents(solveBandCanonically(state, state.bands[0]!.id)).state, state.bands[0]!.id)
    }
    const turnsNeeded = state.bands[0]!.tiles.reduce((n, t) => n + turnsToCanonical(t), 0)
    const manualTapsBefore = state.pacing.taps.length
    const baselineBefore = state.pacing.baselineTapMs
    let tMs = 10_000
    let steps = 0
    while (!state.bands[0]!.solved && steps < turnsNeeded + 2) {
      tMs += 600
      state = hintTile(state, DEFAULT_NIGHT_CONTEXT, tMs)
      steps++
    }
    expect(state.bands[0]!.solved).toBe(true)
    expect(steps).toBeLessThanOrEqual(turnsNeeded)
    expect(state.pacing.taps).toHaveLength(manualTapsBefore)
    expect(state.pacing.baselineTapMs).toBe(baselineBefore)
    expect(state.pacing.recentHintsMs?.length).toBeGreaterThan(0)
    const solvedId = state.bands[0]!.id
    expect(hintTile(state, DEFAULT_NIGHT_CONTEXT, tMs + 600).bands[0]!.id).not.toBe(solvedId)
  })

  it('ships only valid hand-authored crests with matched ports and twin tiles on multi-way crests', () => {
    const ids = new Set<string>()
    let multiwayCount = 0
    for (const crest of VERIFIED_CRESTS) {
      expect(ids.has(crest.id), `duplicate id ${crest.id}`).toBe(false)
      ids.add(crest.id)
      const byPos = new Map<string, (typeof crest.tiles)[number]>()
      for (const t of crest.tiles) {
        expect(t.r).toBeGreaterThanOrEqual(0)
        expect(t.r).toBeLessThan(crest.tall)
        expect(t.c).toBeGreaterThanOrEqual(0)
        expect(t.c).toBeLessThan(KUMIKO_COLS)
        const key = `${t.r},${t.c}`
        expect(byPos.has(key), `${crest.id} duplicate tile at ${key}`).toBe(false)
        byPos.set(key, t)
      }
      for (const t of crest.tiles) {
        const mask = t.kind === 'twin' ? 15 : t.mask
        for (const d of DIRS) {
          if (!(mask & d.bit)) continue
          const nb = byPos.get(`${t.r + d.dr},${t.c + d.dc}`)
          expect(nb, `${crest.id} (${t.r},${t.c}) missing neighbor`).toBeDefined()
          expect((nb!.kind === 'twin' ? 15 : nb!.mask) & d.opp, `${crest.id} port mismatch`).toBeGreaterThan(0)
        }
      }
      if (crest.multiway) {
        multiwayCount++
        expect(crest.tiles.some((t) => t.kind === 'twin'), `${crest.id} multiway without twin`).toBe(true)
      }
    }
    expect(multiwayCount).toBeGreaterThan(0)
  })

  it('deals varied solvable bands across challenge levels and keeps gentle crests when sleepy', () => {
    const kinds = new Set<string>()
    for (const challenge of [0.1, 0.45, 0.85]) {
      for (let step = 0; step < 12; step++) {
        const { band } = generateNextBand({
          seed: 918273,
          rngStep: step,
          bandId: step + 1,
          worldRowBase: step * 3,
          challenge,
          allowCrests: challenge > 0.3,
          bandsSinceCrest: step % 6,
          recentCrests: [],
          discoveredCrests: [],
          room: 0,
          roomLength: 5,
        })
        expect(band.tiles.length).toBeGreaterThanOrEqual(4)
        for (const t of band.tiles) kinds.add(t.kind)
        const state: KumikoState = {
          ...createKumiko({ seed: 1 }),
          bands: [band],
          nextWorldRow: band.worldRowBase + band.tall,
          nextBandId: band.id + 1,
        }
        expect(solveBandCanonically(state, band.id).bands[0]!.solved).toBe(true)
      }
    }
    expect(kinds.has('arc') && kinds.has('miter') && kinds.has('twin')).toBe(true)

    const sleepy = { calm: 0.95, eveningKind: 'past' as const, tonightFeel: { sleepy: 0.9, mind: 0.3 } }
    let state = createKumiko({ seed: 7, context: sleepy })
    const crestSizes: number[] = []
    for (let i = 0; i < 24; i++) {
      const band = state.bands[0]!
      if (band.crestId) crestSizes.push(band.tiles.length)
      state = advancePattern(takeEvents(solveBandCanonically(state, band.id)).state, band.id, {
        ...DEFAULT_NIGHT_CONTEXT,
        ...sleepy,
      })
    }
    expect(crestSizes.length).toBeGreaterThanOrEqual(2)
    expect(Math.max(...crestSizes)).toBeLessThanOrEqual(GENTLE_CREST_TILES)
  })

  it('maintains shape variety, socket-anchor threads, threadBelow lighting, room crests, and weave history over a night', () => {
    const shapes: string[] = []
    let recentRepeats = 0
    let threads = 0
    let rooms = 0
    let reachedBelow = 0

    for (const seed of [1, 3, 4, 5]) {
      let state = createKumiko({ seed })
      const seen: string[] = []
      for (let i = 0; i < 35; i++) {
        const [band, next] = state.bands as [KumikoState['bands'][0], KumikoState['bands'][0]]
        const shape = panelShape(band)
        if (seen.slice(-4).includes(shape)) recentRepeats++
        seen.push(shape)
        shapes.push(shape)

        // Room length and crest placement.
        expect(band.roomLength).toBeGreaterThanOrEqual(4)
        expect(band.roomLength).toBeLessThanOrEqual(6)
        if (band.id <= 4) expect(band.roomLength).toBe(4)
        expect(band.roomStep === band.roomLength).toBe(!!band.crestId)
        if (!band.crestId) expect(next.roomLength).toBe(band.roomLength)

        // Thread continuity between adjacent panels; no thread enters a crest.
        expect(next.anchors ?? []).toEqual(band.sockets ?? [])
        if (next.crestId) expect(band.sockets ?? []).toEqual([])
        if ((band.sockets ?? []).length) threads++

        const solved = solveBandCanonically(state, band.id)
        const live = solved.bands[0]!
        expect(live.solved).toBe(true)

        // Closing thread reaches down into the panel below strictly through sockets.
        const below = state.recentBands?.at(-1)
        if ((band.anchors ?? []).length && below) {
          const strands = analyzeBand(live).strands
          const echo = threadBelow([below, live], strands.map((_, k) => k))
          const lit = echo.get(0) ?? []
          expect(lit.length).toBeGreaterThan(0)
          const under = analyzeBand(below).strands
          for (const c of new Set(lit.map((k) => under[k]!.componentId))) {
            expect(
              under.some(
                (s) =>
                  s.componentId === c &&
                  below.tiles[s.tile]!.r === 0 &&
                  s.mask & 1 &&
                  (below.sockets ?? []).includes(below.tiles[s.tile]!.c),
              ),
            ).toBe(true)
          }
          const inside = strands.flatMap((s, k) => (s.ext ? [] : [k]))
          expect(threadBelow([below, live], inside).size).toBe(0)
          reachedBelow++
        }

        state = advancePattern(takeEvents(solved).state, band.id)
        expect(state.recentBands?.at(-1)).toEqual(live)
        expect(state.bands[0]?.worldRowBase).toBe(live.worldRowBase + live.tall)
        if (band.crestId) {
          rooms++
          expect(state.bands[0]!.room).toBe(state.room)
          expect(state.bands[0]!.roomCrest).toBe(band.crestId)
        } else {
          expect(state.bands[0]!.roomCrest).toBe(band.roomCrest)
        }
      }
    }

    expect(new Set(shapes).size).toBeGreaterThanOrEqual(55)
    expect(recentRepeats).toBeLessThanOrEqual(4)
    expect(threads).toBeGreaterThan(15)
    expect(rooms).toBeGreaterThan(6)
    expect(reachedBelow).toBeGreaterThan(8)
  })

  it('sizes a night from timerMinutesLeft, finishes on the last crest, and supports extending the night', () => {
    expect(createKumiko({ seed: 1, context: { timerMinutesLeft: null } }).nightRooms).toBe(4)
    expect(createKumiko({ seed: 1, context: { timerMinutesLeft: 12 } }).nightRooms).toBe(2)
    expect(createKumiko({ seed: 1, context: { timerMinutesLeft: 90 } }).nightRooms).toBe(6)

    let state = createKumiko({ seed: 9, context: { timerMinutesLeft: 12 } })
    let finished = -1
    for (let i = 0; i < 30 && finished < 0; i++) {
      const band = state.bands[0]!
      const solved = takeEvents(solveBandCanonically(state, band.id)).state
      if (finishesNight(solved)) finished = band.id
      else {
        expect(band.crestId && nightProgress(solved).lastRoom).toBeFalsy()
        state = advancePattern(solved, band.id)
      }
    }
    expect(finished).toBeGreaterThan(4)
    expect(state.bands[0]!.room).toBe(1)
    const more = extendNight(state)
    expect(more.nightRooms).toBe(4)
    expect(nightProgress(more).lastRoom).toBe(false)
  })

  it('supports multi-way twin-arc closures and keeps crossover strands independent when only one loop closes', () => {
    let crestBand = null
    for (let s = 1; s < 50; s++) {
      const dealt = generateNextBand({
        seed: s * 97,
        rngStep: 10,
        bandId: 7,
        worldRowBase: 0,
        challenge: 0.7,
        allowCrests: true,
        bandsSinceCrest: 6,
        recentCrests: [],
        discoveredCrests: [],
        room: 0,
        roomLength: 5,
      })
      if (dealt.band.crestId && dealt.band.tiles.some((t) => t.kind === 'twin')) {
        crestBand = dealt.band
        break
      }
    }
    expect(crestBand).not.toBeNull()

    const baseState: KumikoState = {
      ...createKumiko({ seed: 42 }),
      bands: [crestBand!],
      nextWorldRow: crestBand!.tall,
      nextBandId: crestBand!.id + 1,
    }
    const canonicalSolved = solveBandCanonically(baseState, crestBand!.id)
    expect(takeEvents(canonicalSolved).events.some((e) => e.type === 'crest')).toBe(true)
    expect(canonicalSolved.discoveredCrests).toContain(crestBand!.crestId!)

    let altState = baseState
    const twinTile = crestBand!.tiles.find((t) => t.kind === 'twin')!
    if ((twinTile.turns & 1) === 0) altState = tapTile(altState, crestBand!.id, twinTile.r, twinTile.c)
    for (const tile of crestBand!.tiles) {
      if (tile.kind === 'twin') continue
      const liveTile = altState.bands[0]!.tiles.find((t) => t.r === tile.r && t.c === tile.c)!
      for (let k = 0; k < turnsToCanonical(liveTile); k++) altState = tapTile(altState, crestBand!.id, tile.r, tile.c)
    }
    const { events: altEvents } = takeEvents(altState)
    expect(altState.bands[0]!.solved).toBe(true)
    expect(altState.bands[0]!.crestDiscovered).toBe(false)
    expect(altState.discoveredCrests).not.toContain(crestBand!.crestId)
    expect(altEvents.some((e) => e.type === 'crest')).toBe(false)
    expect(altEvents.find((e) => e.type === 'knot' && e.kanji)?.kanji).toBe(crestBand!.crestKanji)

    // Two strands of a twin crossover stay independent when only one loop closes.
    const band = createKumiko({ seed: 1 }).bands[0]!
    const template = band.tiles[0]!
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

  it('allows breaking a trapped ring or reconsidering a finish, and never double-closes a solved panel', () => {
    const { band } = generateNextBand({
      seed: 4,
      rngStep: 7,
      bandId: 8,
      worldRowBase: 0,
      challenge: 0.55,
      allowCrests: false,
      bandsSinceCrest: 0,
      recentCrests: [],
      discoveredCrests: [],
      room: 0,
      roomLength: 5,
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

    // Turning a solved panel 4 times never increments knotsClosed or mutates pacing.lastKnotMs.
    const context = { ...DEFAULT_NIGHT_CONTEXT, calm: 0.85, eveningKind: 'past' } as const
    const st = createKumiko({ seed: 9, context })
    const b0 = st.bands[0]!
    const gap = b0.tiles.find((tile) => tile.turns === 3)!
    const { state: closed, events } = takeEvents(tapTile(st, b0.id, gap.r, gap.c, context, 108_000))
    expect(closed.patternsAdvanced).toBe(0)
    expect(events.map((e) => e.type)).toEqual(['knot'])
    let reopened = closed
    for (let i = 1; i <= 4; i++) reopened = tapTile(reopened, b0.id, gap.r, gap.c, context, 108_000 + i * 400)
    expect(reopened.bands[0]?.solved).toBe(true)
    expect(reopened.knotsClosed).toBe(closed.knotsClosed)
    expect(reopened.pacing.lastKnotMs).toBe(closed.pacing.lastKnotMs)
  })

  it('restores a held finish cleanly and rejects structurally damaged saves', () => {
    const state = solveBandCanonically(createKumiko({ seed: 2026 }), 1)
    const cloned = restoreKumiko(JSON.parse(JSON.stringify(state)))!
    expect(isKumikoState(cloned)).toBe(true)
    expect(cloned.events).toEqual([])
    expect(cloned.bands[0]!.solved).toBe(true)
    expect(advancePattern(cloned, 1)).toEqual(advancePattern(state, 1))

    expect(restoreKumiko({ version: 1, bands: [] })).toBeNull()
    const unknownRoom = JSON.parse(JSON.stringify(state))
    unknownRoom.bands[0].roomCrest = 'not-a-crest'
    expect(restoreKumiko(unknownRoom)).toBeNull()
    const noNight = JSON.parse(JSON.stringify(state))
    noNight.nightRooms = 0
    expect(restoreKumiko(noNight)).toBeNull()
    const dangling = createKumiko({ seed: 9 })
    expect(restoreKumiko({ ...dangling, bands: [{ ...dangling.bands[0]!, tiles: dangling.bands[0]!.tiles.slice(1) }] })).toBeNull()
  })

  it('adapts challenge to night context and detects sustained tap slowdown against personal baseline', () => {
    const wired: KumikoNightContext = {
      ...DEFAULT_NIGHT_CONTEXT,
      calm: 0.1,
      eveningKind: 'evening',
      tonightFeel: { sleepy: 0.2, mind: 0.9 },
      tonightIntent: 'focus',
      profileMind: 0.85,
      profileHabits: ['short_video'],
    }
    const drowsy: KumikoNightContext = {
      ...DEFAULT_NIGHT_CONTEXT,
      calm: 0.75,
      eveningKind: 'past',
      tonightFeel: { sleepy: 0.95, mind: 0.3 },
      tonightIntent: 'melt',
    }
    expect(contextSleepPrior(drowsy)).toBeGreaterThan(contextSleepPrior(wired) + 0.3)
    expect(initialChallenge(wired)).toBeGreaterThan(initialChallenge(drowsy) + 0.25)

    const ctx: KumikoNightContext = {
      ...DEFAULT_NIGHT_CONTEXT,
      calm: 0.45,
      eveningKind: 'winding',
      windowProgress: 0.7,
      tonightFeel: { sleepy: 0.8, mind: 0.4 },
    }
    let p = createPacing(ctx)
    let t = 1_000
    for (let i = 0; i < 7; i++) {
      t += 360
      p = recordTap(p, t, false, ctx, 1)
    }
    expect(p.baselineTapMs).toBeGreaterThan(250)
    expect(p.baselineTapMs).toBeLessThan(500)
    const alertSleepy = p.sleepySignal
    expect(sleepReading(p)).toBeLessThan(0.2)

    t = 46_000
    for (let knot = 1; knot <= 4; knot++) {
      for (let i = 0; i < 4; i++) {
        t += 1_050
        p = recordTap(p, t, i % 2 === 0, ctx, knot)
      }
      t += 11_000
      p = recordKnotClosed(p, t, ctx, knot)
    }
    expect(p.sleepySignal).toBeGreaterThan(alertSleepy + 0.25)
    expect(p.sleepySignal).toBeGreaterThanOrEqual(0.68)
    expect(sleepReading(p)).toBeGreaterThan(0.6)
    expect(kumikoKinetics(p, ctx.calm).gentleCrests).toBe(true)
    expect(kumikoKinetics(p, ctx.calm).rotateMs).toBeGreaterThan(330)
  })
})
