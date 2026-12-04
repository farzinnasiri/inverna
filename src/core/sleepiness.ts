import { eveningState } from './evening'
import type { Schedule } from './night'
import type { NowAnswer } from './tonight'

/**
 * Sleepiness: how ready for sleep someone playing a game seems right now, and
 * when to say so. One engine for every game, so they all ask the same way: the
 * moon by Back widens into "Sleepy? Let's sleep." (the sleep prompt).
 *
 * It reads the night (their bedtime and sleep range, a wind down, tonight's
 * check-in, the sound timer), how long they've been playing, and their pace:
 * the gaps between their touches against their own pace when the game began.
 * A game that reads its player more closely (Kumiko) can hand in its own pace.
 *
 * Never in the daytime: before 6 PM and from 6 AM it's always 0.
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
}

export const PACE_START: Pace = { gaps: [], baselineMs: null, lastTouchAt: null }

export function noteTouch(pace: Pace, at: number): Pace {
  const gap = pace.lastTouchAt === null ? null : at - pace.lastTouchAt
  const counted = gap !== null && gap >= GAP_MIN_MS && gap <= GAP_MAX_MS
  const gaps = counted ? [...pace.gaps, gap].slice(-KEEP_GAPS) : pace.gaps
  const baselineMs = pace.baselineMs ?? (gaps.length >= BASELINE_GAPS ? median(gaps.slice(0, BASELINE_GAPS)) : null)
  return { gaps, baselineMs, lastTouchAt: at }
}

/**
 * 0..1: how much they've slowed. Their recent pace against their own opening
 * pace (twice as slow is about half way), and a long stillness since the last
 * touch (half a minute starts to count; two minutes is all of it).
 */
export function paceScore(pace: Pace, now: number): number {
  let slowing = 0
  if (pace.baselineMs !== null && pace.gaps.length >= BASELINE_GAPS + 4) {
    const recent = median(pace.gaps.slice(-8))
    slowing = clamp01((recent / Math.max(150, pace.baselineMs) - 1.2) / 2)
  }
  const still = pace.lastTouchAt === null ? 0 : clamp01((now - pace.lastTouchAt - 30_000) / 90_000)
  return Math.max(slowing, still)
}

/* ------------------------------------------------------------ the score */

export interface SleepinessInput {
  now: Date
  /** Tonight's schedule, with any one-night bedtime already applied. */
  schedule: Schedule
  /** How far a running wind down has got, 0..1, or null. */
  windDown: number | null
  /** Tonight's check-in answer to "How do you feel right now?", if they answered tonight. */
  feelsNow: NowAnswer | null
  /** Minutes they've been playing this game, this visit. */
  minutesPlaying: number
  /** 0..1, from `paceScore` or the game's own reading. */
  pace: number
  /** Minutes until the sound timer fades the sound, or null. */
  soundMinutesLeft: number | null
}

/** Only ask once they've been playing a while: never as a game opens. */
export const MIN_MINUTES_PLAYING = 3

/**
 * 0..1. The clock does most of the work (past the end of their sleep range is
 * enough on its own, like the old bedtime prompt), and the rest has to agree
 * before bedtime: a wind down, a sleepy check-in, a long game, a slowing pace.
 */
export function sleepiness(input: SleepinessInput): number {
  const { now } = input
  if (!inTheEvening(now)) return 0
  let score = clockScore(input.schedule, now)
  if (input.windDown !== null) score += 0.15 + 0.2 * clamp01(input.windDown)
  score += FEELS[input.feelsNow ?? 'good'] ?? 0
  score += 0.15 * clamp01((input.minutesPlaying - 10) / 20)
  score += 0.35 * clamp01(input.pace)
  if (input.soundMinutesLeft !== null && input.soundMinutesLeft <= 10) score += 0.1
  return clamp01(score)
}

const FEELS: Partial<Record<NowAnswer, number>> = {
  sleepy: 0.2,
  worn_out: 0.15,
  relaxed: 0.05,
  cosy: 0.05,
  overthinking: -0.1,
  restless: -0.1,
  wide_awake: -0.15,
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
/** At most this many asks in one visit to a game. */
const MAX_ASKS = 3

export interface SleepPrompt {
  showing: boolean
  asks: number
  /** Touches since it showed. */
  touches: number
  foldedAt: number | null
}

export const PROMPT_START: SleepPrompt = { showing: false, asks: 0, touches: 0, foldedAt: null }

export type PromptEvent =
  /** A touch on the game while they play. */
  | { type: 'touch'; at: number }
  /** A look at how sleepy they seem (every few seconds while they play). */
  | { type: 'check'; at: number; sleepiness: number; minutesPlaying: number }

export function stepPrompt(s: SleepPrompt, e: PromptEvent): SleepPrompt {
  if (e.type === 'touch') {
    if (!s.showing) return s
    const touches = s.touches + 1
    return touches >= PLAY_ON_TOUCHES ? { ...s, showing: false, touches: 0, foldedAt: e.at } : { ...s, touches }
  }
  if (s.showing || s.asks >= MAX_ASKS) return s
  if (e.minutesPlaying < MIN_MINUTES_PLAYING || e.sleepiness < ASK_AT) return s
  if (s.foldedAt !== null && e.at - s.foldedAt < ASK_AGAIN_MS) return s
  return { ...s, showing: true, asks: s.asks + 1, touches: 0 }
}

/* -------------------------------------------------------------- helpers */

/** 6:00 PM up to (not including) 6:00 AM: the same edge as nightKey and sleep-time learning. */
function inTheEvening(now: Date): boolean {
  const h = now.getHours()
  return h >= 18 || h < 6
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = sorted.length >> 1
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2
}
