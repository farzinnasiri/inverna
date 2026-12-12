/**
 * What Play's hero says: one idea per state of the evening, a big line and one
 * short line under it.
 *
 * The hero says where the night stands; the bar under it says what's running
 * and when it ends. One fact in one place: how long until bed, and when the
 * screen goes dark, are on the bar, so the hero says where things stand.
 */
import { type EveningState } from '@/core/evening'
import { formatBedtime12h, formatHHMM } from '@/core/night'
import { greeting, named, play as copy } from '@/ui/copy'

export const clock12 = (d: Date) => formatBedtime12h(formatHHMM(d.getHours(), d.getMinutes()))

export type Hero = { big: string; sub: string }

/**
 * When getting ready counts: from 90 minutes before the wind-down window, in
 * it, in their usual sleep time and once bedtime has passed. Then the bar is
 * lit with moonlight and carries the time; before that it's plain glass.
 */
export function bedtimeCounts(evening: EveningState, now: Date): boolean {
  if (evening.kind === 'winding' || evening.kind === 'asleepRange' || evening.kind === 'past') return true
  return evening.kind === 'evening' && evening.windowStart !== null && evening.windowStart.getTime() - now.getTime() <= 90 * 60_000
}

/**
 * How long until bed, said on the bar ("43 min", "1h 10m") while it counts and
 * bedtime is still ahead; null otherwise.
 */
export function timeToBed(evening: EveningState, now: Date): string | null {
  const mins = evening.minutesToBedtime
  if (!bedtimeCounts(evening, now) || (evening.kind !== 'evening' && evening.kind !== 'winding') || mins === null || mins <= 0) return null
  if (mins < 60) return `${mins} min`
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return m === 0 ? `${h}h` : `${h}h ${m}m`
}

export function heroFor({
  evening,
  now,
  name,
  sleptTonight,
  movedTonight,
  bedtimeDefault,
  ready = null,
}: {
  evening: EveningState
  now: Date
  name: string
  /** Lights went out tonight already. */
  sleptTonight: boolean
  /** Tonight's bedtime was moved (and no wind-down is running). */
  movedTonight: boolean
  /** Their bedtime is still the one onboarding assumed. */
  bedtimeDefault: boolean
  /**
   * Getting ready for bed: when it began and when the screen goes dark, and
   * what's changing meanwhile. `nap`: it's playing before a nap. The time is
   * on the bar, so the hero only says what's happening.
   */
  ready?: { endsAt: number; dimming: boolean; slowing: boolean; nap: boolean } | null
}): Hero {
  if (ready) {
    if (ready.nap && ready.endsAt <= now.getTime()) return { big: copy.napNow, sub: '' }
    return {
      big: ready.nap ? greeting(now.getHours(), name) : named('Good night', name),
      sub: copy.readyDoing(ready.dimming, ready.slowing),
    }
  }
  const bedLabel = evening.bedtime ? clock12(evening.bedtime) : ''
  /** A bedtime in the daytime (after a night shift): no "tonight". */
  const dayBed = evening.bedtime !== null && evening.bedtime.getHours() >= 6 && evening.bedtime.getHours() < 18
  if (evening.kind === 'asleepRange') {
    // Inside their usual range: a normal night, so no countdown and no nagging.
    return sleptTonight
      ? { big: copy.restBig(name), sub: copy.restSub }
      : { big: copy.rangeBig(name), sub: copy.rangeSub(evening.rangeEnd ? clock12(evening.rangeEnd) : bedLabel) }
  }
  if (evening.kind === 'past') {
    return sleptTonight
      ? { big: copy.restBig(name), sub: copy.restSub }
      : { big: copy.pastBig(name), sub: copy.pastSub }
  }
  if (evening.kind === 'morning') return { big: greeting(now.getHours(), name), sub: copy.morningSub }
  if (evening.kind === 'none') return { big: copy.noBedtimeBig, sub: copy.noBedtimeSub }
  // The day and the evening, close to bed or not: how long is on the bar (timeToBed), not here.
  return {
    big: evening.kind === 'day' ? copy.daytimeBig(name, dayBed) : greeting(now.getHours(), name),
    sub: movedTonight ? copy.tonightBedtimeIs(bedLabel) : bedtimeDefault ? copy.bedtimeForNow(bedLabel) : copy.bedtimeIs(bedLabel),
  }
}
