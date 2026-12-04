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
import { easeLightPreview } from '@/ui/state/lightPreview'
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
import { MindTangle } from './MindTangle'
import { NightArc } from './NightArc'
import { SETTLED as SETTLED_MUFFLE, SinkIn, sunkScene } from './SinkIn'
import { SleepAround } from './SleepAround'
import { holdPrompts } from './promptGate'
import { WelcomeArc } from './WelcomeArc'

const PAGES: readonly OnboardingPage[] = ['intro', 'sink', 'bedtime', 'mind', 'habits', 'night']
/** Setup questions begin at bedtime: before it are the welcome and the way down into the water (SinkIn). */
const SETUP_START = 2

/**
 * Onboarding's sound: rain, free, built drop by drop from their taps. On the
 * last page their own sleep sound takes over (NightArc), and that one is
 * carried into the app.
 */
const TOUR_SOUND = 'theta-rain'

/**
 * Each page has its own atmosphere, so the evening changes as they go. It
 * washes in everywhere at once (`wash`), not as the Sounds tab's ring from the
 * dial: nothing was picked, the evening just moves on. On the last page the
 * scene is their own sound's, and it arrives as the Sounds tab's front of
 * light from the top: there, it answers the sound they'll fall asleep to.
 */
const PAGE_SCENE: Record<OnboardingPage, string> = {
  intro: 'theta-rain',
  // The deep they sink into is the first question's.
  sink: 'low-tide',
  bedtime: 'low-tide',
  mind: 'hearth',
  habits: 'mist-pine',
  night: 'theta-rain',
}
/** A page's scene starts washing in once the page itself has finished arriving. */
const SCENE_AFTER_TURN_MS = 700
const SINK_SCENE_AFTER_MS = 300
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

/** The busy-mind slider's fill runs from the calm thread colour to the busy one. */
const MIND_CALM_FILL = 'rgba(143, 176, 255, 0.20)'
const MIND_BUSY_FILL = 'rgba(242, 148, 74, 0.46)'

/** Fixed title box for question pages so titles sit at the exact same height across bedtime, mind & habits. */
const TITLE_BOX = 76

/**
 * Glitch-free sequential page crossfade:
 * - Outgoing page fades out cleanly in 220ms and unmounts BEFORE the incoming page fades in.
 * - Zero `scale` transform on pages containing iOS 26 Liquid Glass (`GlassSurface`), preventing
 *   UIVisualEffectView resampling glitches during transitions.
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

  // Entrance runs once on mount, right after outgoing clears (220ms).
  useEffect(() => {
    if (!animateEnter || reduced) return
    opacity.set(withDelay(220, withTiming(1, { duration: 420, easing: EASE_OUT, reduceMotion: ReduceMotion.System })))
    shift.set(withDelay(220, withTiming(0, { duration: 420, easing: EASE_OUT, reduceMotion: ReduceMotion.System })))
    // Mount only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Exit runs cleanly in 220ms before the next layer arrives (no overlapping GlassView layers).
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
 * Every page occupies the exact same fixed 3-zone frame:
 * 1. Top bar (44pt, fixed — zero overlap between dots, Skip & Mute).
 * 2. Full-height stage (`flex: 1`) where each page crossfades in place without shifting layout.
 * 3. Consistent bottom thumb zone inside each page (62pt min height) for prompts & primary buttons.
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

  const setupPages: readonly OnboardingPage[] = PAGES.slice(SETUP_START)

  const [index, setIndex] = useState(0)
  const [leaving, setLeaving] = useState<OnboardingPage | null>(null)
  const [hasTurned, setHasTurned] = useState(false)
  const [profile, setProfile] = useState<SleepProfile>(savedProfile ?? { ...EMPTY_PROFILE, volume })
  const [answered, setAnswered] = useState(Boolean(savedProfile))
  const [muted, setMuted] = useState(false)
  const [worldLit, setWorldLit] = useState(false)
  const [rainStage, setRainStage] = useState<0 | 1 | 2 | 3>(0)
  const [nightStep, setNightStep] = useState(0)
  /** What plays: the rain, then their own sound on the last page. The scene stays the rain. */
  const [tourSound, setTourSound] = useState(TOUR_SOUND)
  const [handingOff, setHandingOff] = useState(false)
  const [showSeeYouTonight, setShowSeeYouTonight] = useState(false)

  const finishingRef = useRef(false)
  const bedtimeTouched = useRef(false)
  const completedPages = useRef(new Set<OnboardingPage>())
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])

  const safeIndex = Math.min(index, PAGES.length - 1)
  const page = PAGES[safeIndex]!
  const inSetup = safeIndex >= SETUP_START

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

  // --- Sound: silence first, then the rain, a level per line, through the sound store ---
  // One effect for every way the level changes: a new line, or unmuting.
  useEffect(() => {
    if (finishingRef.current || muted || rainStage === 0) return
    const st = useSound.getState()
    const level = RAIN_LEVELS[rainStage]
    if (!st.playing || st.presetId !== tourSound) {
      // A new sound while one plays crossfades into it.
      st.playPreset(tourSound, 0, { fadeIn: rainStage === 1 ? 4.5 : 3, level })
    } else {
      st.setLevel(level, rainStage === 3 ? 4.2 : 2.8)
    }
  }, [muted, rainStage, tourSound])

  // Every tap and page turn here has a sound: keep them ready to play at once
  // while onboarding is open (bounded; let go when it closes).
  useEffect(() => {
    const { keepCuesReady } = useSound.getState()
    keepCuesReady(CUES_READY_ONBOARDING_S)
    return () => keepCuesReady(0)
  }, [])

  // Locking the phone mid-onboarding: rain keeps going with the usual fade so it never plays all night by accident.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next !== 'background' || finishingRef.current) return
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
  /** The in-breath, 0..1: the field and glow brighten toward whole as they pull. */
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
  /** Even by default, so drops and mist gather rather than arriving at once; the breath's light can burst instead. */
  const revealLayers = (levels: Partial<Record<BackdropLayer, number>>, ms: number, easing: EasingFunction | EasingFunctionFactory = Easing.inOut(Easing.sin)) => {
    for (const key of Object.keys(levels) as BackdropLayer[]) {
      const to = levels[key] ?? 0
      layers[key].set(whole || ms <= 0 ? to : withTiming(to, { duration: ms, easing, reduceMotion: ReduceMotion.System }))
    }
  }
  const revealLayersRef = useRef(revealLayers)
  revealLayersRef.current = revealLayers
  useEffect(() => {
    if (worldLit) revealLayersRef.current({ particles: 1, field: 1, glow: 1, rings: 1 }, 2400, Easing.bezier(0.22, 1, 0.36, 1))
  }, [worldLit])

  // Smooth fade for the top bar so it never snaps in harshly during the opening.
  // Nothing over the way down; then the questions' bar fades in.
  const showTopChrome = page !== 'sink' && (page !== 'intro' || worldLit || rainStage > 0 || whole)
  const topBarOpacity = useSharedValue(showTopChrome ? 1 : 0)
  useEffect(() => {
    topBarOpacity.set(
      reduced
        ? showTopChrome
          ? 1
          : 0
        : withTiming(showTopChrome ? 1 : 0, { duration: 600, easing: EASE_OUT, reduceMotion: ReduceMotion.System }),
    )
  }, [showTopChrome, reduced, topBarOpacity])
  const topBarStyle = useAnimatedStyle(() => ({ opacity: topBarOpacity.get() }))

  // --- Evening light arc across pages ---
  useEffect(() => {
    if (finishingRef.current) return
    if (page === 'intro') {
      easeLightPreview(onboardingLightArc('intro'), 800)
      return
    }
    if (page === 'night') {
      // The light beat (1) is the one they should see: a slower, deeper warming.
      const sub = Math.min(1, nightStep)
      easeLightPreview(onboardingLightArc('night', sub), sub === 1 ? 2200 : 1400)
      return
    }
    // On the way down it warms slowly, all the way to the first question's light.
    easeLightPreview(onboardingLightArc(page), page === 'sink' ? 4000 : 1200)
  }, [page, nightStep])

  // --- Under the water: muffled going down (SinkIn), a little through the questions, clear again at the end ---
  useEffect(() => {
    if (finishingRef.current || page === 'sink') return
    const deep = page === 'bedtime' || page === 'mind' || page === 'habits'
    useSound.getState().setMuffle(deep ? SETTLED_MUFFLE : 0, 1.5)
  }, [page])
  useEffect(() => () => useSound.getState().setMuffle(0, 0.8), [])

  // --- Handoff animations ("See you tonight" locked in place, surface dissolves into Play) ---
  const surfaceOpacity = useSharedValue(1)
  const chromeOpacity = useSharedValue(1)
  const phraseOpacity = useSharedValue(0)
  const surfaceStyle = useAnimatedStyle(() => ({ opacity: surfaceOpacity.get() }))
  // The way down moves the scene itself (SinkIn): 0 and 2 both leave it as it is.
  const sinkDepth = useSharedValue(0)
  const { height: screenH } = useWindowDimensions()
  const sinkStyle = useAnimatedStyle(() => sunkScene(sinkDepth.get(), screenH))
  /** 0..1 through the last page's flight (NightArc drives it). */
  const flight = useSharedValue(0)
  const flightStyle = useAnimatedStyle(() => ({
    // Toward the island at the top, so the light that rises into it at the end is still where it was.
    transformOrigin: '50% 4%',
    transform: [{ scale: 1 + 0.24 * flight.get() }],
  }))
  const chromeStyle = useAnimatedStyle(() => ({ opacity: chromeOpacity.get() }))
  const phraseStyle = useAnimatedStyle(() => ({ opacity: phraseOpacity.get() }))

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
      // Over ~4 seconds, the rain rises gently to their volume.
      st.setVolume(st.volume, 4)
    }

    // Over ~4 seconds, the night light eases back to their real adaptive/manual light.
    easeLightPreview({ warmth: 0, dim: 0 }, withPhrase && !reduced ? 4000 : 1200)

    const final = { ...profile, volume: st.volume }
    holdPrompts(5500)
    const sawBedtime = safeIndex > PAGES.indexOf('bedtime') || bedtimeTouched.current
    set({
      onboarded: true,
      onboardedNight: nightKey(new Date()),
      bedtimeDefault: !sawBedtime,
      // They already experienced the pull-down breath in onboarding, so Play doesn't prompt it again.
      ...(worldLit ? { breathTried: true } : null),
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

    // Full "See you tonight" handoff — serene, unhurried emergence of Play:
    setShowSeeYouTonight(true)
    chromeOpacity.set(withTiming(0, { duration: 680, easing: EASE_OUT, reduceMotion: ReduceMotion.System }))
    phraseOpacity.set(withTiming(1, { duration: 840, easing: EASE_OUT, reduceMotion: ReduceMotion.System }))

    later(820, () => {
      useOnboardingOverlay.getState().beginHandoff(true)
      surfaceOpacity.set(
        withTiming(0, { duration: 1650, easing: Easing.bezier(0.25, 0.1, 0.25, 1), reduceMotion: ReduceMotion.System }),
      )
    })

    // Onboarding unmounts here; the phrase stays on Play a little longer (5.4 s in all).
    later(3150, () => {
      useOnboardingOverlay.getState().finishHandoff(2250)
    })
  }

  // Calm, double-tap-guarded page turns (~750ms).
  const lastTurnRef = useRef(0)
  /** `quiet`: a turn they didn't make (the way down ending) is neither felt nor heard. */
  const go = (to: number, { quiet = false }: { quiet?: boolean } = {}) => {
    const now = Date.now()
    if (now - lastTurnRef.current < 550) return
    lastTurnRef.current = now
    if (!quiet) tap()
    let target = Math.max(0, Math.min(PAGES.length - 1, to))
    // The way down plays going forward, and never backwards or for VoiceOver and Reduce Motion.
    if (PAGES[target] === 'sink' && (target < safeIndex || whole)) target += target < safeIndex ? -1 : 1
    if (target === safeIndex) return
    // Mark a page completed only when advancing forward past it (not when backing out early).
    if (target > safeIndex) completedPages.current.add(page)
    if (!quiet) chime('tap', 0.48)
    setHasTurned(true)
    if (!reduced) setLeaving(page)
    setIndex(target)
  }
  const next = () => (safeIndex === PAGES.length - 1 ? finish({ withPhrase: true }) : go(safeIndex + 1))
  const skip = () => finish({ withPhrase: false })

  const toggleHabit = (h: PhoneHabit) => {
    tap()
    chime(profile.habits.includes(h) ? 'undo' : 'place', 0.58)
    update({ habits: profile.habits.includes(h) ? profile.habits.filter((x) => x !== h) : [...profile.habits, h] })
  }

  // The scene follows the page once the new page has arrived (220 ms out, 420 ms in), not on
  // the same frame: mounting a page of glass, its fade and the start of the wash used to land
  // together, and that's where page turns stuttered.
  const sceneWanted = page === 'night' ? tourSound : PAGE_SCENE[page]
  const [scene, setScene] = useState(sceneWanted)
  useEffect(() => {
    if (sceneWanted === scene) return
    // On the way down (no glass to mount) it changes as they go under, so the deep has formed in the dark.
    const t = setTimeout(() => setScene(sceneWanted), reduced ? 0 : page === 'sink' ? SINK_SCENE_AFTER_MS : SCENE_AFTER_TURN_MS)
    return () => clearTimeout(t)
  }, [sceneWanted, scene, reduced, page])
  const mindStage = (p: number) => copy.mind.stages[Math.min(copy.mind.stages.length - 1, Math.floor(p * copy.mind.stages.length))]!
  const titleTop = Math.round(height * 0.036)
  const titleBoxH = TITLE_BOX * Math.min(TITLE_MAX_SCALE, Math.max(1, fontScale))

  const targetHeroY = heroY ?? Math.round(insets.top + (isCompact ? 34 : 52))
  const targetHeroFont = heroFontSize || (isCompact ? 28 : 32)

  /** Shared layout for the 3 setup question pages: identical title spot, clear subtitle when needed, and bottom Liquid Glass button. */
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
        {opts?.subtitle ? (
          <Text style={[styles.questionSub, { color: color.ink2 }]}>{opts.subtitle}</Text>
        ) : null}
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
          whole={whole || completedPages.current.has('intro')}
          reduced={reduced}
          breathLift={breathLift}
          onReveal={revealLayers}
          onCue={chime}
          onRainStage={setRainStage}
          onWorldArrive={() => setWorldLit(true)}
          onShowMe={() => go(1)}
        />
      )
    }

    // The way down is drawn full screen over the scene (SinkIn, below); nothing on the page itself.
    if (pg === 'sink') return <View style={styles.sinkPage} />

    if (pg === 'bedtime') {
      return renderQuestion(
        'bedtime',
        <SleepAround
          schedule={schedule}
          giveOrTake="hidden"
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
            <MindTangle busy={profile.mind} reduced={reduced} height={Math.round(Math.min(230, Math.max(165, height * 0.25)))} />
          </View>
          <View style={styles.mindSliderWrap}>
            <PillSlider
              fillColors={[MIND_CALM_FILL, MIND_BUSY_FILL]}
              value={profile.mind}
              onChange={(v) => {
                if (mindStage(v) !== mindStage(profile.mind)) chime('tap', 0.55)
                update({ mind: v })
              }}
              title={copy.mind.label}
              valueLabel={mindStage}
              left={<Moon size={16} strokeWidth={1.65} color={color.ink3} />}
              right={<Waves size={17} strokeWidth={1.65} color={color.accent} />}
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
                style={({ pressed }) => [{ transform: [{ scale: pressed ? 0.98 : 1 }] }]}
              >
                {/* Each row its own regular glass, like the Skip pill: grouped in one
                    container the rows went clear and the words sank into the scene. */}
                <GlassSurface variant="pill" radius={18} accent={on} interactive style={styles.habitRow}>
                  <Icon size={19} strokeWidth={1.7} color={color.ink} />
                  <Text style={[styles.habitText, { color: color.ink }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
                    {copy.habits.habits[h]}
                  </Text>
                  <View style={[styles.check, { borderColor: on ? 'transparent' : color.lineStrong }]}>
                    {on ? <Check size={17} strokeWidth={2.2} color={color.ink} /> : null}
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
        <Animated.View style={[StyleSheet.absoluteFill, sinkStyle]}>
          {/* The last page flies forward into the world: the scene comes closer toward the island. */}
          <Animated.View style={[StyleSheet.absoluteFill, flightStyle]}>
            {/* The pages before wash in their atmosphere; on the last page their sound arrives as a front of
                light from the top, the same as on Play. */}
            <AmbientBackdrop presetId={scene} reveal={reveal} wash={page !== 'night'} />
          </Animated.View>
        </Animated.View>
      </Animated.View>

      {page === 'sink' ? (
        <SinkIn
          depth={sinkDepth}
          onMuffle={(amount, ramp) => useSound.getState().setMuffle(muted ? 0 : amount, ramp)}
          onCue={chime}
          onDone={() => go(PAGES.indexOf('bedtime'), { quiet: true })}
        />
      ) : null}

      {/* Main onboarding chrome & pages (fades out before "See you tonight" hands off to Play). */}
      <Animated.View style={[StyleSheet.absoluteFill, chromeStyle]}>
        <EdgeSwipeBack onBack={() => go(safeIndex - 1)} enabled={safeIndex > 0 && !handingOff}>
          <View
            style={[
              styles.frame,
              { paddingTop: insets.top + 6, paddingBottom: Math.max(insets.bottom, 16) + 8, paddingHorizontal: sideMargin + 4 },
            ]}
          >
            {/* Fixed 44pt top bar: centered dots never collide with Skip + Mute. */}
            <Animated.View style={[styles.top, topBarStyle]} pointerEvents={showTopChrome ? 'box-none' : 'none'}>
              <View style={styles.topLeft}>
                {safeIndex > 0 ? (
                  <GlassButton onPress={() => go(safeIndex - 1)} label={copy.back}>
                    <ChevronLeft size={21} strokeWidth={1.9} color={color.ink} style={{ marginLeft: -2 }} />
                  </GlassButton>
                ) : null}
              </View>

              {/* Center slot: progress dots during setup. */}
              <View style={styles.topCenter} pointerEvents="none">
                {inSetup ? (
                  <View style={styles.dots} accessibilityLabel={`Step ${safeIndex - SETUP_START + 1} of ${setupPages.length}`}>
                    {setupPages.map((p, i) => (
                      <StepDot key={p} active={i === safeIndex - SETUP_START} accent={color.accent} reduced={reduced} />
                    ))}
                  </View>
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

      {/* "See you tonight": locked at Play's exact hero position while Play builds itself around it. */}
      {showSeeYouTonight ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.seeYouLayer, { top: targetHeroY, paddingHorizontal: sideMargin + 12 }, phraseStyle]}
        >
          <Text
            style={[
              styles.seeYouText,
              { color: color.ink, fontSize: targetHeroFont },
            ]}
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
  sinkPage: {
    flex: 1,
  },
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
    justifyContent: 'flex-start',
    gap: 8,
  },
  title: {
    fontSize: 30,
    fontWeight: '600',
    letterSpacing: -0.6,
    lineHeight: 36,
  },
  questionSub: {
    fontSize: 15,
    fontWeight: '500',
    letterSpacing: -0.1,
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
    gap: 12,
    paddingHorizontal: 16,
    height: 54,
  },
  habitText: {
    flex: 1,
    fontSize: 16,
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
