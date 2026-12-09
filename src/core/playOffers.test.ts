import { describe, expect, it } from 'vitest'
import { HINT_NIGHTS, hintDue, hintShown, hintUsed, isHintState } from './hints'
import { nightKey } from './night'
import { calibrateOfferDue, launchPaywallDue, nameOfferDue, nextPlayOffer, reminderOfferDue, type PlayOffersState } from './playOffers'
import { noteNightUsed, reviewDue } from './reviewPrompt'

const HOUR = 3_600_000
const DAY = 24 * HOUR
const night = (day: number, hour = 22) => new Date(2026, 10, day, hour, 0)

function baseState(overrides: Partial<PlayOffersState> = {}): PlayOffersState {
  return {
    free: true,
    onboarded: true,
    onboardedNight: nightKey(night(1)),
    premium: { lastShownAt: null, declines: 0 },
    // Set by default, so the other offers' tests aren't about it.
    calibrate: { calibrated: true, adaptive: true, nightHours: true, lastOfferAt: null, declines: 0 },
    reminder: { reminders: false, lastOfferAt: null, declines: 0 },
    name: { userName: '', lastOfferAt: null, declines: 0 },
    triedSomething: true,
    waitedOnPlay: false,
    askedThisVisit: false,
    windDownHint: false,
    ...overrides,
  }
}

describe('Play offers & prompts', () => {
  it('queues offers on the first night: waits until activity or dwell, reminder before premium', () => {
    const first = night(1)
    expect(nextPlayOffer(baseState({ triedSomething: false }), first)).toBeNull()
    expect(nextPlayOffer(baseState({ triedSomething: false, waitedOnPlay: true }), first)).toBe('premium')
    expect(nextPlayOffer(baseState({ triedSomething: true }), first)).toBe('reminder')
    // Once reminder was asked tonight, premium is next on the following visit.
    expect(nextPlayOffer(baseState({ reminder: { reminders: false, lastOfferAt: first.getTime(), declines: 1 } }), first)).toBe('premium')
    // Paid users skip premium and never get name or windDownHint on the first night.
    expect(nextPlayOffer(baseState({ free: false, reminder: { reminders: true, lastOfferAt: null, declines: 0 }, windDownHint: true }), first)).toBeNull()
  })

  it('orders later nights: premium -> reminder -> name (never sharing a night) -> windDownHint, at most one per visit', () => {
    const later = night(5)
    expect(nextPlayOffer(baseState({ askedThisVisit: true }), later)).toBeNull()
    expect(nextPlayOffer(baseState(), later)).toBe('premium')
    // Same night after premium: reminder waits until next visit, name skips the night.
    expect(nextPlayOffer(baseState({ premium: { lastShownAt: later.getTime(), declines: 1 } }), later)).toBe('reminder')
    expect(
      nextPlayOffer(
        baseState({
          premium: { lastShownAt: later.getTime(), declines: 1 },
          reminder: { reminders: true, lastOfferAt: null, declines: 0 },
        }),
        later,
      ),
    ).toBeNull()
    // Unlocked & reminders on -> name, then windDownHint.
    expect(nextPlayOffer(baseState({ free: false, reminder: { reminders: true, lastOfferAt: null, declines: 0 } }), later)).toBe('name')
    expect(
      nextPlayOffer(
        baseState({
          free: false,
          reminder: { reminders: true, lastOfferAt: null, declines: 0 },
          name: { userName: 'Ada', lastOfferAt: null, declines: 0 },
          windDownHint: true,
        }),
        later,
      ),
    ).toBe('windDownHint')
  })

  it('enforces launch paywall once-per-night across midnight and 2-decline cap', () => {
    const eve = night(2, 23)
    const afterMidnight = night(3, 1)
    expect(launchPaywallDue({ lastShownAt: null, declines: 0 }, eve)).toBe(true)
    expect(launchPaywallDue({ lastShownAt: eve.getTime(), declines: 0 }, afterMidnight)).toBe(false)
    expect(launchPaywallDue({ lastShownAt: eve.getTime(), declines: 1 }, night(3, 21))).toBe(true)
    expect(launchPaywallDue({ lastShownAt: eve.getTime(), declines: 2 }, night(10))).toBe(false)
  })

  it('enforces reminder offer 3-day cooldown and 2-decline cap', () => {
    const d1 = night(1)
    expect(reminderOfferDue({ reminders: true, onboarded: true, onboardedNight: nightKey(d1), triedSomething: true, lastOfferAt: null, declines: 0 }, night(2))).toBe(false)
    expect(reminderOfferDue({ reminders: false, onboarded: true, onboardedNight: nightKey(d1), triedSomething: true, lastOfferAt: d1.getTime(), declines: 1 }, night(3))).toBe(false)
    expect(reminderOfferDue({ reminders: false, onboarded: true, onboardedNight: nightKey(d1), triedSomething: true, lastOfferAt: d1.getTime(), declines: 1 }, new Date(d1.getTime() + 3 * DAY - HOUR))).toBe(true)
    expect(reminderOfferDue({ reminders: false, onboarded: true, onboardedNight: nightKey(d1), triedSomething: true, lastOfferAt: d1.getTime(), declines: 2 }, night(20))).toBe(false)
  })

  it('enforces name offer 3d -> 30d -> stop backoff and avoids reminder nights', () => {
    const d1 = night(1)
    const d2 = night(2)
    const base = { userName: '', onboarded: true, onboardedNight: nightKey(d1), lastOfferAt: null, declines: 0, reminderOfferAt: null }
    expect(nameOfferDue({ ...base, reminderOfferAt: d2.getTime() }, d2)).toBe(false)
    expect(nameOfferDue(base, d2)).toBe(true)
    expect(nameOfferDue({ ...base, lastOfferAt: d2.getTime(), declines: 1 }, night(4))).toBe(false)
    expect(nameOfferDue({ ...base, lastOfferAt: d2.getTime(), declines: 1 }, night(5))).toBe(true)
    expect(nameOfferDue({ ...base, lastOfferAt: d2.getTime(), declines: 2 }, night(20))).toBe(false)
    expect(nameOfferDue({ ...base, lastOfferAt: d2.getTime(), declines: 2 }, new Date(d2.getTime() + 30 * DAY))).toBe(true)
    expect(nameOfferDue({ ...base, lastOfferAt: d2.getTime(), declines: 3 }, new Date(d2.getTime() + 90 * DAY))).toBe(false)
  })

  it('offers the night light at night, never on the first night, as the night\'s only ask', () => {
    const notSet = { calibrated: false, adaptive: true, nightHours: true, lastOfferAt: null, declines: 0 }
    // The night they arrived: their usual first-night asks, not this.
    expect(nextPlayOffer(baseState({ calibrate: notSet }), night(1))).toBe('reminder')
    // A later night: first, ahead of Premium.
    expect(nextPlayOffer(baseState({ calibrate: notSet }), night(4))).toBe('calibrate')
    // Not in the daytime, not once set, not with manual light.
    expect(nextPlayOffer(baseState({ calibrate: { ...notSet, nightHours: false } }), night(4))).toBe('premium')
    expect(nextPlayOffer(baseState({ calibrate: { ...notSet, calibrated: true } }), night(4))).toBe('premium')
    expect(nextPlayOffer(baseState({ calibrate: { ...notSet, adaptive: false } }), night(4))).toBe('premium')
    // Asked tonight: nothing else tonight.
    expect(nextPlayOffer(baseState({ calibrate: { ...notSet, lastOfferAt: night(4).getTime() } }), night(4, 23))).toBeNull()
    // Something else asked tonight: it waits for another night.
    expect(nextPlayOffer(baseState({ calibrate: notSet, premium: { lastShownAt: night(4).getTime(), declines: 1 } }), night(4, 23))).toBe('reminder')
  })

  it('spaces the night light offer: next night if left unset, 3 days after a "Not now", stops after two', () => {
    const asked = night(4).getTime()
    const s = { calibrated: false, adaptive: true, nightHours: true, lastOfferAt: asked, declines: 0 }
    expect(calibrateOfferDue(s, true, night(4, 23))).toBe(false)
    expect(calibrateOfferDue(s, true, night(5))).toBe(true)
    expect(calibrateOfferDue({ ...s, declines: 1 }, true, night(6))).toBe(false)
    expect(calibrateOfferDue({ ...s, declines: 1 }, true, night(7))).toBe(true)
    expect(calibrateOfferDue({ ...s, declines: 2 }, true, night(30))).toBe(false)
    expect(calibrateOfferDue({ ...s, lastOfferAt: null }, false, night(5))).toBe(false)
  })

  it('caps spotlight hints to one per night across HINT_NIGHTS and stops once used', () => {
    let h = undefined
    for (let i = 1; i <= HINT_NIGHTS; i++) {
      const k = `2026-11-0${i}`
      expect(hintDue(h, k)).toBe(true)
      h = hintShown(h, k)
      expect(hintDue(h, k)).toBe(false)
    }
    expect(hintDue(h, '2026-11-09')).toBe(false)
    expect(hintDue(hintUsed(undefined), '2026-11-01')).toBe(false)
    expect(isHintState(h)).toBe(true)
    expect(isHintState({ shown: [123], used: false })).toBe(false)
  })

  it('asks for an App Store rating only after 5 distinct nights and spaces asks by 120 days', () => {
    let nights: string[] = []
    for (let i = 1; i <= 35; i++) nights = noteNightUsed(nights, `2026-11-${String(i).padStart(2, '0')}`)
    expect(nights).toHaveLength(30)
    expect(reviewDue({ nightsUsed: nights.slice(0, 4), lastAskAt: null }, night(5))).toBe(false)
    expect(reviewDue({ nightsUsed: nights.slice(0, 5), lastAskAt: null }, night(5))).toBe(true)
    const asked = night(5).getTime()
    expect(reviewDue({ nightsUsed: nights, lastAskAt: asked }, new Date(asked + 119 * DAY))).toBe(false)
    expect(reviewDue({ nightsUsed: nights, lastAskAt: asked }, new Date(asked + 120 * DAY))).toBe(true)
  })
})
