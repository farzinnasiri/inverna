import { create } from 'zustand'
import { canCreateCustomSound, canUseSavedSound } from '@/core/access'
import { persist } from 'zustand/middleware'
import { isArrayOf, isBoolean, isNullable, isNumber, isOneOf, isRecord, isRecordOf, isString, pickValid } from '@/core/decode'
import { GAMES, type GameId, type NightIntent } from '@/core/games/catalog'
import { PHONE_HABITS, SLEEP_FACTORS, type Difficulty, type SleepProfile } from '@/core/profile'
import { DAY_ANSWERS, NOW_ANSWERS, type DayAnswer, type NowAnswer } from '@/core/tonight'
import {
  DEFAULT_SCHEDULE,
  effectiveSchedule,
  isBedtimeOverride,
  isLightCalibration,
  isSchedule,
  nightKey,
  type BedtimeOverride,
  type LightCalibration,
  type Schedule,
} from '@/core/night'
import { HINT_IDS, isHintState, type HintId, type HintState } from '@/core/hints'
import { learnedRange, recordSignal, type SleepSignal, type SleepSignalKind } from '@/core/sleepRange'
import type { ModulationDepth } from '@/core/sound/arc'
import { DEFAULT_PRESET_ID, isCustomSound, isMix, SILENT_MIX, type CustomSound, type Mix } from '@/core/sound/catalog'
import { kvStorage } from './storage'

export type { NightIntent }

export type { Difficulty }

export interface SettingsState {
  /** Screen warmth from the Warmth slider, 0 = the app's own colours, 1 = warmest. */
  warmth: number
  /** Screen brightness from the Brightness slider, 1 = as it is, 0 = dimmest. */
  brightness: number
  /** Adaptive light & colour: warmth and brightness follow the time and bedtime; the sliders only show it. */
  adaptiveLight: boolean
  schedule: Schedule
  sessionMinutes: number
  sessionPreset: string | null
  /** Intensity of neural amplitude modulation & binaural reinforcement. */
  modulationDepth: ModulationDepth
  sfx: boolean
  haptics: boolean
  /** Last custom mix from the Sounds screen. */
  mix: Mix
  /** True once user has edited a custom mix (adds "Custom" to Sounds mode strip). */
  hasCustomMix: boolean
  /** Sounds they made in the Mix studio and saved, oldest first. On this device only. */
  customSounds: CustomSound[]
  /** Sleep timer for ambient sound, minutes (0 = until stopped). */
  sleepTimer: number
  /** Whether the initial tuning has been completed/skipped. */
  onboarded: boolean
  /** Most recently opened game. */
  lastGame: GameId | null
  /** nightKey() of the night the answers below belong to. */
  checkInAnsweredNight: string | null
  /** The last check-in's answers (tonight's only when checkInAnsweredNight is tonight). */
  tonightDay: DayAnswer | null
  tonightNow: NowAnswer | null
  /** What Inverna decided from the check-in: which kind of games lead tonight. */
  tonightIntent: NightIntent | null
  /** First name, if they shared it. Used sparingly: greetings and reminders. */
  userName: string
  /** Daily reminder when it's time to wind down. Off until they turn it on. */
  reminders: boolean
  /** nightKey() of the night onboarding finished (the reminder offer waits until after it). */
  onboardedNight: string | null
  /** When the reminder offer was last shown (ms). */
  reminderOfferAt: number | null
  /** Times they said "Not now" to it. */
  reminderOfferDeclines: number
  /** When the paywall last opened by itself at launch (ms); see core/launchPaywall. */
  launchPaywallAt: number | null
  /** Times they closed that launch paywall without buying. */
  launchPaywallDeclines: number
  /** When the "what should I call you?" offer was last shown (ms). */
  nameOfferAt: number | null
  /** Times they said "Not now" to it (core/nameOffer). */
  nameOfferDeclines: number
  /** nightKey()s of nights Inverna was opened, the last 30 (for the rating prompt). */
  nightsUsed: string[]
  /** When the rating prompt was last asked for (ms). */
  reviewAskedAt: number | null
  /** Chosen difficulty per game (games without their own difficulty use it through `useCalm`). */
  difficulty: Partial<Record<GameId, Difficulty>>
  /** Difficulty for games not set one by one; from onboarding. */
  defaultDifficulty: Difficulty
  /** What onboarding learned (stays on the device); null if skipped. */
  profile: SleepProfile | null
  /** Times each game was opened; Play puts their favourite first. */
  plays: Partial<Record<GameId, number>>
  /** Games whose first-time walkthrough has been offered (taken or not), so it's asked once. */
  walkthroughsOffered: GameId[]
  /** Games pinned to Play's first page, in their order there (press and hold a game, Pin). */
  pinnedGames: GameId[]
  /**
   * Sounds pinned to the front of the Sounds tab, in their order there (ids of
   * presets or of their own sounds). Pinning is Premium; the sound made in
   * onboarding is pinned for everyone.
   */
  pinnedSounds: string[]
  /** Play has shown, once, that the games page sideways (a small nudge after onboarding). */
  playNudged: boolean
  /** Sound volume, 0..1, kept between launches. */
  volume: number
  /** Quiet non-streak reflection: formatted time of last completed wind-down. */
  lastLightsOut: string | null
  /** nightKey() of the night that lastLightsOut belongs to. */
  lastLightsOutNight: string | null
  /** They've let out a breath from the island at least once (the invitation stops). */
  breathTried: boolean
  /**
   * The bedtime is still the one Inverna starts with: setup was skipped before
   * they set it. Play says so ("for now") instead of presenting it as theirs.
   */
  bedtimeDefault: boolean
  /** How many times Play has invited them to try the breath. */
  breathInvites: number
  /** Bedtime changed for one night only (tapping the time on Play). Expires at 06:00. */
  tonightBedtime: BedtimeOverride | null
  /** Lights out of tonight's Unplug, kept apart from tonightBedtime so it never overwrites theirs. Expires at 06:00. */
  unplugLightsOut: BedtimeOverride | null
  /** One moment close to falling asleep per recent night (see core/sleepRange). */
  sleepSignals: SleepSignal[]
  /** Nights the usual range was learned from; null while it's still what they said. */
  rangeLearnedNights: number | null
  /** How they like their screen at night, set with the dials; at most one for a dark room and one for a lit room. Empty: Inverna's own. */
  lightCalibrations: LightCalibration[]
  /** The two hints (core/hints): which nights each was shown, and whether the control has been used. */
  hints: Partial<Record<HintId, HintState>>
  set: (patch: Partial<Omit<SettingsState, 'set' | 'setSchedule' | 'recordSleep'>>) => void
  /** A change made by hand. Changing the range starts learning over. */
  setSchedule: (patch: Partial<Schedule>) => void
  /** Note a moment close to sleep tonight, and update the learned range. */
  recordSleep: (kind: SleepSignalKind, at?: Date) => void
}

const isGameId = isOneOf(GAMES.map((g) => g.id) as GameId[])
const isDifficulty = isOneOf(['easy', 'medium', 'hard'] as const)
const isIntent = isOneOf(['melt', 'focus', 'light'] as const)
const isUnit = (v: unknown): v is number => isNumber(v) && v >= 0 && v <= 1

const isProfile = (v: unknown): v is SleepProfile =>
  isRecord(v) &&
  isArrayOf(isOneOf(SLEEP_FACTORS))(v.factors) &&
  isUnit(v.mind) &&
  isArrayOf(isOneOf(PHONE_HABITS))(v.habits) &&
  isRecordOf(isOneOf([1, -1] as const))(v.liked) &&
  isUnit(v.volume)

const isSleepSignal = (v: unknown): v is SleepSignal =>
  isRecord(v) && isString(v.night) && isNumber(v.minute) && isOneOf(['lightsOut', 'leftApp'] as const)(v.kind)

/**
 * What a saved field must look like to be loaded. A field that doesn't fit
 * (damaged, or written by a version that stored it differently) keeps its
 * default instead of reaching the app. Every saved field needs a check here,
 * or it isn't loaded.
 */
const SAVED: { [K in Exclude<keyof SettingsState, 'set' | 'setSchedule' | 'recordSleep'>]: (v: unknown) => boolean } = {
  warmth: isUnit,
  brightness: isUnit,
  adaptiveLight: isBoolean,
  schedule: isSchedule,
  sessionMinutes: isNumber,
  sessionPreset: isNullable(isString),
  modulationDepth: isOneOf(['off', 'subtle', 'deep'] as const),
  sfx: isBoolean,
  haptics: isBoolean,
  mix: isMix,
  hasCustomMix: isBoolean,
  customSounds: isArrayOf(isCustomSound),
  sleepTimer: isNumber,
  onboarded: isBoolean,
  lastGame: isNullable(isGameId),
  checkInAnsweredNight: isNullable(isString),
  tonightDay: isNullable(isOneOf(DAY_ANSWERS)),
  tonightNow: isNullable(isOneOf(NOW_ANSWERS)),
  tonightIntent: isNullable(isIntent),
  userName: isString,
  reminders: isBoolean,
  onboardedNight: isNullable(isString),
  reminderOfferAt: isNullable(isNumber),
  reminderOfferDeclines: isNumber,
  launchPaywallAt: isNullable(isNumber),
  launchPaywallDeclines: isNumber,
  nameOfferAt: isNullable(isNumber),
  nameOfferDeclines: isNumber,
  nightsUsed: isArrayOf(isString),
  reviewAskedAt: isNullable(isNumber),
  difficulty: (v) => isRecord(v) && Object.entries(v).every(([k, d]) => isGameId(k) && isDifficulty(d)),
  defaultDifficulty: isDifficulty,
  profile: isNullable(isProfile),
  plays: (v) => isRecord(v) && Object.entries(v).every(([k, n]) => isGameId(k) && isNumber(n)),
  walkthroughsOffered: isArrayOf(isGameId),
  pinnedGames: isArrayOf(isGameId),
  pinnedSounds: isArrayOf(isString),
  playNudged: isBoolean,
  volume: isUnit,
  lastLightsOut: isNullable(isString),
  lastLightsOutNight: isNullable(isString),
  breathTried: isBoolean,
  bedtimeDefault: isBoolean,
  breathInvites: isNumber,
  tonightBedtime: isNullable(isBedtimeOverride),
  unplugLightsOut: isNullable(isBedtimeOverride),
  sleepSignals: isArrayOf(isSleepSignal),
  rangeLearnedNights: isNullable(isNumber),
  lightCalibrations: isArrayOf(isLightCalibration),
  hints: (v) => isRecord(v) && Object.entries(v).every(([k, h]) => (HINT_IDS as readonly string[]).includes(k) && isHintState(h)),
}

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      warmth: 0,
      brightness: 1,
      adaptiveLight: true,
      schedule: DEFAULT_SCHEDULE,
      sessionMinutes: 15,
      sessionPreset: DEFAULT_PRESET_ID,
      modulationDepth: 'subtle',
      sfx: true,
      haptics: true,
      mix: SILENT_MIX,
      hasCustomMix: false,
      customSounds: [],
      sleepTimer: -1, // until lights out
      onboarded: false,
      lastGame: null,
      checkInAnsweredNight: null,
      tonightDay: null,
      tonightNow: null,
      tonightIntent: null,
      userName: '',
      reminders: false,
      onboardedNight: null,
      reminderOfferAt: null,
      reminderOfferDeclines: 0,
      launchPaywallAt: null,
      launchPaywallDeclines: 0,
      nameOfferAt: null,
      nameOfferDeclines: 0,
      nightsUsed: [],
      reviewAskedAt: null,
      difficulty: {},
      defaultDifficulty: 'medium',
      profile: null,
      plays: {},
      walkthroughsOffered: [],
      pinnedGames: [],
      pinnedSounds: [],
      playNudged: false,
      volume: 0.85,
      lastLightsOut: null,
      lastLightsOutNight: null,
      breathTried: false,
      bedtimeDefault: false,
      breathInvites: 0,
      tonightBedtime: null,
      unplugLightsOut: null,
      sleepSignals: [],
      rangeLearnedNights: null,
      lightCalibrations: [],
      hints: {},
      set: (patch) => set(patch),
      setSchedule: (patch) =>
        set((s) => {
          const schedule = { ...s.schedule, ...patch }
          const rangeMoved = schedule.bedtime !== s.schedule.bedtime || schedule.rangeMinutes !== s.schedule.rangeMinutes
          return rangeMoved ? { schedule, sleepSignals: [], rangeLearnedNights: null, bedtimeDefault: false } : { schedule }
        }),
      recordSleep: (kind, at = new Date()) =>
        set((s) => {
          const sleepSignals = recordSignal(s.sleepSignals, nightKey(at), at, kind)
          const learned = learnedRange(sleepSignals, s.schedule)
          if (!learned) return { sleepSignals }
          return {
            sleepSignals,
            rangeLearnedNights: learned.nights,
            bedtimeDefault: false,
            schedule: { ...s.schedule, bedtime: learned.bedtime, rangeMinutes: learned.rangeMinutes },
          }
        }),
    }),
    {
      name: 'settings',
      storage: kvStorage,
      version: 10,
      migrate: (saved, version) => {
        if (!isRecord(saved) || version >= 10) return undefined
        if (version < 4) return { ...saved, tonightIntent: null, tonightDay: null, tonightNow: null, checkInAnsweredNight: null }
        return saved
      },
      merge: (saved, current) => {
        const next = pickValid(saved, current, SAVED)
        // Their own sounds are kept one by one: a damaged one never costs the rest.
        const sounds = isRecord(saved) ? saved.customSounds : undefined
        return Array.isArray(sounds) ? { ...next, customSounds: sounds.filter(isCustomSound) } : next
      },
    },
  ),
)

/** The schedule in force now: Unplug's lights out, tonight's bedtime, or the usual one (effectiveSchedule). */
export function currentSchedule(now = new Date()): Schedule {
  const st = useSettings.getState()
  return effectiveSchedule(st.schedule, st.tonightBedtime, now, st.unplugLightsOut)
}

/** React view of `currentSchedule`; re-renders when the schedule or tonight's change does. */
export function useCurrentSchedule(now: Date): Schedule {
  const schedule = useSettings((s) => s.schedule)
  const tonight = useSettings((s) => s.tonightBedtime)
  const unplug = useSettings((s) => s.unplugLightsOut)
  return effectiveSchedule(schedule, tonight, now, unplug)
}

/** Read the current library at commit time, including a save from the previous tap. */
export function saveCustomSound(
  fields: Pick<CustomSound, 'name' | 'hint' | 'icon' | 'mix'>,
  editingId: string | null,
  unlocked: boolean,
  /** The sound made in onboarding: theirs to keep on any plan, as the first of their sounds. */
  { fromOnboarding = false }: { fromOnboarding?: boolean } = {},
): CustomSound | null {
  const { customSounds, set } = useSettings.getState()
  if (editingId !== null) {
    if (!canUseSavedSound(editingId, customSounds, unlocked)) return null
    const original = customSounds.find((sound) => sound.id === editingId)!
    const edited = { ...original, ...fields }
    set({ customSounds: customSounds.map((sound) => sound.id === editingId ? edited : sound) })
    return edited
  }
  if (!fromOnboarding && !canCreateCustomSound(unlocked, customSounds.length)) return null
  const createdAt = Date.now()
  const prefix = `mine-${createdAt.toString(36)}`
  let id = prefix
  for (let suffix = 1; customSounds.some((sound) => sound.id === id); suffix++) id = `${prefix}-${suffix}`
  const added = { id, ...fields, createdAt }
  // First, so it's the one a free plan keeps (canUseSavedSound counts from the start).
  set({ customSounds: fromOnboarding ? [added, ...customSounds] : [...customSounds, added] })
  return added
}
