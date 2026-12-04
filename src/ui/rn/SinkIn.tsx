import { useEffect, useMemo, useRef } from 'react'
import { StyleSheet, View, useWindowDimensions } from 'react-native'
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import type { CueName } from '@/core/sound/engine'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { feelMoment } from '@/ui/onboardingFeel'
import { useAmbientTime, useCovered } from './ambientClock'
import { useAppActive } from './hooks'

/** Through the surface: the drop, the thud, and the rain going muffled. */
const SURFACE_MS = 200
/** Sinking: the world above drifts up and its light goes out overhead. */
const DOWN_MS = 2300
/** Dark and still for a moment; only the motes rising. */
const QUIET_MS = 500
/** The deep comes up underneath, warmer, with the first question's scene. */
const UP_MS = 2400
const UP_AT_MS = SURFACE_MS + DOWN_MS + QUIET_MS
/** The whole way down, from the surface to the first question. */
export const SINK_MS = UP_AT_MS + UP_MS
/** How muffled the rain is under the surface, and once they've settled. */
const UNDER = 0.9
export const SETTLED = 0.35

/**
 * How far the scene moves as they pass it, as a share of the screen. It's
 * enlarged a little as it moves so its edges never come into view: no line,
 * no band of black at the bottom.
 */
const RISE = 0.05
const DEEP_RISE = 0.03

/**
 * The scene's look at a depth, for the view the backdrop sits in: 0 at the
 * surface, 1 deepest and dark, 2 settled in the deep. Past the surface it
 * drifts up and dims (the light going out overhead); the deep then comes up
 * from just below, as the next page's scene.
 */
export function sunkScene(depth: number, height: number) {
  'worklet'
  if (depth <= 1) {
    const d = Math.max(0, depth)
    const light = Math.pow(1 - Math.min(1, d * 1.2), 1.4)
    return { opacity: light, transform: [{ translateY: -RISE * height * d }, { scale: 1 + 2 * RISE * d }] }
  }
  const v = Math.min(1, depth - 1)
  return { opacity: v, transform: [{ translateY: DEEP_RISE * height * (1 - v) }, { scale: 1 + 2 * DEEP_RISE * (1 - v) }] }
}

const MOTES = 18

/** A mote's place: deterministic, so every run looks the same. */
function mote(i: number) {
  const r = (n: number) => {
    const x = Math.sin((i + 1) * 12.9898 + n * 78.233) * 43758.5453
    return x - Math.floor(x)
  }
  return {
    x: r(1),
    offset: r(2),
    speed: 18 + r(3) * 26,
    size: 2 + Math.round(r(4) * 2),
    sway: 3 + r(5) * 7,
    bright: 0.35 + r(6) * 0.45,
    warm: r(7) < 0.4,
  }
}

/** One mote of light rising slowly past them, on the ambient clock. */
function Mote({
  i,
  height,
  width,
  time,
  shown,
  ink,
  warm,
}: {
  i: number
  height: number
  width: number
  time: SharedValue<number>
  shown: SharedValue<number>
  ink: string
  warm: string
}) {
  const m = useMemo(() => mote(i), [i])
  const style = useAnimatedStyle(() => {
    const t = time.get()
    const travel = height + 40
    const y = height - ((t * m.speed + m.offset * travel) % travel)
    return {
      opacity: shown.get() * m.bright,
      transform: [{ translateX: m.x * width + Math.sin(t * 0.5 + i) * m.sway }, { translateY: y }],
    }
  })
  return (
    <Animated.View
      style={[styles.mote, { width: m.size, height: m.size, borderRadius: m.size / 2, backgroundColor: m.warm ? warm : ink }, style]}
    />
  )
}

/**
 * Onboarding's way from the welcome to the first question, about five and a
 * half seconds and no words: they sink through the surface of the water the
 * welcome ended on. One deep thud as they go under, then quiet; the rain goes
 * muffled, as heard from under water; the world above drifts up and its light
 * goes out overhead; slow motes of light rise past them in the dark; then a
 * warmer, still deep comes up underneath (the first question's scene), where
 * the questions wait.
 *
 * The scene itself moves: Onboarding sets `depth` on the view the backdrop
 * sits in (`sunkScene`). The motes are drawn full screen over it, under the
 * page chrome. Onboarding owns the sound: `onMuffle` goes to the sound store.
 */
export function SinkIn({
  depth,
  onMuffle,
  onCue,
  onDone,
}: {
  depth: SharedValue<number>
  onMuffle: (amount: number, rampSeconds: number) => void
  onCue: (name: CueName, volume?: number) => void
  onDone: () => void
}) {
  const { color } = useTokenColors()
  const { width, height } = useWindowDimensions()
  const covered = useCovered()
  const appActive = useAppActive()
  const time = useAmbientTime(!covered && appActive)
  const motes = useSharedValue(0)

  const props = useRef({ onMuffle, onCue, onDone })
  props.current = { onMuffle, onCue, onDone }

  useEffect(() => {
    const ease = (to: number, ms: number, curve = Easing.inOut(Easing.cubic)) =>
      withTiming(to, { duration: ms, easing: curve, reduceMotion: ReduceMotion.System })
    depth.set(0)
    depth.set(
      withSequence(
        withDelay(SURFACE_MS, ease(1, DOWN_MS, Easing.inOut(Easing.sin))),
        withDelay(QUIET_MS, ease(2, UP_MS, Easing.inOut(Easing.quad))),
      ),
    )
    // The motes come as the light goes, stay through the dark, and are gone as the deep settles.
    motes.set(
      withSequence(
        withDelay(SURFACE_MS + DOWN_MS * 0.35, ease(1, 1400)),
        withDelay(UP_AT_MS - SURFACE_MS - DOWN_MS * 0.35 - 1400, ease(0, UP_MS - 300)),
      ),
    )

    const stopFeel = { current: () => {} }
    const timers = [
      setTimeout(() => {
        props.current.onCue('drop', 0.6)
        props.current.onMuffle(UNDER, 0.9)
        stopFeel.current = feelMoment('sink')
      }, SURFACE_MS),
      setTimeout(() => props.current.onMuffle(SETTLED, 2.5), UP_AT_MS),
      setTimeout(() => props.current.onDone(), SINK_MS),
    ]
    return () => {
      timers.forEach(clearTimeout)
      stopFeel.current()
      // Leaving early (back, or the app closing onboarding): the scene is never left sunk.
      depth.set(2)
    }
    // Mount only: the way down plays once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {Array.from({ length: MOTES }, (_, i) => (
        <Mote key={i} i={i} width={width} height={height} time={time} shown={motes} ink={color.ink} warm={color.accent} />
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  mote: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
})
