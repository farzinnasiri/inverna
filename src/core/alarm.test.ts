import { describe, expect, it } from 'vitest'
import { DEFAULT_WAKE_ALARM, isWakeAlarm, nextWake, wakeAfter, wakeDays } from './alarm'
import type { Schedule } from './night'

const schedule = (days: number[], enabled = true): Schedule => ({ enabled, bedtime: '23:00', leadMinutes: 60, days })
/** Wednesday 9 December 2026, local time. */
const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m)

describe('the wake-up alarm', () => {
  it('rings the morning after each bedtime night, so a Sunday to Thursday bedtime wakes them Monday to Friday', () => {
    expect(wakeDays(schedule([0, 1, 2, 3, 4]))).toEqual([1, 2, 3, 4, 5])
    // Saturday night wakes them on Sunday (wraps the week).
    expect(wakeDays(schedule([6]))).toEqual([0])
  })

  it('rings every morning when there is no bedtime schedule to follow', () => {
    expect(wakeDays(schedule([], true))).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(wakeDays(schedule([1, 2], false))).toEqual([0, 1, 2, 3, 4, 5, 6])
  })

  it('finds the next morning it rings, skipping mornings it does not, and never today once the time has passed', () => {
    const on = { on: true, time: '07:00' }
    // Wednesday 23:00 → Thursday 07:00.
    expect(nextWake(on, schedule([0, 1, 2, 3, 4, 5, 6]), at(9, 23))).toEqual(at(10, 7))
    // Wednesday 08:00, every day: tomorrow, not this morning.
    expect(nextWake(on, schedule([0, 1, 2, 3, 4, 5, 6]), at(9, 8))).toEqual(at(10, 7))
    // Friday 23:00 with Sunday-Thursday nights: no Saturday alarm, so Monday.
    expect(nextWake(on, schedule([0, 1, 2, 3, 4]), at(11, 23))).toEqual(at(14, 7))
    expect(nextWake({ ...on, on: false }, schedule([0]), at(9, 23))).toBeNull()
  })

  it("shows in tonight's plan only when it rings the next morning, not days later", () => {
    const on = { on: true, time: '07:00' }
    expect(wakeAfter(on, schedule([0, 1, 2, 3, 4]), at(9, 23))).toEqual(at(10, 7))
    // Friday night, next alarm Monday: not part of tonight.
    expect(wakeAfter(on, schedule([0, 1, 2, 3, 4]), at(11, 23))).toBeNull()
  })

  it('keeps a saved alarm only when it is whole and its time is real', () => {
    expect(isWakeAlarm(DEFAULT_WAKE_ALARM)).toBe(true)
    expect(isWakeAlarm({ on: true, time: '25:00' })).toBe(false)
    expect(isWakeAlarm({ on: 'yes', time: '07:00' })).toBe(false)
  })
})
