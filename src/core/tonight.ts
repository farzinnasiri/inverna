/**
 * Tonight: how they feel, and what Inverna does with it.
 *
 * Getting ready for bed asks two things on sliders (how sleepy, how busy the
 * mind is), and Inverna decides the rest: three sounds to choose from with
 * the best in the middle, how Kumiko paces itself, how soon the moon asks.
 * The sliders start where they most likely are, so a tap on Next is often
 * enough: sleepiness from the clock against their bedtime, the mind from what
 * they said in onboarding (or earlier tonight).
 *
 * Pure: no React, no stores; time comes in as an argument.
 */
import type { NightIntent } from './games/catalog'
import { clamp01 } from './math'
import { bedtimeAround, type Schedule } from './night'
import { normalizeBand, type Mix } from './sound/catalog'

/** 0..1 each: 0 is wide awake / a quiet mind, 1 is very sleepy / a very busy mind. */
export interface TonightFeel {
  sleepy: number
  mind: number
}

/** Four words along each slider, like onboarding's busy-mind page. */
export const FEEL_STAGES = 4

/** Which of the four words a slider position reads as. */
export function stageOf(x: number): number {
  return Math.min(FEEL_STAGES - 1, Math.max(0, Math.floor(x * FEEL_STAGES)))
}

/** Three hours either side of bedtime runs the whole slider. */
const SLEEPY_SPAN_MIN = 180

/**
 * Where "How sleepy are you?" starts: the middle at bedtime, sleepier the
 * later it is, more awake the earlier. Bedtime 12 and it's 2 AM: very sleepy.
 * No bedtime: the middle.
 */
export function defaultSleepy(schedule: Schedule, now: Date): number {
  if (!schedule.enabled || schedule.days.length === 0) return 0.5
  const { previous, next } = bedtimeAround(schedule, now)
  const t = now.getTime()
  const since = previous ? (t - previous.getTime()) / 60_000 : Infinity
  const until = next ? (next.getTime() - t) / 60_000 : Infinity
  const offset = since <= until ? since : -until
  if (!Number.isFinite(offset)) return 0.5
  return Math.min(0.95, Math.max(0.05, 0.5 + (offset / SLEEPY_SPAN_MIN) * 0.5))
}

/** Where "How busy is your mind?" starts: what they told onboarding, else the middle. */
export function defaultMind(profileMind: number | null | undefined): number {
  return profileMind == null ? 0.5 : clamp01(profileMind)
}

/**
 * What tonight's games are for: a busy mind gets one absorbing thing to hold
 * (focus), unless they're very sleepy; sleepy gets slow and wordless (melt);
 * awake with a quiet mind keeps it light.
 */
export function intentOf(feel: TonightFeel): NightIntent {
  if (feel.sleepy >= 0.75) return 'melt'
  if (feel.mind >= 0.5) return 'focus'
  if (feel.sleepy >= 0.5) return 'melt'
  return 'light'
}

/** What a sound is like, read from its mix: steady (one thing to follow), music (notes to follow), deep (a slow pulse). */
export interface SoundTraits {
  steady: number
  music: number
  deep: number
}

export function traitsOf(mix: Mix): SoundTraits {
  const layers = Object.values(mix.layers).reduce<number>((sum, g) => sum + (g ?? 0), 0)
  const band = normalizeBand(mix.band)
  return {
    steady: clamp01(layers / 0.8),
    music: clamp01((mix.padGain ?? 0) * 0.7 + (mix.classicalMotif ? 0.6 : 0)),
    deep: band === 'delta' ? 1 : band === 'theta' ? 0.5 : band === 'alpha' ? 0 : 0.3,
  }
}

/**
 * How well a sound fits how they feel. A busy mind wants something steady and
 * few notes to follow; a quiet one can have music. The slow pulse counts
 * only away from the middle: very sleepy wants it, wide awake a lighter one.
 */
export function fitScore(t: SoundTraits, feel: TonightFeel): number {
  const { sleepy, mind } = feel
  return mind * (t.steady - 0.7 * t.music) + (1 - mind) * 0.5 * t.music + (sleepy - 0.5) * 0.8 * (t.deep - 0.5)
}

/** A sound that could be offered: `family` keeps the three different from each other (a preset's scene; "own" for theirs). */
export interface SoundCandidate {
  id: string
  family: string
  mix: Mix
}

export interface SoundChoice {
  /** Three ids, left to right (fewer only if there aren't three to offer). */
  options: readonly string[]
  /** Which one starts selected: the middle. */
  selected: number
  /** The middle is the one playing now, kept rather than replaced. */
  keptPlaying: boolean
}

/**
 * Three sounds to choose from, the best for how they feel in the middle and
 * selected. The other two are the next best of other kinds, so it's a real
 * choice (not three deep hums). Their own sound, if they have one, is always
 * one of the three; a sound already playing stays in the middle (they chose
 * it), with the two best beside it.
 */
export function chooseSounds(
  feel: TonightFeel,
  candidates: readonly SoundCandidate[],
  { own, playing }: { own?: string | null; playing?: string | null } = {},
): SoundChoice {
  const ranked = [...candidates].sort((a, b) => fitScore(traitsOf(b.mix), feel) - fitScore(traitsOf(a.mix), feel))
  const picked: SoundCandidate[] = []
  const take = (c: SoundCandidate | undefined) => {
    if (c && !picked.includes(c)) picked.push(c)
  }
  const first = playing ? ranked.find((c) => c.id === playing) : undefined
  take(first)
  // Next best of a kind not shown yet, else simply the next best.
  for (let i = picked.length; i < 3; i++) take(ranked.find((c) => !picked.includes(c) && !picked.some((p) => p.family === c.family)) ?? ranked.find((c) => !picked.includes(c)))
  if (own && !picked.some((c) => c.id === own)) {
    const mine = candidates.find((c) => c.id === own)
    if (mine) picked.splice(Math.min(2, picked.length), picked.length >= 3 ? 1 : 0, mine)
  }
  const ids = picked.map((c) => c.id)
  if (ids.length < 3) return { options: ids, selected: 0, keptPlaying: Boolean(first) }
  // The best (or the one playing) goes in the middle.
  return { options: [ids[1]!, ids[0]!, ids[2]!], selected: 1, keptPlaying: Boolean(first) }
}

/* --- Getting ready: how long ------------------------------------------------ */

/** The lengths to choose from, in minutes. */
export const WIND_DOWN_LENGTHS = [15, 30, 45, 60] as const
/** Aimed at bedtime only when it's this close (and no closer than the shortest length). */
const AIM_MIN = 10
const AIM_MAX = 90
/** Already past bedtime: short, they're late. */
export const LATE_WIND_DOWN = 15

export interface WindDownLength {
  /** Where it starts. */
  minutes: number
  /** It ends right at their bedtime. */
  toBedtime: boolean
  /** What tapping it steps through, starting from `minutes`. */
  options: readonly number[]
}

/**
 * How long getting ready lasts. Bedtime is the goal: when it's near (10 to
 * 90 minutes away), it ends right at bedtime. Further off, their usual
 * length; past bedtime, a short one.
 */
export function windDownLength(schedule: Schedule, now: Date, usual: number): WindDownLength {
  const { previous, next } = bedtimeAround(schedule, now)
  const on = schedule.enabled && schedule.days.length > 0
  const until = on && next ? Math.round((next.getTime() - now.getTime()) / 60_000) : null
  const late = on && previous !== null && now.getTime() - previous.getTime() < 6 * 3600_000 && (until === null || until > AIM_MAX)
  const aim = until !== null && until >= AIM_MIN && until <= AIM_MAX ? until : null
  const start = aim ?? (late ? LATE_WIND_DOWN : usual)
  const options = [start, ...WIND_DOWN_LENGTHS.filter((m) => m !== start)]
  return { minutes: start, toBedtime: aim !== null, options }
}

/* --- Naps ------------------------------------------------------------------- */

export const NAP_MIN = 10
export const NAP_MAX = 90
export const NAP_STEP = 5
export const NAP_DEFAULT = 20

/**
 * How deep sleep is this many minutes into a nap, 0 (awake) to 1 (deep): light
 * for the first twenty minutes or so, deep around the middle of an hour and a
 * half, light again near the end of it. A picture, not a measurement.
 */
export function napDepth(minutes: number): number {
  'worklet'
  const t = Math.max(0, minutes)
  return Math.min(1, t / 9) * (0.12 + 0.88 * Math.exp(-(((t - 55) / 21) ** 2)))
}

/** Waking deeper than this tends to leave people groggy. */
export const GROGGY_DEPTH = 0.42

/** What waking at this length is like: fresh before deep sleep, groggy in it, a full round of sleep after. */
export type NapKind = 'fresh' | 'groggy' | 'full'

export function napKind(minutes: number): NapKind {
  'worklet'
  if (napDepth(minutes) > GROGGY_DEPTH) return 'groggy'
  return minutes < 55 ? 'fresh' : 'full'
}

/** A slider position (0..1) as nap minutes, in whole steps. */
export function napMinutesAt(x: number): number {
  return Math.round((NAP_MIN + clamp01(x) * (NAP_MAX - NAP_MIN)) / NAP_STEP) * NAP_STEP
}

export function napPositionOf(minutes: number): number {
  return clamp01((minutes - NAP_MIN) / (NAP_MAX - NAP_MIN))
}
