import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  AccessibilityInfo,
  AppState,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native'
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
  BookOpen,
  Check,
  ChevronLeft,
  Ellipsis,
  Film,
  Gamepad2,
  Headphones,
  Moon,
  Newspaper,
  Volume2,
  VolumeX,
  Waves,
} from 'lucide-react-native'
import type { CueName } from '@/core/sound/engine'
import { nightKey } from '@/core/night'
import { onboardingLightArc, type OnboardingPage } from '@/core/onboarding'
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
import { easeLightPreview, releaseLightPreview, resetLightPreview } from '@/ui/state/lightPreview'
import { useSettings } from '@/ui/state/settings'
import { CUES_READY_ONBOARDING_S, useSound } from '@/ui/state/sound'
import { useIsUnlocked } from '@/ui/state/unlock'
import { AmbientBackdrop, type BackdropLayer, type BackdropReveal } from './AmbientBackdrop'
import { useOnboardingOverlay } from './arrival'
import { Button, FRAME_MAX_WIDTH, PillSlider } from './controls'
import { ownLines } from './lines'
import { GlassSurface } from './Glass'
import { useReducedMotion, useResponsiveLayout } from './hooks'
import { EASE_OUT, EdgeSwipeBack, TITLE_MAX_SCALE } from './motion'
import { MIND_BUSY, MIND_CALM, MIND_MID, MindTangle } from './MindTangle'
import { matchedSound, NightArc } from './NightArc'
import { ReadyBridge, RecapBridge } from './OnboardingBridges'
import { SleepAround } from './SleepAround'
import { holdPrompts } from './promptGate'
import { WelcomeArc } from './WelcomeArc'

/** The welcome, a bridge in, the three questions, a bridge out, the finale. */
const PAGES: readonly OnboardingPage[] = ['intro', 'ready', 'bedtime', 'mind', 'habits', 'recap', 'night']
/** The three setup questions (3 progress dots); the welcome, the bridges and the finale carry no stepper. */
const SETUP_START = 2
const SETUP_END = 5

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
  reduced,
  onGone,
  children,
}: {
  leaving: boolean
  animateEnter: boolean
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
    shift.set(withTiming(-6, { duration: 210, easing: EASE_OUT, reduceMotion: ReduceMotion.System }))
    const t = setTimeout(() => onGoneRef.current(), 220)
    return () => clearTimeout(t)
  }, [leaving, reduced, opacity, shift])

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
  const { fontScale } = useWindowDimensions()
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

  const setupPages: readonly OnboardingPage[] = PAGES.slice(SETUP_START, SETUP_END)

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

  /** Live UI-thread mind busyness so MindTangle morphs at native 120fps directly under the finger. */
  const liveMind = useSharedValue(profile.mind)

  const finishingRef = useRef(false)
  const bedtimeTouched = useRef(false)
  /** What each page starts with, so Skip can put back whatever was changed on it. */
  const start = useRef({ profile, schedule })
  /** Pages left with Skip: their answers stay Inverna's defaults, not theirs. */
  const skipped = useRef(new Set<OnboardingPage>())
  const completedPages = useRef(new Set<OnboardingPage>())
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])

  const safeIndex = Math.min(index, PAGES.length - 1)
  const page = PAGES[safeIndex]!
  const inSetup = safeIndex >= SETUP_START && safeIndex < SETUP_END
  /** Back is there on the questions and on the recap (to change an answer); not on the way in. */
  const canGoBack = inSetup || page === 'recap'

  const [screenReader, setScreenReader] = useState(false)
  const whole = reduced || screenReader

  useEffect(() => {
    if (Platform.OS === 'web') return
    let live = true
    void AccessibilityInfo.isScreenReaderEnabled().then((on) => {
      if (live && on) setScreenReader(true)
    })
    return () => {
      live = false
    }
  }, [])

  useEffect(
    () => () => {
      timers.current.forEach(clearTimeout)
      if (!finishingRef.current) resetLightPreview()
    },
    [],
  )

  const later = (ms: number, fn: () => void) => {
    const id = setTimeout(fn, ms)
    timers.current.push(id)
    return id
  }

  useEffect(() => {
    if (whole) setWorldLit(true)
  }, [whole])

  // --- Sound: silence first, then rain building drop by drop, through the sound store ---
  useEffect(() => {
    if (finishingRef.current || muted || rainStage === 0) return
    const st = useSound.getState()
    const level = RAIN_LEVELS[rainStage]
    if (!st.playing || st.presetId !== tourSound) {
      st.playPreset(tourSound, 0, { fadeIn: rainStage === 1 ? 4.2 : 2.6, level })
    } else {
      st.setLevel(level, rainStage === 3 ? 3.8 : 2.6)
    }
  }, [muted, rainStage, tourSound])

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
    tap()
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

  // --- Evening light arc: onboarding owns the screen light so 1 AM opens crisp neutral ---
  const lightInitializedRef = useRef(false)
  useEffect(() => {
    if (finishingRef.current) return
    if (page === 'intro') {
      // Instant on first mount so a late-night install never flashes sepia before clearing.
      const ms = lightInitializedRef.current ? 700 : 0
      lightInitializedRef.current = true
      easeLightPreview({ ...onboardingLightArc('intro'), ownership: 1 }, ms)
      return
    }
    lightInitializedRef.current = true
    if (page === 'night') {
      const sub = Math.min(1, nightStep)
      easeLightPreview({ ...onboardingLightArc('night', sub), ownership: 1 }, sub === 1 ? 2000 : 1000)
      return
    }
    easeLightPreview({ ...onboardingLightArc(page), ownership: 1 }, 1100)
  }, [page, nightStep])

  // --- Gentle acoustic intimacy during the 3 questions, crystal clear on intro & finale ---
  useEffect(() => {
    if (finishingRef.current) return
    const tucked = page === 'bedtime' || page === 'mind' || page === 'habits' || page === 'recap'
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
      (safeIndex > PAGES.indexOf('bedtime') && !skipped.current.has('bedtime')) || bedtimeTouched.current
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
    })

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

    later(820, () => {
      useOnboardingOverlay.getState().beginHandoff(true)
      surfaceOpacity.set(
        withTiming(0, { duration: 1650, easing: Easing.bezier(0.25, 0.1, 0.25, 1), reduceMotion: ReduceMotion.System }),
      )
    })

    later(3150, () => {
      useOnboardingOverlay.getState().finishHandoff(2250)
    })
  }

  // Calm, double-tap-guarded page turns.
  const lastTurnRef = useRef(0)
  const go = (toIdx: number, { quiet = false }: { quiet?: boolean } = {}) => {
    const now = Date.now()
    if (now - lastTurnRef.current < 500) return false
    lastTurnRef.current = now
    if (!quiet) tap()
    const target = Math.max(0, Math.min(PAGES.length - 1, toIdx))
    if (target === safeIndex) return false
    if (target > safeIndex) completedPages.current.add(page)
    if (!quiet) chime('tap', 0.48)
    setHasTurned(true)
    if (!reduced) setLeaving(page)
    setIndex(target)
    return true
  }
  const next = () => {
    skipped.current.delete(page)
    if (safeIndex === PAGES.length - 1) finish({ withPhrase: true })
    else go(safeIndex + 1)
  }
  /** Skip passes this page only: anything changed on it goes back to the default, and the rest carries on. */
  const skip = () => {
    if (!go(safeIndex + 1)) return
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
    } else if (page === 'recap') {
      // Their sound arrives as the recap finishes; skipped early, it still comes with them.
      setTourSound(matchedSound(profile, unlocked))
    }
  }

  const toggleHabit = (h: PhoneHabit) => {
    tap()
    chime(profile.habits.includes(h) ? 'undo' : 'place', 0.58)
    update({ habits: profile.habits.includes(h) ? profile.habits.filter((x) => x !== h) : [...profile.habits, h] })
  }

  // One cohesive rain scene through setup; switches cleanly to their own matched sound on the finale.
  // The rain's scene until the recap; there their own sound arrives and the scene follows it.
  const scene = tourSound
  // Back before the recap: the rain again, until the recap brings theirs back with any changed answers.
  const beforeRecap = PAGES.indexOf(page) < PAGES.indexOf('recap')
  useEffect(() => {
    if (beforeRecap) setTourSound(TOUR_SOUND)
  }, [beforeRecap])
  const mindStage = (p: number) => copy.mind.stages[Math.min(copy.mind.stages.length - 1, Math.floor(p * copy.mind.stages.length))]!
  const titleTop = Math.round(height * 0.032)
  const titleBoxH = TITLE_BOX * Math.min(TITLE_MAX_SCALE, Math.max(1, fontScale))

  const targetHeroY = heroY ?? Math.round(insets.top + (isCompact ? 34 : 52))
  const targetHeroFont = heroFontSize || (isCompact ? 28 : 32)

  /** Shared layout for the 3 setup question pages: centred harmony, consistent rhythm, bottom glass CTA. */
  const renderQuestion = (
    pg: 'bedtime' | 'mind' | 'habits',
    body: ReactNode,
    buttonLabel: string,
    opts?: { subtitle?: string; bleed?: boolean; centered?: boolean; flexBody?: boolean },
  ) => (
    <View style={styles.questionFrame}>
      <View style={[styles.titleBox, { marginTop: titleTop, minHeight: titleBoxH }]}>
        <Text
          {...ownLines(copy[pg].title)}
          style={[styles.title, { color: color.ink }]}
          accessibilityRole="header"
          maxFontSizeMultiplier={TITLE_MAX_SCALE}
        >
          {copy[pg].title}
        </Text>
        {opts?.subtitle ? <Text style={[styles.questionSub, { color: color.ink3 }]}>{opts.subtitle}</Text> : null}
      </View>
      <View style={styles.questionBody}>
        {opts?.flexBody ? (
          <View style={styles.flexBody}>{body}</View>
        ) : (
          <FitScroll
            bleed={opts?.bleed}
            contentContainerStyle={[styles.questionScroll, opts?.centered ? styles.questionScrollCenter : null]}
          >
            {body}
          </FitScroll>
        )}
      </View>
      <View style={styles.footer}>
        <Button variant="primary" block onPress={next}>
          {buttonLabel}
        </Button>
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
        />
      )
    }

    if (pg === 'ready') {
      return <ReadyBridge reduced={whole} onCue={chime} onReady={() => go(PAGES.indexOf('bedtime'))} />
    }

    if (pg === 'recap') {
      return (
        <RecapBridge
          profile={profile}
          schedule={schedule}
          reduced={whole}
          onCue={chime}
          onShaped={() => setTourSound(matchedSound(profile, unlocked))}
          onDone={() => go(PAGES.indexOf('night'))}
        />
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
            <Animated.Text style={[styles.mindStageReadout, mindStageTextStyle]} accessibilityLiveRegion="polite">
              {mindStage(profile.mind)}
            </Animated.Text>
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
        onSound={setTourSound}
        onEnterPlay={() => finish({ withPhrase: true })}
        flight={flight}
      />
    )
  }

  return (
    <View style={[StyleSheet.absoluteFill, styles.overlayRoot]} pointerEvents={handingOff ? 'none' : 'auto'}>
      {/* Opaque black base + living night scene (fades out during handoff to reveal Play's scene). */}
      <Animated.View style={[StyleSheet.absoluteFill, styles.surface, surfaceStyle]} pointerEvents="none">
        <Animated.View style={[StyleSheet.absoluteFill, flightStyle]}>
          {/* The questions wash their light in everywhere at once; on the recap their own scene comes as
              Play's front of light from the top, answering what they told us. */}
          <AmbientBackdrop presetId={scene} reveal={reveal} wash={page !== 'recap' && page !== 'night'} />
        </Animated.View>
      </Animated.View>

      {/* Main onboarding chrome & pages (clears before "See you tonight" hands off to Play). */}
      <Animated.View style={[StyleSheet.absoluteFill, chromeStyle]}>
        <EdgeSwipeBack onBack={() => go(safeIndex - 1)} enabled={canGoBack && !handingOff}>
          <View
            style={[
              styles.frame,
              { paddingTop: insets.top + 6, paddingBottom: Math.max(insets.bottom, 16) + 8, paddingHorizontal: sideMargin + 4 },
            ]}
          >
            {/* Fixed 44pt top bar: 3 dots during setup only; clean unencumbered stage on the finale. */}
            <Animated.View style={[styles.top, topBarStyle]} pointerEvents={showTopChrome ? 'box-none' : 'none'}>
              <View style={styles.topLeft}>
                {/* Back and the dots come and go with the pages' own fade, never popping in. */}
                {canGoBack ? (
                  <Animated.View entering={reduced ? undefined : SETUP_CHROME_IN} exiting={reduced ? undefined : SETUP_CHROME_OUT}>
                    <GlassButton onPress={() => go(safeIndex - 1)} label={copy.back}>
                      <ChevronLeft size={21} strokeWidth={1.9} color={color.ink} style={{ marginLeft: -2 }} />
                    </GlassButton>
                  </Animated.View>
                ) : null}
              </View>

              <View style={styles.topCenter} pointerEvents="none">
                {inSetup ? (
                  <Animated.View
                    entering={reduced ? undefined : SETUP_CHROME_IN}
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
  bleed = false,
  contentContainerStyle,
  children,
}: {
  bleed?: boolean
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
      style={bleed ? { overflow: 'visible' } : undefined}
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
  const w = useSharedValue(active ? 18 : 6)
  useEffect(() => {
    w.set(reduced ? (active ? 18 : 6) : withTiming(active ? 18 : 6, { duration: 360, easing: EASE_OUT, reduceMotion: ReduceMotion.System }))
  }, [active, reduced, w])
  const style = useAnimatedStyle(() => ({ width: w.get() }))
  return <Animated.View style={[styles.dot, { backgroundColor: active ? accent : 'rgba(255,255,255,0.26)' }, style]} />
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
    height: 44,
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
    gap: 6,
    alignItems: 'center',
  },
  dot: {
    height: 5,
    borderRadius: 2.5,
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
