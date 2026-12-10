/**
 * Tonight: how they feel, and what Inverna does with it.
 *
 * Getting ready for bed asks two things on sliders (how sleepy, how busy the
 * mind is), and Inverna decides the rest: three sounds to choose from with
 * the best in the middle, how Kumiko paces itself, how soon the moon asks.
 * "Help me pick a sound" asks three (mind, body, how the day went). Either
 * way the answers are a place on the sound map, and the three nearest sounds
 * are offered.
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

/** A sound that could be offered: `family` keeps the three different from each other (a preset's scene; "own" for theirs). */
export interface SoundCandidate {
  id: string
  family: string
  mix: Mix
}

/* --- The sound map ---------------------------------------------------------- */

/**
 * Every sound has a place on one map, and so does how they feel; the three
 * offered are the nearest. Across: steady (one simple thing to follow) to
 * music (notes to follow). Down: light to deep (a slow pulse, a dark hum).
 * Both 0..1. The sheet draws this map, so what's offered is what they see.
 */
export interface MapSpot {
  x: number
  y: number
}

/** The presets, placed by hand from how they sound (traitsOf is too rough to place them well). */
const PRESET_SPOTS: Record<string, MapSpot> = {
  'low-tide': { x: 0.14, y: 0.14 },
  'ink-reverie': { x: 0.86, y: 0.14 },
  'amber-study': { x: 0.64, y: 0.24 },
  'still-horizon': { x: 0.32, y: 0.34 },
  'theta-rain': { x: 0.5, y: 0.44 },
  'mist-pine': { x: 0.1, y: 0.48 },
  nocturne: { x: 0.9, y: 0.46 },
  hearth: { x: 0.3, y: 0.62 },
  'adagio-dusk': { x: 0.72, y: 0.62 },
  'midnight-cove': { x: 0.12, y: 0.8 },
  'deep-drift': { x: 0.3, y: 0.9 },
  starfield: { x: 0.55, y: 0.84 },
}

/** Where a sound sits: a preset where it was placed, their own from its mix. */
export function soundSpot(c: SoundCandidate): MapSpot {
  const placed = PRESET_SPOTS[c.id]
  if (placed) return placed
  const t = traitsOf(c.mix)
  return { x: 0.12 + 0.76 * clamp01(t.music * (1 - 0.4 * t.steady)), y: 0.14 + 0.72 * t.deep }
}

/**
 * Where getting ready (or a nap) puts them: a busy mind wants something
 * steady to follow, a quiet one can have music; the sleepier, the deeper.
 */
export function spotOf(feel: TonightFeel): MapSpot {
  return { x: 0.1 + 0.82 * (1 - clamp01(feel.mind)), y: 0.12 + 0.76 * clamp01(feel.sleepy) }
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
 * Three sounds to choose from, the nearest to where they are in the middle
 * and selected. The other two are the next nearest of other kinds, so it's a
 * real choice (not three deep hums). Their own sound, if they have one, is
 * always one of the three; a sound already playing stays in the middle (they
 * chose it), with the two nearest beside it.
 */
export function chooseSounds(
  spot: MapSpot,
  candidates: readonly SoundCandidate[],
  { own, playing }: { own?: string | null; playing?: string | null } = {},
): SoundChoice {
  const away = (c: SoundCandidate) => {
    const p = soundSpot(c)
    return Math.hypot(p.x - spot.x, p.y - spot.y)
  }
  const ranked = [...candidates].sort((a, b) => away(a) - away(b))
  const picked: SoundCandidate[] = []
  const take = (c: SoundCandidate | undefined) => {
    if (c && !picked.includes(c)) picked.push(c)
  }
  const first = playing ? ranked.find((c) => c.id === playing) : undefined
  take(first)
  // Next nearest of a kind not shown yet, else simply the next nearest.
  for (let i = picked.length; i < 3; i++) take(ranked.find((c) => !picked.includes(c) && !picked.some((p) => p.family === c.family)) ?? ranked.find((c) => !picked.includes(c)))
  if (own && !picked.some((c) => c.id === own)) {
    const mine = candidates.find((c) => c.id === own)
    if (mine) picked.splice(Math.min(2, picked.length), picked.length >= 3 ? 1 : 0, mine)
  }
  const ids = picked.map((c) => c.id)
  if (ids.length < 3) return { options: ids, selected: 0, keptPlaying: Boolean(first) }
  // The nearest (or the one playing) goes in the middle.
  return { options: [ids[1]!, ids[0]!, ids[2]!], selected: 1, keptPlaying: Boolean(first) }
}

/* --- Help me pick a sound: mind, body, day ----------------------------------- */

/**
 * "Help me pick a sound" asks three things, each 0..1: how busy the mind is
 * (as getting ready asks it), how the body feels (heavy to restless), and how
 * hard each part of the day was (easy to hard), for the parts it's been so far.
 */
export interface PickFeel {
  mind: number
  body: number
  /** Morning, afternoon, evening. */
  day: readonly [number, number, number]
}

/** The parts of a day, in hours (past 24 is after midnight, the same day still). */
export const DAY_PARTS = [
  { id: 'morning', from: 6, to: 12, at: 9.5 },
  { id: 'afternoon', from: 12, to: 17, at: 14.5 },
  { id: 'evening', from: 17, to: 21, at: 19 },
] as const
export type DayPartId = (typeof DAY_PARTS)[number]['id']
/** After the evening, until they sleep. */
export const NIGHT_FROM = 21

/** The hour of their day, 6 to 29: before 5 AM it's still yesterday's day (2 AM is 26). */
export function dayHour(now: Date): number {
  const h = now.getHours() + now.getMinutes() / 60
  return h < 5 ? h + 24 : h
}

/** How many parts of the day there have been so far: the morning always, the others once they've begun. */
export function dayPartsSoFar(hour: number): number {
  return DAY_PARTS.filter((p, i) => i === 0 || hour >= p.from).length
}

/** The day so far, 0..1: the parts that have begun, evened out. */
export function dayLevel(day: PickFeel['day'], hour: number): number {
  const n = dayPartsSoFar(hour)
  let sum = 0
  for (let i = 0; i < n; i++) sum += day[i]!
  return sum / n
}

/**
 * Where the body slider starts: from how sleepy they likely are (the clock
 * against their bedtime). Wide awake is calm, not restless; very sleepy is heavy.
 */
export function defaultBody(sleepy: number): number {
  return clamp01(0.48 - 0.4 * sleepy)
}

/** The body, read back as sleepiness for tonight's games (defaultBody turned around). */
export function sleepyOfBody(body: number): number {
  return clamp01((0.48 - body) / 0.4)
}

/**
 * Where picking puts them: a busy mind, a restless body or a hard day pull
 * towards steady sounds; a heavy body pulls deep, and a hard day a little too.
 */
export function pickSpotOf(feel: PickFeel, hour: number): MapSpot {
  const day = dayLevel(feel.day, hour)
  const mind = clamp01(feel.mind)
  const body = clamp01(feel.body)
  return {
    x: clamp01(0.1 + 0.82 * (1 - mind) * (1 - 0.35 * day) * (1 - 0.35 * Math.max(0, body - 0.55))),
    y: clamp01(0.12 + 0.62 * (1 - body) + 0.22 * day),
  }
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
