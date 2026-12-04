import { launchPaywallDue, type LaunchPaywallState } from './launchPaywall'
import { nameOfferDue, type NameOfferState } from './nameOffer'
import { nightKey } from './night'
import { reminderOfferDue, type ReminderOfferState } from './reminderOffer'

/**
 * What Play may ask, one at a time: Inverna Premium, the bedtime reminder,
 * their first name, and the hint that lights "Get ready for bed" (core/hints).
 */
export type PlayOffer = 'premium' | 'reminder' | 'name' | 'windDownHint'

export interface PlayOffersState {
  /** Known to be on the free tier (not while StoreKit is still being asked). */
  free: boolean
  premium: LaunchPaywallState
  reminder: Omit<ReminderOfferState, 'triedSomething'>
  name: NameOfferState
  /**
   * They've done something and come back to Play: played a game (ever), or,
   * this launch, been to a game, Sounds or Settings.
   */
  triedSomething: boolean
  /** They've stayed on Play a while this launch with nothing open, doing nothing. */
  waitedOnPlay: boolean
  /** Something was already asked on this visit to Play (since they last came to it). */
  askedThisVisit: boolean
  /** "Get ready for bed" could be lit now: its hint is due tonight, it's evening and no wind-down is running. */
  windDownHint: boolean
}

/**
 * Play's one queue of offers. It decides what comes next; Play opens it only
 * when nothing else is open and the person isn't in the middle of something.
 *
 * - One ask per visit to Play: after a sheet closes, the next waits until
 *   they've been somewhere and come back, so two never come back to back.
 * - The night they onboard: first the bedtime reminder, once they're back from
 *   a game or Sounds (it brings them back on later nights). Then Inverna
 *   Premium on their next return, naming what they just enjoyed, or after a
 *   while on Play doing nothing, so someone who sets up and leaves sees it once.
 * - Later nights: Inverna Premium once a night (core/launchPaywall), then the
 *   reminder now and then (core/reminderOffer), then their first name
 *   (core/nameOffer), which never shares a night with another ask.
 * - Last, "Get ready for bed" lit in the evening, from the second night (the
 *   first has enough asks), when nothing else is due this visit.
 */
export function nextPlayOffer(s: PlayOffersState, now: Date): PlayOffer | null {
  if (s.askedThisVisit) return null
  const tonight = nightKey(now)
  const firstNight = s.reminder.onboardedNight === tonight
  const reminderDue = reminderOfferDue({ ...s.reminder, triedSomething: s.triedSomething }, now)
  // The first night, the reminder goes first: it's what brings them back tomorrow, and every night back offers Premium again.
  if (firstNight && reminderDue) return 'reminder'
  if (s.free && s.reminder.onboarded && launchPaywallDue(s.premium, now) && (!firstNight || s.triedSomething || s.waitedOnPlay)) {
    return 'premium'
  }
  if (reminderDue) return 'reminder'
  const premiumTonight = s.premium.lastShownAt !== null && nightKey(new Date(s.premium.lastShownAt)) === tonight
  if (!premiumTonight && nameOfferDue(s.name, now)) return 'name'
  if (s.windDownHint && s.reminder.onboarded && !firstNight) return 'windDownHint'
  return null
}
