/**
 * A nap: playing first, being asked, the nap, and up from it. One of the two
 * state machines under core/sessionState (the night is the other,
 * core/nightState). A nap is never part of the night: it has no sleep start,
 * no good morning, and its dark ends with its alarm, not the morning.
 *
 *   beforeNap ──(play timer up)──► napDue ──(yes, or a minute)──► napping ◄──► napUp
 *       ▲                             │
 *       └──── 5 more minutes, once ───┘
 *
 * - `beforeNap`: a game first, on its play timer. Warms and dims like the
 *   night's, then asks.
 * - `napDue`: "Time for your nap". No answer for a minute, and the nap begins
 *   by itself: someone who has stopped answering has dozed off.
 * - `napping`: the dark, for `minutes`. Its sound fades and its alarm rings
 *   as it ends, whenever it began.
 * - `napUp`: the dark tapped away while the sound plays, with a way back.
 *
 * `alarm` is whether this nap still rings: turning it off on Play is for this
 * nap. Whether it can ring at all (the switch, Premium) is the alarm's own.
 *
 * Pure: time only comes in with an event.
 */
import { stale } from './nightState'
import { sessionEnd, type Session } from './session'
import type { SessionState } from './sessionState'

/** The nap that follows playing first. */
export interface NapPlan {
  /** How long the nap is, from when it really begins. */
  minutes: number
  /** They've had their five more minutes. */
  extended: boolean
  /** It rings as it ends. */
  alarm: boolean
}

export interface BeforeNap extends Session {
  kind: 'beforeNap'
  nap: NapPlan
}

/** The time to play is up, and it's asking. Keeps the curve, so nothing brightens while it asks. */
export interface NapDue extends Session {
  kind: 'napDue'
  nap: NapPlan
}

export interface Napping {
  kind: 'napping'
  /** When the dark began. */
  at: number
  minutes: number
  alarm: boolean
}

export interface NapUp extends Omit<Napping, 'kind'> {
  kind: 'napUp'
  upAt: number
}

export type NapPhase = BeforeNap | NapDue | Napping | NapUp

export type NapEvent =
  /** A game first for `minutes`, then a nap of `nap` minutes. */
  | { type: 'beforeNap'; now: number; minutes: number; nap: number }
  /** "5 more minutes". Once. */
  | { type: 'more'; now: number }
  /** The nap begins, as of `at`, for `minutes`. */
  | { type: 'nap'; now: number; at: number; minutes: number }
  /** No alarm for this nap after all. */
  | { type: 'alarmOff' }

const MIN = 60_000
/** "Time for your nap" waits this long for an answer, then the nap begins. */
export const NAP_ASK_MS = MIN
/** "5 more minutes" before a nap. */
export const MORE_MIN = 5
/** Begun this far in the future means the phone's clock was moved back. */
const CLOCK_SLACK_MS = MIN

const AWAKE = { kind: 'awake' } as const

function to(state: SessionState, phase: SessionState['phase']): SessionState {
  return phase === state.phase ? state : { phase, sleptAt: state.sleptAt }
}

/** The nap's own events. Starting one ends whatever was going on; the rest only mean something in a nap. */
export function napReducer(state: SessionState, event: NapEvent): SessionState {
  const { phase } = state
  switch (event.type) {
    case 'beforeNap': {
      const { now, minutes, nap } = event
      if (!(minutes > 0) || !(nap > 0)) return state
      return to(state, { kind: 'beforeNap', startedAt: now, minutes, nap: { minutes: nap, extended: false, alarm: true } })
    }

    case 'more': {
      if (phase.kind !== 'napDue' || phase.nap.extended) return state
      // The same wind down, five minutes longer from now: it eases back a little, it doesn't start over.
      const minutes = (event.now + MORE_MIN * MIN - phase.startedAt) / MIN
      return to(state, { kind: 'beforeNap', startedAt: phase.startedAt, minutes, nap: { ...phase.nap, extended: true } })
    }

    case 'nap': {
      const { at, minutes } = event
      if (!(minutes > 0)) return state
      const alarm = phase.kind === 'beforeNap' || phase.kind === 'napDue' ? phase.nap.alarm : true
      return to(state, { kind: 'napping', at, minutes, alarm })
    }

    case 'alarmOff':
      switch (phase.kind) {
        case 'beforeNap':
        case 'napDue':
          return phase.nap.alarm ? to(state, { ...phase, nap: { ...phase.nap, alarm: false } }) : state
        case 'napping':
        case 'napUp':
          return phase.alarm ? to(state, { ...phase, alarm: false }) : state
        default:
          return state
      }
  }
}

/** The play timer before a nap, changed: the nap waits `minutes` from now. */
export function setNapPlay(state: SessionState & { phase: BeforeNap | NapDue }, now: number, minutes: number): SessionState {
  const { phase } = state
  if (!(minutes > 0)) return state
  const total = (now - phase.startedAt) / MIN + minutes
  return to(state, { kind: 'beforeNap', startedAt: phase.startedAt, minutes: total, nap: phase.nap })
}

/**
 * The clock: their time to play is up and it asks; nobody answered for a
 * minute and the nap began then. Noticed only after the nap would be over,
 * there was no nap.
 */
export function tickNap(state: SessionState & { phase: NapPhase }, now: number): SessionState {
  const { phase } = state
  if (phase.kind === 'napping' || phase.kind === 'napUp') return state
  if (phase.startedAt > now + CLOCK_SLACK_MS) return to(state, AWAKE)
  const end = sessionEnd(phase)
  if (now < end) return state
  const napAt = end + NAP_ASK_MS
  if (now < napAt) return phase.kind === 'napDue' ? state : to(state, { ...phase, kind: 'napDue' })
  if (now >= napAt + phase.nap.minutes * MIN) return to(state, AWAKE)
  return to(state, { kind: 'napping', at: napAt, minutes: phase.nap.minutes, alarm: phase.nap.alarm })
}

/** The app is in front again: a nap's dark from a day that's over goes. */
export function openOnNap(state: SessionState & { phase: NapPhase }, now: number): SessionState {
  const { phase } = state
  return (phase.kind === 'napping' || phase.kind === 'napUp') && stale(phase.at, now) ? to(state, AWAKE) : state
}

export function upFromNap(state: SessionState & { phase: NapPhase }, now: number): SessionState {
  const { phase } = state
  return phase.kind === 'napping' ? to(state, { ...phase, kind: 'napUp', upAt: now }) : state
}

export function backToNap(state: SessionState & { phase: NapPhase }, now: number): SessionState {
  const { phase } = state
  if (phase.kind !== 'napUp') return state
  if (stale(phase.at, now)) return to(state, AWAKE)
  const { upAt: _upAt, ...nap } = phase
  return to(state, { ...nap, kind: 'napping' })
}

/** When this nap's dark ends: its sound fades and its alarm rings then. Before it begins, when it would end if left to begin by itself. */
export function napEndOf(phase: NapPhase): number {
  if (phase.kind === 'napping' || phase.kind === 'napUp') return phase.at + phase.minutes * MIN
  return sessionEnd(phase) + NAP_ASK_MS + phase.nap.minutes * MIN
}
