import { eveningState } from './evening'
import { clamp01, median } from './math'
import type { Schedule } from './night'
import type { TonightFeel } from './tonight'

/**
 * Sleepiness: how ready for sleep someone playing a game seems right now, and
 * when to say so. One engine for every game, so they all ask the same way: the
 * moon by Back widens into "Sleepy? Let's sleep." (the sleep prompt).
 *
 * It reads the night (their bedtime and sleep range, a wind down, tonight's
 * feel, the sound timer), how long they've been playing tonight, and their
 * pace: the gaps between their touches against their own pace when the game
 * began, and how long since they last touched or dragged. A game whose touches
 * don't show a pace (the paddle games, where a finger stays down) or that reads
 * its player more closely (Kumiko) hands in its own reading instead.
 *
 * It follows the night, not one game: switching games keeps the minutes
 * played, how sleepy they last seemed (`Night`), and how often it has asked.
 *
 * In the daytime (before 6 PM and from 6 AM) it's always 0, unless they're
 * playing before a nap: then they've said they want to sleep, and their pace
 * and how much of their time to play is left say when.
 *
 * Pure: time comes in as arguments.
 */

/* ----------------------------------------------------------------- pace */

/** Touch gaps kept: enough for a steady median, few enough to follow a change. */
const KEEP_GAPS = 24
/** Gaps that set their own pace at the start of the game. */
const BASELINE_GAPS = 8
/** Gaps shorter than this are one gesture (a double tap), longer ones are a break, not a pace. */
const GAP_MIN_MS = 120
const GAP_MAX_MS = 60_000

export interface Pace {
  /** Milliseconds between touches, oldest first. */
  gaps: number[]
  /** Their pace when the game began (median of the first gaps), once there are enough. */
  baselineMs: number | null
  lastTouchAt: number | null
  /** The last touch or drag: a finger moving the paddle is playing, not still. */
  lastActiveAt: number | null
}

export const PACE_START: Pace = { gaps: [], baselineMs: null, lastTouchAt: null, lastActiveAt: null }

/** A finger coming down on the game. */
export function noteTouch(pace: Pace, at: number): Pace {
  const gap = pace.lastTouchAt === null ? null : at - pace.lastTouchAt
  const counted = gap !== null && gap >= GAP_MIN_MS && gap <= GAP_MAX_MS
  const gaps = counted ? [...pace.gaps, gap].slice(-KEEP_GAPS) : pace.gaps
  const baselineMs = pace.baselineMs ?? (gaps.length >= BASELINE_GAPS ? median(gaps.slice(0, BASELINE_GAPS)) : null)
  return { gaps, baselineMs, lastTouchAt: at, lastActiveAt: at }
}

/** A finger moving on the game (a drag, the paddle): not a new touch, but not still either. */
export function noteDrag(pace: Pace, at: number): Pace {
  return { ...pace, lastActiveAt: at }
}

/**
 * 0..1: how much they've slowed. Their recent pace against their own opening
 * pace (twice as slow is about half way), or the game's own reading when it
 * has one, and a long stillness since the last touch or drag (half a minute
 * starts to count; two minutes is all of it).
 */
export function paceScore(pace: Pace, now: number, gameReading?: number): number {
  let slowing = 0
  if (gameReading !== undefined) slowing = clamp01(gameReading)
  else if (pace.baselineMs !== null && pace.gaps.length >= BASELINE_GAPS + 4) {
    const recent = median(pace.gaps.slice(-8))
    slowing = clamp01((recent / Math.max(150, pace.baselineMs) - 1.2) / 2)
  }
  const still = pace.lastActiveAt === null ? 0 : clamp01((now - pace.lastActiveAt - 30_000) / 90_000)
  return Math.max(slowing, still)
}

/* ------------------------------------------------------- what games say */

/*
 * Every game gets the touch pace and the stillness for free: the shell reads
 * them. A game can say more, through ui/sleepSignals:
 *
 * - outcomes: each try that worked or slipped (a ball returned or missed), for
 *   games where a tired player misses more. Missing more than they did at the
 *   start counts.
 * - its own reading, 0..1, for a game that reads its player closely (Kumiko).
 *
 * Once a game has said anything, its word replaces the touch pace (a finger
 * held on a paddle has no pace to read). Stillness always counts.
 */

/** Tries kept: the last few, enough for a steady share. */
const KEEP_OUTCOMES = 12
/** Tries that set how often they slip when the game began. */
const BASELINE_OUTCOMES = 12

export interface Outcomes {
  /** true: slipped. Oldest first, the last KEEP_OUTCOMES. */
  recent: boolean[]
  /** How often they slipped in their first tries (0..1), once there are enough. */
  baselineSlip: number | null
  /** Tries so far while the baseline is still forming. */
  opening: number
  openingSlips: number
}

export const OUTCOMES_START: Outcomes = { recent: [], baselineSlip: null, opening: 0, openingSlips: 0 }

export function noteOutcome(o: Outcomes, slipped: boolean): Outcomes {
  const recent = [...o.recent, slipped].slice(-KEEP_OUTCOMES)
  if (o.baselineSlip !== null) return { ...o, recent }
  const opening = o.opening + 1
  const openingSlips = o.openingSlips + (slipped ? 1 : 0)
  const baselineSlip = opening >= BASELINE_OUTCOMES ? openingSlips / opening : null
  return { recent, baselineSlip, opening, openingSlips }
}

/**
 * 0..1: slipping more than they did at the start. A tenth more of their tries
 * starts to count; four tenths more is all of it (a steady 1 in 10 missed
 * becoming 1 in 2).
 */
export function outcomesScore(o: Outcomes): number {
  if (o.baselineSlip === null || o.recent.length < KEEP_OUTCOMES) return 0
  const slips = o.recent.filter(Boolean).length / o.recent.length
  return clamp01((slips - o.baselineSlip - 0.1) / 0.3)
}

/** What the game itself says (to replace the touch pace), or undefined while it has said nothing. */
export function gameReading(outcomes: Outcomes, own: number | null): number | undefined {
  const saidOutcomes = outcomes.opening > 0 || outcomes.recent.length > 0
  if (own === null && !saidOutcomes) return undefined
  return Math.max(own ?? 0, outcomesScore(outcomes))
}

/* ------------------------------------------------------------ the score */

export interface SleepinessInput {
  now: Date
  /** Tonight's schedule, with any one-night bedtime already applied. */
  schedule: Schedule
  /** How far a running wind down has got, 0..1, or null. */
  windDown: number | null
  /** That wind down is playing before a nap: the night says nothing about it. */
  nap?: boolean
  /** How sleepy and how busy they said they were tonight, if they did. */
  feel: TonightFeel | null
  /** Minutes they've been playing tonight, in any game (`Night`). */
  minutesPlaying: number
  /** 0..1, from `paceScore` or the game's own reading. */
  pace: number
  /** Minutes until the sound timer fades the sound, or null. */
  soundMinutesLeft: number | null
}

/** Only ask once they've been playing a while tonight ... */
export const MIN_MINUTES_PLAYING = 3
/** ... and never as a game opens. */
export const MIN_MINUTES_HERE = 1
/** Playing before a nap: they came to sleep, so slowing down to about half their pace is enough. */
const NAP_SCORE = 0.35

/**
 * 0..1. The clock does most of the work (past the end of their sleep range is
 * enough on its own, like the old bedtime prompt), and the rest has to agree
 * before bedtime: a wind down, a sleepy check-in, a long game, a slowing pace.
 */
export function sleepiness(input: SleepinessInput): number {
  const { now } = input
  if (input.nap) return clamp01(NAP_SCORE + 0.35 * clamp01(input.pace) + 0.2 * clamp01(input.windDown ?? 0))
  if (!inTheEvening(now)) return 0
  let score = clockScore(input.schedule, now)
  if (input.windDown !== null) score += 0.15 + 0.2 * clamp01(input.windDown)
  if (input.feel) score += (input.feel.sleepy - 0.4) * 0.35 - 0.1 * Math.max(0, input.feel.mind - 0.5)
  score += 0.15 * clamp01((input.minutesPlaying - 10) / 20)
  score += 0.35 * clamp01(input.pace)
  if (input.soundMinutesLeft !== null && input.soundMinutesLeft <= 10) score += 0.1
  return clamp01(score)
}


function clockScore(schedule: Schedule, now: Date): number {
  const ev = eveningState(schedule, now)
  if (ev.kind === 'past') return 0.6 + 0.2 * clamp01((ev.minutesSinceBedtime ?? 0) / 120)
  if (ev.kind === 'asleepRange' && ev.bedtime && ev.rangeEnd) {
    const span = Math.max(1, ev.rangeEnd.getTime() - ev.bedtime.getTime())
    return 0.25 + 0.2 * clamp01((now.getTime() - ev.bedtime.getTime()) / span)
  }
  if (ev.kind === 'winding' && ev.minutesToBedtime !== null) return 0.2 * clamp01(1 - ev.minutesToBedtime / 60)
  if (ev.kind !== 'none') return 0
  // No bedtime set: the clock alone, gently.
  const h = now.getHours()
  return h >= 1 && h < 6 ? 0.45 : h === 0 ? 0.3 : 0
}

/* ----------------------------------------------------------- the prompt */

/** Asks at this sleepiness. */
export const ASK_AT = 0.6
/** Touches while it shows that mean they're playing on: it folds back into the moon. */
const PLAY_ON_TOUCHES = 6
/** After it folds back, at least this long before it asks again. */
export const ASK_AGAIN_MS = 15 * 60_000
/** At most this many asks in one night. */
const MAX_ASKS = 3

export interface SleepPrompt {
  showing: boolean
  asks: number
  /** Touches since it showed. */
  touches: number
  foldedAt: number | null
  /** When it last opened. */
  shownAt: number | null
  /** The end of the play timer it has asked for: it asks once for each. */
  timerAsked: number | null
}

export const PROMPT_START: SleepPrompt = { showing: false, asks: 0, touches: 0, foldedAt: null, shownAt: null, timerAsked: null }

/** Asked, and nothing touched for this long: they've dozed off. */
export const DOZED_MS = 2 * 60_000

export type PromptEvent =
  /** A touch on the game while they play. */
  | { type: 'touch'; at: number }
  /**
   * A look at how sleepy they seem (every few seconds while they play).
   * `timerUpAt`: the end of the play timer they set, once it's up: their own
   * word that it's time, so it asks whatever the engine thinks.
   */
  | { type: 'check'; at: number; sleepiness: number; minutesPlaying: number; minutesHere: number; timerUpAt: number | null }
  /** They left the game while it was asking: that's a no, as playing on is. */
  | { type: 'leave'; at: number }

export function stepPrompt(s: SleepPrompt, e: PromptEvent): SleepPrompt {
  if (e.type === 'leave') return s.showing ? { ...s, showing: false, touches: 0, foldedAt: e.at } : s
  if (e.type === 'touch') {
    if (!s.showing) return s
    const touches = s.touches + 1
    return touches >= PLAY_ON_TOUCHES ? { ...s, showing: false, touches: 0, foldedAt: e.at } : { ...s, touches }
  }
  if (s.showing || e.minutesHere < MIN_MINUTES_HERE) return s
  // Their play timer is up: it asks, once for that timer, and it isn't one of the engine's own asks.
  if (e.timerUpAt !== null && s.timerAsked !== e.timerUpAt) return { ...s, showing: true, touches: 0, shownAt: e.at, timerAsked: e.timerUpAt }
  if (s.asks >= MAX_ASKS) return s
  if (e.minutesPlaying < MIN_MINUTES_PLAYING || e.sleepiness < ASK_AT) return s
  if (s.foldedAt !== null && e.at - s.foldedAt < ASK_AGAIN_MS) return s
  return { ...s, showing: true, asks: s.asks + 1, touches: 0, shownAt: e.at }
}

/**
 * They've dozed off: it asked, and nothing has touched the game for
 * DOZED_MS since it did (or since their last touch, if that came after).
 * When they fell asleep is their last touch. Null while they're still there.
 */
export function dozedAt(s: SleepPrompt, pace: Pace, now: number): number | null {
  if (!s.showing || s.shownAt === null) return null
  const last = Math.max(s.shownAt, pace.lastActiveAt ?? 0)
  if (now - last < DOZED_MS) return null
  return pace.lastActiveAt ?? s.shownAt
}

/* ------------------------------------------------------------ the night */

/** A break this long, out of every game, and the minutes played start again. */
const BREAK_MS = 30 * 60_000
/** How sleepy they seemed when they left a game holds this long ... */
const CARRY_HOLD_MS = 5 * 60_000
/** ... then fades over this long. */
const CARRY_FADE_MS = 30 * 60_000

/**
 * Tonight across every game: switching games doesn't start them over. A new
 * game has to learn their pace again, from someone already tired, so how
 * sleepy they seemed in the last one is carried in and fades slowly.
 */
export interface Night {
  /** nightKey: a new night starts again. */
  night: string
  /** Minutes played tonight before this game. */
  minutes: number
  /** When they last stopped playing, or null. */
  leftAt: number | null
  /** Their pace reading (0..1) when they left the last game. */
  carried: number
  prompt: SleepPrompt
}

export function nightStart(night: string): Night {
  return { night, minutes: 0, leftAt: null, carried: 0, prompt: PROMPT_START }
}

/** How much of the last game's reading still counts at `at`. */
export function carriedPace(n: Night, at: number): number {
  if (n.leftAt === null) return 0
  return n.carried * clamp01(1 - (at - n.leftAt - CARRY_HOLD_MS) / CARRY_FADE_MS)
}

/** Back to playing (a game opening, or coming back to it): after a long break the minutes start again. */
export function resumeNight(n: Night, key: string, at: number): Night {
  if (n.night !== key) return nightStart(key)
  if (n.leftAt !== null && at - n.leftAt > BREAK_MS) return { ...n, minutes: 0 }
  return n
}

/**
 * Stopped playing (leaving, pausing, a sheet): bank the minutes, keep how
 * sleepy they seemed. The prompt is left alone: a pause isn't a no.
 */
export function leaveNight(n: Night, at: number, minutesPlayed: number, pace: number): Night {
  return {
    ...n,
    minutes: n.minutes + minutesPlayed,
    leftAt: at,
    carried: Math.max(clamp01(pace), carriedPace(n, at)),
  }
}

/* -------------------------------------------------------------- helpers */

/** 6:00 PM up to (not including) 6:00 AM: the same edge as nightKey and sleep-time learning. */
function inTheEvening(now: Date): boolean {
  const h = now.getHours()
  return h >= 18 || h < 6
}
