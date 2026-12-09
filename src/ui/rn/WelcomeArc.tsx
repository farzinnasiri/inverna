import { useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { AnimatedText, Text } from '@/ui/rn/Text'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  ReduceMotion,
  useAnimatedProps,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import Svg, { Circle } from 'react-native-svg'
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
import { useAppActive, useTimers } from './hooks'
import { BREATH_AT, BREATH_OUT, useIslandBreath, type IslandBreathHandle } from './IslandBreath'
import { launchVeilRemainingMs } from './LaunchVeil'
import { EASE_OUT, FadeSwap } from './motion'
import { volumeTooLow, VolumeSlider } from './VolumeSlider'

const AnimatedCircle = Animated.createAnimatedComponent(Circle)

type WelcomeStage = 'black' | 'opening' | 'tired' | 'volume' | 'rain' | 'gone' | 'done'

/**
 * The lines are written, not typed: a pen moves along each line and the ink
 * comes up behind a soft edge several letters wide, slow at the start and end
 * of a line like a hand. `PEN_CPS` is its pace in characters a second.
 */
const PEN_CPS = 21
const PEN_SOFT = 6
/** Between one line and the next, and at a blank line in the copy (a pause before the rest). */
const LINE_GAP_MS = 110
const STANZA_PAUSE_MS = 640
/** Brief guard against accidental double-taps when a new stage mounts. */
const TAP_GUARD_MS = 320
/** Once written, a line rests briefly before showing the quiet tap hint. */
const HINT_AFTER_MS = 280
/** The outgoing line fades and drifts up; the next begins as it clears. */
const EXIT_MS = 480
export const ENTER_DELAY_MS = 380
/**
 * The welcome's lines sit in the same place, so each starts only once the one
 * before has fully gone: two at once blur into each other.
 */
const AFTER_CLEAR_MS = EXIT_MS + 160
/** A tap mid-line finishes it at this many times the pen's pace: quick, but still written, never a pop. */
const HURRY = 3
/** Guided hold length in onboarding: calm, clear, and achievable on a first try. */
const ONBOARDING_HOLD_SECONDS = 3
type PlannedWord = { text: string; at: number; len: number }

export function writePlan(text: string, { together = false }: { together?: boolean } = {}) {
  const rows: (PlannedWord[] | null)[] = []
  const moves: { to: number; delay: number; ms: number }[] = []
  const lineStartMs: number[] = []
  let pos = 0
  let longest = 0
  let t = 0
  let pause = 0
  /** Where the last written line started, for a line written with it (`+`). */
  let lastStart = 0
  for (const raw of text.split('\n')) {
    if (raw === '') {
      rows.push(null)
      pause += STANZA_PAUSE_MS
      continue
    }
    // A line starting with "+" is written at the same time as the one above it: one thought, one stroke.
    const joined = !together && raw.startsWith('+') && moves.length > 0
    const line = raw.startsWith('+') ? raw.slice(1) : raw
    const words: PlannedWord[] = []
    let c = together ? 0 : joined ? lastStart : pos
    for (const w of line.split(' ')) {
      words.push({ text: w, at: c, len: w.length })
      c += w.length + 1
    }
    rows.push(words)
    if (together) {
      longest = Math.max(longest, line.length)
      lineStartMs.push(0)
    } else if (joined) {
      const last = moves[moves.length - 1]!
      const end = Math.max(last.to, lastStart + line.length + PEN_SOFT)
      const extra = ((end - last.to) / PEN_CPS) * 1000
      last.ms += extra
      t += extra
      lineStartMs.push(lineStartMs[lineStartMs.length - 1] ?? 0)
      pos = end
    } else {
      lastStart = pos
      const delay = moves.length === 0 ? 0 : LINE_GAP_MS + pause
      const ms = ((line.length + PEN_SOFT) / PEN_CPS) * 1000
      t += delay
      lineStartMs.push(t)
      t += ms
      pos += line.length + PEN_SOFT
      moves.push({ to: pos, delay, ms })
      pause = 0
    }
  }
  if (together) {
    const end = longest + PEN_SOFT
    const ms = (end / PEN_CPS) * 1000
    return { rows, moves: [{ to: end, delay: 0, ms }], lineStartMs, doneMs: ms, end }
  }
  return { rows, moves, lineStartMs, doneMs: t, end: pos }
}

/** The rain page: the water arrives as "It's starting to rain." is written. */
const RAIN_PLAN = writePlan(copy.intro.rain)
const WATER_AFTER_MS = AFTER_CLEAR_MS + (RAIN_PLAN.lineStartMs[1] ?? 0) + 280
/** The moon's track appears once the rain line has been written. */
const MOON_AFTER_MS = AFTER_CLEAR_MS + RAIN_PLAN.doneMs + 500
/** The island first pulses once the moon is there, then again while they haven't pulled. */
const FIRST_INVITE_MS = MOON_AFTER_MS + 850
const INVITE_AGAIN_MS = 5200
/**
 * After the breath: "Breathe out" stays while the wave crosses the newly lit
 * rain, then the line and the moon drift away on their own (`WORDS_LEAVE_MS`),
 * the lit rain has a moment to itself as the wave and the light finish, and only
 * then the first question comes (`TO_SETUP_MS`). Turning the page under the
 * wave, with the line still there, read as a glitch.
 */
const WORDS_LEAVE_MS = 1500
const TO_SETUP_MS = 3000
/** The moon's track: its height, the moon's size, and how far the moon travels in it. */
const TRACK_H = 196
const TRACK_W = 64
const MOON = 52
const RING_SIZE = 62
const RING_R = 28
const RING_CIRC = 2 * Math.PI * RING_R
const TRAVEL = TRACK_H - MOON - 12
/** A full in-breath at the bottom of the track (a little past the mark, so it's always reached). */
const PULL_PER_PT = (BREATH_AT * 1.06) / TRAVEL

/**
 * How much of the backdrop shows: black on the first line; faint drops you can
 * clearly see, still silent, on the tired one; the rain falling as
 * "Hear that?" arrives, then the water under it. The light arrives with the
 * breath.
 */
const MIST_REVEAL: Partial<Record<BackdropLayer, number>> = { particles: 0.7, field: 0.16 }
const RAIN_REVEAL: Partial<Record<BackdropLayer, number>> = { particles: 0.85, field: 0.22 }
const WATER_REVEAL: Partial<Record<BackdropLayer, number>> = { particles: 1, rings: 0.7, field: 0.42 }
const REVEAL_MS = 3000
const MIST_AFTER_MS = 200
const MIST_MS = 2400

/**
 * The welcome, a line at a time, as the night scene arrives a layer at a time:
 * 1. Crisp true black and silence, then "Can’t sleep?"
 * 2. Tap: still silent, faint drops gathering. "You're tired. But your head
 *    won't switch off.", a pause, "Let's slow this down."
 * 2b. Only when the phone's volume is under 60% (and Inverna isn't muted):
 *    the first drops start, "For the best experience, turn your volume up."
 *    is written once the line before has gone, and a slider for the phone's
 *    own volume rises in near the bottom with it, over an "I can hear it"
 *    button that goes on with the volume as it is.
 * 3. Tap: rain arrives, drop by drop. "Hear that? It's starting to rain."
 * 4. Pull down anywhere (or grab the moon) and hold for 3 seconds: a luminous
 *    ring fills around the moon while light gathers under the Dynamic Island.
 * 5. Let go: the exhale wave sweeps down across the rain, the whole scene
 *    lights up, and onboarding glides straight into shaping their night —
 *    saving the single Inverna brand reveal for the finale.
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
  muted = false,
}: {
  /** Skip the staged welcome (Reduce Motion, VoiceOver, or stepping back to this page). */
  whole: boolean
  /** Inverna's own sound is muted: no asking for the phone's volume. */
  muted?: boolean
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
  const covered = useCovered()
  const appActive = useAppActive()
  const [stage, setStage] = useState<WelcomeStage>(() => (whole ? 'done' : 'black'))
  const [leavingStage, setLeavingStage] = useState<WelcomeStage | null>(null)
  const [written, setWritten] = useState(whole)
  const [skipWriting, setSkipWriting] = useState(0)

  // Callbacks from the parent change every render; timers and effects read the latest.
  const props = useRef({ onReveal, onCue, onRainStage, onWorldArrive, onShowMe, muted })
  props.current = { onReveal, onCue, onRainStage, onWorldArrive, onShowMe, muted }

  const breath = useIslandBreath(0, (volume) => props.current.onCue('exhale', volume), ONBOARDING_HOLD_SECONDS)
  const breathRef = useRef(breath)
  breathRef.current = breath
  const arrived = useRef(whole)
  const stageMountedAt = useRef(Date.now())

  const timers = useTimers()
  const later = (ms: number, fn: () => void) => timers.later(fn, ms)

  // Coming back to this page, or VoiceOver / Reduce Motion: show the lit rain scene with a clean Continue button.
  useEffect(() => {
    if (!whole) return
    arrived.current = true
    setStage('done')
    setLeavingStage(null)
    setWritten(true)
    props.current.onWorldArrive()
    props.current.onRainStage(3)
  }, [whole])

  // Brief black and silence after the splash mark sinks.
  useEffect(() => {
    if (whole || stage !== 'black') return
    const t = setTimeout(() => setStage('opening'), launchVeilRemainingMs() + 650)
    return () => clearTimeout(t)
  }, [whole, stage])

  // The outgoing line unmounts once its exit has finished.
  useEffect(() => {
    if (!leavingStage) return
    const t = setTimeout(() => setLeavingStage((l) => (l === leavingStage ? null : l)), EXIT_MS + 30)
    return () => clearTimeout(t)
  }, [leavingStage])

  // The tired page: still silent, a faint mist and drops gathering on the black.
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

  // Track when each tapped stage finishes writing so the quiet hint fades in.
  useEffect(() => {
    if (whole) return
    if (stage !== 'opening' && stage !== 'tired' && stage !== 'volume') return
    stageMountedAt.current = Date.now()
    setWritten(false)
    const stopBeat = stage === 'opening' ? feelMoment('clockBeat') : () => {}
    const writeMs =
      stage === 'tired'
        ? AFTER_CLEAR_MS + writePlan(copy.intro.tired).doneMs + HINT_AFTER_MS
        : stage === 'volume'
          ? AFTER_CLEAR_MS + writePlan(copy.intro.volume).doneMs + HINT_AFTER_MS
          : writePlan(copy.intro.tagline).doneMs + HINT_AFTER_MS
    const t = setTimeout(() => setWritten(true), writeMs)
    return () => {
      stopBeat()
      clearTimeout(t)
    }
  }, [stage, whole])

  const advance = () => {
    if (Date.now() - stageMountedAt.current < TAP_GUARD_MS) return
    // Early tap while text is still writing smoothly finishes the line instead of feeling dead.
    if (!written) {
      setSkipWriting((n) => n + 1)
      setWritten(true)
      feel('tick')
      return
    }
    feelMoment('reveal')
    if (stage === 'opening') {
      setLeavingStage('opening')
      setStage('tired')
    } else if (stage === 'tired') {
      props.current.onCue('drop', 0.66)
      props.current.onRainStage(1)
      setLeavingStage('tired')
      // Turned right down, the rain would be missed: first a moment to turn it up, with the first drops to hear.
      setStage(!props.current.muted && volumeTooLow() ? 'volume' : 'rain')
    }
  }

  /** The volume page's button: on to the rain, with the volume as it is now. */
  const leaveVolume = () => {
    if (stage !== 'volume' || Date.now() - stageMountedAt.current < TAP_GUARD_MS) return
    feelMoment('reveal')
    setLeavingStage('volume')
    setStage('rain')
  }
  // The button comes with the slider, as its line starts, and fades with them.
  const volumeShown = useSharedValue(0)
  useEffect(() => {
    const on = stage === 'volume'
    volumeShown.set(
      reduced
        ? on ? 1 : 0
        : on
          ? withDelay(AFTER_CLEAR_MS, withTiming(1, { duration: 900, easing: EASE_OUT, reduceMotion: ReduceMotion.System }))
          : withTiming(0, { duration: EXIT_MS, easing: Easing.inOut(Easing.quad), reduceMotion: ReduceMotion.System }),
    )
  }, [stage, reduced, volumeShown])
  const volumeButtonStyle = useAnimatedStyle(() => ({ opacity: volumeShown.get() }))

  // --- The breath ------------------------------------------------------------

  // The island pulses to show where the breath gathers, first as the moon lands and again while idle.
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

  // The exhale wave lights the rain world; the line goes, then the first question (no duplicate brand screen).
  const arrive = () => {
    if (arrived.current) return
    arrived.current = true
    props.current.onRainStage(3)
    props.current.onWorldArrive()
    later(WORDS_LEAVE_MS, () => {
      setLeavingStage('rain')
      setStage('gone')
    })
    later(TO_SETUP_MS, () => props.current.onShowMe())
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

  // Quiet breathing pulse on the bottom tap hint (on the shared ambient clock).
  const tapStage = stage === 'opening' || stage === 'tired'
  const hintClock = useAmbientTime(tapStage && written && !reduced && !covered && appActive)
  const hintShown = useSharedValue(0)
  useEffect(() => {
    hintShown.set(withTiming(tapStage && written ? 1 : 0, { duration: 480, easing: EASE_OUT, reduceMotion: ReduceMotion.System }))
  }, [tapStage, written, hintShown])
  const hintStyle = useAnimatedStyle(() => {
    const pulse = reduced ? 1 : 0.64 + 0.36 * (0.5 + 0.5 * Math.sin(hintClock.get() * 1.9))
    return { opacity: hintShown.get() * pulse }
  })

  return (
    <Pressable
      style={styles.root}
      // On the volume page the slider and its button take the touches.
      onPress={tapStage ? advance : undefined}
      disabled={!tapStage}
      accessible={tapStage}
      accessibilityRole={tapStage ? 'button' : undefined}
      accessibilityLabel={
        stage === 'opening'
          ? copy.intro.tagline.replace(/\n+/g, ' ')
          : stage === 'tired'
            ? copy.intro.tired.replace(/\n\+?/g, ' ').replace(/  +/g, ' ')
            : undefined
      }
      accessibilityHint={tapStage ? copy.tapToContinue : undefined}
    >
      <View style={styles.stage} pointerEvents="box-none">
        {stage === 'opening' || leavingStage === 'opening' ? (
          <View style={styles.centerBlock} pointerEvents="none">
            <CleanSentence
              text={copy.intro.tagline}
              leaving={leavingStage === 'opening'}
              waitForClear={false}
              finishNow={stage === 'opening' ? skipWriting : 0}
              reduced={reduced}
              color={color.ink}
            />
          </View>
        ) : null}

        {stage === 'tired' || leavingStage === 'tired' ? (
          <View style={styles.centerBlock} pointerEvents="none">
            <CleanSentence
              text={copy.intro.tired}
              leaving={leavingStage === 'tired'}
              waitForClear
              enterDelayMs={AFTER_CLEAR_MS}
              finishNow={stage === 'tired' ? skipWriting : 0}
              reduced={reduced}
              color={color.ink}
            />
          </View>
        ) : null}

        {stage === 'volume' || leavingStage === 'volume' ? (
          <View style={styles.centerBlock} pointerEvents="none">
            <CleanSentence
              text={copy.intro.volume}
              leaving={leavingStage === 'volume'}
              waitForClear
              enterDelayMs={AFTER_CLEAR_MS}
              finishNow={0}
              reduced={reduced}
              color={color.ink}
            />
          </View>
        ) : null}
        {stage === 'volume' || leavingStage === 'volume' ? (
          // Low, near the thumb, just above its button; it rises in as its line starts and goes with it.
          <View style={styles.volumeBlock} pointerEvents="box-none">
            <VolumeSlider shown={stage === 'volume'} reduced={reduced} delayMs={AFTER_CLEAR_MS} />
          </View>
        ) : null}

        {stage === 'rain' || leavingStage === 'rain' ? (
          <RainBreathStage
            breath={breath}
            leaving={leavingStage === 'rain'}
            reduced={reduced}
            color={color.ink}
            onActivate={breatheOutForThem}
          />
        ) : null}

        {stage === 'done' ? (
          <View style={styles.centerBlock} pointerEvents="none">
            <CleanSentence
              text={copy.intro.rain}
              leaving={false}
              waitForClear={false}
              finishNow={0}
              reduced
              color={color.ink}
            />
          </View>
        ) : null}
      </View>

      <View style={styles.footer} pointerEvents="box-none">
        {stage === 'done' ? (
          <View style={styles.fill}>
            <Button variant="primary" block onPress={onShowMe}>
              {copy.intro.button}
            </Button>
          </View>
        ) : stage === 'volume' || leavingStage === 'volume' ? (
          <Animated.View style={[styles.fill, volumeButtonStyle]} pointerEvents={stage === 'volume' ? 'auto' : 'none'}>
            <Button variant="primary" block onPress={leaveVolume}>
              {copy.volume.button}
            </Button>
          </Animated.View>
        ) : (
          <Animated.View style={[styles.hintBox, hintStyle]} pointerEvents="none">
            <Text style={[styles.hintText, { color: color.ink3 }]}>{copy.tapToContinue}</Text>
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
 * The rain stage: dragging down anywhere on screen (or grabbing the moon) pulls
 * the moon down its track and gathers light under the Dynamic Island. Holding at
 * the bottom draws a luminous brass ring around the moon over 3 seconds so it is
 * unmistakable to hold until "Let go".
 */
function RainBreathStage({
  breath,
  leaving,
  reduced,
  color: inkColor,
  onActivate,
}: {
  breath: IslandBreathHandle
  leaving: boolean
  reduced: boolean
  color: string
  onActivate: () => void
}) {
  const { color } = useTokenColors()
  const covered = useCovered()
  const appActive = useAppActive()
  const { stage, count, hold, phase, drive } = breath
  const time = useAmbientTime(!reduced && !leaving && !covered && appActive && (stage === null || stage === 'invite'))
  const moonY = useSharedValue(0)
  const dragging = useSharedValue(false)
  const detent = useSharedValue(0)

  const shown = useSharedValue(0)
  useEffect(() => {
    shown.set(
      leaving
        ? withTiming(0, { duration: EXIT_MS, easing: Easing.inOut(Easing.quad), reduceMotion: ReduceMotion.System })
        : withDelay(MOON_AFTER_MS, withTiming(1, { duration: 900, easing: Easing.inOut(Easing.quad), reduceMotion: ReduceMotion.System })),
    )
  }, [leaving, shown])

  const tick = () => feel('tick')
  useAnimatedReaction(
    () => moonY.get(),
    (y) => {
      drive.to(y * PULL_PER_PT)
      const d = Math.floor((6 * y) / TRAVEL)
      if (dragging.get() && d > detent.get() && d % 2 === 1 && d < 6) scheduleOnRN(tick)
      detent.set(d)
    },
  )

  // Full-stage downward pan so grabbing the moon OR pulling anywhere on screen works effortlessly.
  const pan = useMemo(
    () =>
      Gesture.Pan()
        .enabled(!leaving)
        .minDistance(4)
        .onBegin(() => {
          'worklet'
          dragging.set(true)
          drive.start()
        })
        .onUpdate((e) => {
          'worklet'
          const y = e.translationY
          // Gentle magnetic detent past the resting well so the moon stays nested inside its ring.
          moonY.set(y <= 0 ? 0 : y <= TRAVEL ? y : TRAVEL + ((y - TRAVEL) * 5) / (y - TRAVEL + 5))
        })
        .onFinalize(() => {
          'worklet'
          dragging.set(false)
          drive.end()
          moonY.set(withTiming(0, { duration: 520, easing: EASE_OUT }))
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- drive worklets write shared values directly
    [leaving, dragging, moonY],
  )

  const wrapStyle = useAnimatedStyle(() => ({
    opacity: shown.get(),
    transform: [{ translateY: (1 - shown.get()) * 8 }],
  }))
  // The hold starts before the bottom (at the breath's mark) and lasts while the pull stays past half
  // of it, so the finger can rest anywhere down there: once held, the moon settles into its circle
  // and stays seated until they let go.
  const seat = useSharedValue(0)
  const seated = breath.stage === 'hold' || breath.stage === 'ready'
  useEffect(() => {
    seat.set(withTiming(seated ? 1 : 0, { duration: 220, easing: EASE_OUT, reduceMotion: ReduceMotion.System }))
  }, [seated, seat])
  /** Where the moon is drawn: under the finger, or seated while held. */
  const shownY = useDerivedValue(() => {
    const y = moonY.get()
    return y + (TRAVEL - y) * seat.get()
  })
  const moonStyle = useAnimatedStyle(() => ({ transform: [{ translateY: shownY.get() }] }))
  const arrowStyles = [0, 1, 2].map((i) =>
    // eslint-disable-next-line react-hooks/rules-of-hooks -- a fixed three, always in this order
    useAnimatedStyle(() => ({
      opacity: (0.2 + 0.8 * cascade(time.get(), i)) * Math.max(0, 1 - shownY.get() / (TRAVEL * (0.45 + 0.2 * i))),
    })),
  )

  // Live SVG progress ring drawn directly around the moon while holding at the bottom.
  const ringProps = useAnimatedProps(() => {
    const h = hold.get()
    const exhaling = phase.get() === BREATH_OUT
    return {
      strokeDashoffset: RING_CIRC * (1 - h),
      strokeOpacity: !exhaling && h > 0.005 ? 0.95 : 0,
    }
  })

  const ready = stage === 'ready'
  const holding = stage === 'hold'
  const words =
    stage === 'in'
      ? breathCopy.in
      : holding
        ? breathCopy.hold
        : ready
          ? breathCopy.letGo
          : stage === 'out'
            ? breathCopy.out
            : copy.intro.pullMoon

  return (
    <GestureDetector gesture={pan}>
      <View style={styles.rainHitArea} collapsable={false}>
        <CleanSentence
          text={copy.intro.rain}
          leaving={leaving}
          waitForClear
          enterDelayMs={AFTER_CLEAR_MS}
          finishNow={0}
          reduced={reduced}
          color={inkColor}
        />

        <Animated.View style={[styles.pullBlock, wrapStyle]}>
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
              {/* Circular resting well at the bottom so "pull here & hold" is immediately legible. */}
              <View
                style={[
                  styles.well,
                  {
                    borderColor: ready ? color.accent : holding ? 'rgba(224, 196, 138, 0.35)' : color.lineStrong,
                  },
                ]}
              />
            </GlassSurface>

            <Animated.View style={[styles.moon, moonStyle]}>
              <Svg width={RING_SIZE} height={RING_SIZE} style={styles.holdRing} pointerEvents="none">
                <AnimatedCircle
                  cx={RING_SIZE / 2}
                  cy={RING_SIZE / 2}
                  r={RING_R}
                  fill="none"
                  stroke={color.accent}
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  strokeDasharray={[RING_CIRC, RING_CIRC]}
                  transform={`rotate(-90 ${RING_SIZE / 2} ${RING_SIZE / 2})`}
                  animatedProps={ringProps}
                />
              </Svg>
              <GlassSurface
                variant="elevated"
                radius={MOON / 2}
                tint={ready ? GLASS_TINT.primary : holding ? GLASS_TINT.selected : undefined}
                style={styles.moonGlass}
              >
                <Moon
                  size={22}
                  strokeWidth={1.7}
                  color={ready ? color.accent : color.ink}
                  fill={ready ? color.accent : 'transparent'}
                />
              </GlassSurface>
            </Animated.View>
          </View>

          <View style={styles.breathSlot} pointerEvents="none">
            {/* Sequential fade prevents two captions (e.g. "Breathe in" and "Hold") from ever overlapping. */}
            <FadeSwap swapKey={words} reduced={reduced} style={styles.breathSwap}>
              <Text style={[styles.breathWords, { color: ready ? color.accent : color.ink2 }]} numberOfLines={1}>
                {words}
              </Text>
            </FadeSwap>
            <View style={styles.countSlot}>
              {holding ? (
                <AnimatedText
                  key={count}
                  entering={FadeIn.duration(260)}
                  exiting={FadeOut.duration(180)}
                  style={[styles.count, { color: color.ink }]}
                >
                  {count}
                </AnimatedText>
              ) : null}
            </View>
          </View>
        </Animated.View>
      </View>
    </GestureDetector>
  )
}

/** Copy written in by the pen, and faded up and away when it's done with. */
export function CleanSentence({
  text,
  together = false,
  leaving,
  waitForClear,
  enterDelayMs = ENTER_DELAY_MS,
  finishNow,
  reduced,
  color,
}: {
  text: string
  /** Write every line at once, as one paragraph, instead of a line after another. */
  together?: boolean
  leaving: boolean
  waitForClear: boolean
  /** How long `waitForClear` waits for the line before it to clear. */
  enterDelayMs?: number
  /** Incremented when the user taps mid-write to finish the sentence smoothly right away. */
  finishNow: number
  reduced: boolean
  color: string
}) {
  const plan = useMemo(() => writePlan(text, { together }), [text, together])
  const pen = useSharedValue(reduced ? plan.end : 0)
  const exit = useSharedValue(0)
  const delay = waitForClear && !reduced ? enterDelayMs : 0
  const mountedAt = useRef(Date.now())

  useEffect(() => {
    if (reduced) return
    const moves = plan.moves.map((m) =>
      withDelay(m.delay, withTiming(m.to, { duration: m.ms, easing: Easing.inOut(Easing.sin), reduceMotion: ReduceMotion.System })),
    )
    pen.set(withDelay(delay, withSequence(...moves)))
    // Mount only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Only a tap on this line hurries it: a count left over from an earlier line mustn't (it would appear all at once).
  const finishAtMount = useRef(finishNow)
  useEffect(() => {
    if (finishNow <= finishAtMount.current || reduced) return
    // The rest, written quickly, and still after the line before has gone if it hasn't yet.
    const wait = Math.max(0, delay - (Date.now() - mountedAt.current))
    const ms = Math.min(900, Math.max(360, ((plan.end - pen.get()) / (PEN_CPS * HURRY)) * 1000))
    pen.set(withDelay(wait, withTiming(plan.end, { duration: ms, easing: Easing.out(Easing.sin), reduceMotion: ReduceMotion.System })))
  }, [finishNow, plan.end, pen, reduced, delay])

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
                <InkWord key={`${i}-${w.text}`} word={w.text} at={w.at} len={w.len} pen={pen} color={color} />
              ))}
            </View>
          ),
        )}
      </View>
    </Animated.View>
  )
}

/** A word inked as the pen passes over it: explicit row gap keeps word spacing natural (never crushed). */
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
  volumeBlock: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 12,
  },
  rainHitArea: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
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
    top: MOON + 16,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  arrow: {
    marginTop: -4,
  },
  well: {
    position: 'absolute',
    bottom: 6,
    width: MOON,
    height: MOON,
    borderRadius: MOON / 2,
    borderWidth: 1,
    alignSelf: 'center',
  },
  moon: {
    position: 'absolute',
    top: 6,
    width: MOON,
    height: MOON,
    alignItems: 'center',
    justifyContent: 'center',
  },
  holdRing: {
    position: 'absolute',
    top: -(RING_SIZE - MOON) / 2,
    left: -(RING_SIZE - MOON) / 2,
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
    columnGap: 7.5,
  },
  stanzaGap: {
    height: 16,
  },
  sentenceText: {
    fontSize: 27,
    lineHeight: 36,
    fontWeight: '400',
    letterSpacing: -0.35,
    textAlign: 'center',
  },
  breathSlot: {
    marginTop: 22,
    alignSelf: 'stretch',
    alignItems: 'center',
    height: 64,
  },
  breathSwap: {
    alignSelf: 'stretch',
    alignItems: 'center',
  },
  breathWords: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '500',
    letterSpacing: 0.15,
    textAlign: 'center',
  },
  countSlot: {
    position: 'absolute',
    top: 26,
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
  hintText: {
    fontSize: 14,
    fontWeight: '400',
    letterSpacing: 0.2,
  },
})
