import { describe, expect, it, vi } from 'vitest'
import {
  ADAPTIVE_NIGHT,
  adaptiveFilter,
  calibrationHours,
  DEFAULT_SCHEDULE,
  easeAdaptiveDimming,
  effectiveSchedule,
  manualFilter,
  minutesUntilBedtime,
  minutesUntilRangeEnd,
  nightKey,
  nightLevel,
  nightPhase,
  rangeAround,
  ribbonBedtime,
  ribbonEarliest,
  ribbonOffset,
  stepWheelHour,
  withCalibration,
  type LightCalibration,
  type Schedule,
} from './night'

describe('night schedule, phases & adaptive light', () => {
  const sched: Schedule = { ...DEFAULT_SCHEDULE, bedtime: '23:00', leadMinutes: 60 }

  it('tracks day -> winding -> bedtime and holds through early bedtimes and daytime night-shift sleep', () => {
    expect(nightPhase(sched, new Date(2026, 10, 23, 15, 0)).phase).toBe('day')
    expect(nightPhase(sched, new Date(2026, 10, 23, 22, 30))).toMatchObject({ phase: 'winding', progress: 0.5 })
    expect(nightPhase(sched, new Date(2026, 10, 24, 1, 0)).phase).toBe('bedtime')

    const early = { ...sched, bedtime: '20:30' }
    expect(nightPhase(early, new Date(2026, 10, 24, 3, 0)).phase).toBe('bedtime')
    expect(nightPhase(early, new Date(2026, 10, 24, 7, 0)).phase).toBe('day')

    const shift = { ...sched, bedtime: '08:30' }
    expect(nightPhase(shift, new Date(2026, 10, 23, 16, 0)).phase).toBe('bedtime')
    expect(nightPhase(shift, new Date(2026, 10, 23, 17, 0)).phase).toBe('day')
  })

  it('ramps adaptive light smoothly into bedtime, holds at night, and stays off in the day or when disabled', () => {
    expect(adaptiveFilter(sched, new Date(2026, 10, 23, 14, 0))).toEqual({ warmth: 0, dim: 0 })
    expect(adaptiveFilter({ ...sched, enabled: false }, new Date(2026, 10, 23, 23, 15))).toEqual({ warmth: 0, dim: 0 })
    const samples = [19, 21, 22, 22.5, 22.9].map((h) =>
      adaptiveFilter(sched, new Date(2026, 10, 23, Math.floor(h), Math.round((h % 1) * 60))),
    )
    for (let i = 1; i < samples.length; i++) {
      expect(samples[i]!.warmth).toBeGreaterThan(samples[i - 1]!.warmth)
      expect(samples[i]!.dim).toBeGreaterThan(samples[i - 1]!.dim)
    }
    expect(adaptiveFilter(sched, new Date(2026, 10, 23, 23, 30))).toEqual(ADAPTIVE_NIGHT)
    expect(ADAPTIVE_NIGHT.dim).toBeLessThan(manualFilter(0, 0).dim)
  })

  it('eases adaptive dimming on bright displays while keeping warmth intact', () => {
    expect(easeAdaptiveDimming(ADAPTIVE_NIGHT, null)).toEqual(ADAPTIVE_NIGHT)
    const bright = easeAdaptiveDimming(ADAPTIVE_NIGHT, 0.85)
    expect(bright.dim).toBeLessThan(ADAPTIVE_NIGHT.dim)
    expect(bright.dim).toBeGreaterThan(0)
    expect(bright.warmth).toBe(ADAPTIVE_NIGHT.warmth)
  })

  it('flips AM/PM accurately when the 12-hour wheel crosses midnight or noon', () => {
    expect(stepWheelHour('23:30', 12, 1)).toBe('00:30')
    expect(stepWheelHour('00:30', 11, -1)).toBe('23:30')
    expect(stepWheelHour('11:30', 12, 1)).toBe('12:30')
    expect(stepWheelHour('12:30', 11, -1)).toBe('11:30')
    expect(stepWheelHour('22:30', 1, 1)).toBe('01:30')
    expect(stepWheelHour('23:30', 11, 2)).toBe('23:30')
    expect(stepWheelHour('23:30', 11, 1)).toBe('11:30')
  })

  it('keys nights across midnight and DST transitions using the 06:00 boundary', () => {
    expect(nightKey(new Date(2026, 10, 25, 5, 59))).toBe('2026-11-24')
    expect(nightKey(new Date(2026, 10, 25, 6, 1))).toBe('2026-11-25')
    vi.stubEnv('TZ', 'Europe/Rome')
    try {
      expect(nightKey(new Date(2026, 2, 29, 5, 30))).toBe('2026-03-28')
      expect(nightKey(new Date(2026, 2, 29, 6, 30))).toBe('2026-03-29')
      expect(nightKey(new Date(2026, 9, 25, 5, 30))).toBe('2026-10-24')
      expect(nightKey(new Date(2026, 9, 25, 6, 30))).toBe('2026-10-25')
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('resolves schedule precedence: evening wind down > tonight override > usual, ignoring daytime wind downs', () => {
    const eve = new Date(2026, 10, 24, 21, 0)
    const override = { night: nightKey(eve), bedtime: '00:30' }
    const unplug = { night: nightKey(eve), bedtime: '21:30' }
    expect(effectiveSchedule(sched, override, eve, unplug).bedtime).toBe('21:30')
    expect(effectiveSchedule(sched, override, eve, null).bedtime).toBe('00:30')
    expect(effectiveSchedule(sched, override, new Date(2026, 10, 25, 21, 0), unplug)).toBe(sched)
    // Applies even when usual schedule is off.
    expect(minutesUntilBedtime(effectiveSchedule({ ...sched, enabled: false }, { night: nightKey(eve), bedtime: '22:15' }, eve), eve)).toBe(75)
    // Daytime wind down (ending at noon) never turns the screen dim at noon or overwrites tonight's bedtime.
    const noon = new Date(2026, 11, 3, 12, 5)
    const dayUnplug = { night: nightKey(noon), bedtime: '12:00' }
    expect(adaptiveFilter(effectiveSchedule(sched, null, noon, dayUnplug), noon)).toEqual({ warmth: 0, dim: 0 })
    expect(effectiveSchedule(sched, null, new Date(2026, 11, 3, 22, 0), dayUnplug)).toBe(sched)
  })

  it('handles range wrapping across midnight and bedtime ribbon snapping/bounds', () => {
    expect(rangeAround('00:15', 30)).toEqual({ bedtime: '23:45', rangeMinutes: 60 })
    expect(minutesUntilRangeEnd({ ...sched, rangeMinutes: 60 }, new Date(2026, 10, 23, 23, 30))).toBe(30)
    expect(ribbonOffset('00:30')).toBe(270)
    expect(ribbonBedtime(268)).toBe('00:30')
    expect(ribbonBedtime(-40)).toBe('20:00')
    expect(ribbonBedtime(999)).toBe('03:00')
    expect(ribbonEarliest(new Date(2026, 10, 24, 23, 30))).toBe(225)
  })

  it('keeps dark-room and lit-room light calibrations separate and blends by screen brightness', () => {
    const cal = (warmth: number, dim: number, display: number | null, at = 1): LightCalibration => ({ warmth, dim, display, at })
    const lit = cal(0.5, 0.1, 0.8, 1)
    const dark = cal(0.9, 0.3, 0.1, 2)
    const darker = cal(1, 0.4, 0.05, 3)
    expect(withCalibration(withCalibration([lit], dark), darker)).toEqual([lit, darker])
    expect(withCalibration([lit, dark], cal(0.2, 0.2, null))).toHaveLength(1)

    const list = [dark, lit]
    expect(nightLevel(list, 0.1)).toEqual({ warmth: 0.9, dim: 0.3 })
    expect(nightLevel(list, 0.8)).toEqual({ warmth: 0.5, dim: 0.1 })
    const mid = nightLevel(list, 0.45)!
    expect(mid.dim).toBeGreaterThan(0.1)
    expect(mid.dim).toBeLessThan(0.3)
    expect(nightLevel(list, null)).toEqual({ warmth: 0.9, dim: 0.3 })
    expect(adaptiveFilter(sched, new Date(2026, 10, 23, 23, 30), { warmth: 0.35, dim: 0.08 })).toEqual({ warmth: 0.35, dim: 0.08 })
  })
})

describe('calibrationHours', () => {
  const at = (h: number, m = 0) => new Date(2026, 10, 4, h, m)

  it('opens two hours before wind down and lasts the night', () => {
    // Bedtime 23:00, wind down from 22:00: from 20:00 until 6 AM.
    const sched: Schedule = { ...DEFAULT_SCHEDULE, bedtime: '23:00', leadMinutes: 60 }
    expect(calibrationHours(sched, at(15))).toBe(false)
    expect(calibrationHours(sched, at(19, 50))).toBe(false)
    expect(calibrationHours(sched, at(20))).toBe(true)
    expect(calibrationHours(sched, at(23, 30))).toBe(true)
    expect(calibrationHours(sched, new Date(2026, 10, 5, 2))).toBe(true)
    expect(calibrationHours(sched, new Date(2026, 10, 5, 7))).toBe(false)
  })

  it('without a schedule, 8 PM to 6 AM', () => {
    const off: Schedule = { ...DEFAULT_SCHEDULE, enabled: false }
    expect(calibrationHours(off, at(19))).toBe(false)
    expect(calibrationHours(off, at(21))).toBe(true)
    expect(calibrationHours(off, at(5))).toBe(true)
  })
})
