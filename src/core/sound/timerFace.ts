import { UNTIL_LIGHTS_OUT } from '../night'

/** What the sound timer's button says: minutes, a time of day, or nothing (no timer). */
export type TimerFace = { kind: 'minutes'; minutes: number } | { kind: 'clock'; at: number } | null

/** Up to an hour left is said in minutes; further off, the time it fades says more. */
const MINUTES_UP_TO = 60

/**
 * While a sound plays, its real deadline decides (a wind down or going to
 * sleep can move it away from the choice). With nothing playing, it's the
 * choice waiting for the next sound, so setting a timer always shows.
 * `resolve` gives a choice's minutes from `now` (0 for none).
 */
export function timerFace({
  choice,
  playing,
  stopAt,
  now,
  resolve,
}: {
  choice: number
  playing: boolean
  stopAt: number | null
  now: number
  resolve: (choice: number) => number
}): TimerFace {
  if (playing) {
    if (stopAt === null) return null
    const left = Math.max(1, Math.ceil((stopAt - now) / 60_000))
    return left <= MINUTES_UP_TO ? { kind: 'minutes', minutes: left } : { kind: 'clock', at: stopAt }
  }
  if (choice !== UNTIL_LIGHTS_OUT) return choice > 0 ? { kind: 'minutes', minutes: choice } : null
  const until = resolve(choice)
  return until > 0 ? { kind: 'clock', at: now + until * 60_000 } : null
}
