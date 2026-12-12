/**
 * The night: getting ready for bed, the play timer, the dark, up for a
 * moment, and good morning. One of the two state machines under
 * core/sessionState (the nap is the other, core/napState); they share only
 * the curve toward sleep (core/session).
 *
 *   awake ──► windDown ──(its end)──► asleep ◄──► up ──► awake
 *     │          │ a game opens          ▲
 *     │          ▼                       │ they say yes, or doze off
 *     └────► playTimer ──────────────────┘
 *
 *   asleep ──(the morning after a night)──► morning ──► awake
 *
 * - `windDown`: getting ready for bed with no game. The screen warms and
 *   dims for the time they chose, then goes dark by itself.
 * - `playTimer`: a game with its play timer. It warms and dims the same, but
 *   its end only lets the moon ask: the dark never comes over a game. A game
 *   opening while getting ready turns it into this, keeping its time.
 * - `asleep`: the dark screen for the night.
 * - `up`: the dark tapped away while the sound plays, with a way back.
 * - `morning`: good morning is showing.
 *
 * Pure: time only comes in with an event.
 */
import { ASLEEP_AFTER_MIN, morningDue, morningPast } from './goodnight'
import { nightKey } from './night'
import { sessionEnd, type Session } from './session'
import type { SessionState } from './sessionState'

/** Getting ready for bed: ends in the dark. */
export interface WindDown extends Session {
  kind: 'windDown'
}

/** A play timer: ends with the moon asking, never with the dark. */
export interface PlayTimer extends Session {
  kind: 'playTimer'
}

export type NightPhase =
  | WindDown
  | PlayTimer
  /** `at`: when the dark began. */
  | { kind: 'asleep'; at: number }
  /** `upAt`: when they tapped it away, for whether they'd changed their mind. */
  | { kind: 'up'; at: number; upAt: number }
  | { kind: 'morning' }

export type NightEvent =
  /** "Get ready for bed": the dark in `minutes`. */
  | { type: 'windDown'; now: number; minutes: number }
  /** The play timer, set or changed: the moon asks in `minutes`. */
  | { type: 'playTimer'; now: number; minutes: number }
  /** A game opened: getting ready goes on as its play timer. */
  | { type: 'game'; now: number }
  /** The night's dark begins, as of `at`. */
  | { type: 'sleep'; now: number; at: number }

const MIN = 60_000
/** The dark lasts at most this long, and never past the night it began on. */
const DARK_MAX_MS = 12 * 60 * MIN
/** Begun this far in the future means the phone's clock was moved back: it would never end. */
const CLOCK_SLACK_MS = MIN

const AWAKE = { kind: 'awake' } as const

/** Whether something that began at `at` belongs to a night that's over. */
export function stale(at: number, now: number): boolean {
  return now - at > DARK_MAX_MS || nightKey(new Date(at)) !== nightKey(new Date(now))
}

/** The same state when nothing moved, so nobody watching hears of it. */
function to(state: SessionState, phase: SessionState['phase'], sleptAt: number | null = state.sleptAt): SessionState {
  return phase === state.phase && sleptAt === state.sleptAt ? state : { phase, sleptAt }
}

/** Asleep for the night as of `at`. Asleep again later the same night, the night still began the first time. */
function asleep(state: SessionState, now: number, at: number): SessionState {
  const { sleptAt } = state
  const sameNight = sleptAt !== null && sleptAt < at && nightKey(new Date(sleptAt)) === nightKey(new Date(at))
  // A wind down that ran out with the app closed may have ended on a long-gone night: no dark for that one.
  return to(state, stale(at, now) ? AWAKE : { kind: 'asleep', at }, sameNight ? sleptAt : at)
}

/** The night's own events. Starting one (getting ready, a play timer, the dark) ends whatever was going on. */
export function nightReducer(state: SessionState, event: NightEvent): SessionState {
  const { phase } = state
  switch (event.type) {
    case 'windDown': {
      const { now, minutes } = event
      return minutes > 0 ? to(state, { kind: 'windDown', startedAt: now, minutes }) : state
    }

    case 'playTimer': {
      const { now, minutes } = event
      if (!(minutes > 0)) return state
      // Changed while one runs, it keeps its start: the light eases on from where it is, it doesn't start over.
      const running = (phase.kind === 'playTimer' || phase.kind === 'windDown') && phase.startedAt <= now ? phase : null
      const next: PlayTimer = running
        ? { kind: 'playTimer', startedAt: running.startedAt, minutes: (now - running.startedAt) / MIN + minutes }
        : { kind: 'playTimer', startedAt: now, minutes }
      // Up in the night and playing: they're up, as if they'd tapped awake.
      const sleptAt = phase.kind === 'up' && cameStraightBack(phase, now) && phase.at === state.sleptAt ? null : state.sleptAt
      return to(state, next, sleptAt)
    }

    case 'game':
      return phase.kind === 'windDown' ? to(state, { kind: 'playTimer', startedAt: phase.startedAt, minutes: phase.minutes }) : state

    case 'sleep':
      return asleep(state, event.now, event.at)
  }
}

/** The clock, for the night's phases: getting ready past its end is asleep as of that end, however late it's noticed. */
export function tickNight(state: SessionState & { phase: NightPhase }, now: number): SessionState {
  const { phase } = state
  if (phase.kind !== 'windDown' && phase.kind !== 'playTimer') return state
  if (phase.startedAt > now + CLOCK_SLACK_MS) return to(state, AWAKE)
  if (phase.kind === 'playTimer') return stale(phase.startedAt, now) ? to(state, AWAKE) : state
  const end = sessionEnd(phase)
  return now < end ? state : asleep(state, now, end)
}

/** Awake: from the dark, from being up, from good morning, or getting ready stopped. */
export function wakeNight(state: SessionState & { phase: NightPhase }, now: number): SessionState {
  const { phase, sleptAt } = state
  if (phase.kind === 'morning') return to(state, AWAKE, null)
  // Straight back from it: they weren't asleep, and that isn't when the night began.
  return to(state, AWAKE, cameStraightBack(phase, now) && darkAt(phase) === sleptAt ? null : sleptAt)
}

/** The dark tapped away while the sound plays. */
export function upFromNight(state: SessionState & { phase: NightPhase }, now: number): SessionState {
  const { phase } = state
  return phase.kind === 'asleep' ? to(state, { kind: 'up', at: phase.at, upAt: now }) : state
}

/** Back to the dark they got up from; long past it, there's none to go back to. */
export function backToNight(state: SessionState & { phase: NightPhase }, now: number): SessionState {
  const { phase } = state
  if (phase.kind !== 'up') return state
  return to(state, stale(phase.at, now) ? AWAKE : { kind: 'asleep', at: phase.at })
}

/**
 * The app is in front again (or just opened): good morning, if it's due, and
 * a dark from a night that's over goes. Something they started since they
 * woke stays theirs.
 */
export function openOnNight(state: SessionState & { phase: NightPhase | typeof AWAKE }, now: number): SessionState {
  const { phase, sleptAt } = state
  if (phase.kind === 'windDown' || phase.kind === 'playTimer' || phase.kind === 'morning') return state
  const at = new Date(now)
  if (morningDue(sleptAt, at)) return to(state, { kind: 'morning' })
  const slept = sleptAt !== null && morningPast(sleptAt, at) ? null : sleptAt
  const gone = (phase.kind === 'asleep' || phase.kind === 'up') && stale(phase.at, now)
  return to(state, gone ? AWAKE : phase, slept)
}

/** When the dark they're in (or up from) began. */
export function darkAt(phase: SessionState['phase']): number | null {
  return phase.kind === 'asleep' || phase.kind === 'up' ? phase.at : null
}

/**
 * Back within minutes of going to sleep for the night: they'd changed their
 * mind, and it never happened. Up for a moment first, it's when they got up
 * that counts, not when the moment ended.
 */
export function cameStraightBack(phase: SessionState['phase'], now: number): boolean {
  if (phase.kind !== 'asleep' && phase.kind !== 'up') return false
  return (phase.kind === 'up' ? phase.upAt : now) - phase.at < ASLEEP_AFTER_MIN * MIN
}
