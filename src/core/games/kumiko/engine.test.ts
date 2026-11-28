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
  nightProgress,
  isKumikoState,
  respondToHandoff,
  restoreKumiko,
  takeEvents,
  tapTile,
  threadBelow,
  wakeKumiko,
  type KumikoState,
} from './engine'
import { GENTLE_CREST_TILES, generateNextBand, panelShape, turnsToCanonical } from './generator'

/** Solve every open tile in a band to its canonical orientation via legal `tapTile` calls. */
function solveBandCanonically(state: KumikoState, bandId: number): KumikoState {
  let cur = state
  const band = cur.bands.find((b) => b.id === bandId)
  if (!band) return cur
  for (const tile of band.tiles) {
    const liveBand = cur.bands.find((b) => b.id === bandId)
    const liveTile = liveBand?.tiles.find((t) => t.r === tile.r && t.c === tile.c)
    if (!liveTile) continue
    const turns = turnsToCanonical(liveTile)
    for (let k = 0; k < turns; k++) {
      cur = tapTile(cur, bandId, tile.r, tile.c)
    }
  }
  return cur
}

describe('Kumiko engine', () => {
  it('starts with a symmetric 3x2 1-turn loop centered on cols 1..3, queues a mitered diamond, and fills Shoji Light paths on closure', () => {
    for (const seed of [1, 17, 918273]) {
      for (const calm of [0, 1]) {
        const state = createKumiko({ seed, calm })
        expect(state.bands).toHaveLength(2)
        const first = state.bands[0]!
        const cols = first.tiles.map((t) => t.c)
        expect(Math.min(...cols)).toBe(1)
        expect(Math.max(...cols)).toBe(3)
        const gap = first.tiles.find((tile) => turnsToCanonical(tile) > 0)!
        const next = tapTile(state, first.id, gap.r, gap.c)
        expect(next.bands[0]!.solved).toBe(true)
        // Closed loop produces a valid flat SVG polygon path for Shoji Light.
        const fills = closedLoopPaths(next.bands[0]!)
        expect(fills.length).toBeGreaterThan(0)
        expect(fills[0]!.startsWith('M ')).toBe(true)
        expect(fills[0]!.endsWith('Z')).toBe(true)

        const advanced = advancePattern(next, first.id)
        expect(advanced.bands).toHaveLength(2)
        const second = advanced.bands[0]!
        expect(second.tiles.some((tile) => tile.kind === 'miter')).toBe(true)
        expect(second.tiles.reduce((n, tile) => n + turnsToCanonical(tile), 0)).toBe(2)
      }
    }
  })

  it('converges any scrambled panel to solved via repeated 1-turn hints without corrupting manual tap baseline', () => {
    let state = createKumiko({ seed: 404, calm: 0.25 })
    // Advance to a rich multi-tile panel (panel 4).
    for (let step = 0; step < 3; step++) {
      state = solveBandCanonically(state, state.bands[0]!.id)
      state = advancePattern(takeEvents(state).state, state.bands[0]!.id)
    }

    const panel = state.bands[0]!
    const turnsNeeded = panel.tiles.reduce((n, t) => n + turnsToCanonical(t), 0)
    expect(turnsNeeded).toBeGreaterThan(0)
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
    // Hinted turns never write to manual tap samples or baseline.
    expect(state.pacing.taps).toHaveLength(manualTapsBefore)
    expect(state.pacing.baselineTapMs).toBe(baselineBefore)
    expect(state.pacing.recentHintsMs?.length).toBeGreaterThan(0)

    // Pressing Hint while a solved panel is holding advances straight to the next panel.
    const solvedId = state.bands[0]!.id
    const advanced = hintTile(state, DEFAULT_NIGHT_CONTEXT, tMs + 600)
    expect(advanced.bands[0]!.id).not.toBe(solvedId)
  })

  it('deals varied, 100% solvable geometric bands across challenge levels without collapsing to circles', () => {
    const kinds = new Set<string>()
    let bandsChecked = 0
    for (const challenge of [0.1, 0.45, 0.85]) {
      for (let step = 0; step < 30; step++) {
        const { band } = generateNextBand({
          seed: 918273,
          rngStep: step,
          bandId: step + 1,
          worldRowBase: step * 3,
          challenge,
          allowCrests: challenge > 0.3,
          bandsSinceCrest: step % 6,
          recentCrests: [],
          discoveredCrests: [], room: 0, roomLength: 5,
        })
        bandsChecked++
        expect(band.tiles.length).toBeGreaterThanOrEqual(4)
        for (const t of band.tiles) kinds.add(t.kind)

        // Verify the band starts unsolved and can be solved via legal taps.
        const state: KumikoState = {
          ...createKumiko({ seed: 1 }),
          bands: [band],
          nextWorldRow: band.worldRowBase + band.tall,
          nextBandId: band.id + 1,
        }
        const solved = solveBandCanonically(state, band.id)
        const finalBand = solved.bands.find((b) => b.id === band.id)
        expect(finalBand?.solved, `band ${band.id} at challenge ${challenge} must solve`).toBe(true)
      }
    }
    expect(bandsChecked).toBe(90)
    // Must produce arcs, 45° miter joinery, and twin-arc shippō crossovers.
    expect(kinds.has('arc')).toBe(true)
    expect(kinds.has('miter')).toBe(true)
    expect(kinds.has('twin')).toBe(true)
  })

  it('keeps dealing new shapes over a long night instead of cycling a few rings and diamonds', () => {
    // Playtest: "some patterns repeat too much and are too similar". The old
    // deal gave 24 shapes in 200 panels, 53 of them repeating one of the last four.
    const shapes: string[] = []
    let recentRepeats = 0
    for (const seed of [1, 2, 3, 4, 5]) {
      let state = createKumiko({ seed })
      const seen: string[] = []
      for (let i = 0; i < 40; i++) {
        const band = state.bands[0]!
        const shape = panelShape(band)
        if (seen.slice(-4).includes(shape)) recentRepeats++
        seen.push(shape)
        shapes.push(shape)
        state = advancePattern(takeEvents(solveBandCanonically(state, band.id)).state, band.id)
      }
    }
    expect(new Set(shapes).size).toBeGreaterThanOrEqual(70)
    expect(recentRepeats).toBeLessThanOrEqual(5)
  })

  it('shows a crest seal however its panel closes, and counts only the authored weave as a discovery', () => {
    let crestBand = null
    for (let s = 1; s < 50 && !crestBand; s++) {
      const dealt = generateNextBand({
        seed: s * 97,
        rngStep: 10,
        bandId: 7,
        worldRowBase: 0,
        challenge: 0.7,
        allowCrests: true,
        bandsSinceCrest: 6,
        recentCrests: [],
        discoveredCrests: [], room: 0, roomLength: 5,
      })
      if (dealt.band.crestId && dealt.band.tiles.some((t) => t.kind === 'twin')) crestBand = dealt.band
    }
    let state: KumikoState = {
      ...createKumiko({ seed: 42 }),
      bands: [crestBand!],
      nextWorldRow: crestBand!.tall,
      nextBandId: crestBand!.id + 1,
    }
    const twin = crestBand!.tiles.find((t) => t.kind === 'twin')!
    if ((twin.turns & 1) === 0) state = tapTile(state, crestBand!.id, twin.r, twin.c)
    for (const tile of crestBand!.tiles) {
      if (tile.kind === 'twin') continue
      const live = state.bands[0]!.tiles.find((t) => t.r === tile.r && t.c === tile.c)!
      for (let k = turnsToCanonical(live); k > 0; k--) state = tapTile(state, crestBand!.id, tile.r, tile.c)
    }
    const { events } = takeEvents(state)
    const closing = events.find((e) => e.type === 'knot' && e.kanji)
    expect(closing?.kanji).toBe(crestBand!.crestKanji)
    expect(closing?.name).toBe(crestBand!.crestName)
    expect(state.discoveredCrests).not.toContain(crestBand!.crestId)
  })

  it('keeps weaving crests, smaller ones, once the player is sleepy instead of dropping the kanji at bedtime', () => {
    const sleepy = { calm: 0.95, eveningKind: 'past' as const, tonightNow: 'sleepy' as const }
    let state = createKumiko({ seed: 7, context: sleepy })
    const crestSizes: number[] = []
    for (let i = 0; i < 30; i++) {
      const band = state.bands[0]!
      if (band.crestId) crestSizes.push(band.tiles.length)
      state = advancePattern(takeEvents(solveBandCanonically(state, band.id)).state, band.id, {
        ...DEFAULT_NIGHT_CONTEXT,
        ...sleepy,
      })
    }
    expect(crestSizes.length).toBeGreaterThanOrEqual(3)
    expect(Math.max(...crestSizes)).toBeLessThanOrEqual(GENTLE_CREST_TILES)
  })

  it('carries threads from panel to panel: every socket is the next panel anchor, and no thread runs into a crest', () => {
    let threads = 0
    let rooms = 0
    for (const seed of [3, 4, 5]) {
      let state = createKumiko({ seed })
      for (let i = 0; i < 30; i++) {
        const [band, next] = state.bands as [KumikoState['bands'][0], KumikoState['bands'][0]]
        expect(next.anchors ?? []).toEqual(band.sockets ?? [])
        if (next.crestId) expect(band.sockets ?? []).toEqual([])
        if ((band.sockets ?? []).length) threads++
        const solved = solveBandCanonically(state, band.id)
        // A thread is joined through the edge, so a panel with sockets still closes.
        expect(solved.bands[0]!.solved).toBe(true)
        state = advancePattern(takeEvents(solved).state, band.id)
        if (band.crestId) {
          rooms++
          expect(state.bands[0]!.room).toBe(state.room)
          // The crest names the room it opens, and every panel in that room keeps the name.
          expect(state.bands[0]!.roomCrest).toBe(band.crestId)
        } else {
          expect(state.bands[0]!.roomCrest).toBe(band.roomCrest)
        }
      }
    }
    expect(threads).toBeGreaterThan(10)
    expect(rooms).toBeGreaterThan(3)
  })

  it('follows a closing thread down into the panels it came from, so the whole loop lights', () => {
    let reached = 0
    for (const seed of [3, 4, 5]) {
      let state = createKumiko({ seed })
      for (let i = 0; i < 20; i++) {
        const band = state.bands[0]!
        const solved = solveBandCanonically(state, band.id)
        const below = state.recentBands?.at(-1)
        if ((band.anchors ?? []).length && below) {
          const live = solved.bands[0]!
          const strands = analyzeBand(live).strands
          const all = strands.map((_, k) => k)
          const echo = threadBelow([below, live], all)
          const lit = echo.get(0) ?? []
          expect(lit.length).toBeGreaterThan(0)
          // Every strand it lights below reaches up through a socket, directly or along its loop.
          const under = analyzeBand(below).strands
          const comps = new Set(lit.map((k) => under[k]!.componentId))
          for (const c of comps) {
            expect(under.some((s) => s.componentId === c && below.tiles[s.tile]!.r === 0 && s.mask & 1 && (below.sockets ?? []).includes(below.tiles[s.tile]!.c))).toBe(true)
          }
          // Nothing closed in this panel without a thread: nothing below.
          const inside = strands.flatMap((s, k) => (s.ext ? [] : [k]))
          expect(threadBelow([below, live], inside).size).toBe(0)
          reached++
        }
        state = advancePattern(takeEvents(solved).state, band.id)
      }
    }
    expect(reached).toBeGreaterThan(5)
  })

  it('ends every room on its crest, as long as it said it would be', () => {
    for (const seed of [3, 4, 5, 6]) {
      let state = createKumiko({ seed })
      for (let i = 0; i < 40; i++) {
        const band = state.bands[0]!
        const { roomLength, roomStep } = band
        expect(roomLength).toBeDefined()
        expect(roomStep).toBeDefined()
        if (band.id <= 4) expect(roomLength).toBe(4)
        else expect(roomLength!).toBeGreaterThanOrEqual(4)
        expect(roomLength!).toBeLessThanOrEqual(6)
        // The crest is the room's last panel, and only the last.
        expect(roomStep === roomLength).toBe(!!band.crestId)
        const next = state.bands[1]!
        if (!band.crestId) expect(next.roomLength).toBe(roomLength)
        state = advancePattern(takeEvents(solveBandCanonically(state, band.id)).state, band.id)
      }
    }
  })

  it('weaves a night of a few rooms that finishes on its last crest, and can be woven on', () => {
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
    // Two rooms: the opening four panels, then one more room.
    expect(finished).toBeGreaterThan(4)
    expect(state.bands[0]!.room).toBe(1)
    const more = extendNight(state)
    expect(more.nightRooms).toBe(4)
    expect(nightProgress(more).lastRoom).toBe(false)
  })

  it('supports multi-way closure on twin-arc crests: alternate closure still resolves, canonical closure unlocks the crest', () => {
    // Force a curated multi-way crest (shippo has a twin tile at (1,2)).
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
        discoveredCrests: [], room: 0, roomLength: 5,
      })
      if (dealt.band.crestId && dealt.band.tiles.some((t) => t.kind === 'twin')) {
        crestBand = dealt.band
        break
      }
    }
    expect(crestBand).not.toBeNull()

    // 1. Canonical closure unlocks the crest and records its discovery.
    const baseState: KumikoState = {
      ...createKumiko({ seed: 42 }),
      bands: [crestBand!],
      nextWorldRow: crestBand!.tall,
      nextBandId: crestBand!.id + 1,
    }
    const canonicalSolved = solveBandCanonically(baseState, crestBand!.id)
    const { events: canonEvents } = takeEvents(canonicalSolved)
    expect(canonEvents.some((e) => e.type === 'crest')).toBe(true)
    expect(canonicalSolved.discoveredCrests).toContain(crestBand!.crestId!)

    // 2. Alternate closure (twin tile left at non-canonical parity) still closes cleanly as a quiet knot.
    let altState = baseState
    const twinTile = crestBand!.tiles.find((t) => t.kind === 'twin')!
    // Ensure twin tile is at non-canonical parity (turns = 1), then solve all boundary tiles.
    if ((twinTile.turns & 1) === 0) {
      altState = tapTile(altState, crestBand!.id, twinTile.r, twinTile.c)
    }
    for (const tile of crestBand!.tiles) {
      if (tile.kind === 'twin') continue
      const liveBand = altState.bands.find((b) => b.id === crestBand!.id)!
      const liveTile = liveBand.tiles.find((t) => t.r === tile.r && t.c === tile.c)!
      const delta = turnsToCanonical(liveTile)
      for (let k = 0; k < delta; k++) {
        altState = tapTile(altState, crestBand!.id, tile.r, tile.c)
      }
    }
    const altBand = altState.bands.find((b) => b.id === crestBand!.id)!
    const { events: altEvents } = takeEvents(altState)
    expect(altBand.solved).toBe(true)
    expect(altBand.crestDiscovered).toBe(false)
    expect(altEvents.some((e) => e.type === 'knot')).toBe(true)
    expect(altEvents.some((e) => e.type === 'crest')).toBe(false)
  })

  it('restores a held finish without replaying feedback or consuming the next deal', () => {
    const initial = createKumiko({seed:2026})
    const state = solveBandCanonically(initial,1)
    const cloned = restoreKumiko(JSON.parse(JSON.stringify(state)))!
    expect(isKumikoState(cloned)).toBe(true)
    expect(cloned.events).toEqual([])
    expect(cloned.bands[0]!.solved).toBe(true)
    expect(advancePattern(cloned,1)).toEqual(advancePattern(state,1))
    expect(restoreKumiko({version:1,bands:[]})).toBeNull()
    const unknownRoom = JSON.parse(JSON.stringify(state))
    unknownRoom.bands[0].roomCrest = 'not-a-crest'
    expect(restoreKumiko(unknownRoom)).toBeNull()
    const noNight = JSON.parse(JSON.stringify(state))
    noNight.nightRooms = 0
    expect(restoreKumiko(noNight)).toBeNull()
  })

  it('enters rest mode on handoff acceptance and wakes cleanly on touch', () => {
    const ctx = { ...DEFAULT_NIGHT_CONTEXT, calm: 0.8 }
    let state = createKumiko({ seed: 77, calm: 0.8 })
    state = respondToHandoff(state, 'rest', ctx)
    expect(state.resting).toBe(true)
    state = wakeKumiko(state)
    expect(state.resting).toBe(false)

    const slower = respondToHandoff(state, 'slower', ctx)
    expect(slower.resting).toBe(false)
    expect(slower.pacing.manualSlowOffset).toBeGreaterThan(0)
  })
})
