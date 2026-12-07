/**
 * What Play's hero says: one idea per state of the evening, a big line and one
 * short line under it.
 */
import { type EveningState } from '@/core/evening'
import { formatBedtime12h, formatHHMM } from '@/core/night'
import { greeting, play as copy } from '@/ui/copy'

export const clock12 = (d: Date) => formatBedtime12h(formatHHMM(d.getHours(), d.getMinutes()))

export type Hero = { big: string; unit?: string; phrase?: boolean; sub: string }

/** Within 90 minutes of wind down starting, or winding down: the countdown shows. */
function nearBedtimeFor(evening: EveningState, now: Date): boolean {
  if (evening.kind === 'winding' || evening.kind === 'asleepRange') return true
  return evening.kind === 'evening' && evening.windowStart !== null && evening.windowStart.getTime() - now.getTime() <= 90 * 60_000
}

/** Getting ready says what it's doing for this long, then when the screen goes dark. */
const READY_DOING_MS = 2 * 60_000

/** "43" (minutes, said in the line below), or "2h 10m". */
function countdown(mins: number): { num: string; unit: string } {
  if (mins < 60) return { num: String(Math.max(1, mins)), unit: 'min' }
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return { num: m === 0 ? `${h}h` : `${h}h ${m}m`, unit: '' }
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
   * what's changing meanwhile. The countdown is to the dark, not to their
   * bedtime, which getting ready doesn't move.
   */
  ready?: { startedAt: number; endsAt: number; dimming: boolean; slowing: boolean } | null
}): Hero {
  if (ready) {
    const left = Math.max(1, Math.ceil((ready.endsAt - now.getTime()) / 60_000))
    const d = countdown(left)
    const sub =
      left <= 1
        ? copy.darkSoon
        : now.getTime() - ready.startedAt < READY_DOING_MS && (ready.dimming || ready.slowing)
          ? copy.readyDoing(ready.dimming, ready.slowing)
          : copy.darkAt(clock12(new Date(ready.endsAt)))
    return { big: d.num, unit: d.unit, sub }
  }
  const bedLabel = evening.bedtime ? clock12(evening.bedtime) : ''
  /** A bedtime in the daytime (after a night shift): no "tonight". */
  const dayBed = evening.bedtime !== null && evening.bedtime.getHours() >= 6 && evening.bedtime.getHours() < 18
  if (evening.kind === 'asleepRange') {
    // Inside their usual range: a normal night, so no countdown and no nagging.
    return sleptTonight
      ? { big: copy.restBig(name), phrase: true, sub: copy.restSub }
      : { big: copy.rangeBig(name), phrase: true, sub: copy.rangeSub(evening.rangeEnd ? clock12(evening.rangeEnd) : bedLabel) }
  }
  if (evening.kind === 'past') {
    return sleptTonight
      ? { big: copy.restBig(name), phrase: true, sub: copy.restSub }
      : { big: copy.pastBig(name), phrase: true, sub: copy.pastSub }
  }
  if (evening.kind === 'morning') return { big: greeting(now.getHours(), name), phrase: true, sub: copy.morningSub }
  if (evening.kind === 'none') return { big: copy.noBedtimeBig, phrase: true, sub: copy.noBedtimeSub }
  if (evening.kind === 'day' || (evening.kind === 'evening' && !nearBedtimeFor(evening, now))) {
    return {
      big: evening.kind === 'day' ? copy.daytimeBig(name, dayBed) : greeting(now.getHours(), name),
      phrase: true,
      sub: movedTonight ? copy.tonightBedtimeIs(bedLabel) : bedtimeDefault ? copy.bedtimeForNow(bedLabel) : copy.bedtimeIs(bedLabel),
    }
  }
  // Close to bed: a countdown, and what the number means.
  const mins = evening.minutesToBedtime ?? 0
  const d = countdown(mins)
  return { big: d.num, unit: d.unit, sub: d.unit ? copy.minutesUntilBed(mins) : copy.untilBed }
}
