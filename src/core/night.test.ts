import { describe, expect, it, vi } from 'vitest'
import {
  combineFilters,
  DEFAULT_SCHEDULE,
  effectiveSchedule,
  easeAdaptiveDimming,
  adaptiveFilter,
  ADAPTIVE_NIGHT,
  giveOrTakeOf,
  minutesUntilRangeEnd,
  rangeAround,
  rangeCentre,
  shiftHHMM,
  stepWheelHour,
  brightnessForDim,
  manualFilter,
  minutesUntilBedtime,
  nightKey,
  nightPhase,
  ribbonBedtime,
  ribbonEarliest,
  ribbonOffset,
  type Schedule,
  BRIGHTNESS_STEPS,
  DEFAULT_STEP,
  isLightCalibration,
  nightLevel,
  WARMTH_STEPS,
  withCalibration,
  type LightCalibration,
} from './night'

describe('night schedule & filter', () => {
  it('detects day, winding, and bedtime phases', () => {
    const sched = { ...DEFAULT_SCHEDULE, bedtime: '23:00', leadMinutes: 60 }
    expect(nightPhase(sched, new Date(2026, 10, 23, 15, 0)).phase).toBe('day')

    const winding = nightPhase(sched, new Date(2026, 10, 23, 22, 30))
    expect(winding.phase).toBe('winding')
    expect(winding.progress).toBeCloseTo(0.5, 2)

    expect(nightPhase(sched, new Date(2026, 10, 23, 23, 30)).phase).toBe('bedtime')
    expect(nightPhase(sched, new Date(2026, 10, 24, 1, 0)).phase).toBe('bedtime')
  })

  it('holds the night after an early bedtime until morning, and a daytime sleep for eight hours', () => {
    // 20:30: no flash of daylight at 23:30, and still night at 3 AM.
    const early = { ...DEFAULT_SCHEDULE, bedtime: '20:30', leadMinutes: 60 }
    expect(nightPhase(early, new Date(2026, 10, 23, 23, 45)).phase).toBe('bedtime')
    expect(nightPhase(early, new Date(2026, 10, 24, 3, 0)).phase).toBe('bedtime')
    expect(nightPhase(early, new Date(2026, 10, 24, 7, 0)).phase).toBe('day')
    // After a night shift, asleep at 8:30 AM: night until 4:30 PM.
    const shift = { ...DEFAULT_SCHEDULE, bedtime: '08:30', leadMinutes: 60 }
    expect(nightPhase(shift, new Date(2026, 10, 23, 8, 45)).phase).toBe('bedtime')
    expect(nightPhase(shift, new Date(2026, 10, 23, 16, 0)).phase).toBe('bedtime')
    expect(nightPhase(shift, new Date(2026, 10, 23, 17, 0)).phase).toBe('day')
  })

  it('adaptive light leaves the day alone and is off with no bedtime', () => {
    const sched = { ...DEFAULT_SCHEDULE, bedtime: '23:00', leadMinutes: 60 }
    expect(adaptiveFilter(sched, new Date(2026, 10, 23, 14, 0))).toEqual({ warmth: 0, dim: 0 })
    expect(adaptiveFilter(sched, new Date(2026, 10, 24, 9, 0))).toEqual({ warmth: 0, dim: 0 })
    const off = { ...sched, enabled: false }
    expect(adaptiveFilter(off, new Date(2026, 10, 23, 23, 15))).toEqual({ warmth: 0, dim: 0 })
    expect(minutesUntilBedtime(off, new Date(2026, 10, 23, 21, 0))).toBeNull()
  })

  it('adaptive light warms and dims steadily into the night, then holds', () => {
    const sched = { ...DEFAULT_SCHEDULE, bedtime: '23:00', leadMinutes: 60 }
    const at = (h: number, m = 0) => adaptiveFilter(sched, new Date(2026, 10, 23, h, m))
    const times = [at(19, 30), at(21, 0), at(22, 0), at(22, 30), at(22, 59)]
    for (let i = 1; i < times.length; i++) {
      expect(times[i]!.warmth).toBeGreaterThan(times[i - 1]!.warmth)
      expect(times[i]!.dim).toBeGreaterThan(times[i - 1]!.dim)
    }
    expect(at(23, 30)).toEqual(ADAPTIVE_NIGHT)
    expect(adaptiveFilter(sched, new Date(2026, 10, 24, 2, 0))).toEqual(ADAPTIVE_NIGHT)
    // Never as far as the sliders go.
    expect(ADAPTIVE_NIGHT.dim).toBeLessThan(manualFilter(0, 0).dim)
  })

  it('keeps the night level readable in a dark room, where iOS has already dimmed the screen', () => {
    // At 0.45 (slider ~35%) the screen was too dark to read in a black room; 60–70% was readable.
    expect(brightnessForDim(ADAPTIVE_NIGHT.dim)).toBeGreaterThanOrEqual(0.6)
  })

  it('eases scheduled dimming as iPhone brightness rises while keeping bedtime warmth', () => {
    expect(easeAdaptiveDimming(ADAPTIVE_NIGHT, null)).toEqual(ADAPTIVE_NIGHT)
    expect(easeAdaptiveDimming(ADAPTIVE_NIGHT, 0.25)).toEqual(ADAPTIVE_NIGHT)
    const medium = easeAdaptiveDimming(ADAPTIVE_NIGHT, 0.6)
    const bright = easeAdaptiveDimming(ADAPTIVE_NIGHT, 0.85)
    expect(medium.dim).toBeLessThan(ADAPTIVE_NIGHT.dim)
    expect(bright.dim).toBeLessThan(medium.dim)
    expect(bright.dim).toBeGreaterThan(0)
    expect(bright.warmth).toBe(ADAPTIVE_NIGHT.warmth)
  })

  it('the brightness slider round-trips through dim', () => {
    for (const b of [0, 0.25, 0.6, 1]) expect(brightnessForDim(manualFilter(0, b).dim)).toBeCloseTo(b, 6)
  })

  it('combines filters by taking max per channel clamped to 0..1', () => {
    expect(combineFilters({ warmth: 0.2, dim: 0.5 }, { warmth: 0.8, dim: 0.1 }, { warmth: 1.5, dim: -0.2 })).toEqual({
      warmth: 1,
      dim: 0.5,
    })
  })
})

describe('around, give or take', () => {
  it('reads a range back as its middle and half its width', () => {
    const sched = { ...DEFAULT_SCHEDULE, bedtime: '23:15', rangeMinutes: 60 }
    expect(rangeCentre(sched)).toBe('23:45')
    expect(giveOrTakeOf(sched)).toBe(30)
  })

  it('makes the same range from "around" and "give or take", across midnight', () => {
    expect(rangeAround('00:15', 30)).toEqual({ bedtime: '23:45', rangeMinutes: 60 })
    expect(rangeAround('23:45', 15)).toEqual({ bedtime: '23:30', rangeMinutes: 30 })
    expect(shiftHHMM('23:50', 20)).toBe('00:10')
    expect(shiftHHMM('00:10', -20)).toBe('23:50')
  })

  it('counts down to the late edge, also from inside the range', () => {
    const sched = { ...DEFAULT_SCHEDULE, bedtime: '23:00', rangeMinutes: 60 }
    expect(minutesUntilRangeEnd(sched, new Date(2026, 10, 23, 22, 0))).toBe(120)
    expect(minutesUntilRangeEnd(sched, new Date(2026, 10, 23, 23, 30))).toBe(30)
    expect(minutesUntilRangeEnd({ ...sched, enabled: false }, new Date(2026, 10, 23, 22, 0))).toBeNull()
  })

  it('snaps an odd width to the closest choice', () => {
    expect(giveOrTakeOf({ ...DEFAULT_SCHEDULE, rangeMinutes: 100 })).toBe(45)
    expect(giveOrTakeOf({ ...DEFAULT_SCHEDULE, rangeMinutes: 0 })).toBe(15)
  })

  it('flips AM/PM when the 12-hour wheel crosses midnight or noon', () => {
    // 11:30 PM -> 12:30 across midnight must become 12:30 AM, not 12:30 PM.
    expect(stepWheelHour('23:30', 12, 1)).toBe('00:30')
    // 12:30 AM -> 11:30 scrolling back must return to 11:30 PM.
    expect(stepWheelHour('00:30', 11, -1)).toBe('23:30')
    // 11:30 AM -> 12:30 across noon becomes 12:30 PM.
    expect(stepWheelHour('11:30', 12, 1)).toBe('12:30')
    // 12:30 PM -> 11:30 back across noon becomes 11:30 AM.
    expect(stepWheelHour('12:30', 11, -1)).toBe('11:30')
    // Staying within the same 12-hour half keeps PM.
    expect(stepWheelHour('22:30', 11, 0)).toBe('23:30')
    // Scrolling from 10:30 PM straight to 1:30 crosses midnight once -> 1:30 AM.
    expect(stepWheelHour('22:30', 1, 1)).toBe('01:30')
    // Full 24-hour spin (2 crossings) preserves PM.
    expect(stepWheelHour('23:30', 11, 2)).toBe('23:30')
    // Full 12-hour spin (1 crossing to same hour) flips PM -> AM.
    expect(stepWheelHour('23:30', 11, 1)).toBe('11:30')
  })
})

describe('tonight-only bedtime', () => {
  const usual: Schedule = { enabled: true, bedtime: '23:00', leadMinutes: 60, days: [0, 1, 2, 3, 4, 5, 6] }

  it('keys the night by its evening until 06:00', () => {
    expect(nightKey(new Date(2026, 10, 24, 23, 30))).toBe('2026-11-24')
    expect(nightKey(new Date(2026, 10, 25, 0, 30))).toBe('2026-11-24')
    expect(nightKey(new Date(2026, 10, 25, 5, 59))).toBe('2026-11-24')
    expect(nightKey(new Date(2026, 10, 25, 6, 1))).toBe('2026-11-25')
  })

  it('keys the night right on the nights the clocks change', () => {
    vi.stubEnv('TZ', 'Europe/Rome')
    try {
      // Spring forward (29 March, 02:00 → 03:00): 06:30 is the new day.
      expect(nightKey(new Date(2026, 2, 29, 6, 30))).toBe('2026-03-29')
      expect(nightKey(new Date(2026, 2, 29, 5, 30))).toBe('2026-03-28')
      // Fall back (25 October, 03:00 → 02:00): 06:30 is the new day too.
      expect(nightKey(new Date(2026, 9, 25, 6, 30))).toBe('2026-10-25')
      expect(nightKey(new Date(2026, 9, 25, 5, 30))).toBe('2026-10-24')
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('moves tonight only and expires on its own', () => {
    const evening = new Date(2026, 10, 24, 22, 0)
    const override = { night: nightKey(evening), bedtime: '00:30' }
    const tonight = effectiveSchedule(usual, override, evening)
    expect(tonight.bedtime).toBe('00:30')
    expect(minutesUntilBedtime(tonight, evening)).toBe(150)
    const tomorrow = new Date(2026, 10, 25, 21, 0)
    expect(effectiveSchedule(usual, override, tomorrow)).toBe(usual)
  })

  // Unplug used to write its lights out over tonight's bedtime, so the one they set by hand was lost.
  it("lets Unplug's lights out lead tonight without replacing tonight's bedtime", () => {
    const evening = new Date(2026, 10, 24, 21, 0)
    const override = { night: nightKey(evening), bedtime: '00:30' }
    const unplug = { night: nightKey(evening), bedtime: '21:30' }
    expect(effectiveSchedule(usual, override, evening, unplug).bedtime).toBe('21:30')
    expect(effectiveSchedule(usual, override, evening, null).bedtime).toBe('00:30')
    const tomorrow = new Date(2026, 10, 25, 21, 0)
    expect(effectiveSchedule(usual, null, tomorrow, unplug)).toBe(usual)
  })

  it('applies even when the usual schedule is off', () => {
    const evening = new Date(2026, 10, 24, 22, 0)
    const off = { ...usual, enabled: false }
    expect(minutesUntilBedtime(off, evening)).toBeNull()
    const s = effectiveSchedule(off, { night: nightKey(evening), bedtime: '23:15' }, evening)
    expect(minutesUntilBedtime(s, evening)).toBe(75)
  })
})

describe('bedtime ribbon', () => {
  it('maps bedtimes onto the 8 PM – 3 AM ribbon', () => {
    expect(ribbonOffset('20:00')).toBe(0)
    expect(ribbonOffset('23:00')).toBe(180)
    expect(ribbonOffset('00:30')).toBe(270)
    expect(ribbonOffset('03:00')).toBe(420)
    expect(ribbonOffset('19:30')).toBe(-30)
    expect(ribbonOffset('12:30')).toBeLessThan(0)
  })

  it('snaps and clamps back to a bedtime', () => {
    expect(ribbonBedtime(268)).toBe('00:30')
    expect(ribbonBedtime(-40)).toBe('20:00')
    expect(ribbonBedtime(999)).toBe('03:00')
  })

  it('never offers a slot that has already passed', () => {
    expect(ribbonEarliest(new Date(2026, 10, 24, 23, 31))).toBe(225)
    expect(ribbonEarliest(new Date(2026, 10, 24, 23, 30))).toBe(225)
    expect(ribbonEarliest(new Date(2026, 10, 24, 15, 0))).toBe(0)
  })

})

describe('upcoming wind downs', () => {
  it('lists one start per night, an hour before bed, soonest first', async () => {
    const { upcomingWindDowns } = await import('./night')
    const now = new Date(2026, 10, 24, 12, 0)
    const starts = upcomingWindDowns({ enabled: true, bedtime: '23:00', leadMinutes: 60, days: [0, 1, 2, 3, 4, 5, 6] }, now, 3)
    expect(starts.map((d) => [d.getDate(), d.getHours()])).toEqual([[24, 22], [25, 22], [26, 22]])
  })

  it('skips tonight once its wind down has begun', async () => {
    const { upcomingWindDowns } = await import('./night')
    const now = new Date(2026, 10, 24, 22, 30)
    const [first] = upcomingWindDowns({ enabled: true, bedtime: '23:00', leadMinutes: 60, days: [0, 1, 2, 3, 4, 5, 6] }, now, 1)
    expect(first?.getDate()).toBe(25)
  })
})

// Testing a wind down at 11:30 in the morning set "tonight's bedtime" to noon, so the screen sat at the
// night level (warm and dim) from 12 PM, and tonight's real bedtime was replaced.
describe('a wind down in the daytime', () => {
  const usual: Schedule = { enabled: true, bedtime: '23:00', days: [0, 1, 2, 3, 4, 5, 6], leadMinutes: 60 }
  const morning = new Date(2026, 11, 3, 11, 30)
  const unplug = { night: nightKey(morning), bedtime: '12:00' }

  it('leaves the screen as it is at noon', () => {
    const noon = new Date(2026, 11, 3, 12, 5)
    expect(adaptiveFilter(effectiveSchedule(usual, null, noon, unplug), noon)).toEqual({ warmth: 0, dim: 0 })
  })

  it("keeps tonight's bedtime", () => {
    expect(effectiveSchedule(usual, null, new Date(2026, 11, 3, 22, 0), unplug)).toBe(usual)
  })

  it('still moves bedtime when it ends in the evening', () => {
    const evening = new Date(2026, 11, 3, 21, 0)
    expect(effectiveSchedule(usual, null, evening, { night: nightKey(evening), bedtime: '21:30' }).bedtime).toBe('21:30')
  })
})

describe('light calibration', () => {
  const sched = { ...DEFAULT_SCHEDULE, bedtime: '23:00', leadMinutes: 60 }
  const cal = (warmth: number, dim: number, display: number | null, at = 1): LightCalibration => ({ warmth, dim, display, at })

  it('reaches the level they set at bedtime, and the evening never goes past it', () => {
    const mine = { warmth: 0.35, dim: 0.08 }
    expect(adaptiveFilter(sched, new Date(2026, 10, 23, 23, 30), mine)).toEqual(mine)
    const evening = adaptiveFilter(sched, new Date(2026, 10, 23, 21, 30), mine)
    expect(evening.dim).toBeLessThanOrEqual(mine.dim)
    expect(evening.warmth).toBeLessThanOrEqual(mine.warmth)
  })

  it('both dials start at Inverna’s own night', () => {
    expect(WARMTH_STEPS[DEFAULT_STEP]).toBe(ADAPTIVE_NIGHT.warmth)
    expect(BRIGHTNESS_STEPS[DEFAULT_STEP]).toBe(ADAPTIVE_NIGHT.dim)
  })

  it('keeps one per room: recalibrating in the dark leaves the lit-room one', () => {
    const lit = cal(0.5, 0.1, 0.8, 1)
    const dark = cal(0.9, 0.3, 0.1, 2)
    const darker = cal(1, 0.4, 0.05, 3)
    expect(withCalibration(withCalibration([lit], dark), darker)).toEqual([lit, darker])
    // Where the room can't be told (web), the newest is the only one.
    expect(withCalibration([lit, dark], cal(0.2, 0.2, null))).toHaveLength(1)
  })

  it('slides between the dark-room and lit-room levels with the screen’s brightness', () => {
    const list = [cal(0.9, 0.3, 0.1, 1), cal(0.5, 0.1, 0.8, 2)]
    expect(nightLevel(list, 0.1)).toEqual({ warmth: 0.9, dim: 0.3 })
    expect(nightLevel(list, 0.8)).toEqual({ warmth: 0.5, dim: 0.1 })
    const mid = nightLevel(list, 0.45)!
    expect(mid.dim).toBeLessThan(0.3)
    expect(mid.dim).toBeGreaterThan(0.1)
    // Brightness unknown: the latest one they set.
    expect(nightLevel(list, null)).toEqual({ warmth: 0.5, dim: 0.1 })
    expect(nightLevel([], 0.5)).toBeNull()
  })

  it('reads back only a well-formed calibration', () => {
    expect(isLightCalibration(cal(0.5, 0.2, null))).toBe(true)
    expect(isLightCalibration({ warmth: 2, dim: 0, display: null, at: 1 })).toBe(false)
  })
})
