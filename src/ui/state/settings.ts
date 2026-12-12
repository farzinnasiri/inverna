import { create } from 'zustand'
import { canCreateCustomSound, canUseSavedSound, PICK_TIMER_DEFAULT } from '@/core/access'
import { persist } from 'zustand/middleware'
import { isArrayOf, isBoolean, isNullable, isNumber, isOneOf, isRecord, isRecordOf, isString, pickValid } from '@/core/decode'
import { GAMES, type GameId, type NightIntent } from '@/core/games/catalog'
import { PHONE_HABITS, SLEEP_FACTORS, type Difficulty, type SleepProfile } from '@/core/profile'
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
import { STORAGE_KEYS } from '@/core/storage'
import { NAP_DEFAULT, NAP_MAX, NAP_MIN, type TonightFeel } from '@/core/tonight'
import { kvStorage } from './storage'

export type { NightIntent }

/** Tonight's two sliders, and the night they were set on. */
export interface TonightFeelAnswer extends TonightFeel {
  night: string
}

/** Tonight's feel, if they gave it tonight. */
export function tonightFeelOf(answer: TonightFeelAnswer | null, now: Date): TonightFeel | null {
  return answer && answer.night === nightKey(now) ? { sleepy: answer.sleepy, mind: answer.mind } : null
}

export type { Difficulty }

/** Fields guarded by domain actions (`setSchedule`, `recordSleep`, `saveCustomSound`, `deleteCustomSound`, `useSound.setVolume`, `useSound.setTimer`). */
type GuardedSettingsKey =
  | 'schedule'
  | 'sleepSignals'
  | 'rangeLearnedNights'
  | 'customSounds'
  | 'volume'
  | 'sleepTimer'
  | 'set'
  | 'setSchedule'
  | 'recordSleep'

export interface SettingsState {
  // --- Light & audio ---
  /** Screen warmth from the Warmth slider, 0 = the app's own colours, 1 = warmest. */
  warmth: number
  /** Screen brightness from the Brightness slider, 1 = as it is, 0 = dimmest. */
  brightness: number
  /** Adaptive light & colour: warmth and brightness follow the time and bedtime; the sliders only show it. */
  adaptiveLight: boolean
  /** How they like their screen at night, set with the dials; at most one for a dark room and one for a lit room. Empty: Inverna's own. */
  lightCalibrations: LightCalibration[]
  /** Intensity of neural amplitude modulation & binaural reinforcement. */
  modulationDepth: ModulationDepth
  sfx: boolean
  haptics: boolean
  /** Sound volume, 0..1, kept between launches (owned by `useSound.setVolume`). */
  volume: number
  /** Sleep timer for ambient sound, minutes (0 = all night, -1 = until lights out; owned by `useSound.setTimer`). */
  sleepTimer: number
  /** Last unsaved custom mix from the Composer. */
  mix: Mix
  /** Sounds they made in the Composer and saved, oldest first. On this device only. */
  customSounds: CustomSound[]
  /**
   * Sounds pinned to the front of the Sounds tab, in their order there (ids of
   * presets or of their own sounds). Pinning is Premium; the sound made in
   * onboarding is pinned for everyone.
   */
  pinnedSounds: string[]
  sessionMinutes: number
  sessionPreset: string | null

  // --- Bedtime & sleep ---
  schedule: Schedule
  /**
   * The bedtime is still the one Inverna starts with: setup was skipped before
   * they set it. Play says so ("for now") instead of presenting it as theirs.
   */
  bedtimeDefault: boolean
  /** Bedtime changed for one night only (tapping the time on Play). Expires at 06:00. */
  tonightBedtime: BedtimeOverride | null
  /** Lights out of tonight's wind down, kept apart from tonightBedtime so it never overwrites theirs. Expires at 06:00. */
  unplugLightsOut: BedtimeOverride | null
  /** nightKey() of the night of the last completed lights out. */
  lastLightsOutNight: string | null
  /** One moment close to falling asleep per recent night (see core/sleepRange). */
  sleepSignals: SleepSignal[]
  /** Nights the usual range was learned from; null while it's still what they said. */
  rangeLearnedNights: number | null

  // --- Tonight ---
  /**
   * How they said they feel, on the two sliders of getting ready for bed (or
   * Help me pick a sound): tonight's only when `night` is tonight. Games pace
   * to it and the moon asks sooner when they're sleepy (core/tonight).
   */
  tonightFeel: TonightFeelAnswer | null
  /** The night (nightKey) they turned the play timer off: no timer starts by itself again that night. */
  playTimerOff: string | null
  /** How long their last nap was, in minutes: the next one starts there. */
  napMinutes: number
  /**
   * Help me pick a sound's own timer, as the sound timer counts it (minutes,
   * 0 = all night, -1 = end of their sleep time): half an hour at first, then
   * what they chose last. Playing from there makes it the sound timer.
   */
  pickTimer: number

  // --- The nap's alarm (Premium; ui/alarms) ---
  /** Whether a nap rings when it ends: the nap's switch, remembered. */
  napAlarm: boolean
  /** When the nap alarm that's set rings (ms), or null: Play shows it so it can be turned off. */
  napAlarmAt: number | null

  // --- Games ---
  /** Most recently opened game. */
  lastGame: GameId | null
  /** Chosen difficulty per game (games without their own difficulty use it through `useCalm`). */
  difficulty: Partial<Record<GameId, Difficulty>>
  /** Difficulty for games not set one by one; from onboarding. */
  defaultDifficulty: Difficulty
  /** Times each game was opened; Play puts their favourite first. */
  plays: Partial<Record<GameId, number>>
  /** Games pinned to Play's first page, in their order there (press and hold a game, Pin). */
  pinnedGames: GameId[]

  // --- Onboarding, profile & offers ---
  /** Whether the initial tuning has been completed/skipped. */
  onboarded: boolean
  /** nightKey() of the night onboarding finished (the reminder offer waits until after it). */
  onboardedNight: string | null
  /** What onboarding learned (stays on the device); null if skipped. */
  profile: SleepProfile | null
  /** First name, if they shared it. Used sparingly: greetings and reminders. */
  userName: string
  /** Daily reminder when it's time to wind down. Off until they turn it on. */
  reminders: boolean
  /** When the reminder offer was last shown (ms). */
  reminderOfferAt: number | null
  /** Times they said "Not now" to it. */
  reminderOfferDeclines: number
  /** When Play last offered to set the night light (ms); see core/playOffers. */
  calibrateOfferAt: number | null
  /** Times they said "Not now" to it. */
  calibrateOfferDeclines: number
  /** When the paywall last opened by itself at launch (ms); see core/playOffers. */
  launchPaywallAt: number | null
  /** Times they closed that launch paywall without buying. */
  launchPaywallDeclines: number
  /** When the "what should I call you?" offer was last shown (ms). */
  nameOfferAt: number | null
  /** Times they said "Not now" to it (core/playOffers). */
  nameOfferDeclines: number
  /** nightKey()s of nights Inverna was opened, the last 30 (for the rating prompt). */
  nightsUsed: string[]
  /** When the rating prompt was last asked for (ms). */
  reviewAskedAt: number | null

  // --- Hints & one-time discovery ---
  /** The hints (core/hints): which nights each was shown, and whether the control has been used. */
  hints: Partial<Record<HintId, HintState>>
  /** Games whose first-time walkthrough has been offered (taken or not), so it's asked once. */
  walkthroughsOffered: GameId[]
  /** Play has shown, once, that the games page sideways (a small nudge after onboarding). */
  playNudged: boolean
  /** They've let out a breath from the island at least once (the invitation stops). */
  breathTried: boolean
  /** How many times Play has invited them to try the breath. */
  breathInvites: number

  set: (patch: Partial<Omit<SettingsState, GuardedSettingsKey>>) => void
  /** A change made by hand. Changing the range starts learning over. */
  setSchedule: (patch: Partial<Schedule>) => void
  /** Note a moment close to sleep tonight, and update the learned range. */
  recordSleep: (kind: SleepSignalKind, at?: Date) => void
}


const isGameId = isOneOf(GAMES.map((g) => g.id) as GameId[])
const isDifficulty = isOneOf(['easy', 'medium', 'hard'] as const)
const isTonightFeel = (v: unknown): v is TonightFeelAnswer =>
  isRecord(v) && isString(v.night) && isNumber(v.sleepy) && isNumber(v.mind) && v.sleepy >= 0 && v.sleepy <= 1 && v.mind >= 0 && v.mind <= 1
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
  customSounds: isArrayOf(isCustomSound),
  sleepTimer: isNumber,
  onboarded: isBoolean,
  lastGame: isNullable(isGameId),
  tonightFeel: isNullable(isTonightFeel),
  playTimerOff: isNullable(isString),
  napMinutes: (v) => isNumber(v) && v >= NAP_MIN && v <= NAP_MAX,
  pickTimer: isNumber,
  napAlarm: isBoolean,
  napAlarmAt: isNullable(isNumber),
  userName: isString,
  reminders: isBoolean,
  onboardedNight: isNullable(isString),
  reminderOfferAt: isNullable(isNumber),
  reminderOfferDeclines: isNumber,
  calibrateOfferAt: isNullable(isNumber),
  calibrateOfferDeclines: isNumber,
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
      customSounds: [],
      sleepTimer: -1, // until lights out
      onboarded: false,
      lastGame: null,
      tonightFeel: null,
      playTimerOff: null,
      napMinutes: NAP_DEFAULT,
      pickTimer: PICK_TIMER_DEFAULT,
      napAlarm: false,
      napAlarmAt: null,
      userName: '',
      reminders: false,
      onboardedNight: null,
      reminderOfferAt: null,
      reminderOfferDeclines: 0,
      calibrateOfferAt: null,
      calibrateOfferDeclines: 0,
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
      name: STORAGE_KEYS.settings,
      storage: kvStorage,
      version: 10,
      migrate: (saved) => {
        if (!isRecord(saved)) return undefined
        // Keep saved fields even if a build ever reads a newer version: `pickValid` salvages everything compatible.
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
  const { customSounds } = useSettings.getState()
  if (editingId !== null) {
    if (!canUseSavedSound(editingId, customSounds, unlocked)) return null
    const original = customSounds.find((sound) => sound.id === editingId)!
    const edited = { ...original, ...fields }
    useSettings.setState({ customSounds: customSounds.map((sound) => sound.id === editingId ? edited : sound) })
    return edited
  }
  if (!fromOnboarding && !canCreateCustomSound(unlocked, customSounds.length)) return null
  const createdAt = Date.now()
  const prefix = `mine-${createdAt.toString(36)}`
  let id = prefix
  for (let suffix = 1; customSounds.some((sound) => sound.id === id); suffix++) id = `${prefix}-${suffix}`
  const added = { id, ...fields, createdAt }
  // First, so it's the one a free plan keeps (canUseSavedSound counts from the start).
  useSettings.setState({ customSounds: fromOnboarding ? [added, ...customSounds] : [...customSounds, added] })
  return added
}

/** Delete a saved sound and clean up its pin and tonight's-sound reference atomically. */
export function deleteCustomSound(id: string, { keepMix = false }: { keepMix?: boolean } = {}): CustomSound | null {
  const st = useSettings.getState()
  const gone = st.customSounds.find((sound) => sound.id === id) ?? null
  if (!gone) return null
  useSettings.setState({
    customSounds: st.customSounds.filter((sound) => sound.id !== id),
    pinnedSounds: st.pinnedSounds.filter((pin) => pin !== id),
    ...(st.sessionPreset === id ? { sessionPreset: null } : null),
    ...(keepMix ? { mix: gone.mix } : null),
  })
  return gone
}
