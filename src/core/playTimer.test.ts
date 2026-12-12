import { describe, expect, it } from 'vitest'
import { DEFAULT_SCHEDULE, type Schedule } from './night'
import { defaultPlayMinutes, latenessOf } from './playTimer'

/** Bedtime at midnight, every night. */
const midnight: Schedule = { ...DEFAULT_SCHEDULE, enabled: true, bedtime: '00:00', rangeMinutes: 0, days: [0, 1, 2, 3, 4, 5, 6] }
const off: Schedule = { ...midnight, enabled: false }
const at = (h: number, m = 0) => new Date(2026, 11, h < 6 ? 6 : 5, h, m)

describe('the play timer a game starts with', () => {
  // Early in the evening a game is just a game: a timer then would be a clock on their free time.
  it('is none well before bedtime, and none in the daytime', () => {
    expect(defaultPlayMinutes(midnight, at(19), null)).toBeNull()
    expect(defaultPlayMinutes(midnight, at(22, 25), null)).toBeNull()
    expect(defaultPlayMinutes(midnight, at(14), null)).toBeNull()
  })

  it('getting close, fills the time to bedtime and leaves a few minutes to settle', () => {
    expect(defaultPlayMinutes(midnight, at(23), null)).toBe(45)
    expect(defaultPlayMinutes(midnight, at(23, 20), null)).toBe(30)
  })

  it('at bedtime or past it, is short', () => {
    expect(defaultPlayMinutes(midnight, at(23, 45), null)).toBe(15)
    expect(defaultPlayMinutes(midnight, at(2), null)).toBe(10)
  })

  it('is a step shorter for someone who said they’re very sleepy, never below the shortest', () => {
    const sleepy = { sleepy: 0.9, mind: 0.3 }
    expect(defaultPlayMinutes(midnight, at(23), sleepy)).toBe(30)
    expect(defaultPlayMinutes(midnight, at(2), sleepy)).toBe(10)
  })

  it('with no bedtime set, follows the clock: from 10 PM, shorter after midnight', () => {
    expect(defaultPlayMinutes(off, at(20), null)).toBeNull()
    expect(defaultPlayMinutes(off, at(23), null)).toBe(15)
    expect(defaultPlayMinutes(off, at(1), null)).toBe(10)
  })
})

describe('how late it is', () => {
  it('is early hours before bedtime, near in the last hour and a half, late from half an hour before', () => {
    expect(latenessOf(midnight, at(20))).toBe('early')
    expect(latenessOf(midnight, at(23))).toBe('near')
    expect(latenessOf(midnight, at(23, 45))).toBe('late')
    expect(latenessOf(midnight, at(2))).toBe('late')
  })
})
