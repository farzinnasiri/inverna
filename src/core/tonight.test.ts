import { describe, expect, it } from 'vitest'
import { FREE_PRESETS } from './access'
import { DEFAULT_SCHEDULE } from './night'
import { PRESETS, SILENT_MIX } from './sound/catalog'
import {
  chooseSounds,
  dayHour,
  dayLevel,
  dayPartsSoFar,
  defaultBody,
  defaultMind,
  defaultSleepy,
  intentOf,
  napKind,
  napMinutesAt,
  napPositionOf,
  pickSpotOf,
  sleepyOfBody,
  soundSpot,
  spotOf,
  stageOf,
  windDownLength,
  type SoundCandidate,
} from './tonight'

const at = (h: number, m = 0, day = 10) => new Date(2026, 11, day, h, m)
const midnight = { ...DEFAULT_SCHEDULE, bedtime: '00:00' }
const all: SoundCandidate[] = PRESETS.map((p) => ({ id: p.id, family: p.scene, mix: p.mix }))
const free = all.filter((c) => FREE_PRESETS.includes(c.id))

describe('tonight: where the sliders start', () => {
  it('puts sleepiness in the middle at bedtime and moves it with the clock', () => {
    expect(defaultSleepy(midnight, at(0, 0, 11))).toBeCloseTo(0.5)
    // Bedtime 12 and it's 2 AM: very sleepy.
    expect(stageOf(defaultSleepy(midnight, at(2, 0, 11)))).toBe(3)
    // An hour early: a little sleepy. Mid-afternoon: wide awake.
    expect(stageOf(defaultSleepy(midnight, at(23, 0)))).toBe(1)
    expect(stageOf(defaultSleepy(midnight, at(16, 0)))).toBe(0)
    expect(defaultSleepy({ ...midnight, enabled: false }, at(2, 0, 11))).toBe(0.5)
  })

  it('starts the mind where onboarding left it', () => {
    expect(defaultMind(0.85)).toBe(0.85)
    expect(defaultMind(null)).toBe(0.5)
  })

  it('paces games to the answers', () => {
    expect(intentOf({ sleepy: 0.9, mind: 0.9 })).toBe('melt')
    expect(intentOf({ sleepy: 0.3, mind: 0.8 })).toBe('focus')
    expect(intentOf({ sleepy: 0.6, mind: 0.2 })).toBe('melt')
    expect(intentOf({ sleepy: 0.1, mind: 0.1 })).toBe('light')
  })
})

describe('tonight: three sounds to choose from', () => {
  it('offers three different kinds, the best in the middle, for every answer', () => {
    for (const sleepy of [0, 0.3, 0.6, 1]) {
      for (const mind of [0, 0.3, 0.6, 1]) {
        for (const pool of [all, free]) {
          const { options, selected } = chooseSounds(spotOf({ sleepy, mind }), pool)
          expect(options).toHaveLength(3)
          expect(selected).toBe(1)
          expect(new Set(options).size).toBe(3)
          expect(options.every((id) => pool.some((c) => c.id === id))).toBe(true)
        }
        const families = chooseSounds(spotOf({ sleepy, mind }), all).options.map((id) => all.find((c) => c.id === id)!.family)
        expect(new Set(families).size).toBe(3)
      }
    }
  })

  it('gives a busy, sleepy mind a deep steady sound and a quiet, awake one music', () => {
    const sleepyBusy = chooseSounds(spotOf({ sleepy: 0.9, mind: 0.9 }), all)
    expect(['delta', 'waves']).toContain(all.find((c) => c.id === sleepyBusy.options[1])!.family)
    const awakeCalm = chooseSounds(spotOf({ sleepy: 0.1, mind: 0.1 }), all)
    expect(PRESETS.find((p) => p.id === awakeCalm.options[1])!.mix.classicalMotif).toBeTruthy()
  })

  it('always includes their own sound, and keeps a playing sound in the middle', () => {
    const mine: SoundCandidate = { id: 'mine', family: 'own', mix: { ...SILENT_MIX, layers: { rain: 0.4 } } }
    expect(chooseSounds(spotOf({ sleepy: 0.5, mind: 0.5 }), [...free, mine], { own: 'mine' }).options).toContain('mine')
    const match = chooseSounds(soundSpot(mine), [...all, mine])
    expect(match.options[match.selected]).toBe(mine.id)
    const kept = chooseSounds(spotOf({ sleepy: 0.1, mind: 0.1 }), all, { playing: 'deep-drift' })
    expect(kept.options[1]).toBe('deep-drift')
    expect(kept.keptPlaying).toBe(true)
  })

  it('selects a sound at its own spot even when candidates arrive in a different order', () => {
    const reverse = [...all].reverse()
    for (const sound of all) {
      const spot = soundSpot(sound)
      for (const pool of [all, reverse]) {
        const { options, selected } = chooseSounds(spot, pool)
        // Sounds can share a spot. Either is a valid match.
        expect(soundSpot(pool.find(c => c.id === options[selected])!)).toEqual(spot)
      }
    }
  })
})

describe('tonight: help me pick (mind, body, day)', () => {
  it('counts only the parts of the day so far, and 2 AM as the same day', () => {
    expect(dayHour(at(9))).toBe(9)
    expect(dayHour(at(2, 0, 11))).toBe(26)
    expect(dayPartsSoFar(dayHour(at(9)))).toBe(1)
    expect(dayPartsSoFar(dayHour(at(15)))).toBe(2)
    expect(dayPartsSoFar(dayHour(at(22)))).toBe(3)
    expect(dayPartsSoFar(dayHour(at(2, 0, 11)))).toBe(3)
    // A hard evening doesn't count before the evening.
    expect(dayLevel([0.2, 0.4, 1], 15)).toBe(dayLevel([0.2, 0.4, 0], 15))
    expect(dayLevel([0.2, 0.4, 1], 22)).toBeGreaterThan(dayLevel([0.2, 0.4, 0], 22))
  })

  it('reads the body as sleepiness and back', () => {
    for (const s of [0, 0.3, 0.7, 1]) expect(sleepyOfBody(defaultBody(s))).toBeCloseTo(s)
    // Wide awake starts calm, not restless.
    expect(defaultBody(0.05)).toBeLessThan(0.5)
  })

  it('takes a busy mind and a heavy body to steady, deep sounds, and a quiet, restless evening to music', () => {
    const tired = pickSpotOf({ mind: 0.9, body: 0.05, day: [0.8, 0.8, 0.8] }, 22)
    expect(tired.x).toBeLessThan(0.3)
    expect(tired.y).toBeGreaterThan(0.7)
    const easy = pickSpotOf({ mind: 0.05, body: 0.5, day: [0.1, 0.1, 0.1] }, 22)
    expect(easy.x).toBeGreaterThan(0.7)
    expect(easy.y).toBeLessThan(0.5)
  })
})

describe('tonight: how long getting ready lasts', () => {
  it('ends at bedtime when bedtime is near, else the usual length, and short when late', () => {
    expect(windDownLength(DEFAULT_SCHEDULE, at(22, 35), 30)).toMatchObject({ minutes: 25, toBedtime: true })
    expect(windDownLength(DEFAULT_SCHEDULE, at(20, 0), 30)).toMatchObject({ minutes: 30, toBedtime: false })
    expect(windDownLength(DEFAULT_SCHEDULE, at(0, 30, 11), 45)).toMatchObject({ minutes: 15, toBedtime: false })
    const { options } = windDownLength(DEFAULT_SCHEDULE, at(22, 35), 30)
    expect(options[0]).toBe(25)
    const usual = windDownLength(DEFAULT_SCHEDULE, at(22, 30), 30)
    expect(usual.options.filter(m => m === 30)).toHaveLength(1)
  })
})

describe('tonight: naps', () => {
  it('wakes fresh before deep sleep, groggy in it, and after a full round of sleep', () => {
    expect(napKind(20)).toBe('fresh')
    expect(napKind(30)).toBe('fresh')
    expect(napKind(45)).toBe('groggy')
    expect(napKind(70)).toBe('groggy')
    expect(napKind(90)).toBe('full')
    expect(napMinutesAt(0)).toBe(10)
    expect(napMinutesAt(1)).toBe(90)
    expect(napMinutesAt(napPositionOf(35))).toBe(35)
  })
})
