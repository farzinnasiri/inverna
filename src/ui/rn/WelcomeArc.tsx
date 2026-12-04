import { useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  ReduceMotion,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { ChevronDown, Moon } from 'lucide-react-native'
import type { CueName } from '@/core/sound/engine'
import { breath as breathCopy, onboarding as copy } from '@/ui/copy'
import { feel } from '@/ui/feel'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { feelMoment } from '@/ui/onboardingFeel'
import type { BackdropLayer } from './AmbientBackdrop'
import { useAmbientTime, useCovered } from './ambientClock'
import { breathSignal } from './backdrop/breath'
import { Button } from './controls'
import { GLASS_TINT, GlassSurface } from './Glass'
import { useAppActive } from './hooks'
import { InvernaMark } from './InvernaMark'
import { BREATH_AT, BREATH_OUT, useIslandBreath, type IslandBreathHandle } from './IslandBreath'
import { launchVeilRemainingMs } from './LaunchVeil'
import { EASE_OUT } from './motion'

type WelcomeStage = 'black' | 'opening' | 'tired' | 'rain' | 'world'

/**
 * The lines are written, not typed: a pen moves along each line and the ink
 * comes up behind a soft edge several letters wide, slow at the start and end
 * of a line like a hand. `PEN_CPS` is its pace in characters a second.
 */
const PEN_CPS = 20
const PEN_SOFT = 6
/** Between one line and the next, and at a blank line in the copy (a pause before the rest). */
const LINE_GAP_MS = 120
const STANZA_PAUSE_MS = 700
/** Once written, a line rests this long before a tap moves on. */
const REST_MS = 300
/** The outgoing line fades and drifts up; the next begins as it clears. */
const EXIT_MS = 520
const ENTER_DELAY_MS = 420
type PlannedWord = { text: string; at: number; len: number }

/**
 * Where the pen goes for a piece of copy: each line's words at their place
 * along the pen's path (in characters), and the pen's moves, a line at a time,
 * with a pause at a blank line. One line is fully inked before the pen starts
 * the next.
 */
function writePlan(text: string) {
  const rows: (PlannedWord[] | null)[] = []
  const moves: { to: number; delay: number; ms: number }[] = []
  const lineStartMs: number[] = []
  let pos = 0
  let t = 0
  let pause = 0
  for (const line of text.split('\n')) {
    if (line === '') {
      rows.push(null)
      pause += STANZA_PAUSE_MS
      continue
    }
    const words: PlannedWord[] = []
    let c = pos
    for (const w of line.split(' ')) {
      words.push({ text: w, at: c, len: w.length })
      c += w.length + 1
    }
    const delay = moves.length === 0 ? 0 : LINE_GAP_MS + pause
    const ms = ((line.length + PEN_SOFT) / PEN_CPS) * 1000
    t += delay
    lineStartMs.push(t)
    t += ms
    pos += line.length + PEN_SOFT
    moves.push({ to: pos, delay, ms })
    rows.push(words)
    pause = 0
  }
  return { rows, moves, lineStartMs, doneMs: t, end: pos }
}

/** The rain page: the water arrives as "It's starting to rain." is written. */
const RAIN_PLAN = writePlan(copy.intro.rain)
const WATER_AFTER_MS = ENTER_DELAY_MS + (RAIN_PLAN.lineStartMs[1] ?? 0) + 300
/** The moon's track appears once the rain line has been written. */
const MOON_AFTER_MS = ENTER_DELAY_MS + RAIN_PLAN.doneMs + 600
/** The island first pulses once the moon is there, then again while they haven't pulled. */
const FIRST_INVITE_MS = MOON_AFTER_MS + 900
const INVITE_AGAIN_MS = 5200
/** The breath's words under the moon crossfade slowly, never a swap. */
const WORDS_IN = FadeIn.duration(560).easing(Easing.inOut(Easing.quad))
const WORDS_OUT = FadeOut.duration(380).easing(Easing.inOut(Easing.quad))
/** "Breathe out" stays while the wave leaves the island, then the line gives way to the world. */
const OUT_HOLD_MS = 1100
/** The moon's track: its height, the moon's size, and how far the moon travels in it. */
const TRACK_H = 196
const TRACK_W = 64
const MOON = 52
const TRAVEL = TRACK_H - MOON - 12
/** A full in-breath at the bottom of the track (a little past the mark, so it's always reached). */
const PULL_PER_PT = (BREATH_AT * 1.04) / TRAVEL

/**
 * How much of the backdrop shows: black on the first line; faint drops you can
 * clearly see, still silent, on the tired one; the rain falling as
 * "Hear that?" arrives, then the water under it. The light arrives with the
 * breath.
 */
const MIST_REVEAL: Partial<Record<BackdropLayer, number>> = { particles: 0.7, field: 0.16 }
const RAIN_REVEAL: Partial<Record<BackdropLayer, number>> = { particles: 0.85, field: 0.2 }
const WATER_REVEAL: Partial<Record<BackdropLayer, number>> = { particles: 1, rings: 0.7, field: 0.4 }
const REVEAL_MS = 3200
/** The drops on the tired page: clearly there as the page arrives, not yet rain. */
const MIST_AFTER_MS = 200
const MIST_MS = 2600

/**
 * The welcome, a line at a time, as the night scene arrives a layer at a time:
 * 1. Black and silent after the splash mark sinks, then "Are you doomscrolling
 *    in bed again?"
 * 2. Tap: still silent, but no longer black: faint drops already there.
 *    "You're tired. But your head won't switch off.", a pause, "Let's slow
 *    this down."
 * 3. Tap: the rain is heard, and the mist thickens into falling drops. "Hear
 *    that?", then more rain and the water under it as "It's starting to rain."
 *    is written.
 * 4. Pull down, the gesture that would refresh a feed, and it's a breath instead:
 *    a moon in a glass track, pulled down to set it, with arrows lighting the
 *    way. It drives the same breath as Play's (useIslandBreath): the light
 *    gathers under the island, a count of five at the bottom, then "Let go".
 * 5. Let go: the wave leaves the island, the whole scene lights, the mark draws
 *    itself, then "Inverna" and the way in.
 */
export function WelcomeArc({
  whole,
  reduced,
  breathLift,
  onReveal,
  onCue,
  onRainStage,
  onWorldArrive,
  onShowMe,
}: {
  /** Skip the staged welcome (Reduce Motion, VoiceOver, or coming back to this page). */
  whole: boolean
  reduced: boolean
  /** Follows the in-breath (0..1) so the scene brightens as they pull; held once they let go. */
  breathLift: SharedValue<number>
  /** Eases backdrop layers to these levels over `ms`. */
  onReveal: (levels: Partial<Record<BackdropLayer, number>>, ms: number) => void
  onCue: (name: CueName, volume?: number) => void
  /** 0 = silence, 1 = first drops, 2 = gathering drops, 3 = full rain. */
  onRainStage: (stage: 0 | 1 | 2 | 3) => void
  /** The breath is let out: the whole scene lights up. */
  onWorldArrive: () => void
  /** On to the first question. */
  onShowMe: () => void
}) {
  const { color } = useTokenColors()
  const [stage, setStage] = useState<WelcomeStage>(() => (whole ? 'world' : 'black'))
  const [leavingStage, setLeavingStage] = useState<WelcomeStage | null>(null)
  const [canAdvance, setCanAdvance] = useState(whole)
  const [markStarted, setMarkStarted] = useState(whole)
  const [brandShown, setBrandShown] = useState(whole)
  const [worldReady, setWorldReady] = useState(whole)

  // Callbacks from the parent change every render; timers and effects read the latest.
  const props = useRef({ onReveal, onCue, onRainStage, onWorldArrive })
  props.current = { onReveal, onCue, onRainStage, onWorldArrive }

  const breath = useIslandBreath(0, (volume) => props.current.onCue('exhale', volume))
  const breathRef = useRef(breath)
  breathRef.current = breath
  const arrived = useRef(whole)

  const brandOpacity = useSharedValue(whole ? 1 : 0)
  const buttonOpacity = useSharedValue(whole ? 1 : 0)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  const later = (ms: number, fn: () => void) => {
    timers.current.push(setTimeout(fn, ms))
  }
  useEffect(
    () => () => {
      timers.current.forEach(clearTimeout)
    },
    [],
  )

  // Coming back to this page, or VoiceOver turning on: the whole welcome at once.
  useEffect(() => {
    if (!whole) return
    arrived.current = true
    setStage('world')
    setLeavingStage(null)
    setCanAdvance(true)
    setMarkStarted(true)
    setBrandShown(true)
    setWorldReady(true)
    brandOpacity.set(1)
    buttonOpacity.set(1)
    props.current.onWorldArrive()
    props.current.onRainStage(3)
  }, [whole, brandOpacity, buttonOpacity])

  // Black and silence a moment after the splash mark sinks.
  useEffect(() => {
    if (whole || stage !== 'black') return
    const t = setTimeout(() => setStage('opening'), launchVeilRemainingMs() + 900)
    return () => clearTimeout(t)
  }, [whole, stage])

  // The outgoing line unmounts once its exit has finished.
  useEffect(() => {
    if (!leavingStage) return
    const t = setTimeout(() => setLeavingStage((l) => (l === leavingStage ? null : l)), EXIT_MS + 30)
    return () => clearTimeout(t)
  }, [leavingStage])

  // The tired page: still silent, a faint mist and the odd drop gathering on the black, not yet rain.
  useEffect(() => {
    if (whole || stage !== 'tired') return
    const t = setTimeout(() => props.current.onReveal(MIST_REVEAL, MIST_MS), MIST_AFTER_MS)
    return () => clearTimeout(t)
  }, [stage, whole])

  // The rain line: the mist becomes rain as it's heard, then the water with its second line.
  useEffect(() => {
    if (whole || stage !== 'rain') return
    props.current.onReveal(RAIN_REVEAL, REVEAL_MS)
    const t = setTimeout(() => {
      props.current.onRainStage(2)
      props.current.onReveal(WATER_REVEAL, REVEAL_MS)
    }, WATER_AFTER_MS)
    return () => clearTimeout(t)
  }, [stage, whole])

  // Each tapped line holds a moment before a tap moves on.
  useEffect(() => {
    if (whole) return
    if (stage !== 'opening' && stage !== 'tired') return
    setCanAdvance(false)
    const stopBeat = stage === 'opening' ? feelMoment('clockBeat') : () => {}
    // A tap waits for the whole line to be written (the tired one has a pause in it).
    const t = setTimeout(
      () => setCanAdvance(true),
      stage === 'tired' ? ENTER_DELAY_MS + writePlan(copy.intro.tired).doneMs + REST_MS : writePlan(copy.intro.tagline).doneMs + REST_MS,
    )
    return () => {
      stopBeat()
      clearTimeout(t)
    }
  }, [stage, whole])

  const advance = () => {
    if (!canAdvance) return
    feelMoment('reveal')
    if (stage === 'opening') {
      setLeavingStage('opening')
      setStage('tired')
    } else if (stage === 'tired') {
      props.current.onCue('drop', 0.66)
      props.current.onRainStage(1)
      setLeavingStage('tired')
      setStage('rain')
    }
  }

  // --- The breath ------------------------------------------------------------

  // The island pulses (light rising into it) to show where the breath gathers,
  // first as the line lands and again while they haven't pulled.
  const invitedOnce = useRef(false)
  useEffect(() => {
    if (stage !== 'rain' || breath.stage !== null) return
    const t = setTimeout(
      () => {
        invitedOnce.current = true
        breathRef.current.invite()
      },
      invitedOnce.current ? INVITE_AGAIN_MS : FIRST_INVITE_MS,
    )
    return () => clearTimeout(t)
  }, [stage, breath.stage])

  // The scene brightens with the in-breath and keeps that light once it's let out.
  const { phase } = breath
  useAnimatedReaction(
    () => breathSignal.get().charge,
    (charge) => {
      if (phase.get() !== BREATH_OUT) breathLift.set(charge)
    },
  )

  // The scene lights with the wave at once; the line and its words give way a moment later.
  const arrive = () => {
    if (arrived.current) return
    arrived.current = true
    props.current.onRainStage(3)
    props.current.onWorldArrive()
    later(OUT_HOLD_MS, () => {
      setLeavingStage('rain')
      setStage('world')
    })
  }
  useEffect(() => {
    if (stage === 'rain' && breath.stage === 'out') arrive()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `arrive` reads refs and is guarded to run once
  }, [stage, breath.stage])

  /** Without a pull (the web, VoiceOver's activate): the breath let out for them. */
  const breatheOutForThem = () => {
    if (stage !== 'rain' || arrived.current) return
    breath.release(1)
    feelMoment('exhale')
    arrive()
  }

  // --- The world -------------------------------------------------------------

  useEffect(() => {
    if (stage !== 'world' || whole) return
    const t = setTimeout(() => setMarkStarted(true), 780)
    return () => clearTimeout(t)
  }, [stage, whole])

  const onMarkDrawn = () => {
    if (whole) return
    props.current.onCue('resolve', 0.68)
    setBrandShown(true)
    brandOpacity.set(withTiming(1, { duration: 720, easing: EASE_OUT, reduceMotion: ReduceMotion.System }))
    later(500, () => {
      setWorldReady(true)
      buttonOpacity.set(withTiming(1, { duration: 640, easing: EASE_OUT, reduceMotion: ReduceMotion.System }))
    })
  }

  const hintOpacity = useSharedValue(0)
  const tapStage = stage === 'opening' || stage === 'tired'
  useEffect(() => {
    hintOpacity.set(withTiming(tapStage && canAdvance ? 1 : 0, { duration: 420, easing: EASE_OUT, reduceMotion: ReduceMotion.System }))
  }, [tapStage, canAdvance, hintOpacity])
  const hintStyle = useAnimatedStyle(() => ({ opacity: hintOpacity.get() }))
  const brandStyle = useAnimatedStyle(() => ({
    opacity: brandOpacity.get(),
    transform: [{ translateY: (1 - brandOpacity.get()) * 8 }],
  }))
  const buttonStyle = useAnimatedStyle(() => ({
    opacity: buttonOpacity.get(),
    transform: [{ translateY: (1 - buttonOpacity.get()) * 8 }],
  }))

  return (
    <Pressable
      style={styles.root}
      onPress={tapStage ? advance : undefined}
      disabled={!tapStage}
      accessible={tapStage}
      accessibilityRole={tapStage ? 'button' : undefined}
      accessibilityLabel={stage === 'opening' ? copy.intro.tagline.replace(/\n+/g, ' ') : stage === 'tired' ? copy.intro.tired.replace(/\n+/g, ' ') : undefined}
      accessibilityHint={tapStage ? copy.tapToContinue : undefined}
    >
      <View style={styles.stage} pointerEvents="box-none">
        {stage === 'opening' || leavingStage === 'opening' ? (
          <View style={styles.centerBlock} pointerEvents="none">
            <CleanSentence text={copy.intro.tagline} leaving={leavingStage === 'opening'} waitForClear={false} reduced={reduced} color={color.ink} />
          </View>
        ) : null}

        {stage === 'tired' || leavingStage === 'tired' ? (
          <View style={styles.centerBlock} pointerEvents="none">
            <CleanSentence text={copy.intro.tired} leaving={leavingStage === 'tired'} waitForClear reduced={reduced} color={color.ink} />
          </View>
        ) : null}

        {stage === 'rain' || leavingStage === 'rain' ? (
          <View style={styles.centerBlock} pointerEvents="box-none">
            <CleanSentence text={copy.intro.rain} leaving={leavingStage === 'rain'} waitForClear reduced={reduced} color={color.ink} />
            <MoonPull breath={breath} leaving={leavingStage === 'rain'} onActivate={breatheOutForThem} />
          </View>
        ) : null}

        {stage === 'world' ? (
          <View style={styles.worldBlock} pointerEvents="none">
            <View style={styles.markSlot}>
              {markStarted ? <InvernaMark size={112} inkDraw={!whole} duration={1700} color={color.ink} onDrawn={onMarkDrawn} /> : null}
            </View>
            <Animated.View
              style={[styles.brandWrap, brandStyle]}
              accessibilityElementsHidden={!brandShown}
              importantForAccessibility={brandShown ? 'auto' : 'no-hide-descendants'}
            >
              <Text style={[styles.brandName, { color: color.ink }]} accessibilityRole="header">
                {copy.intro.name}
              </Text>
            </Animated.View>
          </View>
        ) : null}
      </View>

      <View style={styles.footer} pointerEvents="box-none">
        {stage === 'world' && worldReady ? (
          <Animated.View style={[styles.fill, buttonStyle]}>
            <Button variant="primary" block onPress={onShowMe}>
              {copy.intro.button}
            </Button>
          </Animated.View>
        ) : (
          <Animated.View style={[styles.hintBox, hintStyle]} pointerEvents="none">
            <GlassSurface variant="pill" radius={999} style={styles.hintPill}>
              <Text style={[styles.hintText, { color: color.ink2 }]}>{copy.tapToContinue}</Text>
            </GlassSurface>
          </Animated.View>
        )}
      </View>
    </Pressable>
  )
}

/** One arrow's brightness in the cascade running down the track (0..1, `t` in seconds). */
function cascade(t: number, index: number): number {
  'worklet'
  const p = (((t / 1.8 - index * 0.17) % 1) + 1) % 1
  if (p > 0.55) return 0
  const w = Math.sin((p / 0.55) * Math.PI)
  return w * w
}

/**
 * The pull-down, made visible: a glass track with a moon at the top and
 * arrows lighting the way down it. Pull the moon down to breathe in (ticks
 * as it goes), hold it at the bottom for the count, let go to breathe out.
 * Under it, what to do now, in one fixed, centred place that crossfades.
 */
function MoonPull({
  breath,
  leaving,
  onActivate,
}: {
  breath: IslandBreathHandle
  /** Fades out with the line above it. */
  leaving: boolean
  onActivate: () => void
}) {
  const { color } = useTokenColors()
  const covered = useCovered()
  const appActive = useAppActive()
  const { stage, count, drive } = breath
  const time = useAmbientTime(!leaving && !covered && appActive && (stage === null || stage === 'invite'))
  const moonY = useSharedValue(0)
  const dragging = useSharedValue(false)
  /** The last sixth of the travel felt, so each one ticks once on the way down. */
  const detent = useSharedValue(0)

  // The first sight of it waits for the line above to land.
  const shown = useSharedValue(0)
  useEffect(() => {
    shown.set(
      leaving
        ? withTiming(0, { duration: EXIT_MS, easing: Easing.inOut(Easing.quad), reduceMotion: ReduceMotion.System })
        : withDelay(MOON_AFTER_MS, withTiming(1, { duration: 1000, easing: Easing.inOut(Easing.quad), reduceMotion: ReduceMotion.System })),
    )
  }, [leaving, shown])

  const tick = () => feel('tick')
  // The moon's place is the breath: down the track is the pull.
  useAnimatedReaction(
    () => moonY.get(),
    (y) => {
      drive.to(y * PULL_PER_PT)
      const d = Math.floor((6 * y) / TRAVEL)
      // The breath ticks on its thirds; the sixths between them tick here.
      if (dragging.get() && d > detent.get() && d % 2 === 1 && d < 6) scheduleOnRN(tick)
      detent.set(d)
    },
  )

  const pan = Gesture.Pan()
    .enabled(!leaving)
    .minDistance(2)
    .onBegin(() => {
      'worklet'
      dragging.set(true)
      drive.start()
    })
    .onUpdate((e) => {
      'worklet'
      const y = e.translationY
      // Past the bottom it gives a little, like a rubber band, never a wall.
      moonY.set(y <= 0 ? 0 : y <= TRAVEL ? y : TRAVEL + ((y - TRAVEL) * 14) / (y - TRAVEL + 14))
    })
    .onFinalize(() => {
      'worklet'
      dragging.set(false)
      drive.end()
      moonY.set(withTiming(0, { duration: 520, easing: EASE_OUT }))
    })

  const wrapStyle = useAnimatedStyle(() => ({ opacity: shown.get(), transform: [{ translateY: (1 - shown.get()) * 8 }] }))
  const moonStyle = useAnimatedStyle(() => ({ transform: [{ translateY: moonY.get() }] }))
  const arrowStyles = [0, 1, 2].map((i) =>
    // eslint-disable-next-line react-hooks/rules-of-hooks -- a fixed three, always in this order
    useAnimatedStyle(() => ({
      // Lit in turn down the track; they go as the moon covers them.
      opacity: (0.18 + 0.82 * cascade(time.get(), i)) * Math.max(0, 1 - moonY.get() / (TRAVEL * (0.45 + 0.2 * i))),
    })),
  )

  const ready = stage === 'ready'
  const words =
    stage === 'in' ? breathCopy.in : stage === 'hold' ? breathCopy.hold : ready ? breathCopy.letGo : stage === 'out' ? breathCopy.out : copy.intro.pullMoon

  return (
    <Animated.View style={[styles.pullBlock, wrapStyle]}>
      <GestureDetector gesture={pan}>
        <View
          style={styles.track}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={copy.intro.pullMoon}
          accessibilityActions={[{ name: 'activate' }, { name: 'decrement' }]}
          onAccessibilityAction={onActivate}
        >
          <GlassSurface variant="pill" radius={TRACK_W / 2} style={StyleSheet.absoluteFill}>
            <View style={styles.arrows}>
              {arrowStyles.map((st, i) => (
                <Animated.View key={i} style={[styles.arrow, st]}>
                  <ChevronDown size={18} strokeWidth={1.9} color={color.ink} />
                </Animated.View>
              ))}
            </View>
            {/* Where the moon sets. */}
            <View style={[styles.horizon, { backgroundColor: color.lineStrong }]} />
          </GlassSurface>
          <Animated.View style={[styles.moon, moonStyle]}>
            <GlassSurface variant="elevated" radius={MOON / 2} tint={ready ? GLASS_TINT.selected : undefined} style={styles.moonGlass}>
              <Moon size={22} strokeWidth={1.7} color={color.ink} fill={ready ? color.ink : 'transparent'} />
            </GlassSurface>
          </Animated.View>
        </View>
      </GestureDetector>

      <View style={styles.breathSlot} pointerEvents="none">
        <Animated.Text
          key={words}
          entering={WORDS_IN}
          exiting={WORDS_OUT}
          style={[styles.breathWords, { color: ready ? color.accent : color.ink2 }]}
          numberOfLines={1}
        >
          {words}
        </Animated.Text>
        <View style={styles.countSlot}>
          {stage === 'hold' ? (
            <Animated.Text key={count} entering={FadeIn.duration(360)} exiting={FadeOut.duration(260)} style={[styles.count, { color: color.ink }]}>
              {count}
            </Animated.Text>
          ) : null}
        </View>
      </View>
    </Animated.View>
  )
}

/** Copy written in by the pen, and faded up and away when it's done with. */
function CleanSentence({
  text,
  leaving,
  waitForClear,
  reduced,
  color,
}: {
  text: string
  leaving: boolean
  waitForClear: boolean
  reduced: boolean
  color: string
}) {
  const plan = useMemo(() => writePlan(text), [text])
  const pen = useSharedValue(reduced ? plan.end : 0)
  const exit = useSharedValue(0)
  const delay = waitForClear && !reduced ? ENTER_DELAY_MS : 0

  useEffect(() => {
    if (reduced) return
    const moves = plan.moves.map((m) =>
      withDelay(m.delay, withTiming(m.to, { duration: m.ms, easing: Easing.inOut(Easing.sin), reduceMotion: ReduceMotion.System })),
    )
    pen.set(withDelay(delay, withSequence(...moves)))
    // Mount only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!leaving) return
    exit.set(reduced ? 1 : withTiming(1, { duration: EXIT_MS, easing: Easing.inOut(Easing.quad), reduceMotion: ReduceMotion.System }))
  }, [leaving, reduced, exit])

  const wrapStyle = useAnimatedStyle(() => ({
    opacity: 1 - exit.get(),
    transform: [{ translateY: reduced ? 0 : -exit.get() * 8 }],
  }))

  return (
    <Animated.View style={[styles.sentenceWrap, wrapStyle]} pointerEvents="none">
      <View accessible={!leaving} accessibilityRole="header" accessibilityLabel={text.replace(/\n+/g, ' ')}>
        {plan.rows.map((words, row) =>
          words === null ? (
            <View key={row} style={styles.stanzaGap} />
          ) : (
            <View key={row} style={styles.wordRow}>
              {words.map((w, i) => (
                <InkWord key={`${i}-${w.text}`} word={i < words.length - 1 ? `${w.text} ` : w.text} at={w.at} len={w.len} pen={pen} color={color} />
              ))}
            </View>
          ),
        )}
      </View>
    </Animated.View>
  )
}

/** A word inked as the pen passes over it: it comes up across the pen's soft edge, settling a hair as it does. */
function InkWord({ word, at, len, pen, color }: { word: string; at: number; len: number; pen: SharedValue<number>; color: string }) {
  const style = useAnimatedStyle(() => {
    const k = Math.min(1, Math.max(0, (pen.get() - at) / (len + PEN_SOFT)))
    const ink = k * k * (3 - 2 * k)
    return { opacity: ink, transform: [{ translateY: (1 - ink) * 3 }] }
  })
  return (
    <Animated.View style={style}>
      <Text style={[styles.sentenceText, { color }]}>{word}</Text>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  stage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerBlock: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pullBlock: {
    alignItems: 'center',
    alignSelf: 'stretch',
    marginTop: 32,
  },
  track: {
    width: TRACK_W,
    height: TRACK_H,
    alignItems: 'center',
  },
  arrows: {
    position: 'absolute',
    top: MOON + 18,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  arrow: {
    marginTop: -4,
  },
  horizon: {
    position: 'absolute',
    bottom: 14,
    left: 16,
    right: 16,
    height: StyleSheet.hairlineWidth,
  },
  moon: {
    position: 'absolute',
    top: 6,
  },
  moonGlass: {
    width: MOON,
    height: MOON,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sentenceWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    maxWidth: 330,
  },
  wordRow: {
    flexDirection: 'row',
    justifyContent: 'center',
  },
  stanzaGap: {
    height: 14,
  },
  sentenceText: {
    fontSize: 27,
    lineHeight: 35,
    fontWeight: '400',
    letterSpacing: -0.45,
    textAlign: 'center',
  },
  breathSlot: {
    marginTop: 20,
    alignSelf: 'stretch',
    alignItems: 'center',
    height: 64,
  },
  breathWords: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '500',
    letterSpacing: 0.2,
    textAlign: 'center',
  },
  countSlot: {
    position: 'absolute',
    top: 24,
    left: 0,
    right: 0,
    height: 34,
    alignItems: 'center',
  },
  count: {
    position: 'absolute',
    left: 0,
    right: 0,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '300',
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  worldBlock: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 24,
  },
  markSlot: {
    width: 112,
    height: 112,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandWrap: {
    alignItems: 'center',
    gap: 12,
  },
  brandName: {
    fontSize: 40,
    fontWeight: '200',
    letterSpacing: 1.4,
    textAlign: 'center',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 12,
    minHeight: 64,
  },
  fill: {
    flex: 1,
  },
  hintBox: {
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hintPill: {
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  hintText: {
    fontSize: 14,
    fontWeight: '500',
    letterSpacing: 0.15,
  },
})
