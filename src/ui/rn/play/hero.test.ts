import { describe, expect, it } from 'vitest'
import { eveningState } from '@/core/evening'
import { DEFAULT_SCHEDULE } from '@/core/night'
import { greeting, play } from '@/ui/copy'
import { bedtimeCounts, clock12, heroFor, timeToBed } from './hero'

const schedule = { ...DEFAULT_SCHEDULE, bedtime: '23:00', leadMinutes: 60, rangeMinutes: 60 }
const at = (h: number, m: number) => new Date(2026, 10, 4, h, m)
const state = (now: Date) => ({
  now, evening: eveningState(schedule, now), name: 'Sam', sleptTonight: false, movedTonight: false, bedtimeDefault: false,
})

describe('Play at bedtime', () => {
  it('starts counting 90 minutes before wind down and keeps the bar lit without a countdown after bedtime', () => {
    const bar = (now: Date) => {
      const evening = eveningState(schedule, now)
      return { lit: bedtimeCounts(evening, now), time: timeToBed(evening, now) }
    }
    expect(bar(at(20, 29))).toEqual({ lit: false, time: null })
    expect(bar(at(20, 30))).toEqual({ lit: true, time: '2h 30m' })
    expect(bar(at(22, 20)).time).toBe('40 min')
    expect(bar(at(23, 0))).toEqual({ lit: true, time: null })
  })

  it('distinguishes a suggested bedtime from a one-night change and stops prompting after sleep', () => {
    const suggested = { ...state(at(19, 0)), bedtimeDefault: true }
    const bedtime = clock12(at(23, 0))
    expect(heroFor(suggested).sub).toBe(play.bedtimeForNow(bedtime))
    expect(heroFor({ ...suggested, movedTonight: true }).sub).toBe(play.tonightBedtimeIs(bedtime))
    expect(heroFor({ ...state(at(23, 30)), sleptTonight: true }).big).toBe(play.restBig('Sam'))
  })

  it('shows only active changes and switches to the nap prompt exactly when play ends', () => {
    const ready = { endsAt: at(14, 15).getTime(), dimming: true, slowing: true, nap: true }
    const before = state(at(14, 14))
    expect(heroFor({ ...before, ready })).toEqual({ big: greeting(14, 'Sam'), sub: play.readyDoing(true, true) })
    expect(heroFor({ ...before, ready: { ...ready, slowing: false } }).sub).toBe(play.readyDoing(true, false))
    expect(heroFor({ ...before, ready: { ...ready, dimming: false, slowing: false } }).sub).toBe('')
    expect(heroFor({ ...state(at(14, 15)), ready })).toEqual({ big: play.napNow, sub: '' })
  })
})
