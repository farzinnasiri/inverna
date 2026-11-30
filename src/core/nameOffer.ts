import { nightKey } from './night'

/** Days to wait after each "Not now": a few days, then a month, then never again. */
export const NAME_OFFER_WAIT_DAYS = [3, 30] as const

export interface NameOfferState {
  /** Their first name; empty until they give it. */
  userName: string
  onboarded: boolean
  /** nightKey() of the night onboarding finished. */
  onboardedNight: string | null
  /** When the name offer was last shown (ms), or null. */
  lastOfferAt: number | null
  /** Times they said "Not now". */
  declines: number
  /** When the reminder offer was last shown (ms): one ask a night is enough. */
  reminderOfferAt: number | null
}

/**
 * Whether to ask for their first name now. Never on the first night (that
 * night may ask about the reminder), never on a night something else was
 * asked, and after each "Not now" it waits longer: 3 days, then 30, then it
 * stops asking. Settings always has the name field.
 */
export function nameOfferDue(s: NameOfferState, now: Date): boolean {
  if (s.userName.trim() !== '' || !s.onboarded || s.onboardedNight === null) return false
  if (s.onboardedNight === nightKey(now)) return false
  if (s.reminderOfferAt !== null && nightKey(new Date(s.reminderOfferAt)) === nightKey(now)) return false
  if (s.declines > NAME_OFFER_WAIT_DAYS.length) return false
  if (s.lastOfferAt === null) return true
  const wait = NAME_OFFER_WAIT_DAYS[Math.max(0, s.declines - 1)]!
  if (nightKey(new Date(s.lastOfferAt)) === nightKey(now)) return false
  return now.getTime() - s.lastOfferAt >= wait * 86_400_000 - 2 * 3_600_000
}
