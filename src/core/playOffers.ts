import { nightKey } from './night'

/**
 * What Play may ask, one at a time: setting the night light (when they
 * haven't), Inverna Premium, the bedtime reminder, their first name, and the
 * hint that lights "Get ready for bed" (core/hints).
 */
export type PlayOffer = 'calibrate' | 'premium' | 'reminder' | 'name' | 'windDownHint'

const LAUNCH_PAYWALL_MAX_DECLINES = 2
const REMINDER_EVERY_DAYS = 3
const REMINDER_MAX_DECLINES = 2
const NAME_WAIT_DAYS = [3, 30] as const
/** Opened but not kept (they closed the dials), the next night; after a "Not now", 3 days; a second "Not now" and it stops. */
const CALIBRATE_WAIT_DAYS = [1, 3] as const
const CALIBRATE_MAX_DECLINES = 2

/** Enough days have passed since `lastAt`, allowing a 2-hour evening jitter and never twice on the same night. */
function waitedDays(lastAt: number, days: number, now: Date): boolean {
  if (nightKey(new Date(lastAt)) === nightKey(now)) return false
  return now.getTime() - lastAt >= days * 86_400_000 - 2 * 3_600_000
}

export interface LaunchPaywallState {
  /** When it last opened by itself at launch (ms), or null. */
  lastShownAt: number | null
  /** Times it was closed without buying. */
  declines: number
}

/** At most once a night, and never again after two "Not now"s. */
export function launchPaywallDue(s: LaunchPaywallState, now: Date): boolean {
  if (s.declines >= LAUNCH_PAYWALL_MAX_DECLINES) return false
  return s.lastShownAt === null || nightKey(new Date(s.lastShownAt)) !== nightKey(now)
}

export interface ReminderOfferState {
  reminders: boolean
  onboarded: boolean
  onboardedNight: string | null
  triedSomething: boolean
  lastOfferAt: number | null
  declines: number
}

/** On the first night only once back from something; never twice a night, spaced by 3 days, stops after 2 declines. */
export function reminderOfferDue(s: ReminderOfferState, now: Date): boolean {
  if (s.reminders || !s.onboarded || s.declines >= REMINDER_MAX_DECLINES) return false
  if (s.onboardedNight === null || (s.onboardedNight === nightKey(now) && !s.triedSomething)) return false
  if (s.lastOfferAt === null) return true
  return waitedDays(s.lastOfferAt, REMINDER_EVERY_DAYS, now)
}

export interface NameOfferState {
  userName: string
  onboarded: boolean
  onboardedNight: string | null
  lastOfferAt: number | null
  declines: number
  reminderOfferAt: number | null
}

/** Never on the first night or on a reminder-offer night; waits 3 days then 30 days, then stops. */
export function nameOfferDue(s: NameOfferState, now: Date): boolean {
  if (s.userName.trim() !== '' || !s.onboarded || s.onboardedNight === null) return false
  if (s.onboardedNight === nightKey(now)) return false
  if (s.reminderOfferAt !== null && nightKey(new Date(s.reminderOfferAt)) === nightKey(now)) return false
  if (s.declines > NAME_WAIT_DAYS.length) return false
  if (s.lastOfferAt === null) return true
  return waitedDays(s.lastOfferAt, NAME_WAIT_DAYS[Math.max(0, s.declines - 1)]!, now)
}

export interface CalibrateOfferState {
  /** They've set the night light (onboarding's dials, the offer, or Settings). */
  calibrated: boolean
  /** The light follows the night (adaptive); with manual light the night level isn't used. */
  adaptive: boolean
  /** Late enough to judge the screen at night (core/night calibrationHours). */
  nightHours: boolean
  /** When it was last offered (ms). */
  lastOfferAt: number | null
  declines: number
}

/**
 * Only in the evening or the night, when the screen can be judged as it will
 * be at bedtime; never when it's set; spaced out, and it stops after two
 * "Not now"s (Settings still shows it isn't set). Play also keeps it off the
 * night they arrived (nextPlayOffer): that night has its own asks.
 */
export function calibrateOfferDue(s: CalibrateOfferState, onboarded: boolean, now: Date): boolean {
  if (s.calibrated || !s.adaptive || !onboarded || !s.nightHours || s.declines >= CALIBRATE_MAX_DECLINES) return false
  if (s.lastOfferAt === null) return true
  return waitedDays(s.lastOfferAt, CALIBRATE_WAIT_DAYS[Math.min(s.declines, CALIBRATE_WAIT_DAYS.length - 1)]!, now)
}

export interface PlayOffersState {
  /** Known to be on the free tier (not while StoreKit is still being asked). */
  free: boolean
  onboarded: boolean
  onboardedNight: string | null
  premium: LaunchPaywallState
  calibrate: CalibrateOfferState
  reminder: {
    reminders: boolean
    lastOfferAt: number | null
    declines: number
  }
  name: {
    userName: string
    lastOfferAt: number | null
    declines: number
  }
  /** They've done something and come back to Play (played a game, or visited a game, Sounds, or Settings). */
  triedSomething: boolean
  /** They've stayed on Play a while this launch with nothing open, doing nothing. */
  waitedOnPlay: boolean
  /** Something was already asked on this visit to Play. */
  askedThisVisit: boolean
  /** "Get ready for bed" could be lit now: its hint is due tonight, it's evening and no wind-down is running. */
  windDownHint: boolean
}

/**
 * Play's one queue of offers. It decides what comes next; Play opens it only
 * when nothing else is open and the person isn't in the middle of something.
 */
export function nextPlayOffer(s: PlayOffersState, now: Date): PlayOffer | null {
  if (s.askedThisVisit) return null
  const tonight = nightKey(now)
  const firstNight = s.onboardedNight === tonight
  const isTonight = (at: number | null) => at !== null && nightKey(new Date(at)) === tonight
  // Setting the night light is a night's only ask: it comes first, never on the night they arrived
  // (they'd skipped it, or it was day), and only on a night nothing else was asked.
  if (isTonight(s.calibrate.lastOfferAt)) return null
  const askedTonight = isTonight(s.premium.lastShownAt) || isTonight(s.reminder.lastOfferAt) || isTonight(s.name.lastOfferAt)
  if (!firstNight && !askedTonight && calibrateOfferDue(s.calibrate, s.onboarded, now)) return 'calibrate'
  const reminderDue = reminderOfferDue(
    { ...s.reminder, onboarded: s.onboarded, onboardedNight: s.onboardedNight, triedSomething: s.triedSomething },
    now,
  )
  // The first night, the reminder goes first: it brings them back tomorrow.
  if (firstNight && reminderDue) return 'reminder'
  if (s.free && s.onboarded && launchPaywallDue(s.premium, now) && (!firstNight || s.triedSomething || s.waitedOnPlay)) {
    return 'premium'
  }
  if (reminderDue) return 'reminder'
  const premiumTonight = isTonight(s.premium.lastShownAt)
  if (
    !premiumTonight &&
    nameOfferDue(
      { ...s.name, onboarded: s.onboarded, onboardedNight: s.onboardedNight, reminderOfferAt: s.reminder.lastOfferAt },
      now,
    )
  ) {
    return 'name'
  }
  if (s.windDownHint && s.onboarded && !firstNight) return 'windDownHint'
  return null
}
