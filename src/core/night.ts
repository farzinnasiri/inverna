import { clamp01 } from './math'

export interface NightFilter {
  warmth: number
  dim: number
}

export interface Schedule {
  enabled: boolean
  /**
   * "HH:MM", 24h. The early edge of the usual sleep range: when they most
   * nights start falling asleep. Reminders, the check-in and wind down key
   * off this.
   */
  bedtime: string
  /**
   * How long the usual sleep range runs after `bedtime` ("most nights I fall
   * asleep between 11:30 and 12:30" is 60). The "past bedtime" nudge waits for
   * the late edge, so it doesn't nag on normal nights. Missing = 0 (one time).
   */
  rangeMinutes?: number
  /** Minutes before bedtime when dimming and acoustic descent begin (60m = 1 hour). */
  leadMinutes: number
  /** 0 = Sunday … 6 = Saturday. */
  days: number[]
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/

/** A saved schedule that can be used as it is. */
export function isSchedule(v: unknown): v is Schedule {
  if (typeof v !== 'object' || v === null) return false
  const s = v as Record<string, unknown>
  return (
    typeof s.enabled === 'boolean' &&
    typeof s.bedtime === 'string' &&
    HHMM.test(s.bedtime) &&
    (s.rangeMinutes === undefined || (typeof s.rangeMinutes === 'number' && s.rangeMinutes >= 0)) &&
    typeof s.leadMinutes === 'number' &&
    s.leadMinutes >= 0 &&
    Array.isArray(s.days) &&
    s.days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)
  )
}

/** Sleep-timer choice meaning "fade out at the end of my sleep time" (the late edge of the range). */
export const UNTIL_LIGHTS_OUT = -1

/** The range onboarding and Settings set: one hour, slid along the night. */
export const DEFAULT_RANGE_MIN = 60

export const DEFAULT_SCHEDULE: Schedule = {
  enabled: true,
  bedtime: '23:00',
  rangeMinutes: DEFAULT_RANGE_MIN,
  leadMinutes: 60,
  days: [0, 1, 2, 3, 4, 5, 6],
}

const smooth = (t: number) => t * t * (3 - 2 * t)

export function parseHHMM(value: string): { h: number; m: number } {
  const [h = '23', m = '0'] = value.split(':')
  return { h: Number(h) % 24, m: Number(m) % 60 }
}

export function formatHHMM(h: number, m: number): string {
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

/** Explicit 12h clock with AM/PM ("11:00 PM", "12:30 AM"). */
export function formatBedtime12h(value: string): string {
  const { h, m } = parseHHMM(value)
  const h12 = h % 12 || 12
  const period = h < 12 ? 'AM' : 'PM'
  return `${h12}:${String(m).padStart(2, '0')} ${period}`
}

/**
 * Advances a 24h "HH:MM" time when a 12-hour wheel moves to `nextHour12` (1..12)
 * having crossed `cycleCrossings` 11↔12 boundaries (positive forward, negative back).
 * An odd number of crossings flips AM↔PM so scrolling 11:30 PM → 12:30 yields 12:30 AM
 * ("00:30") and 12:30 AM → 11:30 yields 11:30 PM ("23:30").
 */
export function stepWheelHour(currentHHMM: string, nextHour12: number, cycleCrossings: number): string {
  const { h, m } = parseHHMM(currentHHMM)
  const wasPm = h >= 12
  const flipped = Math.abs(Math.trunc(cycleCrossings)) % 2 === 1
  const isPm = flipped ? !wasPm : wasPm
  const normalized12 = ((Math.trunc(nextHour12) - 1) % 12 + 12) % 12 + 1
  const h24 = (normalized12 % 12) + (isPm ? 12 : 0)
  return formatHHMM(h24, m)
}

/** Minutes the sleep range runs past `bedtime` (0 when it's a single time). */
export function rangeMinutesOf(schedule: Schedule): number {
  return Math.max(0, Math.min(4 * 60, Math.round(schedule.rangeMinutes ?? 0)))
}

/** "HH:MM" of the late edge of the sleep range. */
export function rangeEnd(schedule: Schedule): string {
  const { h, m } = parseHHMM(schedule.bedtime)
  const t = (h * 60 + m + rangeMinutesOf(schedule)) % 1440
  return formatHHMM(Math.floor(t / 60), t % 60)
}

/**
 * "Around 11:45 PM, give or take 30 minutes": how people describe their sleep
 * time, and how onboarding and Settings ask for it. Underneath it's the same
 * range: it starts `giveOrTake` before the time and is twice that long.
 */
export const GIVE_OR_TAKE_MIN = [15, 30, 45, 60] as const

/** "HH:MM" moved by some minutes, wrapping around midnight. */
export function shiftHHMM(value: string, minutes: number): string {
  const { h, m } = parseHHMM(value)
  const t = (((h * 60 + m + minutes) % 1440) + 1440) % 1440
  return formatHHMM(Math.floor(t / 60), t % 60)
}

/** The middle of the range ("around"), "HH:MM". */
export function rangeCentre(schedule: Schedule): string {
  return shiftHHMM(schedule.bedtime, Math.round(rangeMinutesOf(schedule) / 2))
}

/** Half the range, snapped to the closest give-or-take choice. */
export function giveOrTakeOf(schedule: Schedule): number {
  const half = rangeMinutesOf(schedule) / 2
  return GIVE_OR_TAKE_MIN.reduce((best, g) => (Math.abs(g - half) < Math.abs(best - half) ? g : best), GIVE_OR_TAKE_MIN[0])
}

/** The range for "around `centre`, give or take `giveOrTake` minutes". */
export function rangeAround(centre: string, giveOrTake: number): Pick<Schedule, 'bedtime' | 'rangeMinutes'> {
  return { bedtime: shiftHHMM(centre, -giveOrTake), rangeMinutes: giveOrTake * 2 }
}

/** "11:30 PM – 12:30 AM", or one time when the range is empty. */
export function formatRange(schedule: Schedule): string {
  if (rangeMinutesOf(schedule) === 0) return formatBedtime12h(schedule.bedtime)
  return `${formatBedtime12h(schedule.bedtime)} – ${formatBedtime12h(rangeEnd(schedule))}`
}

/**
 * Bedtime instants closest to `now` (the most recent one and the next one),
 * honouring the selected days. Morning cut-off is 06:00.
 */
export function bedtimeAround(schedule: Schedule, now: Date): { previous: Date | null; next: Date | null } {
  const { h, m } = parseHHMM(schedule.bedtime)
  let previous: Date | null = null
  let next: Date | null = null
  for (let offset = -2; offset <= 7; offset++) {
    const d = new Date(now)
    d.setDate(d.getDate() + offset)
    d.setHours(h, m, 0, 0)
    const eveningDay = h < 12 ? (d.getDay() + 6) % 7 : d.getDay()
    if (!schedule.days.includes(eveningDay)) continue
    if (d.getTime() <= now.getTime()) previous = d
    else if (!next) next = d
  }
  return { previous, next }
}

/**
 * Which night a moment belongs to, as YYYY-MM-DD of the evening. The night
 * runs until 06:00, so 12:30 AM still belongs to the evening before.
 */
export function nightKey(now: Date): string {
  // Calendar fields, not "now minus 6 hours": on the night the clocks change
  // an hour goes missing or repeats, and a fixed offset lands on the wrong day.
  const d = new Date(now)
  if (d.getHours() < 6) d.setDate(d.getDate() - 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** A bedtime that applies to one night only, then expires by itself. */
export interface BedtimeOverride {
  /** nightKey() of the night it applies to. */
  night: string
  /** "HH:MM", 24h. */
  bedtime: string
}

export function isBedtimeOverride(v: unknown): v is BedtimeOverride {
  if (typeof v !== 'object' || v === null) return false
  const o = v as Record<string, unknown>
  return typeof o.night === 'string' && typeof o.bedtime === 'string' && HHMM.test(o.bedtime)
}

export function overrideActive(override: BedtimeOverride | null | undefined, now: Date): override is BedtimeOverride {
  return Boolean(override && override.night === nightKey(now))
}

/**
 * The schedule in force right now. Lights out is one rule: Unplug's lights
 * out if they unplugged tonight, otherwise tonight's bedtime if they changed
 * it just for tonight, otherwise the usual one. Unplug keeps its own time, so
 * it never overwrites a bedtime they set by hand. Either one-night time also
 * applies when the usual schedule is off or skips tonight.
 */
export function effectiveSchedule(
  schedule: Schedule,
  override: BedtimeOverride | null | undefined,
  now: Date,
  unplug?: BedtimeOverride | null,
): Schedule {
  const tonight = tonightLightsOut(override, unplug, now)
  if (!tonight) return schedule
  return { ...schedule, enabled: true, bedtime: tonight.bedtime, days: [0, 1, 2, 3, 4, 5, 6] }
}

/**
 * Tonight's one-night lights out, if there is one: a wind down's first, then tonight's bedtime.
 * A wind down only moves tonight's bedtime when its lights out lands in the evening (6 PM to 6 AM,
 * the edge sleep times are learned on): one run at 11:30 in the morning is a rest, not tonight's
 * bedtime, and taken as one it held the screen at the night level all afternoon.
 */
export function tonightLightsOut(override: BedtimeOverride | null | undefined, unplug: BedtimeOverride | null | undefined, now: Date) {
  return overrideActive(unplug, now) && inTheEvening(unplug.bedtime) ? unplug : overrideActive(override, now) ? override : null
}

/** 6:00 PM up to (not including) 6:00 AM, for a "HH:MM". */
function inTheEvening(hhmm: string): boolean {
  const { h } = parseHHMM(hhmm)
  return h >= 18 || h < 6
}

/** Minutes until the next bedtime, or null if the schedule is off. */
export function minutesUntilBedtime(schedule: Schedule, now: Date): number | null {
  if (!schedule.enabled || schedule.days.length === 0) return null
  const { next } = bedtimeAround(schedule, now)
  return next ? Math.round((next.getTime() - now.getTime()) / 60000) : null
}

/**
 * Minutes until the late edge of the sleep range: the one tonight is in, or
 * the next. Null with no schedule. This is when "fade at the end of my sleep
 * time" stops a sound.
 */
export function minutesUntilRangeEnd(schedule: Schedule, now: Date): number | null {
  if (!schedule.enabled || schedule.days.length === 0) return null
  const range = rangeMinutesOf(schedule) * 60_000
  const { previous, next } = bedtimeAround(schedule, now)
  const end = previous && now.getTime() < previous.getTime() + range ? previous.getTime() + range : next ? next.getTime() + range : null
  return end === null ? null : Math.round((end - now.getTime()) / 60_000)
}

export type NightPhase = 'day' | 'winding' | 'bedtime'

/** A daytime bedtime (a night shift's) is held this long. */
const DAY_SLEEP_HOLD_MS = 8 * 3600_000

/**
 * How long a bedtime holds the night (full warmth and dim, the sound's
 * deepest) once it's passed: an evening or night bedtime until 6:00 the next
 * morning (the same edge as nightKey), however early it was; a daytime one
 * (sleeping after a night shift) for eight hours.
 */
function asleepUntil(bedtime: Date): Date {
  const h = bedtime.getHours()
  if (h >= 6 && h < 18) return new Date(bedtime.getTime() + DAY_SLEEP_HOLD_MS)
  const morning = new Date(bedtime)
  if (h >= 18) morning.setDate(morning.getDate() + 1)
  morning.setHours(6, 0, 0, 0)
  return morning
}

/** Where we are relative to tonight's bedtime. */
export function nightPhase(schedule: Schedule, now: Date): { phase: NightPhase; progress: number } {
  if (!schedule.enabled || schedule.days.length === 0) return { phase: 'day', progress: 0 }
  const { previous, next } = bedtimeAround(schedule, now)
  if (previous && now < asleepUntil(previous)) return { phase: 'bedtime', progress: 1 }
  if (next) {
    const lead = schedule.leadMinutes * 60_000
    const until = next.getTime() - now.getTime()
    if (until <= lead) return { phase: 'winding', progress: clamp01(1 - until / lead) }
  }
  return { phase: 'day', progress: 0 }
}

/**
 * Adaptive light & colour: what the screen does by itself through the day.
 *
 * - Daytime: nothing. Colours are the app's own.
 * - The evening (the 3 hours before wind down starts): a slight warmth and
 *   dimming creep in, too slow to notice.
 * - Wind down (the lead window before the usual range): warmer and dimmer,
 *   toward the night level.
 * - From bedtime until 6 AM: the night level. Warm (less blue, which keeps
 *   melatonin suppressed) and dim enough to be easy on dark-adapted eyes, yet
 *   still easy to read. It never goes as far as the sliders can.
 *
 * The dimming sits on top of iOS's own: in a dark room auto-brightness has
 * already turned the screen right down. At 0.45 (the slider near 35%) the
 * screen was too dark to read in a black room; it took 60–70% to read
 * comfortably, so the night level sits there.
 */
export const ADAPTIVE_NIGHT: NightFilter = { warmth: 0.75, dim: 0.25 }
const ADAPTIVE_EVENING: NightFilter = { warmth: 0.3, dim: 0.12 }
const EVENING_LEAD_MIN = 180

/**
 * `night` is the level it reaches at bedtime: Inverna's own, or what they set
 * with the dials (`nightLevel`). The evening never goes further than the night.
 */
export function adaptiveFilter(schedule: Schedule, now: Date, night: NightFilter = ADAPTIVE_NIGHT): NightFilter {
  const { phase, progress } = nightPhase(schedule, now)
  if (phase === 'bedtime') return night
  const evening = { warmth: Math.min(ADAPTIVE_EVENING.warmth, night.warmth), dim: Math.min(ADAPTIVE_EVENING.dim, night.dim) }
  const lerp = (a: NightFilter, b: NightFilter, t: number): NightFilter => ({
    warmth: a.warmth + (b.warmth - a.warmth) * t,
    dim: a.dim + (b.dim - a.dim) * t,
  })
  if (phase === 'winding') return lerp(evening, night, smooth(progress))
  const toWindDown = minutesUntilBedtime(schedule, now)
  if (toWindDown === null) return { warmth: 0, dim: 0 }
  const before = toWindDown - schedule.leadMinutes
  if (before >= EVENING_LEAD_MIN || before < 0) return { warmth: 0, dim: 0 }
  return lerp({ warmth: 0, dim: 0 }, evening, smooth(1 - before / EVENING_LEAD_MIN))
}

/* ------------------------------------------------------------ calibration */

/**
 * How someone likes their screen at night, set by turning two dials (in
 * onboarding, and Settings → Recalibrate) while the screen itself changes.
 */
export interface LightCalibration {
  warmth: number
  dim: number
  /**
   * iOS's screen brightness when it was set (0..1). With auto-brightness on
   * it follows the room, so it says roughly how dark the room was. Null where
   * it can't be read (the web).
   */
  display: number | null
  at: number
}

/** The warmth dial's steps, coolest first. The fourth is Inverna's own night warmth. */
export const WARMTH_STEPS = [0.15, 0.35, 0.55, 0.75, 0.85, 0.93, 1] as const
/** The brightness dial's steps as `dim`, darkest first. The fourth is Inverna's own night level. */
export const BRIGHTNESS_STEPS = [0.45, 0.38, 0.31, 0.25, 0.17, 0.08, 0] as const
/** Where both dials start: Inverna's own night. */
export const DEFAULT_STEP = 3

/** Under this iOS brightness the room counts as dark; at or over it, lit. */
const DARK_ROOM = 0.35

export function isLightCalibration(v: unknown): v is LightCalibration {
  if (typeof v !== 'object' || v === null) return false
  const c = v as Record<string, unknown>
  const unit = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1
  return unit(c.warmth) && unit(c.dim) && (c.display === null || unit(c.display)) && typeof c.at === 'number' && Number.isFinite(c.at)
}

export function calibrationRoom(display: number | null): 'dark' | 'lit' | null {
  if (display === null) return null
  return display < DARK_ROOM ? 'dark' : 'lit'
}

/**
 * Keeps one calibration per room: setting it again in a dark room replaces
 * the dark one and leaves the lit one. Where the room can't be told, the new
 * one is the only one.
 */
export function withCalibration(list: readonly LightCalibration[], next: LightCalibration): LightCalibration[] {
  const room = calibrationRoom(next.display)
  if (room === null) return [next]
  return [...list.filter((c) => calibrationRoom(c.display) !== room && calibrationRoom(c.display) !== null), next]
}

/**
 * The night level they chose. With one calibration, that's it. With one for
 * a dark room and one for a lit room, it slides between the two with the
 * screen's brightness now (which follows the room). Null when they never set
 * it: Inverna's own level applies.
 */
export function nightLevel(list: readonly LightCalibration[], display: number | null): NightFilter | null {
  if (list.length === 0) return null
  const dark = list.find((c) => calibrationRoom(c.display) === 'dark')
  const lit = list.find((c) => calibrationRoom(c.display) === 'lit')
  if (!dark || !lit || display === null) {
    const latest = list.reduce((a, b) => (b.at > a.at ? b : a))
    return { warmth: latest.warmth, dim: latest.dim }
  }
  const t = smooth(clamp01((display - dark.display!) / Math.max(0.05, lit.display! - dark.display!)))
  return { warmth: dark.warmth + (lit.warmth - dark.warmth) * t, dim: dark.dim + (lit.dim - dark.dim) * t }
}

/** How long before wind down it's late enough to set the night light. */
const CALIBRATE_LEAD_MIN = 120

/**
 * Late enough to set the night light: from two hours before wind down until
 * the night is over (nightPhase). Set in the afternoon, the dials are a guess:
 * eyes used to daylight want a far brighter, cooler screen than they will at
 * bedtime. Without a schedule, 8 PM to 6 AM.
 */
export function calibrationHours(schedule: Schedule, now: Date): boolean {
  if (!schedule.enabled || schedule.days.length === 0) {
    const h = now.getHours()
    return h >= 20 || h < 6
  }
  if (nightPhase(schedule, now).phase !== 'day') return true
  const toBedtime = minutesUntilBedtime(schedule, now)
  if (toBedtime === null) return false
  return toBedtime - schedule.leadMinutes <= CALIBRATE_LEAD_MIN
}

/** The dial step nearest a value (for starting the dials where the light is now). */
export function nearestStep(steps: readonly number[], value: number): number {
  let best = 0
  for (let i = 1; i < steps.length; i++) if (Math.abs(steps[i]! - value) < Math.abs(steps[best]! - value)) best = i
  return best
}

/**
 * A bright display is a cue to ease the bedtime veil. Keep dimming in a dark
 * room and retain a quarter of the scheduled dimming on a bright display.
 */
export function easeAdaptiveDimming(filter: NightFilter, displayBrightness: number | null): NightFilter {
  if (displayBrightness === null || !Number.isFinite(displayBrightness)) return filter
  const relief = smooth(clamp01((displayBrightness - 0.4) / 0.4))
  return { warmth: filter.warmth, dim: filter.dim * (1 - 0.75 * relief) }
}

/** Darkest the brightness slider goes (as `dim`, 0..1). */
const MANUAL_DIM_MAX = 0.7

/** The sliders: warmth 0..1 (1 warmest) and brightness 0..1 (1 is the screen as it is). */
export function manualFilter(warmth: number, brightness: number): NightFilter {
  return { warmth: clamp01(warmth), dim: MANUAL_DIM_MAX * (1 - clamp01(brightness)) }
}

/** Brightness slider position for a given `dim`, so the locked slider shows what adaptive is doing. */
export function brightnessForDim(dim: number): number {
  return clamp01(1 - dim / MANUAL_DIM_MAX)
}

/** Strongest of several filter requests wins, per channel. */
export function combineFilters(...filters: NightFilter[]): NightFilter {
  return filters.reduce(
    (acc, f) => ({ warmth: Math.max(acc.warmth, clamp01(f.warmth)), dim: Math.max(acc.dim, clamp01(f.dim)) }),
    { warmth: 0, dim: 0 },
  )
}

/* ---------------------------------------------------------- bedtime ribbon */

/** The Play bedtime ribbon spans 8:00 PM to 3:00 AM, in 15-minute steps. */
export const RIBBON_START_MIN = 20 * 60
export const RIBBON_SPAN_MIN = 7 * 60
export const RIBBON_STEP_MIN = 15

/** Minutes after 8:00 PM for a "HH:MM" bedtime (may fall outside 0..span). */
export function ribbonOffset(bedtime: string): number {
  const { h, m } = parseHHMM(bedtime)
  const off = (h * 60 + m - RIBBON_START_MIN + 1440) % 1440
  // Times late in the day before 8 PM read as "earlier than the ribbon", not "tomorrow".
  return off > RIBBON_SPAN_MIN + 6 * 60 ? off - 1440 : off
}

/** "HH:MM" for an offset on the ribbon, snapped to 15 minutes and kept on the ribbon. */
export function ribbonBedtime(offset: number): string {
  const snapped = Math.round(offset / RIBBON_STEP_MIN) * RIBBON_STEP_MIN
  const clamped = Math.min(RIBBON_SPAN_MIN, Math.max(0, snapped))
  const t = (RIBBON_START_MIN + clamped) % 1440
  return formatHHMM(Math.floor(t / 60), t % 60)
}

/** The first 15-minute slot on the ribbon that is still ahead of `now`. */
export function ribbonEarliest(now: Date): number {
  const off = ribbonOffset(formatHHMM(now.getHours(), now.getMinutes()))
  if (off < 0 || off > RIBBON_SPAN_MIN) return 0
  return Math.min(RIBBON_SPAN_MIN, Math.ceil((off + 1) / RIBBON_STEP_MIN) * RIBBON_STEP_MIN)
}

/**
 * When the next `count` wind downs start (bedtime minus the lead time), soonest
 * first, skipping any that already began. Used to schedule one reminder a night.
 */
export function upcomingWindDowns(schedule: Schedule, now: Date, count: number, override?: BedtimeOverride | null): Date[] {
  const out: Date[] = []
  const active = overrideActive(override, now) ? override : null
  if (active) {
    const { h, m } = parseHHMM(active.bedtime)
    const bedtime = new Date(now)
    // A one-night override uses the same 06:00 boundary as nightKey.
    bedtime.setDate(bedtime.getDate() + Number(h < 6) - Number(now.getHours() < 6))
    bedtime.setHours(h, m, 0, 0)
    const start = new Date(bedtime.getTime() - schedule.leadMinutes * 60_000)
    if (start > now) out.push(start)
  }

  if (schedule.enabled && schedule.days.length > 0) {
    let cursor = now
    for (let guard = 0; out.length < count + Number(active !== null) && guard < (count + 1) * 3; guard++) {
      const { next } = bedtimeAround(schedule, cursor)
      if (!next) break
      cursor = next
      if (active && nightKey(next) === active.night) continue
      const start = new Date(next.getTime() - schedule.leadMinutes * 60_000)
      if (start > now) out.push(start)
    }
  }

  return out.sort((a, b) => a.getTime() - b.getTime()).slice(0, count)
}
