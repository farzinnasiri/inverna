import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AppState, Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native'
import { AnimatedText, Text } from '@/ui/rn/Text'
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  interpolateColor,
  ReduceMotion,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withTiming,
  type EasingFunction,
  type EasingFunctionFactory,
  type SharedValue,
} from 'react-native-reanimated'
import {
  AudioLines,
  BookOpen,
  Check,
  ChevronLeft,
  Ellipsis,
  Film,
  Gamepad2,
  Headphones,
  Moon,
  Music2,
  Newspaper,
  Piano,
  Volume2,
  VolumeX,
  Waves,
} from 'lucide-react-native'
import type { CueName } from '@/core/sound/engine'
import { ADAPTIVE_NIGHT, BRIGHTNESS_STEPS, calibrationHours, DEFAULT_STEP, nightKey, WARMTH_STEPS, withCalibration } from '@/core/night'
import { isSilent, type Mix } from '@/core/sound/catalog'
import {
  baseMix,
  isSilentSound,
  leading,
  NATURE,
  simpleFromBase,
  simpleMix,
  simpleSoundIcon,
  simpleSoundName,
  type Level,
  type SimpleSound,
} from '@/core/sound/simpleSound'
import { rgba } from '@/core/color'
import { onboardingLight, type OnboardingPage } from '@/core/onboarding'
import { sound } from '@/platform'
import { feel } from '@/ui/feel'
import {
  EMPTY_PROFILE,
  PHONE_HABITS,
  profileDifficulty,
  profileWindDownMinutes,
  type PhoneHabit,
  type SleepProfile,
} from '@/core/profile'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { onboarding as copy } from '@/ui/copy'
import { type RecapPage } from '@/ui/onboardingRecap'
import { easeLightPreview, releaseLightPreview, resetLightPreview } from '@/ui/state/lightPreview'
import { currentSchedule, saveCustomSound, useSettings } from '@/ui/state/settings'
import { CUES_READY_ONBOARDING_S, mixMetaOf, useSound } from '@/ui/state/sound'
import { useIsUnlocked } from '@/ui/state/unlock'
import { AmbientBackdrop, type BackdropLayer, type BackdropReveal } from './AmbientBackdrop'
import { HANDOFF_START_MS, STEP_DOT, useOnboardingOverlay } from './arrival'
import { Button, FRAME_MAX_WIDTH, PillSlider } from './controls'
import { ownLines } from './lines'
import { GlassSurface } from './Glass'
import { useReducedMotion, useResponsiveLayout, useScreenReader, useTimers } from './hooks'
import { EASE_OUT, EdgeSwipeBack, TITLE_MAX_SCALE } from './motion'
import { MIND_BUSY, MIND_CALM, MIND_MID, MindTangle } from './MindTangle'
import { matchedSound, NightArc } from './NightArc'
import { ReadyBridge, RecapBridge, YourSoundBridge } from './OnboardingBridges'
import { readDisplayBrightness } from './displayBrightness'
import { DialWords, LightDial } from './LightDial'
import { EXTRA_INK, NATURE_INK, SoundBuilder } from './SoundBuilder'
import { ChordLines, NoiseGrain } from './SoundLayerPicture'
import { SleepAround } from './SleepAround'
import { holdPrompts } from './promptGate'
import { WelcomeArc } from './WelcomeArc'

/**
 * The welcome, a bridge in, the questions (then the night light's two dials,
 * and their own sound over three pages: the sounds of nature, then soft noise,
 * then soft chords), a bridge out, the sound made for them (when they kept
 * it), the finale. The dials come only in the evening or at night, after a
 * page asking them to be somewhere dark (`lightAsk`): by day they'd be a
 * guess, so they're left out and Play offers them on a later night.
 */
const ALL_PAGES: readonly OnboardingPage[] = [
  'intro',
  'ready',
  'bedtime',
  'mind',
  'habits',
  'lightAsk',
  'brightness',
  'warmth',
  'sound',
  'noise',
  'music',
  'recap',
  'yourSound',
  'night',
]
/** The night light's pages, left out by day. */
const LIGHT_PAGES: readonly OnboardingPage[] = ['lightAsk', 'brightness', 'warmth']
/** The questions (a progress dot each) start here; the welcome, the bridges and the finale carry no stepper. */
const SETUP_START = 2
/**
 * The brightness dial starts a little bright: one step over Inverna's own
 * night level ("Soft"), below the two brightest. Not dim (that read as a
 * fault), not full (too bright to start a night with).
 */
const BRIGHTNESS_START = DEFAULT_STEP + 1
/** How close to an end of the soft noise and soft chords sliders counts as that end. */
const LAYER_EDGE = 0.025
/** Where stepOf changes, for the slider's haptic ticks. */
const LAYER_TICKS = [LAYER_EDGE + 0.0001, 0.5, 1 - LAYER_EDGE] as const
/** Where the busy-mind slider's word changes (four words, evenly). */
const MIND_TICKS = [0.25, 0.5, 0.75] as const
/**
 * A soft noise or soft chords slider's position (0..1) as one of its four
 * steps. None only at the far left and the most only at the far right; the
 * two steps between share the rest. In quarters, None took a fifth of the
 * slider: still "None" well into it.
 */
const stepOf = (p: number): Level => (p <= LAYER_EDGE ? 0 : p >= 1 - LAYER_EDGE ? 3 : p < 0.5 ? 1 : 2)

/**
 * Onboarding's rain world stays cohesive through the welcome and the three
 * questions (warming gently step by step, never biome-hopping), then hands over
 * to their own matched sleep sound on the finale.
 */
const TOUR_SOUND = 'theta-rain'
/** Softly tuck rain back during the questions so it feels cosy, then open wide on the finale. */
const QUESTION_MUFFLE = 0.24
/** Back and the step dots arrive with the first question's own fade (PageLayer: 220 ms out, then 420 ms in). */
const SETUP_CHROME_IN = FadeIn.delay(220).duration(420)
const SETUP_CHROME_OUT = FadeOut.duration(210)
/** Rain volume levels as onboarding builds from silence -> drops -> full rain. */
const RAIN_LEVELS: Record<0 | 1 | 2 | 3, number> = {
  0: 0,
  1: 0.14,
  2: 0.28,
  3: 0.6,
}

const HABIT_ICON: Record<PhoneHabit, typeof Film> = {
  short_video: Film,
  x_news: Newspaper,
  reading: BookOpen,
  audio: Headphones,
  games: Gamepad2,
  other: Ellipsis,
}

/** The busy-mind slider's fill runs smoothly from calm blue-silver to warm amber. */
const MIND_CALM_FILL = 'rgba(143, 176, 255, 0.22)'
const MIND_BUSY_FILL = 'rgba(242, 148, 74, 0.34)'

/** Fixed title box for question pages so titles sit at the exact same height across bedtime, mind & habits. */
const TITLE_BOX = 74

/**
 * Glitch-free sequential page crossfade:
 * - Outgoing page fades out cleanly in 210ms and unmounts BEFORE the incoming page fades in.
 * - Zero `scale` transform on pages containing iOS 26 Liquid Glass (`GlassSurface`).
 */
function PageLayer({
  leaving,
  animateEnter,
  holdOnLeave = false,
  reduced,
  onGone,
  children,
}: {
  leaving: boolean
  animateEnter: boolean
  /** Fade out in place, without the lift: the ready page's drops are sitting on the step dots as it goes. */
  holdOnLeave?: boolean
  reduced: boolean
  onGone: () => void
  children: ReactNode
}) {
  const opacity = useSharedValue(animateEnter && !reduced ? 0 : 1)
  const shift = useSharedValue(animateEnter && !reduced ? 8 : 0)
  const onGoneRef = useRef(onGone)
  onGoneRef.current = onGone

  useEffect(() => {
    if (!animateEnter || reduced) return
    opacity.set(withDelay(220, withTiming(1, { duration: 420, easing: EASE_OUT, reduceMotion: ReduceMotion.System })))
    shift.set(withDelay(220, withTiming(0, { duration: 420, easing: EASE_OUT, reduceMotion: ReduceMotion.System })))
    // Mount only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!leaving) return
    if (reduced) {
      onGoneRef.current()
      return
    }
    opacity.set(withTiming(0, { duration: 210, easing: EASE_OUT, reduceMotion: ReduceMotion.System }))
    if (!holdOnLeave) shift.set(withTiming(-6, { duration: 210, easing: EASE_OUT, reduceMotion: ReduceMotion.System }))
    const t = setTimeout(() => onGoneRef.current(), 220)
    return () => clearTimeout(t)
  }, [leaving, reduced, opacity, shift, holdOnLeave])

  const style = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [{ translateY: shift.get() }],
  }))

  return (
    <Animated.View pointerEvents={leaving ? 'none' : 'box-none'} style={[styles.pageLayer, style]}>
      {children}
    </Animated.View>
  )
}

/**
 * First run as a live layer over Play.
 *
 * One unbroken arc:
 * 1. Arrive (intro): crisp neutral OLED → rain builds → pull-down breath lights the world.
 * 2. Shape tonight (3 questions, 3 dots): bedtime, busy mind, bed habits on one warming rain scene.
 * 3. Climax (night): single ink-drawn Inverna reveal → sounds / light / games → Let's Unplug →
 *    light rises into the Dynamic Island and bursts outward into Play around "See you tonight".
 */
export function Onboarding() {
  const { color } = useTokenColors()
  const { height, insets, sideMargin, isCompact } = useResponsiveLayout()
  const { fontScale, width: windowWidth } = useWindowDimensions()
  const reduced = useReducedMotion()
  const unlocked = useIsUnlocked()

  const schedule = useSettings((s) => s.schedule)
  const savedProfile = useSettings((s) => s.profile)
  const set = useSettings((s) => s.set)
  const setSchedule = useSettings((s) => s.setSchedule)

  const volume = useSound((s) => s.volume)
  const stopSound = useSound((s) => s.stop)

  const heroY = useOnboardingOverlay((s) => s.heroY)
  const heroFontSize = useOnboardingOverlay((s) => s.heroFontSize)

  // Decided once, as they arrive: the night light's dials only in the evening or at night (core/night calibrationHours).
  const [pages] = useState<readonly OnboardingPage[]>(() => {
    const now = new Date()
    return calibrationHours(currentSchedule(now), now) ? ALL_PAGES : ALL_PAGES.filter((p) => !LIGHT_PAGES.includes(p))
  })
  const setupEnd = pages.indexOf('recap')
  const soundPage = pages.indexOf('sound')
  /** Their sound's last page: soft chords. */
  const musicPage = pages.indexOf('music')
  const yourSoundPage = pages.indexOf('yourSound')
  const nightPage = pages.indexOf('night')
  const lightAskPage = pages.indexOf('lightAsk')
  const setupPages: readonly OnboardingPage[] = pages.slice(SETUP_START, setupEnd)

  const [index, setIndex] = useState(0)
  const [leaving, setLeaving] = useState<OnboardingPage | null>(null)
  const [hasTurned, setHasTurned] = useState(false)
  const [profile, setProfile] = useState<SleepProfile>(savedProfile ?? { ...EMPTY_PROFILE, volume })
  const [answered, setAnswered] = useState(Boolean(savedProfile))
  const [muted, setMuted] = useState(false)
  const [worldLit, setWorldLit] = useState(false)
  const [rainStage, setRainStage] = useState<0 | 1 | 2 | 3>(0)
  const [nightStep, setNightStep] = useState(0)
  /** What plays: rain through setup, then their own matched sound on the finale. */
  const [tourSound, setTourSound] = useState(TOUR_SOUND)
  const [handingOff, setHandingOff] = useState(false)
  const [showSeeYouTonight, setShowSeeYouTonight] = useState(false)
  /** The night light's dials, in steps (core/night WARMTH_STEPS, BRIGHTNESS_STEPS). */
  const [warmthStep, setWarmthStep] = useState(DEFAULT_STEP)
  const [brightnessStep, setBrightnessStep] = useState(BRIGHTNESS_START)
  /** They kept what they set on a dial; skipped, Inverna's own night stays for that one. */
  const [warmthKept, setWarmthKept] = useState(false)
  const [brightnessKept, setBrightnessKept] = useState(false)
  /** iOS's screen brightness when they kept it: how light the room was. */
  const [roomDisplay, setRoomDisplay] = useState<number | null>(null)
  /** Their night calibrations before onboarding (none, unless it's run again): what the dials replace. */
  const startCalibrations = useRef(useSettings.getState().lightCalibrations)
  /** Their own sound, in a few choices over the sound Inverna matched them (`ownFor`): set the first time they reach it. */
  const [ownSound, setOwnSound] = useState<SimpleSound | null>(null)
  const [ownFor, setOwnFor] = useState<string | null>(null)
  /** Picks their sound's icon among the ones that fit it (core/sound simpleSoundIcon): fixed for this onboarding. */
  const [iconSeed] = useState(() => Date.now())
  /** They kept it ("Sounds good"): it's saved as theirs on any plan. Skipped, nothing is kept. */
  const [soundKept, setSoundKept] = useState(false)
  /** Their sound's whole scene, from when they go on from a sound page; meanwhile only its colour shows (`tint`). */
  const [sceneMix, setSceneMix] = useState<Mix | null>(null)
  /** Where the soft noise and soft chords sliders sit (0..1); the sound takes the step each is on. */
  const [layerAt, setLayerAt] = useState({ hum: 0, music: 0 })
  /** The page they came from: the step dots don't fade in after the ready page, the drops become them. */
  const [arrivedFrom, setArrivedFrom] = useState<OnboardingPage | null>(null)

  /** Live UI-thread mind busyness so MindTangle morphs at native 120fps directly under the finger. */
  const liveMind = useSharedValue(profile.mind)
  /** The same, live under the finger, for the soft noise and soft chords pictures. */
  const liveHum = useSharedValue(0)
  const liveMusic = useSharedValue(0)

  const finishingRef = useRef(false)
  const bedtimeTouched = useRef(false)
  /** What each page starts with, so Skip can put back whatever was changed on it. */
  const start = useRef({ profile, schedule })
  /** Pages left with Skip: their answers stay Inverna's defaults, not theirs. */
  const skipped = useRef(new Set<OnboardingPage>())
  const completedPages = useRef(new Set<OnboardingPage>())
  const timers = useTimers()

  const safeIndex = Math.min(index, pages.length - 1)
  const page = pages[safeIndex]!
  const inSetup = safeIndex >= SETUP_START && safeIndex < setupEnd
  /** Back is there on the questions and on the recap (to change an answer); not on the way in. */
  const canGoBack = inSetup || page === 'recap'

  const screenReader = useScreenReader()
  const whole = reduced || screenReader

  useEffect(
    () => () => {
      if (!finishingRef.current) resetLightPreview()
    },
    [],
  )

  const later = (ms: number, fn: () => void) => timers.later(fn, ms)

  useEffect(() => {
    if (whole) setWorldLit(true)
  }, [whole])

  // The sound Inverna matched them: what their own sound is made over, and what plays if they make none.
  const matched = matchedSound(profile, unlocked)
  const ownBase = useMemo(() => baseMix(ownFor ?? matched), [ownFor, matched])
  const onSoundPage = page === 'sound' || page === 'noise' || page === 'music'
  // Their own sound is what's heard on its pages, and after them once they've kept it.
  const hearingOwn = ownSound !== null && (onSoundPage || (soundKept && safeIndex > musicPage))
  const ownMix = useMemo(() => (hearingOwn && ownSound ? simpleMix(ownBase, ownSound) : null), [hearingOwn, ownSound, ownBase])

  // --- Sound: silence first, then rain building drop by drop, through the sound store ---
  useEffect(() => {
    if (finishingRef.current || muted || rainStage === 0) return
    const st = useSound.getState()
    const level = RAIN_LEVELS[rainStage]
    if (ownMix) {
      // Each tap is heard at once; all of it off is silence, and a tap back brings it in again.
      if (st.playing && st.presetId === null) st.updateMix(ownMix)
      else if (!isSilent(ownMix)) st.playMix(ownMix, 0)
      st.setLevel(level, 1.2)
      return
    }
    if (!st.playing || st.presetId !== tourSound) {
      st.playPreset(tourSound, 0, { fadeIn: rainStage === 1 ? 4.2 : 2.6, level })
    } else {
      st.setLevel(level, rainStage === 3 ? 3.8 : 2.6)
    }
  }, [muted, rainStage, tourSound, ownMix])

  useEffect(() => {
    const { keepCuesReady } = useSound.getState()
    keepCuesReady(CUES_READY_ONBOARDING_S)
    return () => keepCuesReady(0)
  }, [])

  // Locking the phone mid-onboarding: rain keeps going with the usual fade so it never plays all night by accident.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'background' || finishingRef.current) return
      const st = useSound.getState()
      if (st.playing && st.stopAt === null) st.setTimer(useSettings.getState().sleepTimer)
    })
    return () => sub.remove()
  }, [])

  const toggleMuted = () => {
    if (!muted) stopSound(0.8)
    setMuted(!muted)
  }

  // --- The scene arrives a layer at a time on the welcome, then whole ---
  const startLevel = whole ? 1 : 0
  const layers: Record<BackdropLayer, SharedValue<number>> = {
    particles: useSharedValue(startLevel),
    field: useSharedValue(startLevel),
    glow: useSharedValue(startLevel),
    rings: useSharedValue(startLevel),
  }
  const breathLift = useSharedValue(0)
  const fieldShown = useDerivedValue(() => {
    const base = layers.field.get()
    return base + (1 - base) * 0.6 * breathLift.get()
  })
  const glowShown = useDerivedValue(() => {
    const base = layers.glow.get()
    return base + (1 - base) * 0.3 * breathLift.get()
  })
  const reveal = useMemo<BackdropReveal>(
    () => ({ particles: layers.particles, rings: layers.rings, field: fieldShown, glow: glowShown }),
    [layers.particles, layers.rings, fieldShown, glowShown],
  )
  const revealLayers = (
    levels: Partial<Record<BackdropLayer, number>>,
    ms: number,
    easing: EasingFunction | EasingFunctionFactory = Easing.inOut(Easing.sin),
  ) => {
    for (const key of Object.keys(levels) as BackdropLayer[]) {
      const toVal = levels[key] ?? 0
      layers[key].set(whole || ms <= 0 ? toVal : withTiming(toVal, { duration: ms, easing, reduceMotion: ReduceMotion.System }))
    }
  }
  const revealLayersRef = useRef(revealLayers)
  revealLayersRef.current = revealLayers
  useEffect(() => {
    if (worldLit) revealLayersRef.current({ particles: 1, field: 1, glow: 1, rings: 1 }, 2200, Easing.bezier(0.22, 1, 0.36, 1))
  }, [worldLit])

  // Smooth fade for the top bar so it never snaps in harshly during the opening.
  const showTopChrome = page !== 'intro' || worldLit || rainStage > 0 || whole
  const topBarOpacity = useSharedValue(showTopChrome ? 1 : 0)
  useEffect(() => {
    topBarOpacity.set(
      reduced
        ? showTopChrome
          ? 1
          : 0
        : withTiming(showTopChrome ? 1 : 0, { duration: 520, easing: EASE_OUT, reduceMotion: ReduceMotion.System }),
    )
  }, [showTopChrome, reduced, topBarOpacity])
  const topBarStyle = useAnimatedStyle(() => ({ opacity: topBarOpacity.get() }))

  // --- Screen light: neutral (their own screen, whatever the night light says) until the dials ---
  // On a dial the screen is what they turn. After the dials, it's the app's real adaptive light
  // for this hour and this room, with what they kept (core/onboarding onboardingLight).
  const keptLight = (w: boolean, b: boolean) => ({ warmth: w ? WARMTH_STEPS[warmthStep]! : 0, dim: b ? BRIGHTNESS_STEPS[brightnessStep]! : 0 })
  const mine =
    page === 'brightness'
      ? keptLight(warmthKept, true)
      : page === 'warmth'
        ? keptLight(true, brightnessKept)
        : warmthKept || brightnessKept
          ? keptLight(warmthKept, brightnessKept)
          : null
  const lightInitializedRef = useRef(false)
  const lastLightPage = useRef<OnboardingPage | null>(null)
  useEffect(() => {
    if (finishingRef.current) return
    if (page === 'intro') {
      // Instant on first mount so a late-night install never flashes sepia before clearing.
      const ms = lightInitializedRef.current ? 700 : 0
      lightInitializedRef.current = true
      easeLightPreview(onboardingLight('intro'), ms)
      return
    }
    lightInitializedRef.current = true
    const sub = page === 'night' ? Math.min(1, nightStep) : 0
    const target = onboardingLight(page, sub, mine)
    // Turning a dial: the screen follows the finger closely; arriving on a page, it eases.
    const turning = (page === 'warmth' || page === 'brightness') && lastLightPage.current === page
    lastLightPage.current = page
    const ms = page === 'night' && sub === 1 ? 2000 : turning ? 260 : 1100
    // Handing over to the real light glides from wherever the screen is now.
    if (target.ownership === 0) releaseLightPreview(ms)
    else easeLightPreview(target, ms)
    // `mine` is derived from these.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, nightStep, warmthStep, brightnessStep, warmthKept, brightnessKept])

  /** The night they set on the dials, for a room as light as this one (a skipped dial stays Inverna's). */
  const calibrated = () =>
    warmthKept || brightnessKept
      ? withCalibration(startCalibrations.current, {
          warmth: warmthKept ? WARMTH_STEPS[warmthStep]! : ADAPTIVE_NIGHT.warmth,
          dim: brightnessKept ? BRIGHTNESS_STEPS[brightnessStep]! : ADAPTIVE_NIGHT.dim,
          display: roomDisplay,
          at: Date.now(),
        })
      : startCalibrations.current
  // Saved as soon as they go on from the dials, so the real light on the pages after is already theirs.
  const onDial = page === 'warmth' || page === 'brightness'
  useEffect(() => {
    if (finishingRef.current || onDial) return
    set({ lightCalibrations: calibrated() })
    // `calibrated` reads only these.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onDial, warmthKept, brightnessKept, warmthStep, brightnessStep, roomDisplay])

  // --- Gentle acoustic intimacy during the 3 questions, crystal clear on intro & finale ---
  useEffect(() => {
    if (finishingRef.current) return
    // Not on their own sound: that's for hearing clearly.
    const tucked =
      page === 'bedtime' ||
      page === 'mind' ||
      page === 'habits' ||
      page === 'lightAsk' ||
      page === 'warmth' ||
      page === 'brightness' ||
      page === 'recap'
    useSound.getState().setMuffle(muted ? 0 : tucked ? QUESTION_MUFFLE : 0, 1.4)
  }, [page, muted])
  useEffect(() => () => useSound.getState().setMuffle(0, 0.8), [])

  // --- Handoff animations ("See you tonight" locked in place, zero chrome collision) ---
  const surfaceOpacity = useSharedValue(1)
  const chromeOpacity = useSharedValue(1)
  const phraseOpacity = useSharedValue(0)
  const surfaceStyle = useAnimatedStyle(() => ({ opacity: surfaceOpacity.get() }))
  /** 0..1 through the last page's flight (NightArc drives it). */
  const flight = useSharedValue(0)
  const flightStyle = useAnimatedStyle(() => ({
    transformOrigin: '50% 4%',
    transform: [{ scale: 1 + 0.22 * flight.get() }],
  }))
  const chromeStyle = useAnimatedStyle(() => ({ opacity: chromeOpacity.get() }))
  const phraseStyle = useAnimatedStyle(() => ({ opacity: phraseOpacity.get() }))

  const mindStageTextStyle = useAnimatedStyle(() => ({
    color: interpolateColor(liveMind.get(), [0, 0.5, 1], [MIND_CALM, MIND_MID, MIND_BUSY]),
  }))

  const tap = (kind: 'tick' | 'commit' = 'tick') => feel(kind)
  const chime = (name: CueName, vol = 0.7) => {
    if (!muted && useSettings.getState().sfx) sound.cue(name, vol)
  }

  const update = (patch: Partial<SleepProfile>) => {
    setAnswered(true)
    setProfile((p) => ({ ...p, ...patch }))
  }

  const finish = ({ withPhrase }: { withPhrase: boolean }) => {
    if (finishingRef.current) return
    finishingRef.current = true
    setHandingOff(true)

    const st = useSound.getState()
    if (st.playing) {
      st.setTimer(useSettings.getState().sleepTimer)
      st.setVolume(st.volume, 4)
    }

    // Smoothly hand light ownership back to the user's real adaptive or manual night light.
    releaseLightPreview(withPhrase && !reduced ? 4000 : 1200)

    const final = { ...profile, volume: st.volume }
    holdPrompts(5500)
    const sawBedtime =
      (safeIndex > pages.indexOf('bedtime') && !skipped.current.has('bedtime')) || bedtimeTouched.current
    set({
      onboarded: true,
      onboardedNight: nightKey(new Date()),
      bedtimeDefault: !sawBedtime,
      ...(worldLit && !skipped.current.has('intro') ? { breathTried: true } : null),
      ...(answered
        ? {
            profile: final,
            defaultDifficulty: profileDifficulty(final),
            sessionMinutes: profileWindDownMinutes(final),
          }
        : null),
      // The dials: their night from now on (already saved when they went on from them).
      ...(warmthKept || brightnessKept
        ? {
            lightCalibrations: calibrated(),
          }
        : null),
    })
    // Their own sound: kept on any plan, named for them, tonight's sound from now on, and what's playing as Play opens.
    if (soundKept && ownSound && !isSilentSound(ownSound)) {
      const mix = simpleMix(ownBase, ownSound)
      const saved = saveCustomSound(
        { name: simpleSoundName(ownBase, ownSound), hint: ownSoundHint(ownSound), icon: simpleSoundIcon(ownBase, ownSound, iconSeed), mix },
        null,
        unlocked,
        { fromOnboarding: true },
      )
      // Tonight's sound, and pinned first in Sounds on any plan: beside Inverna's other sounds, not alone on a last page.
      if (saved) set({ sessionPreset: saved.id, pinnedSounds: [saved.id, ...useSettings.getState().pinnedSounds.filter((id) => id !== saved.id)] })
      if (saved && st.playing && st.presetId === null) st.updateMix(mix, mixMetaOf(saved))
    } else {
      // No sound of their own: the one Inverna matched them (it played in the recap) is tonight's sound from now on.
      set({ sessionPreset: matched })
    }

    if (reduced || !withPhrase) {
      useOnboardingOverlay.getState().beginHandoff(false)
      chromeOpacity.set(withTiming(0, { duration: reduced ? 0 : 260, easing: EASE_OUT, reduceMotion: ReduceMotion.System }))
      surfaceOpacity.set(withTiming(0, { duration: reduced ? 0 : 480, easing: EASE_OUT, reduceMotion: ReduceMotion.System }))
      later(reduced ? 0 : 520, () => useOnboardingOverlay.getState().finishHandoff())
      return
    }

    // Collision-free "See you tonight" handoff:
    // 1. Remaining top mute button clears cleanly in 320ms (NightArc's text already dissolved into the beam).
    // 2. "See you tonight" emerges after chrome clears (420ms delay), reaching full glow right as
    //    Play's Dynamic Island wave explodes outward at 1080ms.
    setShowSeeYouTonight(true)
    chromeOpacity.set(withTiming(0, { duration: 320, easing: EASE_OUT, reduceMotion: ReduceMotion.System }))
    phraseOpacity.set(
      withDelay(420, withTiming(1, { duration: 760, easing: EASE_OUT, reduceMotion: ReduceMotion.System })),
    )

    later(HANDOFF_START_MS, () => {
      useOnboardingOverlay.getState().beginHandoff(true)
      surfaceOpacity.set(
        withTiming(0, { duration: 1650, easing: Easing.bezier(0.25, 0.1, 0.25, 1), reduceMotion: ReduceMotion.System }),
      )
    })

    // Once Play's last row has faded in (the sound row: HANDOFF_START_MS + 2300 + 760). Any
    // sooner, this re-render landed as that row's glass was being made, and iOS dropped the glass.
    later(3950, () => {
      useOnboardingOverlay.getState().finishHandoff(1450)
    })
  }

  // Calm, double-tap-guarded page turns.
  const lastTurnRef = useRef(0)
  const go = (toIdx: number, { quiet = false }: { quiet?: boolean } = {}) => {
    const now = Date.now()
    if (now - lastTurnRef.current < 500) return false
    lastTurnRef.current = now
    if (!quiet) tap()
    const target = Math.max(0, Math.min(pages.length - 1, toIdx))
    if (target === safeIndex) return false
    if (target > safeIndex) completedPages.current.add(page)
    if (!quiet) chime('tap', 0.48)
    setHasTurned(true)
    setArrivedFrom(page)
    if (!reduced) setLeaving(page)
    setIndex(target)
    return true
  }
  /** How light the room is, when they keep a dial. */
  const readRoom = () =>
    void readDisplayBrightness().then(setRoomDisplay)
  const next = () => {
    skipped.current.delete(page)
    if (safeIndex === pages.length - 1) {
      finish({ withPhrase: true })
      return
    }
    if (!go(safeIndex + 1)) return
    if (page === 'warmth') {
      setWarmthKept(true)
      readRoom()
    } else if (page === 'brightness') {
      setBrightnessKept(true)
      readRoom()
    } else if (onSoundPage) {
      // On from a sound page: what they made takes the whole scene.
      setSoundKept(true)
      setSceneMix(ownMix)
    }
  }
  /** After the recap: the sound made for them, when they kept one; otherwise the finale. */
  const ownKept = soundKept && ownSound !== null && !isSilentSound(ownSound)
  const afterRecap = ownKept ? yourSoundPage : nightPage
  /** Back a page; past soft noise and soft chords when they skipped the sounds of nature, and past the dials when they skipped those. */
  const back = () => {
    const prev = pages[safeIndex - 1]
    go(prev === 'music' && !soundKept ? soundPage : prev === 'warmth' && skipped.current.has('lightAsk') ? lightAskPage : safeIndex - 1)
  }
  /** Skip passes this page only: anything changed on it goes back to the default, and the rest carries on. */
  const skip = () => {
    // Skipping what they want to hear skips soft noise and soft chords under it too.
    // Not setting the night light now skips both dials.
    if (!go(page === 'sound' ? musicPage + 1 : page === 'lightAsk' ? soundPage : page === 'recap' ? afterRecap : safeIndex + 1)) return
    skipped.current.add(page)
    const initial = start.current
    if (page === 'intro') {
      // Past the breath: the rain and the lit scene they'd have arrived at.
      setRainStage(3)
      setWorldLit(true)
    } else if (page === 'bedtime' && bedtimeTouched.current) {
      bedtimeTouched.current = false
      setSchedule(initial.schedule)
    } else if (page === 'mind') {
      liveMind.set(initial.profile.mind)
      setProfile((p) => ({ ...p, mind: initial.profile.mind }))
    } else if (page === 'habits') {
      setProfile((p) => ({ ...p, habits: initial.profile.habits }))
    } else if (page === 'lightAsk') {
      // Inverna's own night, even if they'd turned the dials and came back here; Play offers them on a later night.
      setWarmthKept(false)
      setWarmthStep(DEFAULT_STEP)
      setBrightnessKept(false)
      setBrightnessStep(BRIGHTNESS_START)
    } else if (page === 'warmth') {
      // Inverna's own night, as if they'd never turned it.
      setWarmthKept(false)
      setWarmthStep(DEFAULT_STEP)
    } else if (page === 'brightness') {
      setBrightnessKept(false)
      setBrightnessStep(BRIGHTNESS_START)
    } else if (page === 'sound') {
      // Nothing of theirs is kept: the sound Inverna matched them plays on, with its scene.
      setSoundKept(false)
      setSceneMix(null)
    } else if ((page === 'noise' || page === 'music') && ownSound) {
      // This page's part goes back to what the matched sound had; the rest of what they made stays.
      const part = page === 'noise' ? 'hum' : 'music'
      const reset = { ...ownSound, [part]: simpleFromBase(ownBase)[part] }
      setOwnSound(reset)
      setSceneMix(simpleMix(ownBase, reset))
      const at = reset[part] / 3
      setLayerAt((l) => ({ ...l, [part]: at }))
      ;(part === 'hum' ? liveHum : liveMusic).set(at)
    } else if (page === 'recap' && !soundKept) {
      // Their sound arrives as the recap finishes; skipped early, it still comes with them.
      setTourSound(matched)
    }
  }

  // Reaching their sound: it starts as the one Inverna matched them (again, if changed answers matched another).
  useEffect(() => {
    if (!onSoundPage || (ownSound !== null && ownFor === matched)) return
    const from = simpleFromBase(baseMix(matched))
    setOwnSound(from)
    setOwnFor(matched)
    setLayerAt({ hum: from.hum / 3, music: from.music / 3 })
    liveHum.set(from.hum / 3)
    liveMusic.set(from.music / 3)
  }, [onSoundPage, ownSound, ownFor, matched, liveHum, liveMusic])

  // While they change it, their sound's colour comes with every change; its whole scene waits for the next page.
  const tint = onSoundPage ? ownMix : null

  // What's in it, said as a list: "Rain, waves and hum".
  const ownSoundHint = (sd: SimpleSound) => {
    const parts = [
      ...NATURE.filter((n) => sd.nature[n] > 0).map((n) => copy.sound.nature[n]),
      ...(sd.hum > 0 ? [copy.noise.label] : []),
      ...(sd.music > 0 ? [ownBase.classicalMotif ? copy.music.labelPiano : copy.music.label] : []),
    ].map((w, i) => (i === 0 ? w : w.toLowerCase()))
    return parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`
  }

  const toggleHabit = (h: PhoneHabit) => {
    tap()
    chime(profile.habits.includes(h) ? 'undo' : 'place', 0.58)
    update({ habits: profile.habits.includes(h) ? profile.habits.filter((x) => x !== h) : [...profile.habits, h] })
  }

  // One rain scene through the questions. Their sound's pages bring the sound their answers matched, and its
  // scene; then what they make takes over the scene as they go on (`sceneMix`), through to Play.
  const beforeSound = safeIndex < soundPage
  useEffect(() => {
    if (beforeSound) setTourSound(TOUR_SOUND)
    else if (!soundKept) setTourSound(matched)
    // On crossing into or back out of their sound's pages; the finale can change it after.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beforeSound])
  const ownScene = !beforeSound && sceneMix !== null && (soundKept || onSoundPage) ? sceneMix : null
  const mindStage = (p: number) => copy.mind.stages[Math.min(copy.mind.stages.length - 1, Math.floor(p * copy.mind.stages.length))]!
  const titleTop = Math.round(height * 0.032)
  const titleBoxH = TITLE_BOX * Math.min(TITLE_MAX_SCALE, Math.max(1, fontScale))

  const targetHeroY = heroY ?? Math.round(insets.top + (isCompact ? 34 : 52))
  const targetHeroFont = heroFontSize || (isCompact ? 28 : 32)

  const recapExtras = useMemo(
    () => ({
      light:
        warmthKept || brightnessKept
          ? { warmthStep: warmthKept ? warmthStep : null, brightnessStep: brightnessKept ? brightnessStep : null }
          : null,
      soundNext: ownKept,
      // Read again whenever the page changes (Skip moves it on).
      skipped: [...skipped.current],
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- skipped is a ref; safeIndex moves with every Skip
    [warmthKept, brightnessKept, warmthStep, brightnessStep, ownKept, safeIndex],
  )
  const frameWidth = Math.min(FRAME_MAX_WIDTH, windowWidth) - 2 * (sideMargin + 4)

  const renderQuestion = (
    pg: 'bedtime' | 'mind' | 'habits' | 'lightAsk' | 'warmth' | 'brightness' | 'sound' | 'noise' | 'music',
    body: ReactNode,
    buttonLabel: string,
    opts?: {
      title?: string
      subtitle?: string
      centered?: boolean
      flexBody?: boolean
      disabled?: boolean
      /** A second way on, under the main one. */
      secondary?: { label: string; onPress: () => void }
    },
  ) => (
    <View style={styles.questionFrame}>
      <View style={[styles.titleBox, { marginTop: titleTop, minHeight: titleBoxH }]}>
        <Text
          {...ownLines(opts?.title ?? copy[pg].title)}
          style={[styles.title, { color: color.ink }]}
          accessibilityRole="header"
          maxFontSizeMultiplier={TITLE_MAX_SCALE}
        >
          {opts?.title ?? copy[pg].title}
        </Text>
        {opts?.subtitle ? <Text style={[styles.questionSub, { color: color.ink3 }]}>{opts.subtitle}</Text> : null}
      </View>
      <View style={styles.questionBody}>
        {opts?.flexBody ? (
          <View style={styles.flexBody}>{body}</View>
        ) : (
          <FitScroll contentContainerStyle={[styles.questionScroll, opts?.centered ? styles.questionScrollCenter : null]}>
            {body}
          </FitScroll>
        )}
      </View>
      <View style={[styles.footer, opts?.secondary ? styles.footerTwo : null]}>
        <Button variant="primary" block onPress={next} disabled={opts?.disabled}>
          {buttonLabel}
        </Button>
        {opts?.secondary ? (
          <Button variant="quiet" block onPress={opts.secondary.onPress}>
            {opts.secondary.label}
          </Button>
        ) : null}
      </View>
    </View>
  )

  const renderPage = (pg: OnboardingPage) => {
    if (pg === 'intro') {
      return (
        <WelcomeArc
          // Whole only when they've come back to it: the copy fading out as they leave must stay as it was,
          // or it flips to the come-back version (the line and a Continue button) for the length of its fade.
          whole={whole || (page === 'intro' && completedPages.current.has('intro'))}
          reduced={reduced}
          breathLift={breathLift}
          // Once they've left (Skip mid-welcome), its last timers must not dim the scene or the rain again.
          onReveal={page === 'intro' ? revealLayers : () => {}}
          onCue={chime}
          onRainStage={(s) => setRainStage((r) => (s > r ? s : r))}
          onWorldArrive={() => setWorldLit(true)}
          onShowMe={() => go(1, { quiet: true })}
          muted={muted}
        />
      )
    }

    if (pg === 'ready') {
      return <ReadyBridge count={setupPages.length} reduced={whole} onCue={chime} onReady={() => go(pages.indexOf('bedtime'))} />
    }

    if (pg === 'recap') {
      return (
        <RecapBridge
          profile={profile}
          schedule={schedule}
          extras={recapExtras}
          pages={setupPages as readonly RecapPage[]}
          reduced={whole}
          onCue={chime}
          // Their own sound is already playing; otherwise the one Inverna matched them arrives now.
          onShaped={() => {
            if (!soundKept) setTourSound(matched)
          }}
          onDone={() => go(afterRecap)}
        />
      )
    }

    if (pg === 'yourSound') {
      // Shown only when they kept their sound; on the way out it may already be gone.
      if (!ownSound) return null
      const lead = leading(ownSound)
      return (
        <YourSoundBridge
          name={simpleSoundName(ownBase, ownSound)}
          hint={ownSoundHint(ownSound)}
          icon={simpleSoundIcon(ownBase, ownSound, iconSeed)}
          ink={lead ? NATURE_INK[lead] : ownSound.music > 0 ? EXTRA_INK.music : EXTRA_INK.hum}
          drops={3 + (warmthKept || brightnessKept ? 1 : 0)}
          reduced={whole}
          onCue={chime}
          onDone={() => go(nightPage)}
        />
      )
    }

    if (pg === 'lightAsk') {
      return renderQuestion(
        pg,
        <View style={styles.dialBody}>
          <View style={[styles.lightAskMoon, { backgroundColor: color.accentWash }]}>
            <Moon size={44} strokeWidth={1.3} color={color.accent} />
          </View>
        </View>,
        copy.lightAsk.dark,
        { flexBody: true, subtitle: copy.lightAsk.subtitle, secondary: { label: copy.lightAsk.later, onPress: skip } },
      )
    }

    if (pg === 'warmth' || pg === 'brightness') {
      const warm = pg === 'warmth'
      const step = warm ? warmthStep : brightnessStep
      return renderQuestion(
        pg,
        <View style={styles.dialBody}>
          {/* Each step its own name (copy.warmth.steps, copy.brightness.steps). */}
          <DialWords text={(warm ? copy.warmth.steps : copy.brightness.steps)[step]!} reduced={whole} />
          <View style={styles.dialGap} />
          <LightDial
            kind={pg}
            label={copy[pg].label}
            stepLabels={copy[pg].steps}
            size={Math.round(Math.min(300, frameWidth - 24, height * 0.38))}
            step={step}
            reduced={whole}
            intro={!completedPages.current.has(pg)}
            onChange={(next) => {
              chime('tap', 0.4)
              if (warm) setWarmthStep(next)
              else setBrightnessStep(next)
            }}
          />
        </View>,
        copy[pg].button,
        { flexBody: true },
      )
    }

    if (pg === 'sound') {
      return renderQuestion(
        pg,
        ownSound ? (
          <View style={styles.dialBody}>
            <SoundBuilder value={ownSound} width={frameWidth} height={Math.round(height * 0.5)} reduced={whole} onChange={setOwnSound} />
          </View>
        ) : null,
        copy.sound.button,
        { flexBody: true, disabled: !ownSound || isSilentSound(ownSound), subtitle: copy.sound.subtitle },
      )
    }

    if (pg === 'noise' || pg === 'music') {
      // Like the busy-mind page: a picture that follows the finger, the step in words, one slider.
      const part = pg === 'noise' ? 'hum' : 'music'
      const ink = EXTRA_INK[part]
      const live = part === 'hum' ? liveHum : liveMusic
      const at = layerAt[part]
      const piano = pg === 'music' && Boolean(ownBase.classicalMotif)
      const Icon = pg === 'noise' ? AudioLines : piano ? Piano : Music2
      const stages = copy[pg].stages
      const pictureH = Math.round(Math.min(240, Math.max(170, height * 0.27)))
      return renderQuestion(
        pg,
        <View style={styles.mindBody}>
          <View style={[styles.mindCenter, { marginHorizontal: -(sideMargin + 4) }]}>
            {pg === 'noise' ? (
              <NoiseGrain amount={live} height={pictureH} reduced={reduced} ink={ink} />
            ) : (
              <ChordLines amount={live} height={pictureH} reduced={reduced} ink={ink} />
            )}
          </View>
          <View style={styles.mindSliderWrap}>
            {/* The step, and one line on what that much means for them. */}
            <View style={styles.layerReadout} accessibilityLiveRegion="polite">
              <Text style={[styles.mindStageReadout, { color: stepOf(at) === 0 ? color.ink3 : ink }]}>{stages[stepOf(at)]}</Text>
              <Text style={[styles.layerMeans, { color: color.ink2 }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                {copy[pg].means[stepOf(at)]}
              </Text>
            </View>
            <PillSlider
              fillColors={[rgba(ink, 0.14), rgba(ink, 0.34)]}
              value={at}
              liveValue={live}
              hideHeader
              label={pg === 'noise' ? copy.noise.label : piano ? copy.music.labelPiano : copy.music.label}
              onChange={(v) => {
                setLayerAt((l) => ({ ...l, [part]: v }))
                const step = stepOf(v)
                if (!ownSound || ownSound[part] === step) return
                chime('tap', 0.55)
                setOwnSound({ ...ownSound, [part]: step })
              }}
              valueLabel={(v) => stages[stepOf(v)]!}
              ticks={LAYER_TICKS}
              left={<Icon size={15} strokeWidth={1.7} color={color.ink3} />}
              right={<Icon size={17} strokeWidth={1.7} color={ink} />}
            />
          </View>
        </View>,
        copy[pg].button,
        {
          flexBody: true,
          title: piano ? copy.music.titlePiano : undefined,
          disabled: !ownSound || isSilentSound(ownSound),
        },
      )
    }

    if (pg === 'bedtime') {
      return renderQuestion(
        'bedtime',
        <SleepAround
          schedule={schedule}
          giveOrTake="hidden"
          showAroundLabel={false}
          onChange={(patch) => {
            chime('tap', 0.45)
            bedtimeTouched.current = true
            setSchedule({ ...patch, enabled: true })
          }}
        />,
        copy.bedtime.button,
        { centered: true },
      )
    }

    if (pg === 'mind') {
      return renderQuestion(
        'mind',
        <View style={styles.mindBody}>
          <View style={[styles.mindCenter, { marginHorizontal: -(sideMargin + 4) }]}>
            <MindTangle
              busy={profile.mind}
              busyValue={liveMind}
              reduced={reduced}
              height={Math.round(Math.min(240, Math.max(170, height * 0.27)))}
            />
          </View>
          <View style={styles.mindSliderWrap}>
            <AnimatedText style={[styles.mindStageReadout, mindStageTextStyle]} accessibilityLiveRegion="polite">
              {mindStage(profile.mind)}
            </AnimatedText>
            <PillSlider
              fillColors={[MIND_CALM_FILL, MIND_BUSY_FILL]}
              value={profile.mind}
              liveValue={liveMind}
              hideHeader
              label={copy.mind.label}
              onChange={(v) => {
                if (mindStage(v) !== mindStage(profile.mind)) chime('tap', 0.55)
                update({ mind: v })
              }}
              valueLabel={mindStage}
              ticks={MIND_TICKS}
              left={<Moon size={16} strokeWidth={1.7} color={color.ink2} />}
              right={<Waves size={17} strokeWidth={1.7} color={color.accent} />}
            />
          </View>
        </View>,
        copy.mind.button,
        { flexBody: true },
      )
    }

    if (pg === 'habits') {
      return renderQuestion(
        'habits',
        <View style={styles.habitList}>
          {PHONE_HABITS.map((h) => {
            const on = profile.habits.includes(h)
            const Icon = HABIT_ICON[h]
            return (
              <Pressable
                key={h}
                onPress={() => toggleHabit(h)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={copy.habits.habits[h]}
                style={({ pressed }) => [{ transform: [{ scale: pressed ? 0.985 : 1 }] }]}
              >
                <GlassSurface
                  variant="pill"
                  radius={18}
                  accent={on}
                  tint={on ? 'rgba(194, 161, 95, 0.24)' : undefined}
                  interactive
                  style={[
                    styles.habitRow,
                    on ? styles.habitRowSelected : null,
                  ]}
                >
                  <Icon size={19} strokeWidth={1.75} color={on ? color.accent : color.ink2} />
                  <Text
                    style={[styles.habitText, { color: on ? color.ink : color.ink2 }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.85}
                  >
                    {copy.habits.habits[h]}
                  </Text>
                  <View
                    style={[
                      styles.check,
                      on
                        ? { backgroundColor: color.accent, borderColor: color.accent }
                        : { borderColor: color.lineStrong, backgroundColor: 'transparent' },
                    ]}
                  >
                    {on ? <Check size={14} strokeWidth={2.6} color={color.accentInk} /> : null}
                  </View>
                </GlassSurface>
              </Pressable>
            )
          })}
        </View>,
        profile.habits.length > 0 ? copy.habits.button : copy.habits.none,
        { subtitle: copy.habits.note, centered: true },
      )
    }

    return (
      <NightArc
        profile={profile}
        whole={whole}
        reduced={reduced}
        unlocked={unlocked}
        onStep={setNightStep}
        onCue={chime}
        // Their own sound stays: the finale's sound beat is only for the one Inverna matched them.
        onSound={(id) => {
          if (!soundKept) setTourSound(id)
        }}
        onEnterPlay={() => finish({ withPhrase: true })}
        flight={flight}
      />
    )
  }

  return (
    <View
      style={[StyleSheet.absoluteFill, styles.overlayRoot]}
      pointerEvents={handingOff ? 'none' : 'auto'}
      // Play is laid out underneath: VoiceOver reads only onboarding until it hands off.
      accessibilityViewIsModal={!handingOff}
    >
      {/* Opaque black base + living night scene (fades out during handoff to reveal Play's scene). */}
      <Animated.View style={[StyleSheet.absoluteFill, styles.surface, surfaceStyle]} pointerEvents="none">
        <Animated.View style={[StyleSheet.absoluteFill, flightStyle]}>
          {/* The questions wash their light in everywhere at once; on the recap their own scene comes as
              Play's front of light from the top, answering what they told us. */}
          <AmbientBackdrop
            presetId={ownScene ? undefined : tourSound}
            mix={ownScene}
            tint={tint}
            reveal={reveal}
            wash={page !== 'recap' && page !== 'night'}
          />
        </Animated.View>
      </Animated.View>

      {/* Main onboarding chrome & pages (clears before "See you tonight" hands off to Play). */}
      <Animated.View style={[StyleSheet.absoluteFill, chromeStyle]}>
        <EdgeSwipeBack onBack={back} enabled={canGoBack && !handingOff}>
          <View
            style={[
              styles.frame,
              { paddingTop: insets.top + STEP_DOT.topPad, paddingBottom: Math.max(insets.bottom, 16) + 8, paddingHorizontal: sideMargin + 4 },
            ]}
          >
            {/* Fixed 44pt top bar: 3 dots during setup only; clean unencumbered stage on the finale. */}
            <Animated.View style={[styles.top, topBarStyle]} pointerEvents={showTopChrome ? 'box-none' : 'none'}>
              <View style={styles.topLeft}>
                {/* Back and the dots come and go with the pages' own fade, never popping in. */}
                {canGoBack ? (
                  <Animated.View entering={reduced ? undefined : SETUP_CHROME_IN} exiting={reduced ? undefined : SETUP_CHROME_OUT}>
                    <GlassButton onPress={back} label={copy.back}>
                      <ChevronLeft size={21} strokeWidth={1.9} color={color.ink} style={{ marginLeft: -2 }} />
                    </GlassButton>
                  </Animated.View>
                ) : null}
              </View>

              <View style={styles.topCenter} pointerEvents="none">
                {inSetup ? (
                  <Animated.View
                    // From the ready page the drops have already become these dots: they're simply there.
                    entering={reduced || arrivedFrom === 'ready' ? undefined : SETUP_CHROME_IN}
                    exiting={reduced ? undefined : SETUP_CHROME_OUT}
                    style={styles.dots}
                    accessibilityLabel={`Step ${safeIndex - SETUP_START + 1} of ${setupPages.length}`}
                  >
                    {setupPages.map((p, i) => (
                      <StepDot key={p} active={i === safeIndex - SETUP_START} accent={color.accent} reduced={reduced} />
                    ))}
                  </Animated.View>
                ) : null}
              </View>

              <View style={styles.topRight}>
                {page !== 'night' ? (
                  <Pressable
                    onPress={skip}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={copy.skipLabel}
                    style={({ pressed }) => [{ opacity: pressed ? 0.75 : 1 }]}
                  >
                    <GlassSurface variant="pill" radius={999} interactive style={styles.skipPill}>
                      <Text style={[styles.skipText, { color: color.ink2 }]} numberOfLines={1}>
                        {copy.skip}
                      </Text>
                    </GlassSurface>
                  </Pressable>
                ) : null}
                <GlassButton onPress={toggleMuted} label={muted ? copy.unmute : copy.mute}>
                  {muted ? (
                    <VolumeX size={18} strokeWidth={1.8} color={color.ink3} />
                  ) : (
                    <Volume2 size={18} strokeWidth={1.8} color={color.ink} />
                  )}
                </GlassButton>
              </View>
            </Animated.View>

            {/* Unchanging full-height stage: every page crossfades cleanly in place without shifting height. */}
            <View style={styles.stage}>
              {(leaving && leaving !== page ? [leaving, page] : [page]).map((pg) => (
                <PageLayer
                  key={pg}
                  leaving={pg !== page}
                  animateEnter={hasTurned && pg === page}
                  holdOnLeave={pg === 'ready'}
                  reduced={reduced}
                  onGone={() => setLeaving((l) => (l === pg ? null : l))}
                >
                  {renderPage(pg)}
                </PageLayer>
              ))}
            </View>
          </View>
        </EdgeSwipeBack>
      </Animated.View>

      {/* "See you tonight": locked at Play's exact hero position, arriving only after chrome has cleared. */}
      {showSeeYouTonight ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.seeYouLayer, { top: targetHeroY, paddingHorizontal: sideMargin + 12 }, phraseStyle]}
        >
          <Text
            style={[styles.seeYouText, { color: color.ink, fontSize: targetHeroFont }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            // The same as Play's own line, which takes its place.
            maxFontSizeMultiplier={1}
          >
            {copy.night.seeYouTonight}
          </Text>
        </Animated.View>
      ) : null}
    </View>
  )
}

/**
 * Scrolls only when its content doesn't fit, so the bedtime wheel and the
 * sliders keep their own gestures on a normal screen.
 */
function FitScroll({
  contentContainerStyle,
  children,
}: {
  contentContainerStyle: StyleProp<ViewStyle>
  children: ReactNode
}) {
  const [box, setBox] = useState(0)
  const [content, setContent] = useState(0)
  return (
    <ScrollView
      bounces={false}
      scrollEnabled={content > box + 1}
      showsVerticalScrollIndicator={content > box + 1}
      keyboardShouldPersistTaps="handled"
      onLayout={(e) => setBox(e.nativeEvent.layout.height)}
      onContentSizeChange={(_, h) => setContent(h)}
      contentContainerStyle={contentContainerStyle}
    >
      {children}
    </ScrollView>
  )
}

/** A round glass button for the top bar (back, mute), like the system's own. */
function GlassButton({ onPress, label, children }: { onPress: () => void; label: string; children: ReactNode }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [{ transform: [{ scale: pressed ? 0.92 : 1 }] }]}
    >
      <GlassSurface variant="pill" radius={20} interactive style={styles.glassBtn}>
        {children}
      </GlassSurface>
    </Pressable>
  )
}

/** Progress: the active dot is a pill that slides between steps. */
function StepDot({ active, accent, reduced }: { active: boolean; accent: string; reduced: boolean }) {
  const target = active ? STEP_DOT.pillWidth : STEP_DOT.width
  const w = useSharedValue(target)
  useEffect(() => {
    w.set(reduced ? target : withTiming(target, { duration: 360, easing: EASE_OUT, reduceMotion: ReduceMotion.System }))
  }, [target, reduced, w])
  const style = useAnimatedStyle(() => ({ width: w.get() }))
  return <Animated.View style={[styles.dot, { backgroundColor: active ? accent : STEP_DOT.ink }, style]} />
}

const styles = StyleSheet.create({
  overlayRoot: {
    zIndex: 50,
  },
  surface: {
    backgroundColor: '#000000',
  },
  frame: {
    flex: 1,
    width: '100%',
    maxWidth: FRAME_MAX_WIDTH,
    alignSelf: 'center',
  },
  top: {
    height: STEP_DOT.barHeight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topLeft: {
    width: 44,
    flexDirection: 'row',
    alignItems: 'center',
  },
  topCenter: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topRight: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
  },
  glassBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipPill: {
    height: 40,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  skipText: {
    fontSize: 14,
    fontWeight: '500',
  },
  dots: {
    flexDirection: 'row',
    gap: STEP_DOT.gap,
    alignItems: 'center',
  },
  dot: {
    height: STEP_DOT.height,
    borderRadius: STEP_DOT.height / 2,
  },
  stage: {
    flex: 1,
    overflow: 'visible',
  },
  pageLayer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    overflow: 'visible',
  },
  questionFrame: {
    flex: 1,
  },
  titleBox: {
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: 8,
  },
  title: {
    fontSize: 28,
    fontWeight: '600',
    letterSpacing: -0.55,
    lineHeight: 35,
    textAlign: 'center',
  },
  questionSub: {
    fontSize: 14,
    fontWeight: '400',
    letterSpacing: 0.05,
    textAlign: 'center',
  },
  questionBody: {
    flex: 1,
    overflow: 'visible',
  },
  flexBody: {
    flex: 1,
    overflow: 'visible',
  },
  dialBody: {
    flex: 1,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
  },
  // The same room as between the sound page's name and its lenses.
  dialGap: {
    height: 26,
  },
  mindBody: {
    flex: 1,
    overflow: 'visible',
  },
  mindCenter: {
    flex: 1,
    justifyContent: 'center',
  },
  mindSliderWrap: {
    paddingBottom: 20,
    gap: 12,
  },
  mindStageReadout: {
    fontSize: 16,
    fontWeight: '500',
    letterSpacing: -0.1,
    textAlign: 'center',
  },
  layerReadout: { gap: 3 },
  layerMeans: { fontSize: 14.5, lineHeight: 19, textAlign: 'center' },
  questionScroll: {
    flexGrow: 1,
    paddingTop: 12,
    paddingBottom: 22,
    justifyContent: 'flex-end',
  },
  questionScrollCenter: {
    justifyContent: 'center',
  },
  habitList: {
    gap: 10,
  },
  habitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 14,
    height: 54,
  },
  habitRowSelected: {
    borderColor: 'rgba(224, 196, 138, 0.42)',
  },
  habitText: {
    flex: 1,
    fontSize: 15,
    fontWeight: '500',
  },
  check: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 12,
    minHeight: 62,
  },
  footerTwo: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 8,
  },
  lightAskMoon: {
    width: 120,
    height: 120,
    borderRadius: 60,
    alignItems: 'center',
    justifyContent: 'center',
  },
  seeYouLayer: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  seeYouText: {
    fontWeight: '300',
    letterSpacing: -0.6,
    textAlign: 'center',
  },
})
