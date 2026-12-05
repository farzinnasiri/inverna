import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { morning } from '@/ui/copy'

vi.mock('@/platform', () => ({ bootPlatform: () => {} }))

const { useSession } = await import('./session')

const set = (d: string) => vi.setSystemTime(new Date(d))
const t = (d: string) => new Date(d).getTime()

beforeEach(() => {
  vi.useFakeTimers()
  useSession.setState(useSession.getInitialState(), true)
})
afterEach(() => vi.useRealTimers())

describe('after lights out', () => {
  it('lands on Sounds when they open it in the night, and still says good morning after', () => {
    set('2026-12-04T23:10:00')
    useSession.getState().goodnight()
    set('2026-12-05T03:00:00')
    expect(useSession.getState().wake(Date.now())).toBe('sounds')
    useSession.getState().dismiss()
    set('2026-12-05T07:00:00')
    expect(useSession.getState().wake(Date.now())).toBe('play')
    expect(useSession.getState()).toMatchObject({ morning: true, sleptAt: t('2026-12-04T23:10:00') })
  })

  it('puts good morning up in place of last night’s Goodnight', () => {
    set('2026-12-04T23:10:00')
    useSession.getState().goodnight()
    set('2026-12-05T07:00:00')
    useSession.getState().wake(Date.now())
    expect(useSession.getState()).toMatchObject({ ended: false, morning: true })
    useSession.getState().greeted()
    expect(useSession.getState().wake(Date.now())).toBeNull()
    expect(useSession.getState().morning).toBe(false)
  })

  it('counts the night from the lights out they slept after, not one they came straight back from', () => {
    set('2026-12-04T22:00:00')
    useSession.getState().goodnight()
    set('2026-12-04T22:05:00')
    useSession.getState().dismiss()
    set('2026-12-04T23:30:00')
    useSession.getState().goodnight()
    expect(useSession.getState().sleptAt).toBe(t('2026-12-04T23:30:00'))
  })

  it('keeps the first lights out when they go back to sleep in the night', () => {
    set('2026-12-04T23:00:00')
    useSession.getState().goodnight()
    set('2026-12-05T03:00:00')
    useSession.getState().dismiss()
    useSession.getState().goodnight()
    expect(useSession.getState().sleptAt).toBe(t('2026-12-04T23:00:00'))
  })

  it('never says good morning after a nap', () => {
    set('2026-12-05T13:00:00')
    useSession.getState().goodnight(Date.now(), true)
    set('2026-12-05T17:00:00')
    expect(useSession.getState().wake(Date.now())).toBe('play')
    expect(useSession.getState().morning).toBe(false)
  })
})

describe('good morning words', () => {
  it('says the hours plainly, with the half', () => {
    expect(morning.slept(7)).toBe('You slept about 7 hours.')
    expect(morning.slept(7.5)).toBe('You slept about 7 and a half hours.')
    expect(morning.title('morning', 'Sam')).toBe('Good morning, Sam')
    expect(morning.title('afternoon', '')).toBe('Good afternoon')
  })
})
