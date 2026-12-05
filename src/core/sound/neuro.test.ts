import { describe, expect, it } from 'vitest'
import { DEFAULT_SCHEDULE, type Schedule } from '../night'
import { computeDescent } from './arc'
import { DEFAULT_PRESET_ID, isSilent, PRESETS, presetById, SILENT_MIX } from './catalog'
import { HARMONIC_KEYS, resolveGameNotes, type HarmonicKeyId } from './harmonics'

describe('Neuroacoustic catalog', () => {
  it('promotes Theta Rain as the flagship default with 12 presets across 2 pages of 6', () => {
    expect(DEFAULT_PRESET_ID).toBe('theta-rain')
    expect(PRESETS[0]?.id).toBe('theta-rain')
    expect(PRESETS).toHaveLength(12)
    expect(PRESETS.filter((p) => p.page === 0)).toHaveLength(6)
    expect(PRESETS.filter((p) => p.page === 1)).toHaveLength(6)
    expect(presetById('nocturne')?.mix.classicalMotif).toBe('nocturne')
    expect(presetById('ink-reverie')?.mix.classicalMotif).toBe('reverie')
    for (const p of PRESETS) {
      expect(p.descentRange[0]).toBeGreaterThan(p.descentRange[1])
      expect(p.descentRange[1]).toBeGreaterThan(p.descentRange[2])
      expect(p.hint.length).toBeLessThanOrEqual(28)
      expect(HARMONIC_KEYS[p.harmonicKey]).toBeDefined()
      expect(isSilent(p.mix)).toBe(false)
    }
    expect(isSilent(SILENT_MIX)).toBe(true)
  })
})

describe('Harmonic game-cue quantizer', () => {
  it('quantizes every cue note strictly to the active scale and softens with Iso darkness', () => {
    const keys = Object.keys(HARMONIC_KEYS) as HarmonicKeyId[]
    for (const keyId of keys) {
      const scale = new Set(HARMONIC_KEYS[keyId].scaleHz)
      for (const cue of ['tap', 'place', 'clear', 'chime', 'undo'] as const) {
        const brightNotes = resolveGameNotes(cue, keyId, 3, 0)
        const darkNotes = resolveGameNotes(cue, keyId, 3, 1)
        expect(brightNotes.length).toBeGreaterThan(0)
        expect(darkNotes.length).toBe(brightNotes.length)
        for (let i = 0; i < brightNotes.length; i++) {
          expect(scale.has(brightNotes[i]!.freq)).toBe(true)
          expect(darkNotes[i]!.cutoff).toBeLessThan(brightNotes[i]!.cutoff)
          expect(darkNotes[i]!.gain).toBeLessThan(brightNotes[i]!.gain)
        }
      }
    }
  })

  it('keeps the out-breath chord in the key (octaves allowed) and softens it with darkness', () => {
    for (const keyId of Object.keys(HARMONIC_KEYS) as HarmonicKeyId[]) {
      const scale = HARMONIC_KEYS[keyId].scaleHz
      const inKey = (f: number) => scale.some((s) => [0.5, 1, 2].some((o) => Math.abs(s * o - f) < 1e-6))
      const bright = resolveGameNotes('exhale', keyId, 0, 0)
      const dark = resolveGameNotes('exhale', keyId, 0, 1)
      expect(bright.length).toBeLessThanOrEqual(8) // the cue voice cap
      bright.forEach((n, i) => {
        expect(inKey(n.freq)).toBe(true)
        expect(dark[i]!.cutoff).toBeLessThan(n.cutoff)
      })
    }
  })

  it('keeps game cues out of the playing music: an octave above it, quieter, and taps that don’t wander', () => {
    // Playtest: cues "overlap in a bad way" with the sound. The motif plays this scale in this octave.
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

  it('cycles tap notes melodically across steps without static repetition', () => {
    const freqs = Array.from({ length: 6 }, (_, i) => resolveGameNotes('tap', 'd-dorian', i, 0)[0]!.freq)
    expect(new Set(freqs).size).toBeGreaterThanOrEqual(4)
  })

  it('keeps onboarding drop and resolve notes in the rain key and consistent over rain', () => {
    const scale = HARMONIC_KEYS['d-dorian'].scaleHz
    const inKey = (f: number) => scale.some((s) => [0.5, 1, 2].some((o) => Math.abs(s * o - f) < 1e-6))

    const steps = [0, 1, 2, 3].map((i) => resolveGameNotes('drop', 'd-dorian', i, 0, true))
    expect(new Set(steps.map((s) => s[0]!.freq)).size).toBe(4)
    for (const notes of steps) {
      notes.forEach((n) => expect(inKey(n.freq)).toBe(true))
    }

    const alone = resolveGameNotes('drop', 'd-dorian', 1, 0, false)
    const overRain = resolveGameNotes('drop', 'd-dorian', 1, 0, true)
    expect(overRain[0]!.freq).toBe(alone[0]!.freq)

    const resolve = resolveGameNotes('resolve', 'd-dorian', 0, 0, true)
    expect(resolve.length).toBeGreaterThanOrEqual(3)
    resolve.forEach((n) => expect(inKey(n.freq)).toBe(true))
    // Resolves onto the root of the scale.
    expect(resolve[resolve.length - 1]!.freq).toBe(scale[0])
  })
})

describe('Unplug Iso-descent engine', () => {
  const schedule: Schedule = { ...DEFAULT_SCHEDULE, bedtime: '23:00', enabled: true }
  const thetaPreset = presetById('theta-rain')!

  it('descends smoothly from Unwind -> Drift -> Still across an active Unplug session', () => {
    const start = new Date(2026, 10, 24, 22, 30, 0)
    const session = { startedAt: start.getTime(), minutes: 30, presetId: thetaPreset.id }
    const t00 = start
    const t15 = new Date(start.getTime() + 15 * 60_000)
    const t27 = new Date(start.getTime() + 27 * 60_000)

    const d1 = computeDescent({ schedule, now: t00, session, preset: thetaPreset, depth: 'deep' })
    const d2 = computeDescent({ schedule, now: t15, session, preset: thetaPreset, depth: 'deep' })
    const d3 = computeDescent({ schedule, now: t27, session, preset: thetaPreset, depth: 'deep' })

    expect(d1.phase).toBe('unwind')
    expect(d2.phase).toBe('drift')
    expect(d3.phase).toBe('still')

    // Modulation frequency drops, warmth darkens, and breath slows toward lights out
    expect(d1.modHz).toBeGreaterThan(d2.modHz)
    expect(d2.modHz).toBeGreaterThan(d3.modHz)
    expect(d1.masterCutoffHz).toBeGreaterThan(d2.masterCutoffHz)
    expect(d2.masterCutoffHz).toBeGreaterThan(d3.masterCutoffHz)
    expect(d1.cueDarkness).toBeLessThan(d3.cueDarkness)
    expect(d3.breathHz).toBeGreaterThanOrEqual(0.085)
    expect(d3.breathHz).toBeLessThanOrEqual(0.11)
  })

  it('does not descend passively from bedtime alone when no Unplug session is active', () => {
    const t30 = new Date(2026, 10, 24, 22, 30, 0)
    const t05 = new Date(2026, 10, 24, 22, 55, 0)

    const d1 = computeDescent({ schedule, now: t30, preset: thetaPreset, depth: 'deep' })
    const d2 = computeDescent({ schedule, now: t05, preset: thetaPreset, depth: 'deep' })

    expect(d1.autoActive).toBe(false)
    expect(d2.autoActive).toBe(false)
    expect(d1.progress).toBe(0.5)
    expect(d2.progress).toBe(0.5)
  })

  it('respects modulation depth Off / Subtle / Deep', () => {
    const start = new Date(2026, 10, 24, 22, 30, 0)
    const session = { startedAt: start.getTime(), minutes: 30, presetId: thetaPreset.id }
    const now = new Date(start.getTime() + 15 * 60_000)
    const off = computeDescent({ schedule, now, session, preset: thetaPreset, depth: 'off' })
    const subtle = computeDescent({ schedule, now, session, preset: thetaPreset, depth: 'subtle' })
    const deep = computeDescent({ schedule, now, session, preset: thetaPreset, depth: 'deep' })

    expect(off.amDepth).toBe(0)
    expect(off.binauralScale).toBe(0)
    expect(subtle.amDepth).toBeGreaterThan(0)
    expect(deep.amDepth).toBeGreaterThan(subtle.amDepth)
  })

})

describe('game sounds through a phone speaker', () => {
  it('keeps a move bright enough to hear, even at the darkest, while slow phrases stay soft', () => {
    for (const key of Object.keys(HARMONIC_KEYS) as HarmonicKeyId[]) {
      for (const cue of ['tap', 'place', 'clear', 'undo'] as const) {
        const lead = resolveGameNotes(cue, key, 0, 1)[0]!
        expect(lead.cutoff).toBeGreaterThan(1150)
        expect(resolveGameNotes(cue, key, 0, 0)[0]!.cutoff).toBeGreaterThan(1700)
      }
      expect(resolveGameNotes('exhale', key, 0, 1)[0]!.cutoff).toBeLessThan(700)
    }
  })

  it('plays a move over music an octave up and only a little quieter', () => {
    const alone = resolveGameNotes('tap', 'd-dorian', 0, 0.5, false)[0]!
    const over = resolveGameNotes('tap', 'd-dorian', 0, 0.5, true)[0]!
    expect(over.gain / alone.gain).toBeGreaterThanOrEqual(0.7)
  })
})
