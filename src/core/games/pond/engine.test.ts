import { describe, expect, it } from 'vitest'
import {
  beginStroke,
  closedBuds,
  createPond,
  CULPRIT_MS,
  DEFAULT_TUNING,
  depthIn,
  END_SETTLE_MS,
  endStroke,
  extendStroke,
  familyReach,
  IDLE_HANDOFF_MS,
  isPondState,
  loopAround,
  nextLevel,
  pathLength,
  pondParams,
  pondPhase,
  pondPicture,
  pointInPolygon,
  REST_AFTER_MS,
  restPond,
  SLEEPER_SLACK,
  sleeperCount,
  SPINE_POINTS,
  SPINE_SPACING,
  takeEvents,
  tapPond,
  tickPond,
  touchPond,
  wakePond,
  type Bud,
  type PondEvent,
  type PondState,
  type Vec2,
} from './engine'
import { choosePicture, maxFamiliesForCalm, MIN_SPACING, PICTURE_BOX_HEIGHT, PICTURES } from './pictures'

const ASPECT = 844 / 390
const TOP = 110 / 390
const BOTTOM = 60 / 390

function fresh(
  opts: { seed?: number; calm?: number; teach?: number; picture?: string; level?: number; mode?: 'pictures' | 'endless' } = {},
): PondState {
  return createPond({
    seed: opts.seed ?? 7,
    calm: opts.calm ?? 0,
    aspect: ASPECT,
    top: TOP,
    bottom: BOTTOM,
    teach: opts.teach ?? 1,
    picture: opts.picture,
    level: opts.level ?? 0,
    mode: opts.mode,
  })
}

function run(state: PondState, ms: number, calm = 0): { s: PondState; events: PondEvent[] } {
  let s = state
  const events: PondEvent[] = []
  for (let t = 0; t < ms; t += 16) {
    const [ev, next] = takeEvents(tickPond(s, 16, calm))
    events.push(...ev)
    s = next
  }
  return { s, events }
}

const loops = (events: PondEvent[]) => events.filter((e): e is Extract<PondEvent, { type: 'loop' }> => e.type === 'loop')

function drawLasso(state: PondState, around: readonly Vec2[], calm = 0, pad = 0.06): PondState {
  const loop = loopAround(around, pad)
  const pts = [...loop, ...loop.slice(0, 6)]
  let s = beginStroke(state, pts[0]!.x, pts[0]!.y)
  pts.forEach((p, i) => {
    s = extendStroke(s, p.x + Math.sin(i * 1.7) * 0.004, p.y + Math.cos(i * 1.3) * 0.004, calm)
  })
  return endStroke(s)
}

const familyBuds = (s: PondState, f: number): Bud[] => s.buds.filter((b) => b.family === f)
const isOpen = (s: PondState, id: number) => s.buds.find((b) => b.id === id)!.openAt !== null

describe('Pond engine', () => {
  it('validates every picture geometry, koi spine, breath fit per stroke, and calm picture selection', () => {
    expect(new Set(PICTURES.map((p) => p.id)).size).toBe(PICTURES.length)
    const baseBreath = pondParams(0).breath

    for (const pic of PICTURES) {
      expect(pic.families.length).toBeGreaterThanOrEqual(2)
      expect(pic.families.length).toBeLessThanOrEqual(5)
      expect(pic.name.length > 0 && pic.kanji.length > 0).toBe(true)

      const rawPts = pic.families.flatMap((f) => f.points)
      for (const [x, y] of rawPts) {
        expect(x).toBeGreaterThanOrEqual(0)
        expect(x).toBeLessThanOrEqual(1)
        expect(y).toBeGreaterThanOrEqual(0)
        expect(y).toBeLessThanOrEqual(PICTURE_BOX_HEIGHT)
      }
      for (let i = 0; i < rawPts.length; i++) {
        for (let j = i + 1; j < rawPts.length; j++) {
          expect(Math.hypot(rawPts[i]![0] - rawPts[j]![0], rawPts[i]![1] - rawPts[j]![1]), pic.id).toBeGreaterThanOrEqual(MIN_SPACING)
        }
      }

      const s = fresh({ picture: pic.id })
      expect(s.families).toHaveLength(pic.families.length)
      expect(s.buds).toHaveLength(rawPts.length)
      for (const b of s.buds) {
        expect(b.x).toBeGreaterThan(0.04)
        expect(b.x).toBeLessThan(0.96)
        expect(b.y).toBeGreaterThan(TOP)
        expect(b.y).toBeLessThan(ASPECT - BOTTOM)
      }
      expect(s.koi.y).toBeGreaterThan(Math.max(...s.buds.map((b) => b.y)))

      // Every single family fits inside a breath (both snug and wide wobbly loop).
      for (const f of s.families) {
        const pts = f.buds.map((id) => s.buds.find((b) => b.id === id)!)
        const hug = 2 * pathLength(pts, f.closed) + 2 * Math.PI * 0.06
        const hull = pathLength(loopAround(pts), true)
        expect(Math.min(hug, hull), `${pic.id} stroke ${f.id}`).toBeLessThan(baseBreath * 0.92)

        const wide = loopAround(pts, 0.08)
        const path = [...wide, ...wide.slice(0, Math.round(wide.length / 3))]
        let st = beginStroke(s, path[0]!.x, path[0]!.y)
        path.forEach((p, i) => {
          st = extendStroke(st, p.x + Math.sin(i * 1.7) * 0.01, p.y + Math.cos(i * 1.3) * 0.01, 0)
        })
        expect(st.stroke!.spent, `${pic.id} family ${f.id}`).toBe(false)
      }
      if (pic.families.length >= 3) {
        expect(pathLength(loopAround(s.buds), true), pic.id).toBeGreaterThan(baseBreath)
      }
    }

    // Koi spine spacing.
    const s = fresh()
    expect(s.koi.spine).toHaveLength(SPINE_POINTS)
    for (let i = 1; i < SPINE_POINTS; i++) {
      expect(Math.hypot(s.koi.spine[i]!.x - s.koi.spine[i - 1]!.x, s.koi.spine[i]!.y - s.koi.spine[i - 1]!.y)).toBeCloseTo(SPINE_SPACING, 6)
    }

    // Calm chooses simpler pictures and avoids recent ones.
    const recent = ['crescent', 'fuji', 'wave']
    for (let i = 0; i < 30; i++) {
      expect(choosePicture(i / 30, 1).families.length).toBeLessThanOrEqual(maxFamiliesForCalm(1))
      expect(recent).not.toContain(choosePicture(i / 30, 0, recent).id)
    }
  })

  it('rejects saves with damaged nested fields so tick never throws', () => {
    const good = JSON.parse(JSON.stringify(fresh({ seed: 7 })))
    for (const damage of [
      (s: Record<string, unknown>) => (s.stroke = {}),
      (s: Record<string, unknown>) => (s.route = { points: [{ x: 0 }] }),
      (s: Record<string, unknown>) => (s.inks = [{ id: 1 }]),
      (s: Record<string, unknown>) => (s.plans = [{ kind: 'loop' }]),
      (s: Record<string, unknown>) => (s.buds = [{ x: 0, y: 0 }]),
    ]) {
      const bad = JSON.parse(JSON.stringify(good))
      damage(bad)
      expect(isPondState(bad)).toBe(false)
    }
  })

  it('caps a stroke at the breath limit with one spent event, and rejects a giant loop over multiple families', () => {
    const base = fresh()
    let s = beginStroke(base, 0.1, 0.6)
    const breath = Math.max(pondParams(0).breath, familyReach(base))
    let spent = 0
    for (let i = 0; i < 400; i++) {
      s = extendStroke(s, 0.1 + 0.8 * Math.abs(Math.sin(i * 0.05)), 0.6 + i * 0.002, 0)
      const [ev, next] = takeEvents(s)
      spent += ev.filter((e) => e.type === 'spent').length
      s = next
    }
    expect(s.stroke!.spent).toBe(true)
    expect(pathLength(s.stroke!.points)).toBeLessThanOrEqual(breath + 1e-6)
    expect(pathLength(s.stroke!.points)).toBeGreaterThan(breath - 0.01)
    expect(spent).toBe(1)

    for (const picId of ['fuji', 'maple']) {
      let g = fresh({ picture: picId })
      let st = beginStroke(g, g.buds[0]!.x, g.buds[0]!.y)
      for (const p of loopAround(g.buds, 0.06)) st = extendStroke(st, p.x, p.y, 0, { ...DEFAULT_TUNING, breath: 10 })
      g = run(endStroke(st), 8000).s
      expect(g.completedAt, picId).toBeNull()
      expect(g.families.some((f) => f.doneAt !== null), picId).toBe(false)
    }
  })

  it('blooms a full family in one breath, opens partials without drawing the stroke, and muddies multi-family loops', () => {
    // Full single family draws its stroke.
    let s = fresh({ picture: 'fuji' })
    const fam2 = familyBuds(s, 2)
    let r = run(drawLasso(s, fam2), 6000)
    expect(loops(r.events).filter((e) => e.k > 0)[0]).toMatchObject({ k: fam2.length, strokes: 1 })
    expect(fam2.every((b) => isOpen(r.s, b.id))).toBe(true)
    expect(r.s.families[2]!.doneAt).not.toBeNull()
    expect(r.s.families[0]!.doneAt).toBeNull()

    // Partial loops open buds without drawing the stroke until one breath encircles the whole family.
    s = fresh({ picture: 'fuji' })
    const fam0 = familyBuds(s, 0)
    r = run(drawLasso(s, fam0.slice(0, 2), 0, 0.045), 6000)
    expect(fam0.slice(0, 2).every((b) => isOpen(r.s, b.id))).toBe(true)
    expect(r.s.families[0]!.doneAt).toBeNull()
    r = run(drawLasso(r.s, fam0.slice(2), 0, 0.045), 6000)
    expect(fam0.every((b) => isOpen(r.s, b.id))).toBe(true)
    expect(r.s.families[0]!.doneAt).toBeNull()
    r = run(drawLasso(r.s, fam0, 0, 0.05), 6000)
    expect(r.s.families[0]!.doneAt).not.toBeNull()
    expect(loops(r.events).find((e) => !e.muddy)?.strokes).toBe(1)

    // Two unfinished families in one loop muddy it and open nothing.
    const both = [...familyBuds(s, 0), ...familyBuds(s, 2)]
    r = run(drawLasso(s, both, 0, 0.05), 6000)
    expect(loops(r.events)[0]).toMatchObject({ muddy: true, k: 0 })
    expect(both.some((b) => isOpen(r.s, b.id))).toBe(false)
    expect(r.s.muddy).toBe(1)
  })

  it('places sleepers safely with level, forgives shallow sleepers, and muddies + marks deep sleepers as culprits', () => {
    expect(sleeperCount(0)).toBe(0)
    expect(sleeperCount(0.5)).toBeGreaterThan(sleeperCount(0.2))
    expect(fresh({ level: 0.9, teach: 0 }).sleepers).toHaveLength(0)

    for (const pic of PICTURES) {
      const s = fresh({ picture: pic.id, level: 0.9, seed: 11 })
      expect(s.sleepers.length, pic.id).toBeGreaterThan(0)
      for (const sl of s.sleepers) {
        for (const b of s.buds) expect(Math.hypot(sl.x - b.x, sl.y - b.y)).toBeGreaterThanOrEqual(0.07)
      }
    }

    // Real generated sleeper inside a lone family muddies the loop.
    let found = false
    for (let seed = 1; seed < 60 && !found; seed++) {
      const s0 = fresh({ picture: 'maple', seed, level: 0.9 })
      for (const f of s0.families) {
        const pts = familyBuds(s0, f.id)
        const hull = loopAround(pts, 0.05)
        if (!s0.sleepers.some((sl) => pointInPolygon(sl, hull))) continue
        if (s0.families.some((g) => g.id !== f.id && familyBuds(s0, g.id).some((b) => pointInPolygon(b, hull)))) continue
        const r = run(drawLasso(s0, pts, 0, 0.05), 6000)
        expect(loops(r.events)[0]?.muddy).toBe(true)
        expect(pts.some((b) => isOpen(r.s, b.id))).toBe(false)
        found = true
        break
      }
    }
    expect(found).toBe(true)

    // Shallow sleeper is forgiven; deep sleeper spoils and clears after CULPRIT_MS.
    const s0 = fresh({ picture: 'fuji' })
    const fam = familyBuds(s0, 2)
    const hull = loopAround(fam, 0.06)
    const edge = hull[Math.floor(hull.length / 4)]!
    const cx = fam.reduce((a, b) => a + b.x, 0) / fam.length
    const cy = fam.reduce((a, b) => a + b.y, 0) / fam.length
    const shallow = { id: 900, phase: 0, x: edge.x + (cx - edge.x) * 0.06, y: edge.y + (cy - edge.y) * 0.06 }
    expect(depthIn(shallow, hull)).toBeLessThan(SLEEPER_SLACK)
    const clean = run(drawLasso({ ...s0, sleepers: [shallow] }, fam, 0, 0.06), 6000)
    expect(loops(clean.events)[0]?.muddy).toBe(false)
    expect(clean.s.families[2]!.doneAt).not.toBeNull()

    const deep = { id: 901, phase: 0, x: cx, y: cy + 0.03 }
    let st = drawLasso({ ...s0, sleepers: [deep] }, fam, 0, 0.06)
    const seen: PondEvent[] = []
    for (let t = 0; t < 3000 && loops(seen).length === 0; t += 16) {
      const [ev, next] = takeEvents(tickPond(st, 16, 0))
      seen.push(...ev)
      st = next
    }
    expect(loops(seen)[0]?.muddy).toBe(true)
    expect(st.culprits).toEqual([expect.objectContaining({ x: deep.x, y: deep.y })])
    expect(run(st, CULPRIT_MS + 200).s.culprits).toEqual([])
  })

  it('opens tapped buds without finishing the picture, glides to open-water taps, and swims open strokes', () => {
    let s = fresh({ picture: 'crescent', level: 0.9, seed: 3 })
    while (closedBuds(s).length) {
      const target = closedBuds(s).reduce((a, b) =>
        Math.hypot(a.x - s.koi.x, a.y - s.koi.y) < Math.hypot(b.x - s.koi.x, b.y - s.koi.y) ? a : b,
      )
      s = tapPond(s, target.x, target.y)
      for (let t = 0; t < 8000 && !isOpen(s, target.id); t += 32) s = takeEvents(tickPond(s, 32, 0))[1]
      expect(isOpen(s, target.id)).toBe(true)
    }
    expect(s.completedAt).toBeNull()

    // Open-water tap glides without opening buds.
    const b0 = fresh({ picture: 'bamboo' })
    const glide = run(tapPond(b0, 0.9, b0.koi.y - 0.05), 3000)
    expect(Math.hypot(glide.s.koi.x - 0.9, glide.s.koi.y - (b0.koi.y - 0.05))).toBeLessThan(0.12)
    expect(loops(glide.events)).toHaveLength(0)
    expect(closedBuds(glide.s)).toHaveLength(b0.buds.length)

    // Open stroke swims as a path without catching anything.
    let open = beginStroke(b0, 0.1, 1.5)
    for (let i = 1; i <= 30; i++) open = extendStroke(open, 0.1 + i * 0.025, 1.5 - i * 0.004, 0)
    open = endStroke(open)
    expect(open.plans[0]?.kind).toBe('path')
    expect(loops(run(open, 4000).events)).toHaveLength(0)
  })

  it('generates spaced playable Endless ponds and adapts Endless level cleanly', () => {
    let custom = 0
    for (let seed = 1; seed <= 25; seed++) {
      const a = fresh({ seed, mode: 'endless', level: 0.4 })
      expect(isPondState(JSON.parse(JSON.stringify(a)))).toBe(true)
      if (a.custom) {
        custom++
        expect(a.families.length).toBeGreaterThanOrEqual(3)
        for (let i = 0; i < a.buds.length; i++) {
          for (let j = i + 1; j < a.buds.length; j++) {
            expect(Math.hypot(a.buds[i]!.x - a.buds[j]!.x, a.buds[i]!.y - a.buds[j]!.y)).toBeGreaterThan(0.06)
          }
        }
        expect(pondPicture(a).name.length).toBeGreaterThan(0)
      }
      // Even a wide wobbly loop round the biggest Endless family fits in one breath.
      for (const f of a.families) {
        const pts = f.buds.map((id) => a.buds.find((b) => b.id === id)!)
        const wide = loopAround(pts, 0.08)
        let st = beginStroke(a, wide[0]!.x, wide[0]!.y)
        wide.forEach((p, i) => {
          st = extendStroke(st, p.x + Math.sin(i * 1.7) * 0.01, p.y + Math.cos(i * 1.3) * 0.01, 0)
        })
        expect(st.stroke!.spent).toBe(false)
      }
    }
    expect(custom).toBeGreaterThan(2)

    expect(nextLevel(0.4, { loopsMade: 4, muddy: 0, families: 4, auto: false })).toBeGreaterThan(0.4)
    expect(nextLevel(0.4, { loopsMade: 12, muddy: 5, families: 4, auto: false })).toBeLessThan(0.4)
    expect(nextLevel(0.4, { loopsMade: 1, muddy: 0, families: 4, auto: true })).toBe(0.4)
    expect(nextLevel(0.95, { loopsMade: 3, muddy: 0, families: 3, auto: false })).toBeLessThanOrEqual(0.95)
  })

  it('auto-completes idle ponds even with sleepers and hands control back on any touch', () => {
    for (const [picture, calm, level] of [
      ['crescent', 1, 0],
      ['maple', 0, 0.9],
    ] as const) {
      const early = run(fresh({ picture, calm, level }), IDLE_HANDOFF_MS - 500, calm)
      expect(early.s.settling).toBe(false)
      let s = early.s
      const events: PondEvent[] = []
      for (let t = 0; t < 5 * 60_000 && s.completedAt === null; t += 32) {
        const [ev, n] = takeEvents(tickPond(s, 32, calm))
        events.push(...ev)
        s = n
      }
      expect(s.completedAt, picture).not.toBeNull()
      expect(s.families.every((f) => f.doneAt !== null)).toBe(true)
      const scored = loops(events).filter((e) => e.k > 0)
      expect(scored.every((e) => e.auto)).toBe(true)
      expect(scored.at(-1)!.last).toBe(true)
    }

    let s = run(fresh(), IDLE_HANDOFF_MS + 1500).s
    expect(s.settling).toBe(true)
    s = touchPond(s)
    expect(s.settling).toBe(false)
    expect(s.route).toBeNull()
    expect(run(s, 10_000).s.settling).toBe(false)
  })

  it('handles completion rest/wake lifecycle, ignores stray input when done, and clears first-play ghost on stroke', () => {
    const base = fresh()
    const done: PondState = {
      ...base,
      buds: base.buds.map((b) => ({ ...b, openAt: 0 })),
      families: base.families.map((f) => ({ ...f, doneAt: 0 })),
      completedAt: 0,
    }
    expect(tapPond(done, 0.5, 0.8).plans).toHaveLength(0)
    expect(beginStroke(done, 0.5, 0.8).stroke).toBeNull()
    expect(restPond(base)).toBe(base)

    const soon = run(done, END_SETTLE_MS + REST_AFTER_MS - 500)
    expect(pondPhase(soon.s)).toBe('painting')
    expect(run(soon.s, 1500).events).toContainEqual({ type: 'rest', auto: true })

    const manual = restPond(done)
    expect(pondPhase(manual)).toBe('resting')
    expect(takeEvents(manual)[0]).toContainEqual({ type: 'rest', auto: false })

    const rested = run(manual, END_SETTLE_MS + 1000).s
    const woken = wakePond(rested)
    expect(pondPhase(woken)).toBe('painting')
    expect(wakePond(woken)).toBe(woken)
    expect(pondPhase(run(woken, REST_AFTER_MS - 1000).s)).toBe('painting')
    expect(pondPhase(run(woken, REST_AFTER_MS + 1000).s)).toBe('resting')

    // First-play ghost lasso clears after completing its family.
    let first = fresh({ teach: 0, picture: 'maple' })
    expect(first.ghost).not.toBeNull()
    const fam = familyBuds(first, first.ghost!.family)
    const after = run(drawLasso(first, fam), 6000)
    expect(after.s.ghost).toBeNull()
    expect(after.s.teach).toBe(1)
    expect(after.events).toContainEqual({ type: 'taught', teach: 1 })
    expect(fresh({ teach: 1 }).ghost).toBeNull()
  })
})
