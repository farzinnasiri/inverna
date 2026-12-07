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

const STRANDS = [
  { opacity: 0.96, width: 2.2 },
  { opacity: 0.52, width: 1.55 },
  { opacity: 0.3, width: 1.15 },
] as const
const POINTS = 128

/**
 * One strand of thought, drawn as a C1-smooth quadratic midpoint spline (zero
 * polygonal kinks even at tight high-busyness loops).
 */
function strandPath(w: number, h: number, busy: number, clock: number, strand: number): string {
  'worklet'
  const TAU = Math.PI * 2
  const mid = h / 2
  const baseWave = 0.065 + busy * 0.095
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
    const x = t * w + r * Math.cos(ang) * taper
    const y = mid + wave + r * Math.sin(ang * (1 + strand * 0.38)) * taper
    if (i === 0) {
      d = `M${x.toFixed(1)} ${y.toFixed(1)}`
    } else if (i === POINTS) {
      d += `Q${prevX.toFixed(1)} ${prevY.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`
    } else {
      d += `Q${prevX.toFixed(1)} ${prevY.toFixed(1)} ${((prevX + x) * 0.5).toFixed(1)} ${((prevY + y) * 0.5).toFixed(1)}`
    }
    prevX = x
    prevY = y
  }
  return d
}

function Strand({ index, w, h, busy, clock }: { index: number; w: number; h: number; busy: SharedValue<number>; clock: SharedValue<number> }) {
  const spec = STRANDS[index]!
  // Compute strand 0's spline once per frame and share it across both the lead thread and its halo.
  const d = useDerivedValue(() => strandPath(w, h, busy.get(), clock.get(), index))
  const stroke = useDerivedValue(() => interpolateColor(busy.get(), [0, 0.5, 1], [MIND_CALM, MIND_MID, MIND_BUSY]))
  const props = useAnimatedProps(() => ({
    d: d.get(),
    stroke: stroke.get(),
    strokeWidth: spec.width,
    strokeOpacity: spec.opacity,
  }))
  const haloProps = useAnimatedProps(() => ({
    d: index === 0 ? d.get() : '',
    stroke: stroke.get(),
    strokeWidth: 7.5,
    strokeOpacity: 0.14,
  }))
  return (
    <>
      {index === 0 ? <AnimatedPath animatedProps={haloProps} fill="none" strokeLinecap="round" strokeLinejoin="round" /> : null}
      <AnimatedPath animatedProps={props} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </>
  )
}

/**
 * A picture of a mind at bedtime: three threads of thought that knot
 * themselves up when busy and smooth out into a quiet wave.
 */
export function MindTangle({
  busy,
  busyValue,
  height = 150,
  reduced,
}: {
  busy: number
  /** Optional live shared value (0..1) driven directly by a hold gesture without React re-renders. */
  busyValue?: SharedValue<number>
  height?: number
  reduced: boolean
}) {
  const [w, setW] = useState(0)
  const internalBusy = useSharedValue(busy)
  const activeBusy = busyValue ?? internalBusy
  const covered = useCovered()
  const appActive = useAppActive()
  const time = useAmbientTime(!reduced && !covered && appActive)
  // 0..1 every 14 seconds, on the shared clock.
  const clock = useDerivedValue(() => (time.get() / 14) % 1)

  useEffect(() => {
    if (busyValue) return
    internalBusy.set(withTiming(busy, { duration: 260, easing: Easing.out(Easing.quad), reduceMotion: ReduceMotion.System }))
  }, [busy, busyValue, internalBusy])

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
            <Strand key={i} index={STRANDS.length - 1 - i} w={w} h={height} busy={activeBusy} clock={clock} />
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
