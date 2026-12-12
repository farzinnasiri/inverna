import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { greetingPart, landingAfter, lineOfTheDay, minutesRested, morningDue } from '@/core/goodnight'
import { FADE_SECONDS, sessionLevels, sessionProgress, type Session } from '@/core/session'

vi.mock('@/platform', () => ({ bootPlatform: () => {} }))

const { useSession } = await import('./session')
const { kv, NAMESPACE, STORAGE_KEYS } = await import('@/core/storage')

const set = (d: string) => vi.setSystemTime(new Date(d))
const t = (d: string) => new Date(d).getTime()

beforeEach(() => {
  vi.useFakeTimers()
  useSession.setState(useSession.getInitialState(), true)
})
afterEach(() => vi.useRealTimers())

describe('wind-down session curve & Goodnight/Good morning rules', () => {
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
  })

  it('returns to Sounds at night and greets only after a recent night of sleep', () => {
    const lightsOut = t('2026-12-04T23:00:00')
    expect(landingAfter(lightsOut, new Date('2026-12-04T23:10:00'))).toBeNull()
    expect(landingAfter(lightsOut, new Date('2026-12-05T02:00:00'))).toBe('sounds')
    expect(landingAfter(lightsOut, new Date('2026-12-05T08:00:00'))).toBe('play')

    expect(morningDue(lightsOut, new Date('2026-12-05T05:30:00'))).toBe(false) // still night
    const morning = new Date('2026-12-05T07:00:00')
    expect(morningDue(lightsOut, morning)).toBe(true)
    expect(morningDue(t('2026-12-05T05:30:00'), morning)).toBe(false)
    expect(morningDue(lightsOut, new Date('2026-12-05T16:30:00'))).toBe(false) // >16h
    expect(greetingPart(new Date('2026-12-05T11:59:00'))).toBe('morning')
    expect(greetingPart(new Date('2026-12-05T12:00:00'))).toBe('afternoon')
    expect(greetingPart(new Date('2026-12-05T17:00:00'))).toBe('evening')
    expect(lineOfTheDay(morning, 10)).toBe(lineOfTheDay(new Date('2026-12-05T14:00:00'), 10))
    expect(lineOfTheDay(morning, 10)).not.toBe(lineOfTheDay(new Date('2026-12-06T07:00:00'), 10))
  })
})

describe('what is kept on the phone', () => {
  /** Closes the app and opens it again on what was saved. */
  const reopen = (saved: unknown) => {
    kv().setItem(NAMESPACE + STORAGE_KEYS.session, JSON.stringify(saved))
    return useSession.persist.rehydrate()
  }
  const now = () => {
    const { phase, sleptAt } = useSession.getState()
    return { phase, sleptAt }
  }

  // An update in the middle of a night must not lose it: no Goodnight, no good morning.
  it('carries a night over from build 9', async () => {
    set('2026-12-05T01:00:00')
    const at = t('2026-12-04T23:10:00')
    const old = { session: null, ended: true, endedAt: at, nap: false, sleptAt: at, morning: false, lifted: false, liftedAt: null }
    await reopen({ state: old, version: 1 })
    expect(now()).toEqual({ phase: { kind: 'asleep', at }, sleptAt: at })

    await reopen({ state: { ...old, ended: false, lifted: true, liftedAt: at + 60_000 }, version: 1 })
    expect(now().phase).toEqual({ kind: 'up', at, upAt: at + 60_000 })

    await reopen({ state: { ...old, ended: false, endedAt: null, session: { startedAt: at, minutes: 30 } }, version: 1 })
    expect(now().phase).toEqual({ kind: 'windDown', startedAt: at, minutes: 30 })
  })

  // A damaged save once meant a black screen that never went away.
  it('treats anything damaged, or a dark from another night, as awake', async () => {
    set('2026-12-05T13:00:00')
    for (const phase of [
      null,
      'asleep',
      { kind: 'asleep' },
      { kind: 'asleep', rest: 'sofa', at: t('2026-12-05T12:50:00') },
      { kind: 'asleep', rest: 'bed', at: t('2026-12-04T23:00:00') },
      { kind: 'ready', startedAt: 1, minutes: -5, nap: null },
      { kind: 'due', startedAt: 1, minutes: 10, nap: null },
      { kind: 'ready', startedAt: 1, minutes: 10, nap: { minutes: 'long', extended: false } },
    ]) {
      await reopen({ state: { phase, sleptAt: 'yes' }, version: 2 })
      expect(now()).toEqual({ phase: { kind: 'awake' }, sleptAt: null })
    }
  })
})

it('rounds elapsed nap time to five minutes even across an hour boundary', () => {
  const start = t('2026-12-05T14:50:00')
  expect(minutesRested(start, new Date('2026-12-05T15:27:00'))).toBe(35)
  expect(minutesRested(start, new Date('2026-12-05T15:28:00'))).toBe(40)
})
