import { describe, expect, it } from 'vitest'
import { PRESETS } from '../sound/catalog'
import { BACKDROP_IDS, SCENE, isBackdropId, resolveBackdrop, resolveBlend } from './scenes'
import {
  BECKON_SECONDS,
  LOOK_STRIDE,
  MAX_PARTICLES,
  MORPH_SECONDS,
  SCENE_PARTICLES,
  TRANSITION_SECONDS,
  WAVE_SECONDS,
  beckon,
  breatheIn,
  breatheOut,
  chladniAt,
  coverAt,
  createSim,
  particleLook,
  presence,
  prewarm,
  simStep,
  stringEnergy,
  waveBand,
  type Sim,
  type SimEnv,
} from './sim'

const W = 390
const H = 844
const ENV: SimEnv = { timeScale: 1, intensity: 1, breathHz: 0.1 }

function run(s: Sim, seconds: number, target = s.sceneB) {
  for (let k = 0; k < Math.ceil(seconds * 30); k++) simStep(s, 1 / 30, ENV, target, null)
}

const aliveCount = (s: Sim) => s.alive.reduce((n, a) => n + a, 0)

function assertHealthy(s: Sim) {
  const out = new Array(LOOK_STRIDE).fill(0)
  for (let i = 0; i < MAX_PARTICLES; i++) {
    if (!s.alive[i]) continue
    // Thousands of particles per transition. Report the first bad one with
    // enough context to replay it, without building a matcher for every float.
    if (!Number.isFinite(s.x[i]) || !Number.isFinite(s.y[i])) {
      throw new Error(`Scene ${s.sceneB}, particle ${i} has invalid position (${s.x[i]}, ${s.y[i]})`)
    }
    if (!particleLook(s, i, out, 0)) continue
    if (!out.every(Number.isFinite) || out[3] < 0 || out[3] > 1.0001) {
      throw new Error(`Scene ${s.sceneB}, particle ${i} has invalid appearance [${out}]`)
    }
  }
}

describe('backdrop scenes & simulation', () => {
  it('resolves every preset, hand-built mix, and woven blend cleanly', () => {
    for (const p of PRESETS) {
      expect(isBackdropId(p.id)).toBe(true)
      expect(resolveBackdrop(p.id, p.mix)).toBe(p.id)
    }
    const base = PRESETS[0]!.mix
    expect(resolveBackdrop(null, { ...base, layers: { waves: 0.7 } })).toBe('low-tide')
    expect(resolveBackdrop(null, { ...base, classicalMotif: 'adagio' })).toBe('adagio-dusk')
    expect(resolveBlend('theta-rain', base)).toEqual([])
    expect(resolveBlend(null, { ...base, band: null, layers: { rain: 1, fire: 1 } })).toEqual([SCENE.hearth, 1])
    expect(resolveBlend(null, { ...base, band: null, layers: { rain: 1, fire: 0.1 } })).toEqual([])
  })

  it('shares a single particle budget across woven scenes and scales back cleanly', () => {
    const count = (s: Sim, scene: number) => s.owner.filter((o, i) => s.alive[i] && o === scene).length
    const s = createSim(W, H, SCENE.rain, 7)
    prewarm(s, 2)
    for (let k = 0; k < 30 * 15; k++) simStep(s, 1 / 30, ENV, SCENE.rain, null, [SCENE.hearth, 1])
    assertHealthy(s)
    expect(count(s, SCENE.rain)).toBeGreaterThan(SCENE_PARTICLES[SCENE.rain]! * 0.3)
    expect(count(s, SCENE.hearth)).toBeGreaterThan(SCENE_PARTICLES[SCENE.hearth]! * 0.3)
    expect(aliveCount(s)).toBeLessThanOrEqual(Math.max(SCENE_PARTICLES[SCENE.rain]!, SCENE_PARTICLES[SCENE.hearth]!))

    for (let k = 0; k < 30 * 25; k++) simStep(s, 1 / 30, ENV, SCENE.rain, null, [])
    expect(count(s, SCENE.hearth)).toBe(0)
    expect(aliveCount(s)).toBeLessThanOrEqual(SCENE_PARTICLES[SCENE.rain]!)
  })

  it('keeps particles finite during and after a transition from each scene', () => {
    for (let from = 0; from < BACKDROP_IDS.length; from++) {
      const to = (from + 1) % BACKDROP_IDS.length
      const s = createSim(W, H, from, 99 + from)
      prewarm(s, 2)
      run(s, TRANSITION_SECONDS / 2, to)
      expect(s.prog).toBeGreaterThan(0)
      expect(s.prog).toBeLessThan(1)
      assertHealthy(s)
      run(s, TRANSITION_SECONDS + MORPH_SECONDS + 1.5, to)
      expect(s.prog).toBe(1)
      expect(s.sceneA).toBe(to)
      expect(aliveCount(s)).toBe(SCENE_PARTICLES[to])
      assertHealthy(s)
    }
  })

  it('survives mid-morph target changes without visual jumps in front or wash mode', () => {
    const scenes = [SCENE.rain, SCENE.hearth, SCENE.starfield, SCENE.tide]
    const measureJump = (steps: { target: number; wash: number; seconds: number }[]) => {
      const s = createSim(W, H, SCENE.rain, 21)
      const sample = () => {
        const out: number[] = []
        for (let gy = 0; gy < 6; gy++)
          for (let gx = 0; gx < 4; gx++) for (const sc of scenes) out.push(presence(s, sc, (gx + 0.5) * (W / 4), (gy + 0.5) * (H / 6)))
        return out
      }
      let before = sample()
      let worst = 0
      for (const step of steps) {
        for (let k = 0; k < Math.ceil(step.seconds * 30); k++) {
          simStep(s, 1 / 30, { ...ENV, wash: step.wash }, step.target, null)
          const now = sample()
          for (let i = 0; i < now.length; i++) worst = Math.max(worst, Math.abs(now[i]! - before[i]!))
          before = now
        }
      }
      return { worst, s }
    }

    for (const wash of [0, 1]) {
      const { worst, s } = measureJump([
        { target: SCENE.hearth, wash, seconds: TRANSITION_SECONDS * 0.3 },
        { target: SCENE.starfield, wash, seconds: TRANSITION_SECONDS * 0.4 },
        { target: SCENE.tide, wash, seconds: TRANSITION_SECONDS * 3 },
      ])
      expect(worst).toBeLessThan(0.35)
      expect(s.sceneB).toBe(SCENE.tide)
      expect(s.prog).toBe(1)
    }

    // Wash covers both ends of the screen at once, while a radial front starts from one side.
    const checkWash = (wash: number) => {
      const s = createSim(W, H, SCENE.rain, 12)
      for (let k = 0; k < Math.ceil((TRANSITION_SECONDS / 2) * 30); k++) simStep(s, 1 / 30, { ...ENV, wash }, SCENE.hearth, null)
      const pts: boolean[] = []
      for (let gy = 0; gy < 8; gy++) for (let gx = 0; gx < 4; gx++) pts.push(coverAt(s, (gx + 0.5) * (W / 4), (gy + 0.5) * (H / 8), 0) > 0.5)
      return { top: pts.slice(0, 8).filter(Boolean).length, bottom: pts.slice(24).filter(Boolean).length }
    }
    expect(checkWash(1).top).toBeGreaterThan(0)
    expect(checkWash(1).bottom).toBeGreaterThan(0)
    const front = checkWash(0)
    expect(front.top === 0 || front.bottom === 0).toBe(true)
  })

  it('is deterministic and drives Nocturne string plucks and Adagio Chladni convergence', () => {
    const a = createSim(W, H, SCENE.hearth, 42)
    const b = createSim(W, H, SCENE.hearth, 42)
    run(a, 2, SCENE.cove)
    run(b, 2, SCENE.cove)
    expect(a.x).toEqual(b.x)
    expect(a.y).toEqual(b.y)

    const noc = createSim(W, H, SCENE.nocturne, 3)
    const cue = { id: 1, kind: 'nocturne' as const, notes: [0, 0, 0.068, 2.8, 0.55, 1, 0.056, 1.9] }
    simStep(noc, 1 / 30, ENV, SCENE.nocturne, cue)
    expect(stringEnergy(noc, 0)).toBeGreaterThan(0.5)
    run(noc, 0.6)
    expect(stringEnergy(noc, 2)).toBeGreaterThan(0.4)

    const ada = createSim(W, H, SCENE.adagio, 11)
    const meanF = () => {
      let sum = 0
      for (let i = 0; i < SCENE_PARTICLES[SCENE.adagio]!; i++) sum += Math.abs(chladniAt(ada, ada.x[i]!, ada.y[i]!))
      return sum / SCENE_PARTICLES[SCENE.adagio]!
    }
    const before = meanF()
    run(ada, 8)
    expect(meanF()).toBeLessThan(before * 0.5)
  })

  it('gathers particles on in-breath, sends overlapping out-breath waves, and animates beckon glint', () => {
    const OX = W / 2
    const OY = 48
    const meanDist = (s: Sim) => {
      let sum = 0
      let n = 0
      for (let i = 0; i < MAX_PARTICLES; i++) {
        if (!s.alive[i]) continue
        sum += Math.hypot(s.x[i]! - OX, s.y[i]! - OY)
        n++
      }
      return sum / n
    }

    const still = createSim(W, H, SCENE.starfield, 11)
    const held = createSim(W, H, SCENE.starfield, 11)
    prewarm(still, 2)
    prewarm(held, 2)
    breatheIn(held, OX, OY, 1)
    run(still, 3)
    run(held, 3)
    expect(meanDist(held)).toBeLessThan(meanDist(still) - 10)

    breatheOut(held, 1)
    run(held, 0.8)
    const firstR = held.waveR
    expect(waveBand(held, OX, OY + firstR)).toBeGreaterThan(0.2)
    breatheOut(held, 0.5)
    run(held, 0.2)
    expect(held.echoR).toBeGreaterThan(firstR)
    assertHealthy(held)
    run(held, WAVE_SECONDS)
    expect(held.waveR).toBe(-1)
    expect(held.echoR).toBe(-1)

    const inv = createSim(W, H, SCENE.rain, 4)
    breatheIn(inv, OX, OY, 0)
    beckon(inv)
    run(inv, BECKON_SECONDS)
    expect(inv.glint).toBeGreaterThan(0.5)
  })
})
