import { describe, expect, it } from 'vitest'
import { nameOfferDue, type NameOfferState } from './nameOffer'

const base: NameOfferState = {
  userName: '',
  onboarded: true,
  onboardedNight: '2026-11-01',
  lastOfferAt: null,
  declines: 0,
  reminderOfferAt: null,
}
const at = (d: number, h = 21) => new Date(2026, 10, d, h, 0)

describe('asking for their name', () => {
  it('never on the first night, then on a later visit', () => {
    expect(nameOfferDue(base, at(1, 23))).toBe(false)
    expect(nameOfferDue(base, at(2))).toBe(true)
  })

  it('not once they have a name', () => {
    expect(nameOfferDue({ ...base, userName: 'Sam' }, at(5))).toBe(false)
  })

  it('not on a night the reminder was offered', () => {
    expect(nameOfferDue({ ...base, reminderOfferAt: at(2, 20).getTime() }, at(2, 22))).toBe(false)
    expect(nameOfferDue({ ...base, reminderOfferAt: at(2, 20).getTime() }, at(3))).toBe(true)
  })

  it('after "Not now", waits a few days, then a month, then stops', () => {
    const once = { ...base, declines: 1, lastOfferAt: at(2).getTime() }
    expect(nameOfferDue(once, at(4))).toBe(false)
    expect(nameOfferDue(once, at(5))).toBe(true)

    const twice = { ...base, declines: 2, lastOfferAt: at(5).getTime() }
    expect(nameOfferDue(twice, at(20))).toBe(false)
    expect(nameOfferDue(twice, new Date(2026, 11, 5, 21))).toBe(true)

    expect(nameOfferDue({ ...base, declines: 3, lastOfferAt: at(5).getTime() }, new Date(2027, 5, 1, 21))).toBe(false)
  })
})
