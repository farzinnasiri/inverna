/**
 * Where they are between awake and asleep: awake, the night
 * (core/nightState), or a nap (core/napState). One value, so the night and a
 * nap can never both be going on. state/session keeps it, ui/windDown moves
 * it, and every screen reads it from here.
 *
 * Each machine owns its events. Starting something (getting ready, a play
 * timer, a nap, the dark) ends whatever was going on; the rest go to whichever
 * machine is running, and mean nothing to the other. Every event is safe in
 * every phase: one that makes no sense there changes nothing.
 *
 * Time only comes in with an event. `tick` says where the clock has got to,
 * however long nobody was looking: a phone locked, an app closed for a day,
 * or a minute's wait all give the answer the clock gives.
 *
 * What follows from where they are (the curve the light, the sound and the
 * games ease along; when the nap's alarm rings; when the sound fades) is read
 * from the phase by the functions at the bottom, never remembered separately,
 * so it can't drift from it.
 */
import { landingAfter, morningDue } from './goodnight'
import { isBoolean, isNumber, isRecord } from './decode'
import { backToNap, napEndOf, napReducer, openOnNap, setNapPlay, tickNap, upFromNap, type BeforeNap, type NapDue, type NapEvent, type NapPhase, type NapPlan } from './napState'
import { backToNight, darkAt as nightDarkAt, nightReducer, openOnNight, stale, tickNight, upFromNight, wakeNight, type NightEvent, type NightPhase, type WindDown } from './nightState'
import { sessionEnd, type Session } from './session'

export { cameStraightBack } from './nightState'
export { MORE_MIN, NAP_ASK_MS } from './napState'
export type { BeforeNap, NapDue, NapPlan, NapPhase } from './napState'
export type { NightPhase, PlayTimer, WindDown } from './nightState'

export type Phase = { kind: 'awake' } | NightPhase | NapPhase

/** What the dark is for: the night, or a nap. */
export type Rest = 'bed' | 'nap'

export interface SessionState {
  phase: Phase
  /**
   * The sleep start of the night they're sleeping through, for good morning.
   * Kept through being up in the night and through naps; forgotten when they
   * came straight back, or once greeted.
   */
  sleptAt: number | null
}

export type SessionEvent =
  | NightEvent
  | NapEvent
  /** The clock: a timer may have ended since anyone looked. */
  | { type: 'tick'; now: number }
  /** Awake again: the dark tapped away for good, or what was going on stopped. */
  | { type: 'awake'; now: number }
  /** The dark tapped away while the sound plays. */
  | { type: 'up'; now: number }
  /** Back to the dark they got up from. */
  | { type: 'back'; now: number }
  /** The app is in front again, or just opened. */
  | { type: 'open'; now: number }
  /** Forget everything. */
  | { type: 'reset' }

export const SESSION_START: SessionState = { phase: { kind: 'awake' }, sleptAt: null }

const AWAKE: Phase = { kind: 'awake' }

function isNap(phase: Phase): phase is NapPhase {
  return phase.kind === 'beforeNap' || phase.kind === 'napDue' || phase.kind === 'napping' || phase.kind === 'napUp'
}

type In<P extends Phase> = SessionState & { phase: P }
const inNap = (s: SessionState): s is In<NapPhase> => isNap(s.phase)
const inNight = (s: SessionState): s is In<NightPhase> => !isNap(s.phase) && s.phase.kind !== 'awake'

export function sessionReducer(state: SessionState, event: SessionEvent): SessionState {
  switch (event.type) {
    case 'windDown':
    case 'game':
    case 'sleep':
      return nightReducer(state, event)

    case 'beforeNap':
    case 'more':
    case 'nap':
    case 'alarmOff':
      return napReducer(state, event)

    case 'playTimer': {
      // The ring in the game: before a nap it's the nap's; otherwise the night's, unless it's dark.
      const { phase } = state
      if (phase.kind === 'beforeNap' || phase.kind === 'napDue') return setNapPlay(state as In<typeof phase>, event.now, event.minutes)
      if (phase.kind === 'awake' || phase.kind === 'windDown' || phase.kind === 'playTimer' || phase.kind === 'up') return nightReducer(state, event)
      return state
    }

    case 'tick':
      if (inNap(state)) return tickNap(state, event.now)
      return inNight(state) ? tickNight(state, event.now) : state

    case 'awake':
      if (inNap(state)) return { phase: AWAKE, sleptAt: state.sleptAt }
      return inNight(state) ? wakeNight(state, event.now) : state

    case 'up':
      if (inNap(state)) return upFromNap(state, event.now)
      return inNight(state) ? upFromNight(state, event.now) : state

    case 'back':
      if (inNap(state)) return backToNap(state, event.now)
      return inNight(state) ? backToNight(state, event.now) : state

    case 'open':
      return inNap(state) ? openOnNap(state, event.now) : openOnNight(state as In<NightPhase | { kind: 'awake' }>, event.now)

    case 'reset':
      return SESSION_START
  }
}

/* ------------------------------------------------------------- reading it */

/**
 * The curve toward sleep that's running, if any: getting ready, a play timer,
 * or playing before a nap. The light, the sound's softening and the games'
 * calm all follow it, and none of them needs to know which it is.
 */
export function descentOf(phase: Phase): (Session & Phase) | null {
  // The phase itself (it is a Session), so a store selector reading this gets the same object back while nothing moved.
  return phase.kind === 'windDown' || phase.kind === 'playTimer' || phase.kind === 'beforeNap' || phase.kind === 'napDue' ? phase : null
}

/** What Play counts down to: the dark (getting ready for bed), or a nap (playing before one). A play timer isn't one: it only lets the moon ask. */
export type Countdown = WindDown | BeforeNap | NapDue

export function countdownOf(phase: Phase): Countdown | null {
  return phase.kind === 'windDown' || phase.kind === 'beforeNap' || phase.kind === 'napDue' ? phase : null
}

/** Getting ready for bed with no game: the only curve that ends in the dark by itself. */
export function fadesToDark(phase: Phase): Session | null {
  return phase.kind === 'windDown' ? phase : null
}

/** The nap they're playing before, or null. */
export function napOf(phase: Phase): NapPlan | null {
  return phase.kind === 'beforeNap' || phase.kind === 'napDue' ? phase.nap : null
}

/** The play timer they set is up: the moon asks, once (core/sleepiness). */
export function playTimeUp(phase: Phase, now: number): boolean {
  return phase.kind === 'playTimer' && now >= sessionEnd(phase)
}

/** The dark (Goodnight, or good morning) is over the screen. */
export function isDark(phase: Phase): boolean {
  return phase.kind === 'asleep' || phase.kind === 'napping' || phase.kind === 'morning'
}

/** Up for a moment, from the night's dark or a nap's. */
export function isUp(phase: Phase): phase is Extract<Phase, { kind: 'up' | 'napUp' }> {
  return phase.kind === 'up' || phase.kind === 'napUp'
}

/** The night has the screen: it's dark, or it's asking. Games pause, and every other sheet waits. */
export function takesScreen(phase: Phase): boolean {
  return isDark(phase) || phase.kind === 'napDue'
}

/** What the dark they're in (or up from) is for. */
export function restOf(phase: Phase): Rest | null {
  if (phase.kind === 'asleep' || phase.kind === 'up') return 'bed'
  if (phase.kind === 'napping' || phase.kind === 'napUp') return 'nap'
  return null
}

/** When the dark they're in (or up from) began, the night's or a nap's. */
export function darkAt(phase: Phase): number | null {
  return phase.kind === 'napping' || phase.kind === 'napUp' ? phase.at : nightDarkAt(phase)
}

/** When the nap they're playing before, or in, ends: its alarm and its sound's fade. */
export function napEnd(phase: Phase): number | null {
  return isNap(phase) ? napEndOf(phase) : null
}

/** When the nap's alarm should ring, or null: only for a nap that still rings, and never in the past. */
export function napAlarmAt(phase: Phase, now: number): number | null {
  if (!isNap(phase)) return null
  const rings = phase.kind === 'beforeNap' || phase.kind === 'napDue' ? phase.nap.alarm : phase.alarm
  const at = napEndOf(phase)
  return rings && at > now ? at : null
}

/** Opening the app in this state: where it should be under the dark, if not where it was. */
export function landingOf(state: SessionState, now: number): 'sounds' | 'play' | null {
  const { phase, sleptAt } = state
  if (phase.kind === 'morning') return 'play'
  if (descentOf(phase)) return null
  if (morningDue(sleptAt, new Date(now))) return 'play'
  const at = phase.kind === 'asleep' || phase.kind === 'napping' ? phase.at : null
  return at === null ? null : landingAfter(at, new Date(now))
}

/* -------------------------------------------------------------- saving it */

/** A nap saved by build 9 didn't keep its length. */
const OLD_NAP_MIN = 20

const isPos = (v: unknown): v is number => isNumber(v) && v > 0

function decodePlan(v: unknown): NapPlan | null {
  if (!isRecord(v) || !isPos(v.minutes) || !isBoolean(v.extended)) return null
  return { minutes: v.minutes, extended: v.extended, alarm: isBoolean(v.alarm) ? v.alarm : true }
}

function decodePhase(v: unknown): Phase | null {
  if (!isRecord(v)) return null
  const { kind, startedAt, minutes, at, upAt } = v
  const curve = isNumber(startedAt) && isPos(minutes) ? { startedAt, minutes } : null
  const dark = isNumber(at) ? at : null
  const alarm = isBoolean(v.alarm) ? v.alarm : true
  switch (kind) {
    case 'awake':
    case 'morning':
      return { kind }
    case 'windDown':
    case 'playTimer':
      return curve && { kind, ...curve }
    case 'beforeNap':
    case 'napDue': {
      const nap = decodePlan(v.nap)
      return curve && nap && { kind, ...curve, nap }
    }
    case 'asleep':
      return dark === null ? null : { kind, at: dark }
    case 'up':
      return dark === null || !isNumber(upAt) ? null : { kind, at: dark, upAt }
    case 'napping':
      return dark === null || !isPos(minutes) ? null : { kind, at: dark, minutes, alarm }
    case 'napUp':
      return dark === null || !isPos(minutes) || !isNumber(upAt) ? null : { kind, at: dark, minutes, alarm, upAt }
    default:
      return null
  }
}

/** What was saved, as far as it can be trusted: a damaged phase is awake, and a dark from another night is over. */
export function decodeSession(saved: unknown, now: number): SessionState {
  if (!isRecord(saved)) return SESSION_START
  const phase = decodePhase(saved.phase) ?? AWAKE
  const at = darkAt(phase)
  return { phase: at !== null && stale(at, now) ? AWAKE : phase, sleptAt: isNumber(saved.sleptAt) ? saved.sleptAt : null }
}

/**
 * The shape saved before the night and the nap were apart (`version` 2):
 * `ready` and `due` with a `nap` or not, `asleep` and `up` with a `rest`.
 */
export function sessionFromV2(saved: unknown): unknown {
  if (!isRecord(saved) || !isRecord(saved.phase)) return saved
  const p = saved.phase
  const nap = isRecord(p.nap) ? { ...p.nap, alarm: true } : null
  const napDark = p.rest === 'nap'
  // A dark that doesn't say what it's for can't be trusted: it reads as awake.
  if ((p.kind === 'asleep' || p.kind === 'up') && p.rest !== 'bed' && !napDark) return { ...saved, phase: null }
  const phase =
    p.kind === 'ready'
      ? nap
        ? { ...p, kind: 'beforeNap', nap }
        : { kind: 'windDown', startedAt: p.startedAt, minutes: p.minutes }
      : p.kind === 'due'
        ? { ...p, kind: 'napDue', nap }
        : p.kind === 'asleep'
          ? napDark
            ? { kind: 'napping', at: p.at, minutes: OLD_NAP_MIN, alarm: true }
            : { kind: 'asleep', at: p.at }
          : p.kind === 'up'
            ? napDark
              ? { kind: 'napUp', at: p.at, minutes: OLD_NAP_MIN, alarm: true, upAt: p.upAt }
              : { kind: 'up', at: p.at, upAt: p.upAt }
            : p
  return { ...saved, phase }
}

/** The shape saved up to build 9: one flag for each thing (`version` 1). */
export function sessionFromV1(saved: unknown): unknown {
  if (!isRecord(saved)) return saved
  const { session, ended, endedAt, nap, morning, lifted, liftedAt } = saved
  const napDark = nap === true
  const phase: unknown =
    morning === true
      ? { kind: 'morning' }
      : ended === true
        ? napDark
          ? { kind: 'napping', at: endedAt, minutes: OLD_NAP_MIN, alarm: true }
          : { kind: 'asleep', at: endedAt }
        : lifted === true
          ? napDark
            ? { kind: 'napUp', at: endedAt, minutes: OLD_NAP_MIN, alarm: true, upAt: liftedAt }
            : { kind: 'up', at: endedAt, upAt: liftedAt }
          : isRecord(session)
            ? { kind: 'windDown', startedAt: session.startedAt, minutes: session.minutes }
            : AWAKE
  return { phase, sleptAt: saved.sleptAt }
}
