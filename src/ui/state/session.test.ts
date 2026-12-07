import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { greetingPart, hoursSlept, landingAfter, lineOfTheDay, minutesRested, morningDue } from '@/core/goodnight'
import { goodnight, napBack } from '@/ui/copy'
import { FADE_SECONDS, sessionDone, sessionLevels, sessionProgress, type Session } from '@/core/session'

vi.mock('@/platform', () => ({ bootPlatform: () => {} }))

const { useSession } = await import('./session')

const set = (d: string) => vi.setSystemTime(new Date(d))
const t = (d: string) => new Date(d).getTime()

beforeEach(() => {
  vi.useFakeTimers()
  useSession.setState(useSession.getInitialState(), true)
})
afterEach(() => vi.useRealTimers())

describe('wind-down session curve & Goodnight/Good morning lifecycle', () => {
  it('ramps warmth/dim/calm monotonically, lowers volume, and fades to black only over the final stretch', () => {
    const s: Session = { startedAt: 1_000_000, minutes: 15 }
    const start = sessionLevels(s, s.startedAt)
    const mid = sessionLevels(s, s.startedAt + 7.5 * 60_000)
    const end = sessionLevels(s, s.startedAt + 15 * 60_000)

    expect(mid.warmth).toBeGreaterThan(start.warmth)
    expect(end.warmth).toBeCloseTo(1, 5)
    expect(mid.dim).toBeGreaterThan(start.dim)
    expect(mid.volume).toBeLessThan(start.volume)
    expect(mid.calm).toBeGreaterThan(start.calm)
    expect(sessionLevels(s, s.startedAt + (15 * 60 - FADE_SECONDS - 1) * 1000).fade).toBe(0)
    expect(end.fade).toBe(1)
    expect(sessionProgress(s, s.startedAt - 10_000)).toBe(0)
    expect(sessionDone(s, s.startedAt + 15 * 60_000 - 1)).toBe(false)
    expect(sessionDone(s, s.startedAt + 15 * 60_000)).toBe(true)
  })

  it('routes wake-ups cleanly: stay put within 20m, Sounds at night, Good morning after 3-16h sleep, never after a nap', () => {
    // Night sleep -> 3 AM wake goes to Sounds -> 7 AM shows Good morning.
    set('2026-12-04T23:10:00')
    useSession.getState().goodnight()
    set('2026-12-05T03:00:00')
    expect(useSession.getState().wake(Date.now())).toBe('sounds')
    expect(useSession.getState().dismiss()).toBe(false)

    // Going back to sleep at 3 AM keeps the original 23:10 sleptAt.
    useSession.getState().goodnight()
    expect(useSession.getState().sleptAt).toBe(t('2026-12-04T23:10:00'))

    set('2026-12-05T07:00:00')
    expect(useSession.getState().wake(Date.now())).toBe('play')
    expect(useSession.getState()).toMatchObject({ ended: false, morning: true, sleptAt: t('2026-12-04T23:10:00') })
    useSession.getState().greeted()
    expect(useSession.getState().wake(Date.now())).toBeNull()

    // Quick return (<20 min) cancels sleptAt and returns true so windDown rolls back tonight's lights out.
    set('2026-12-05T22:00:00')
    useSession.getState().goodnight()
    set('2026-12-05T22:05:00')
    expect(useSession.getState().dismiss()).toBe(true)
    expect(useSession.getState().sleptAt).toBeNull()

    // Nap never triggers Good morning.
    set('2026-12-06T13:00:00')
    useSession.getState().goodnight(Date.now(), true)
    set('2026-12-06T17:00:00')
    expect(useSession.getState().wake(Date.now())).toBe('play')
    expect(useSession.getState().morning).toBe(false)
  })

  it('computes landing destination, morning eligibility window, hours slept, and stable daily line', () => {
    const lightsOut = t('2026-12-04T23:00:00')
    expect(landingAfter(lightsOut, new Date('2026-12-04T23:10:00'))).toBeNull()
    expect(landingAfter(lightsOut, new Date('2026-12-05T02:00:00'))).toBe('sounds')
    expect(landingAfter(lightsOut, new Date('2026-12-05T08:00:00'))).toBe('play')

    expect(morningDue(lightsOut, new Date('2026-12-05T05:30:00'))).toBe(false) // still night
    expect(morningDue(lightsOut, new Date('2026-12-05T07:00:00'))).toBe(true)
    expect(morningDue(lightsOut, new Date('2026-12-05T16:30:00'))).toBe(false) // >16h
    expect(hoursSlept(lightsOut, new Date('2026-12-05T06:20:00'))).toBe(7.5)
    expect(greetingPart(new Date('2026-12-05T11:59:00'))).toBe('morning')
    expect(greetingPart(new Date('2026-12-05T12:00:00'))).toBe('afternoon')
    expect(greetingPart(new Date('2026-12-05T17:00:00'))).toBe('evening')
    expect(lineOfTheDay(new Date('2026-12-05T08:00:00'), 10)).toBe(lineOfTheDay(new Date('2026-12-05T14:00:00'), 10))
  })
})

describe('a nap', () => {
  it('says have a good rest, then how long they rested', () => {
    expect(goodnight.napTitleFor('Ada')).toBe('Have a good rest, Ada')
    expect(goodnight.napTitleFor('')).toBe('Have a good rest')
    const at = t('2026-12-05T14:00:00')
    expect(napBack.rested(minutesRested(at, new Date('2026-12-05T14:38:00')))).toBe('You rested for about 40 minutes.')
    expect(napBack.rested(minutesRested(at, new Date('2026-12-05T15:05:00')))).toBe('You rested for about an hour.')
    expect(napBack.rested(minutesRested(at, new Date('2026-12-05T15:31:00')))).toBe('You rested for about an hour and a half.')
    expect(napBack.rested(minutesRested(at, new Date('2026-12-05T16:40:00')))).toBe('You rested for about 2 and a half hours.')
    expect(napBack.title('evening', 'Ada')).toBe('Good evening, Ada')
  })
})
