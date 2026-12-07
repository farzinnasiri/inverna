import { describe, expect, it } from 'vitest'
import { computeDescent, pulseRate } from './arc'
import { bandHz, isSilent, PRESETS, presetById, SILENT_MIX } from './catalog'
import { HARMONIC_KEYS, resolveGameNotes, type HarmonicKeyId } from './harmonics'

describe('Neuroacoustic harmonics & Iso-descent', () => {
  it('validates every preset has a monotonic descent range, valid harmonic key, and audible mix', () => {
    for (const p of PRESETS) {
      expect(p.descentRange[0]).toBeGreaterThan(p.descentRange[1])
      expect(p.descentRange[1]).toBeGreaterThan(p.descentRange[2])
      expect(HARMONIC_KEYS[p.harmonicKey]).toBeDefined()
      expect(isSilent(p.mix)).toBe(false)
    }
    expect(isSilent(SILENT_MIX)).toBe(true)
  })

  it('quantizes game cues to the active scale, softens with darkness, and stays audible on phone speakers', () => {
    for (const keyId of Object.keys(HARMONIC_KEYS) as HarmonicKeyId[]) {
      const scale = new Set(HARMONIC_KEYS[keyId].scaleHz)
      for (const cue of ['tap', 'place', 'clear', 'chime', 'undo'] as const) {
        const bright = resolveGameNotes(cue, keyId, 3, 0)
        const dark = resolveGameNotes(cue, keyId, 3, 1)
        expect(dark).toHaveLength(bright.length)
        for (let i = 0; i < bright.length; i++) {
          expect(scale.has(bright[i]!.freq)).toBe(true)
          expect(dark[i]!.cutoff).toBeLessThan(bright[i]!.cutoff)
          expect(dark[i]!.gain).toBeLessThan(bright[i]!.gain)
        }
        if (cue !== 'chime') {
          expect(dark[0]!.cutoff).toBeGreaterThan(1150)
          expect(bright[0]!.cutoff).toBeGreaterThan(1700)
        }
      }
      expect(resolveGameNotes('exhale', keyId, 0, 1)[0]!.cutoff).toBeLessThan(700)
    }
  })

  it('places game cues an octave above playing music without wandering taps', () => {
    for (const keyId of Object.keys(HARMONIC_KEYS) as HarmonicKeyId[]) {
      const scale = HARMONIC_KEYS[keyId].scaleHz
      for (const cue of ['tap', 'place', 'clear', 'chime', 'undo'] as const) {
        const alone = resolveGameNotes(cue, keyId, 3, 0)
        const over = resolveGameNotes(cue, keyId, 3, 0, true)
        over.forEach((n) => {
          expect(scale.some((f) => Math.abs(f * 2 - n.freq) < 1e-6)).toBe(true)
          expect(n.gain).toBeLessThan(Math.max(...alone.map((a) => a.gain)))
        })
      }
      const taps = Array.from({ length: 12 }, (_, i) => resolveGameNotes('tap', keyId, i, 0, true)[0]!.freq)
      expect(new Set(taps).size).toBeLessThanOrEqual(2)
    }
  })

  it('keeps onboarding drop, resolve, and exhale chords in key and capped to voice limits', () => {
    const scale = HARMONIC_KEYS['d-dorian'].scaleHz
    const inKey = (f: number) => scale.some((s) => [0.5, 1, 2].some((o) => Math.abs(s * o - f) < 1e-6))

    const steps = [0, 1, 2, 3].map((i) => resolveGameNotes('drop', 'd-dorian', i, 0, true))
    expect(new Set(steps.map((s) => s[0]!.freq)).size).toBe(4)
    steps.forEach((notes) => notes.forEach((n) => expect(inKey(n.freq)).toBe(true)))

    const resolve = resolveGameNotes('resolve', 'd-dorian', 0, 0, true)
    expect(resolve.length).toBeGreaterThanOrEqual(3)
    expect(resolve.at(-1)!.freq).toBe(scale[0])

    const exhale = resolveGameNotes('exhale', 'd-dorian', 0, 0)
    expect(exhale.length).toBeLessThanOrEqual(8)
    exhale.forEach((n) => expect(inKey(n.freq)).toBe(true))
  })

  it('descends from unwind -> drift -> still during a wind down and holds steady outside one', () => {
    const thetaPreset = presetById('theta-rain')!
    const start = new Date(2026, 10, 24, 22, 30, 0)
    const session = { startedAt: start.getTime(), minutes: 30 }

    const d1 = computeDescent({ now: start, session, preset: thetaPreset, depth: 'deep' })
    const d2 = computeDescent({ now: new Date(start.getTime() + 15 * 60_000), session, preset: thetaPreset, depth: 'deep' })
    const d3 = computeDescent({ now: new Date(start.getTime() + 27 * 60_000), session, preset: thetaPreset, depth: 'deep' })
    expect([d1.phase, d2.phase, d3.phase]).toEqual(['unwind', 'drift', 'still'])
    expect(d1.modHz).toBeGreaterThan(d2.modHz)
    expect(d2.modHz).toBeGreaterThan(d3.modHz)
    expect(d1.masterCutoffHz).toBeGreaterThan(d3.masterCutoffHz)
    expect(pulseRate('alpha', d3)).toBe(d3.modHz)

    // Outside a wind down: sound keeps its own band pulse and depth scales modulation.
    const idle = computeDescent({ now: start, preset: thetaPreset, depth: 'subtle', band: 'alpha' })
    expect(idle.autoActive).toBe(false)
    expect(idle.modHz).toBe(bandHz('alpha'))
    expect(pulseRate('alpha', idle)).toBe(bandHz('alpha'))

    const off = computeDescent({ now: start, session, preset: thetaPreset, depth: 'off' })
    expect(off.amDepth).toBe(0)
    expect(off.binauralScale).toBe(0)
    expect(pulseRate('theta', off)).toBeNull()
  })
})
