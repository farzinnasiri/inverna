import { useCallback, useEffect, useMemo, useRef } from 'react'
import { StyleSheet, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  interpolateColor,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { AnimatedText } from '@/ui/rn/Text'
import { scheduleOnRN } from 'react-native-worklets'
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg'
import { Flame, Moon, Snowflake, Sun } from 'lucide-react-native'
import { WARMTH_STEPS } from '@/core/night'
import { feel } from '@/ui/feel'
import { GlassLens } from './Glass'
import { EASE_OUT } from './motion'

/**
 * One of the night light's two dials, a page each: warmth (cool at the left
 * end, amber at the right) or brightness (dark at the left, as the screen is
 * at the right). One control: a finger anywhere on it turns it like a knob.
 * The mark rides the engraved ring and the glass knob in the middle turns
 * with it, its light showing the setting. Seven detents, a tick under the
 * finger at each, and the screen itself changes as they turn (the parent
 * sets the night light from `onChange`).
 */

const STEPS = WARMTH_STEPS.length
/** The ring runs from lower left, over the top, to lower right: 270°, the gap at the bottom. */
const SWEEP = 270
const START = -SWEEP / 2
const PER_STEP = SWEEP / (STEPS - 1)
const MARK = 16
const HALO = 38

export type DialKind = 'warmth' | 'brightness'

/** Each dial's two ends: the colour of the track and the mark, low to high. */
const INK: Record<DialKind, { low: string; high: string; glowLow: string; glowHigh: string }> = {
  warmth: { low: '#BCD2FF', high: '#FFB25C', glowLow: 'rgba(188,210,255,0.24)', glowHigh: 'rgba(255,178,92,0.3)' },
  brightness: { low: '#6E7386', high: '#FFF1DA', glowLow: 'rgba(110,115,134,0.06)', glowHigh: 'rgba(255,241,218,0.3)' },
}

const angleOf = (step: number) => {
  'worklet'
  return START + step * PER_STEP
}

export function LightDial({
  kind,
  size,
  step,
  onChange,
  reduced,
  intro = false,
  label,
  stepLabels,
}: {
  kind: DialKind
  size: number
  step: number
  /** It came to a new step. */
  onChange: (step: number) => void
  reduced: boolean
  /** Arriving: it sweeps up from its first step to where it starts, so it shows it turns. */
  intro?: boolean
  /** VoiceOver: the dial is one adjustable control, its value said in words. */
  label: string
  stepLabels: readonly string[]
}) {
  const ink = INK[kind]
  const c = size / 2
  const ringR = c - 26
  const knob = Math.round(size * 0.5)
  const knobR = knob / 2

  // Where it points, in steps (fractional while a finger turns it).
  const value = useSharedValue(intro && !reduced ? 0 : step)
  const appear = useSharedValue(intro && !reduced ? 0 : 1)
  const holding = useSharedValue(0)

  const props = useRef({ onChange })
  props.current = { onChange }
  const turning = useRef(false)

  // The parent's value (a reset, a recalibration starting where the light is) when nobody is turning it.
  useEffect(() => {
    if (turning.current) return
    value.set(reduced ? step : withSpring(step, { duration: 500, dampingRatio: 1 }))
  }, [step, value, reduced])

  useEffect(() => {
    if (!intro || reduced) return
    appear.set(withTiming(1, { duration: 900, easing: EASE_OUT, reduceMotion: ReduceMotion.System }))
    value.set(withDelay(700, withTiming(step, { duration: 1300, easing: Easing.inOut(Easing.cubic), reduceMotion: ReduceMotion.System })))
    // Arrival only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const stepped = useCallback((next: number) => {
    feel('tick')
    props.current.onChange(next)
  }, [])
  const began = useCallback(() => {
    turning.current = true
  }, [])
  const ended = useCallback(() => {
    turning.current = false
  }, [])

  const last = useSharedValue(0)
  const shown = useSharedValue(0)
  const pan = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(0)
        .onBegin((e) => {
          'worklet'
          const dx = e.x - c
          const dy = e.y - c
          if (Math.sqrt(dx * dx + dy * dy) > c + 8) return
          holding.set(1)
          last.set((Math.atan2(dy, dx) * 180) / Math.PI)
          shown.set(Math.round(value.get()))
          scheduleOnRN(began)
        })
        .onUpdate((e) => {
          'worklet'
          if (holding.get() === 0) return
          const a = (Math.atan2(e.y - c, e.x - c) * 180) / Math.PI
          let d = a - last.get()
          if (d > 180) d -= 360
          if (d < -180) d += 360
          last.set(a)
          const next = Math.min(STEPS - 1, Math.max(0, value.get() + d / PER_STEP))
          value.set(next)
          const s = Math.round(next)
          if (s !== shown.get()) {
            shown.set(s)
            scheduleOnRN(stepped, s)
          }
        })
        .onFinalize(() => {
          'worklet'
          if (holding.get() === 0) return
          // Settles into its detent.
          value.set(withSpring(Math.round(value.get()), { duration: 380, dampingRatio: 0.8 }))
          holding.set(0)
          scheduleOnRN(ended)
        }),
    [c, holding, last, shown, value, began, stepped, ended],
  )

  const turnStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${angleOf(value.get())}deg` }] }))
  const markInk = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(value.get(), [0, STEPS - 1], [ink.low, ink.high]),
    transform: [{ scale: holding.get() === 1 ? 1.25 : 1 }],
  }))
  // Its light: a soft disc of the same colour, larger while a finger holds it.
  const haloInk = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(value.get(), [0, STEPS - 1], [ink.low, ink.high]),
    opacity: holding.get() === 1 ? 0.32 : 0.2,
    transform: [{ scale: holding.get() === 1 ? 1.3 : 1 }],
  }))
  // The knob's own light grows and takes the dial's colour.
  const iconStyle = useAnimatedStyle(() => {
    const k = value.get() / (STEPS - 1)
    return { opacity: 0.45 + 0.55 * k, transform: [{ scale: 0.78 + 0.4 * k }] }
  })
  const glowStyle = useAnimatedStyle(() => {
    const k = value.get() / (STEPS - 1)
    return {
      opacity: 0.35 + 0.65 * k,
      backgroundColor: interpolateColor(value.get(), [0, STEPS - 1], [ink.glowLow, ink.glowHigh]),
    }
  })
  const appearStyle = useAnimatedStyle(() => ({ opacity: appear.get(), transform: [{ scale: 0.94 + 0.06 * appear.get() }] }))

  // The engraved ring: a track from one end's colour to the other's, and a tick at each step.
  const point = (deg: number, r: number) => {
    const a = ((deg - 90) * Math.PI) / 180
    return { x: c + Math.cos(a) * r, y: c + Math.sin(a) * r }
  }
  const from = point(START, ringR)
  const to = point(-START, ringR)
  const track = `M ${from.x} ${from.y} A ${ringR} ${ringR} 0 1 1 ${to.x} ${to.y}`
  const ends = { low: point(START - 24, ringR), high: point(-START + 24, ringR) }
  const gradient = `dialTrack-${kind}`
  const LowIcon = kind === 'warmth' ? Snowflake : Moon
  const HighIcon = kind === 'warmth' ? Flame : Sun
  const KnobIcon = kind === 'warmth' ? Flame : Sun

  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[{ width: size, height: size }, appearStyle]}>
        <Svg width={size} height={size} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs>
            <LinearGradient id={gradient} x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor={ink.low} stopOpacity="0.55" />
              <Stop offset="1" stopColor={ink.high} stopOpacity="0.75" />
            </LinearGradient>
          </Defs>
          <Circle cx={c} cy={c} r={c - 1} stroke="rgba(255,255,255,0.08)" strokeWidth={1} fill="rgba(255,255,255,0.015)" />
          <Circle cx={c} cy={c} r={knobR + 10} stroke="rgba(255,255,255,0.06)" strokeWidth={1} fill="none" />
          <Path d={track} stroke={`url(#${gradient})`} strokeWidth={2} strokeLinecap="round" fill="none" />
          {WARMTH_STEPS.map((_, i) => {
            const inner = point(angleOf(i), ringR - 9)
            const outer = point(angleOf(i), ringR + 9)
            const t = i / (STEPS - 1)
            return (
              <Line
                key={i}
                x1={inner.x}
                y1={inner.y}
                x2={outer.x}
                y2={outer.y}
                stroke={t < 0.5 ? ink.low : ink.high}
                strokeOpacity={0.35 + 0.3 * Math.abs(t - 0.5) * 2}
                strokeWidth={1.5}
                strokeLinecap="round"
              />
            )
          })}
        </Svg>

        {/* What each end means, in the gap at the bottom. */}
        <View pointerEvents="none" style={[styles.endIcon, { left: ends.low.x - 9, top: ends.low.y - 9 }]}>
          <LowIcon size={18} strokeWidth={1.7} color={ink.low} />
        </View>
        <View pointerEvents="none" style={[styles.endIcon, { left: ends.high.x - 9, top: ends.high.y - 9 }]}>
          <HighIcon size={18} strokeWidth={1.7} color={ink.high} />
        </View>

        {/* The mark, riding the ring. */}
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, turnStyle]}>
          <Animated.View style={[styles.halo, { left: c - HALO / 2, top: c - ringR - HALO / 2 }, haloInk]} />
          <Animated.View style={[styles.mark, { left: c - MARK / 2, top: c - ringR - MARK / 2 }, markInk]} />
        </Animated.View>

        {/* The knob: glass, turning with the mark, its light showing the setting. */}
        <View pointerEvents="none" style={[styles.knob, { left: c - knobR, top: c - knobR, width: knob, height: knob }]}>
          <Animated.View style={[styles.knobGlow, { borderRadius: knobR + 14 }, glowStyle]} />
          <GlassLens size={knob}>
            <Animated.View style={iconStyle}>
              <KnobIcon size={34} strokeWidth={1.6} color={kind === 'warmth' ? '#FFD9A8' : '#FFF4E2'} />
            </Animated.View>
          </GlassLens>
          <Animated.View style={[StyleSheet.absoluteFill, turnStyle]}>
            <View style={[styles.notch, { left: knobR - 1.5, top: 7 }]} />
          </Animated.View>
        </View>

        {/* VoiceOver: one control, swiped up and down a step at a time. */}
        <View
          style={StyleSheet.absoluteFill}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={label}
          accessibilityValue={{ text: stepLabels[step] }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) => {
            const next = Math.min(STEPS - 1, Math.max(0, step + (e.nativeEvent.actionName === 'increment' ? 1 : -1)))
            if (next !== step) onChange(next)
          }}
          pointerEvents="none"
        />
      </Animated.View>
    </GestureDetector>
  )
}

const styles = StyleSheet.create({
  endIcon: {
    position: 'absolute',
    width: 18,
    height: 18,
    opacity: 0.8,
  },
  mark: {
    position: 'absolute',
    width: MARK,
    height: MARK,
    borderRadius: MARK / 2,
  },
  halo: {
    position: 'absolute',
    width: HALO,
    height: HALO,
    borderRadius: HALO / 2,
  },
  knob: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  knobGlow: {
    position: 'absolute',
    top: -14,
    left: -14,
    right: -14,
    bottom: -14,
  },
  notch: {
    position: 'absolute',
    width: 3,
    height: 14,
    borderRadius: 1.5,
    backgroundColor: '#FFF4E2',
  },
})

/**
 * A dial's setting in words, over it ("Warm", "Dim"): it changes as they
 * turn, and it's what the recap says back. Placed and set like the sound
 * page's name.
 */
export function DialWords({ text, reduced }: { text: string; reduced: boolean }) {
  const shown = text.charAt(0).toUpperCase() + text.slice(1)
  return (
    <View style={wordStyles.slot} pointerEvents="none">
      <AnimatedText
        key={shown}
        entering={reduced ? undefined : FadeIn.delay(120).duration(360)}
        exiting={reduced ? undefined : FadeOut.duration(140)}
        style={wordStyles.words}
        accessibilityLiveRegion="polite"
      >
        {shown}
      </AnimatedText>
    </View>
  )
}

const wordStyles = StyleSheet.create({
  slot: {
    height: 40,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
  },
  words: {
    position: 'absolute',
    color: '#FFE2B0',
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '300',
    letterSpacing: -0.4,
  },
})
