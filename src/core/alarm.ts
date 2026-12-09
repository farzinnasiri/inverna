/**
 * Inverna's two alarms (Premium), pure: no clock, no device.
 *
 * - The wake-up alarm: a time, on or off. It rings the morning after each of
 *   their bedtime nights (a Sunday to Thursday bedtime wakes them Monday to
 *   Friday), every morning if they have no bedtime days. It repeats by itself,
 *   so it rings whether or not they opened Inverna the night before.
 * - The nap alarm: a nap can ring when it ends. One at a time; it rings once.
 *
 * The phone rings them (src/platform/alarms.ts): a real alarm from iOS 26, a
 * notification before that.
 */
import { parseHHMM, type Schedule } from './night'

export interface WakeAlarm {
  on: boolean
  /** "HH:MM", 24h. */
  time: string
}

export const DEFAULT_WAKE_ALARM: WakeAlarm = { on: false, time: '07:00' }

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/

export function isWakeAlarm(v: unknown): v is WakeAlarm {
  if (typeof v !== 'object' || v === null) return false
  const a = v as Record<string, unknown>
  return typeof a.on === 'boolean' && typeof a.time === 'string' && HHMM.test(a.time)
}

/** The mornings it rings (0 = Sunday … 6 = Saturday): the day after each bedtime night, or every day. */
export function wakeDays(schedule: Schedule): number[] {
  if (!schedule.enabled || schedule.days.length === 0) return [0, 1, 2, 3, 4, 5, 6]
  return [...new Set(schedule.days.map((d) => (d + 1) % 7))].sort((a, b) => a - b)
}

/** When the wake-up alarm next rings, or null when it's off. */
export function nextWake(alarm: WakeAlarm, schedule: Schedule, now: Date): Date | null {
  if (!alarm.on) return null
  const days = new Set(wakeDays(schedule))
  const { h, m } = parseHHMM(alarm.time)
  for (let i = 0; i <= 7; i++) {
    const at = new Date(now)
    at.setDate(at.getDate() + i)
    at.setHours(h, m, 0, 0)
    if (at > now && days.has(at.getDay())) return at
  }
  return null
}

/**
 * The wake-up alarm as tonight's plan shows it: only when it rings before
 * the next evening (within 18 hours of the screen going dark), so a Friday
 * night with no alarm on Saturday shows none.
 */
export function wakeAfter(alarm: WakeAlarm, schedule: Schedule, dark: Date): Date | null {
  const next = nextWake(alarm, schedule, dark)
  return next && next.getTime() - dark.getTime() <= 18 * 3_600_000 ? next : null
}
