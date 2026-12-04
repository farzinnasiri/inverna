import { describe, expect, it } from 'vitest'
import { nextPlayOffer, type PlayOffersState } from './playOffers'

const at = (d: number, h = 21) => new Date(2026, 11, d, h, 0)

/** A free user who onboarded on the night of Dec 1 and has done nothing since. */
const base: PlayOffersState = {
  free: true,
  premium: { lastShownAt: null, declines: 0 },
  reminder: { reminders: false, onboarded: true, onboardedNight: '2026-12-01', lastOfferAt: null, declines: 0 },
  name: { userName: '', onboarded: true, onboardedNight: '2026-12-01', lastOfferAt: null, declines: 0, reminderOfferAt: null },
  triedSomething: false,
  waitedOnPlay: false,
  askedThisVisit: false,
  windDownHint: false,
}

describe("Play's offers", () => {
  it('asks nothing straight after onboarding', () => {
    // Prevents a sheet landing on Play while it is still building itself around "See you tonight".
    expect(nextPlayOffer(base, at(1, 22))).toBe(null)
  })

  it('on the first night, offers the reminder once they are back from a game or Sounds, then Inverna Premium on their next return', () => {
    expect(nextPlayOffer({ ...base, triedSomething: true }, at(1, 22))).toBe('reminder')
    const reminderAsked = { ...base, triedSomething: true, reminder: { ...base.reminder, lastOfferAt: at(1, 22).getTime(), declines: 1 } }
    expect(nextPlayOffer(reminderAsked, at(1, 22))).toBe('premium')
  })

  it('offers Inverna Premium in the first session to someone who already has reminders on', () => {
    expect(nextPlayOffer({ ...base, triedSomething: true, reminder: { ...base.reminder, reminders: true } }, at(1, 22))).toBe('premium')
  })

  it('offers it to someone who sits on Play doing nothing, so setting up and leaving still sees it once', () => {
    expect(nextPlayOffer({ ...base, waitedOnPlay: true }, at(1, 22))).toBe('premium')
  })

  it('offers it at launch on later nights without waiting for a reason', () => {
    expect(nextPlayOffer(base, at(2))).toBe('premium')
  })

  it('never offers it to someone who bought, or while that is still unknown', () => {
    expect(nextPlayOffer({ ...base, free: false, waitedOnPlay: true }, at(1, 22))).toBe(null)
    expect(nextPlayOffer({ ...base, free: false }, at(2))).toBe('reminder')
  })

  it('asks one thing per visit to Play, so two sheets never come back to back', () => {
    // A later night: Premium came at launch; the reminder is due too, but waits for their next return.
    const premiumShown = { ...base, premium: { lastShownAt: at(4, 21).getTime(), declines: 1 } }
    expect(nextPlayOffer({ ...premiumShown, askedThisVisit: true }, at(4, 21))).toBe(null)
    expect(nextPlayOffer(premiumShown, at(4, 22))).toBe('reminder')
  })

  it('keeps the first name off a night Inverna Premium was offered', () => {
    const later = {
      ...base,
      free: true,
      reminder: { ...base.reminder, reminders: true },
      premium: { lastShownAt: at(5, 21).getTime(), declines: 1 },
    }
    expect(nextPlayOffer(later, at(5, 22))).toBe(null)
    // The next night, with Inverna Premium bought, it's the name's turn.
    expect(nextPlayOffer({ ...later, free: false }, at(6, 22))).toBe('name')
  })

  it('lights "Get ready for bed" last, from the second night, when nothing else is due this visit', () => {
    const due = { ...base, windDownHint: true, triedSomething: true }
    // The first night has the reminder and Inverna Premium to ask.
    expect(nextPlayOffer({ ...due, reminder: { ...base.reminder, reminders: true }, free: false }, at(1, 22))).toBe(null)
    expect(nextPlayOffer(due, at(2))).toBe('premium')
    const premiumTonight = { ...due, free: false, reminder: { ...base.reminder, reminders: true }, name: { ...base.name, userName: 'Sam' } }
    expect(nextPlayOffer(premiumTonight, at(2))).toBe('windDownHint')
    expect(nextPlayOffer({ ...premiumTonight, askedThisVisit: true }, at(2))).toBe(null)
  })
})
