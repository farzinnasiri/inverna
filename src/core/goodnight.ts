/**
 * Coming back after lights out: where Inverna lands, and when it says good
 * morning. Lights out is the only moment known; the rest is read from how
 * long it's been and the time of day.
 *
 * - Back within ASLEEP_AFTER_MIN: they changed their mind. Goodnight lifts
 *   onto wherever they were, the game included.
 * - Later than that, at night: they slept, or tried to. Never the game: the
 *   tap lifts onto Sounds, where tonight's sound can be played again.
 * - Later than that, in the daytime: Play. After a night (not a nap) of at
 *   least MORNING_MIN_H, the first visit says good morning first.
 */
import { eveningMinute } from './sleepRange'

/** Back this many minutes after lights out or later, they weren't just changing their mind. */
export const ASLEEP_AFTER_MIN = 20
/** A night shorter than this gets no morning screen (a lights out at 4 AM, opened at 6). */
export const MORNING_MIN_H = 3
/** Past this, last night is too long ago to greet. */
export const MORNING_MAX_H = 16

const H = 3600_000

/** Where the app should be when the dark lifts, or null to stay where it is. */
export function landingAfter(lightsOutAt: number, now: Date): 'sounds' | 'play' | null {
  if (now.getTime() - lightsOutAt < ASLEEP_AFTER_MIN * 60_000) return null
  return eveningMinute(now.getHours(), now.getMinutes()) === null ? 'play' : 'sounds'
}

/** Whether to say good morning now, for a night that began at `sleptAt`. */
export function morningDue(sleptAt: number | null, now: Date): boolean {
  if (sleptAt === null) return false
  const since = now.getTime() - sleptAt
  return eveningMinute(now.getHours(), now.getMinutes()) === null && since >= MORNING_MIN_H * H && since <= MORNING_MAX_H * H
}

/** Whether a night is too long ago to greet any more. */
export function morningPast(sleptAt: number, now: Date): boolean {
  return now.getTime() - sleptAt > MORNING_MAX_H * H
}

/** The hours since lights out, to the nearest half hour. */
export function hoursSlept(sleptAt: number, now: Date): number {
  return Math.round(((now.getTime() - sleptAt) / H) * 2) / 2
}

/** "Good morning" until noon, "Good afternoon" until 5 PM, then "Good evening" (a nap, a late sleeper, someone who works nights). */
export function greetingPart(now: Date): 'morning' | 'afternoon' | 'evening' {
  const h = now.getHours()
  return h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening'
}

/** Back this long after a nap began, the dark says welcome back and how long they rested. Sooner, they didn't nap: it still says have a good rest. */
export const NAP_BACK_MIN = 10

/** Minutes rested, to the nearest 5 (never 0). */
export function minutesRested(startedAt: number, now: Date): number {
  return Math.max(5, Math.round((now.getTime() - startedAt) / 300_000) * 5)
}

/** One of `n` lines, the same all day and a different one the next (not random: it doesn't change on a re-render). */
export function lineOfTheDay(now: Date, n: number): number {
  const day = Math.floor((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000) % n)
  return (day + n) % n
}
