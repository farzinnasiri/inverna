import { describe, expect, it } from 'vitest'
import { greetingPart, hoursSlept, landingAfter, lineOfTheDay, morningDue } from './goodnight'

const at = (d: string) => new Date(d)
const lightsOut = at('2026-12-04T23:10:00').getTime()

describe('coming back after lights out', () => {
  it('returns to where they were a few minutes later: they changed their mind', () => {
    expect(landingAfter(lightsOut, at('2026-12-04T23:25:00'))).toBeNull()
  })

  it('lands on Sounds later in the night, never the game', () => {
    expect(landingAfter(lightsOut, at('2026-12-04T23:30:00'))).toBe('sounds')
    expect(landingAfter(lightsOut, at('2026-12-05T03:00:00'))).toBe('sounds')
  })

  it('lands on Play in the daytime', () => {
    expect(landingAfter(lightsOut, at('2026-12-05T07:30:00'))).toBe('play')
  })
})

describe('good morning', () => {
  it('is due in the daytime after a night of a few hours', () => {
    expect(morningDue(lightsOut, at('2026-12-05T07:00:00'))).toBe(true)
  })

  it('waits for the daytime, and needs a night of a few hours', () => {
    expect(morningDue(lightsOut, at('2026-12-05T05:00:00'))).toBe(false)
    expect(morningDue(at('2026-12-05T04:30:00').getTime(), at('2026-12-05T06:30:00'))).toBe(false)
  })

  it('lets a long-gone night go', () => {
    expect(morningDue(lightsOut, at('2026-12-05T16:00:00'))).toBe(false)
    expect(morningDue(null, at('2026-12-05T07:00:00'))).toBe(false)
  })

  it('rounds the hours to a half, and says afternoon after noon', () => {
    expect(hoursSlept(lightsOut, at('2026-12-05T06:35:00'))).toBe(7.5)
    expect(hoursSlept(lightsOut, at('2026-12-05T06:15:00'))).toBe(7)
    expect(greetingPart(at('2026-12-05T11:59:00'))).toBe('morning')
    expect(greetingPart(at('2026-12-05T12:00:00'))).toBe('afternoon')
  })

  it('keeps one line all day, and changes it the next', () => {
    expect(lineOfTheDay(at('2026-12-05T07:00:00'), 5)).toBe(lineOfTheDay(at('2026-12-05T11:00:00'), 5))
    expect(lineOfTheDay(at('2026-12-06T07:00:00'), 5)).not.toBe(lineOfTheDay(at('2026-12-05T07:00:00'), 5))
  })
})
