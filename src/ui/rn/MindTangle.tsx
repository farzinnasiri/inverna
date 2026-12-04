import { useEffect, useState } from 'react'
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native'
import Animated, {
  Easing,
  interpolateColor,
  ReduceMotion,
  useAnimatedProps,
  useDerivedValue,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import Svg, { Path } from 'react-native-svg'
import { useAmbientTime, useCovered } from './ambientClock'
import { useAppActive } from './hooks'

const AnimatedPath = Animated.createAnimatedComponent(Path)

/** Calm is cool silver-blue, mid passes cleanly through warm stone-gold (never muddy mauve), busy runs ember amber. */
export const MIND_CALM = '#8FB0FF'
export const MIND_MID = '#D9C5A0'
export const MIND_BUSY = '#F2944A'
/** Warm antique brass tint when the calmed single line pulses with the heartbeat. */
const MIND_PULSE = '#E0C896'

const STRANDS = [
  { opacity: 0.96, width: 2.2 },
  { opacity: 0.52, width: 1.55 },
  { opacity: 0.3, width: 1.15 },
] as const
const POINTS = 160

/**
 * One strand of thought, drawn as a C1-smooth quadratic midpoint spline (zero
 * polygonal kinks even at tight high-busyness loops). Quiet: a slow, even wave
 * (or a single serene line that breathes with `pulse` when collapsed). Busy:
 * the same line loops back on itself cleanly, tapered so both ends stay calm.
 */
function strandPath(
  w: number,
  h: number,
  busy: number,
  clock: number,
  strand: number,
  collapse: boolean,
  pulse: number,
): string {
  'worklet'
  const TAU = Math.PI * 2
  const mid = h / 2
  const baseWave = collapse ? 0.012 + busy * 0.13 : 0.065 + busy * 0.095
  // Ease the loop radius slightly so high-busyness strands knot organically without sharp cusps.
  const bCurve = Math.pow(Math.max(0, Math.min(1, busy)), 1.08)
  const turns = 4.2 + strand * 1.6
  let d = ''
  let prevX = 0
  let prevY = mid
  for (let i = 0; i <= POINTS; i++) {
    const t = i / POINTS
    const taper = Math.sin(t * Math.PI)
    const r = bCurve * h * 0.21 * (0.3 + 0.7 * taper)
    const ang = t * TAU * turns + clock * TAU * (strand + 1) + strand * 2.1
    const wave = Math.sin(t * TAU * 1.5 + clock * TAU + strand * 1.3) * h * baseWave
    // When collapsed to one calm line, each heartbeat sends a soft swell across the middle.
    const beatSwell = strand === 0 && pulse > 0.005 ? Math.sin(t * Math.PI * 3 - pulse * Math.PI) * h * 0.055 * pulse * taper : 0
    const x = t * w + r * Math.cos(ang) * taper
    const y = mid + wave + beatSwell + r * Math.sin(ang * (1 + strand * 0.38)) * taper
    if (i === 0) {
      d = `M${x.toFixed(1)} ${y.toFixed(1)}`
    } else if (i === POINTS) {
      d += `Q${prevX.toFixed(1)} ${prevY.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`
    } else {
      const mx = (prevX + x) * 0.5
      const my = (prevY + y) * 0.5
      d += `Q${prevX.toFixed(1)} ${prevY.toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`
    }
    prevX = x
    prevY = y
  }
  return d
}

function Strand({
  index,
  w,
  h,
  busy,
  clock,
  collapse,
  pulse,
}: {
  index: number
  w: number
  h: number
  busy: SharedValue<number>
  clock: SharedValue<number>
  collapse: boolean
  pulse: SharedValue<number>
}) {
  const spec = STRANDS[index]!
  const props = useAnimatedProps(() => {
    const b = busy.get()
    const p = pulse.get()
    // Secondary strands dissolve as the tangle settles into one single calm line.
    const fade = collapse && index > 0 ? Math.min(1, b / 0.25) : 1
    const baseStroke = interpolateColor(b, [0, 0.5, 1], [MIND_CALM, MIND_MID, MIND_BUSY])
    const stroke = index === 0 && p > 0.01 ? interpolateColor(p, [0, 1], [baseStroke, MIND_PULSE]) : baseStroke
    const strokeWidth = index === 0 ? spec.width + p * 1.4 : spec.width
    return {
      d: strandPath(w, h, b, clock.get(), index, collapse, p),
      stroke,
      strokeWidth,
      strokeOpacity: spec.opacity * fade,
    }
  })
  // Soft luminous under-stroke on the lead thread so it feels lit like Play's ribbon.
  const haloProps = useAnimatedProps(() => {
    if (index !== 0) return { d: '', stroke: MIND_CALM, strokeWidth: 0, strokeOpacity: 0 }
    const b = busy.get()
    const p = pulse.get()
    const baseStroke = interpolateColor(b, [0, 0.5, 1], [MIND_CALM, MIND_MID, MIND_BUSY])
    const stroke = p > 0.01 ? interpolateColor(p, [0, 1], [baseStroke, MIND_PULSE]) : baseStroke
    return {
      d: strandPath(w, h, b, clock.get(), 0, collapse, p),
      stroke,
      strokeWidth: 7.5 + p * 2.5,
      strokeOpacity: 0.14 + p * 0.1,
    }
  })
  return (
    <>
      {index === 0 ? <AnimatedPath animatedProps={haloProps} fill="none" strokeLinecap="round" strokeLinejoin="round" /> : null}
      <AnimatedPath animatedProps={props} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </>
  )
}

/**
 * A picture of a mind at bedtime: three threads of thought that knot
 * themselves up when busy and smooth out into a quiet wave (or a single
 * pulsing line when `collapseToSingle` is set on the science page).
 */
export function MindTangle({
  busy,
  busyValue,
  pulse,
  collapseToSingle = false,
  height = 150,
  reduced,
  settleMs = 260,
}: {
  busy: number
  /** Optional live shared value (0..1) driven directly by a hold gesture without React re-renders. */
  busyValue?: SharedValue<number>
  /** Optional heartbeat pulse (0..1) rippling through the calmed single line. */
  pulse?: SharedValue<number>
  /** Fade secondary threads out as busy reaches 0, leaving one single calm line. */
  collapseToSingle?: boolean
  height?: number
  reduced: boolean
  /** How long a change of `busy` takes to show: quick under the slider, slow when it's the point. */
  settleMs?: number
}) {
  const [w, setW] = useState(0)
  const internalBusy = useSharedValue(busy)
  const internalPulse = useSharedValue(0)
  const activeBusy = busyValue ?? internalBusy
  const activePulse = pulse ?? internalPulse
  const covered = useCovered()
  const appActive = useAppActive()
  const time = useAmbientTime(!reduced && !covered && appActive)
  // 0..1 every 14 seconds, on the shared clock.
  const clock = useDerivedValue(() => (time.get() / 14) % 1)

  useEffect(() => {
    if (busyValue) return
    internalBusy.set(withTiming(busy, { duration: settleMs, easing: Easing.out(Easing.quad), reduceMotion: ReduceMotion.System }))
  }, [busy, busyValue, internalBusy, settleMs])

  return (
    <View
      style={[styles.wrap, { height }]}
      onLayout={(e: LayoutChangeEvent) => setW(Math.round(e.nativeEvent.layout.width))}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {w > 0 ? (
        <Svg width={w} height={height}>
          {STRANDS.map((_, i) => (
            <Strand
              key={i}
              index={STRANDS.length - 1 - i}
              w={w}
              h={height}
              busy={activeBusy}
              clock={clock}
              collapse={collapseToSingle}
              pulse={activePulse}
            />
          ))}
        </Svg>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
  },
})
