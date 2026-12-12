/**
 * The play timer: how long to play before the moon asks, chosen for them.
 * It's a soft timer. Its end does nothing but let the moon ask (the same ask
 * the sleep engine makes by itself, core/sleepiness); the screen never goes
 * dark over a game because of it. They can change it or turn it off with a
 * hold on the moon, but the default should be right often enough that they
 * don't.
 *
 * Bedtime is the pivot, as everywhere on Play (core/evening):
 * - well before it, no timer: early in the evening a game is just a game;
 * - getting close, about what's left before bedtime, leaving a few minutes
 *   to settle;
 * - right at it or past it, short.
 * Someone who said they're very sleepy tonight gets one step shorter.
 *
 * Pure: time comes in as an argument.
 */
import { bedtimeAround, type Schedule } from './night'
import type { TonightFeel } from './tonight'

/** The lengths to choose from, in minutes. */
export const PLAY_TIMER_LENGTHS = [10, 15, 20, 30, 45, 60] as const
/** Before a nap: a short game, then the nap. */
export const NAP_PLAY_DEFAULT = 10

/** More than this before bedtime, no timer starts by itself. */
const OPEN_EVENING_MIN = 90
/** Minutes left to settle between the game and bedtime. */
const SETTLE_MIN = 10
/** Bedtime this close or past: short. */
const CLOSE_MIN = 30
const SHORT = 15
const LATE = 10
/** With no bedtime set, the clock alone: from this hour a timer starts by itself. */
const NO_BEDTIME_FROM_H = 22

/** How late it is for tonight, for what gets suggested and how long a timer runs. */
export type Lateness = 'early' | 'near' | 'late'

const MIN = 60_000
const LATE_AFTER_H = 6

/** Minutes until tonight's bedtime (negative: since it went by), or null with no bedtime. */
function minutesToBedtime(schedule: Schedule, now: Date): number | null {
  if (!schedule.enabled || schedule.days.length === 0) return null
  const { previous, next } = bedtimeAround(schedule, now)
  const until = next ? (next.getTime() - now.getTime()) / MIN : null
  const since = previous ? (now.getTime() - previous.getTime()) / MIN : null
  // Just past one bedtime counts as late, not as hours before the next.
  if (since !== null && since < LATE_AFTER_H * 60 && (until === null || until > OPEN_EVENING_MIN)) return -since
  return until
}

/** Early (more than an hour and a half to bedtime), near, or late (half an hour or less, or past it). */
export function latenessOf(schedule: Schedule, now: Date): Lateness {
  const to = minutesToBedtime(schedule, now)
  if (to === null) {
    const h = now.getHours()
    return h >= 18 && h < NO_BEDTIME_FROM_H ? 'early' : h >= NO_BEDTIME_FROM_H || h < 6 ? 'late' : 'early'
  }
  return to > OPEN_EVENING_MIN ? 'early' : to > CLOSE_MIN ? 'near' : 'late'
}

/**
 * The timer a game starts with tonight, in minutes, or null for none. Only in
 * the evening or night (6 PM to 6 AM): in the daytime a game is just a game.
 */
export function defaultPlayMinutes(schedule: Schedule, now: Date, feel: TonightFeel | null): number | null {
  const h = now.getHours()
  if (h >= 6 && h < 18) return null
  const to = minutesToBedtime(schedule, now)
  let minutes: number | null
  if (to === null) minutes = h >= NO_BEDTIME_FROM_H || h < 6 ? (h >= 0 && h < 6 ? LATE : SHORT) : null
  else if (to > OPEN_EVENING_MIN) minutes = null
  else if (to > CLOSE_MIN) minutes = longestUpTo(to - SETTLE_MIN)
  else minutes = to > 0 ? SHORT : LATE
  if (minutes === null) return null
  return feel && feel.sleepy >= 0.75 ? shorter(minutes) : minutes
}

/** The longest length that fits in `minutes`, at least the shortest. */
function longestUpTo(minutes: number): number {
  const fits = PLAY_TIMER_LENGTHS.filter((m) => m <= minutes)
  return fits.at(-1) ?? PLAY_TIMER_LENGTHS[0]
}

/** One length shorter, never below the shortest. */
function shorter(minutes: number): number {
  const i = PLAY_TIMER_LENGTHS.indexOf(minutes as (typeof PLAY_TIMER_LENGTHS)[number])
  return PLAY_TIMER_LENGTHS[Math.max(0, i - 1)] ?? minutes
}
