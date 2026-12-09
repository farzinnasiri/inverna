import { useState } from 'react'
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native'
import Animated, { useAnimatedProps, useDerivedValue, type SharedValue } from 'react-native-reanimated'
import Svg, { Path } from 'react-native-svg'
import { useAmbientTime, useCovered } from './ambientClock'
import { useAppActive } from './hooks'

const AnimatedPath = Animated.createAnimatedComponent(Path)

/**
 * The pictures on onboarding's soft noise and soft chords pages, made like
 * the busy-mind page's MindTangle: they follow the slider under the finger
 * (`amount`, 0..1, on the UI thread) and drift on the ambient clock.
 *
 * Soft noise is grain: a faint line at None, filling the room with fine
 * specks that shimmer the further it goes, like the hiss it is. Soft chords
 * are a few slow lines that swell and spread apart, with notes drifting along
 * them when there's more.
 */

/** A fixed scatter (the same every time): where each speck sits, how big, how fast it drifts. */
function scatter(n: number) {
  const out: { x: number; y: number; r: number; v: number }[] = []
  let seed = 7
  const rnd = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  for (let i = 0; i < n; i++) out.push({ x: rnd(), y: rnd(), r: rnd(), v: 0.3 + 0.7 * rnd() })
  return out
}
const GRAIN = scatter(380)
/** Three sizes, each its own path: the smallest brightest, the largest faintest. */
const TIERS = [
  { from: 0, to: 0.45, radius: 1.1, opacity: 0.85 },
  { from: 0.45, to: 0.8, radius: 1.7, opacity: 0.6 },
  { from: 0.8, to: 1.01, radius: 2.5, opacity: 0.38 },
] as const

function grainPath(w: number, h: number, a: number, t: number, tier: number): string {
  'worklet'
  const spec = TIERS[tier]!
  // A little is a few specks; a lot fills the room, bigger and brighter.
  const shown = Math.round(GRAIN.length * Math.pow(a, 1.35))
  const spread = h * (0.22 + 0.74 * a)
  const grow = 0.75 + 0.45 * a
  // The shimmer: each speck jumps a little a dozen times a second, more when there's more noise.
  const tick = Math.floor(t * 12)
  let d = ''
  for (let i = 0; i < shown; i++) {
    const g = GRAIN[i]!
    if (g.r < spec.from || g.r >= spec.to) continue
    const j = Math.sin(i * 12.9898 + tick * 78.233) * 43758.5453
    const jitter = (j - Math.floor(j) - 0.5) * 3 * a
    const x = (((g.x + t * 0.012 * g.v) % 1) + 1) % 1
    const px = 10 + x * (w - 20)
    // Fewer specks towards the ends: it fades out at the sides like the mind's threads.
    const edge = Math.sin(Math.PI * x)
    const py = h / 2 + (g.y - 0.5) * spread * (0.45 + 0.55 * edge) + jitter
    const r = spec.radius * grow
    d += `M${(px - r).toFixed(1)} ${py.toFixed(1)}a${r} ${r} 0 1 0 ${(2 * r).toFixed(1)} 0a${r} ${r} 0 1 0 ${(-2 * r).toFixed(1)} 0`
  }
  return d
}

function useClock(reduced: boolean) {
  const covered = useCovered()
  const appActive = useAppActive()
  return useAmbientTime(!reduced && !covered && appActive)
}

function useWidth() {
  const [w, setW] = useState(0)
  return [w, (e: LayoutChangeEvent) => setW(Math.round(e.nativeEvent.layout.width))] as const
}

function GrainTier({ w, h, tier, amount, time, ink }: { w: number; h: number; tier: number; amount: SharedValue<number>; time: SharedValue<number>; ink: string }) {
  const props = useAnimatedProps(() => ({
    d: grainPath(w, h, amount.get(), time.get(), tier),
    fillOpacity: TIERS[tier]!.opacity * (0.4 + 0.6 * amount.get()),
  }))
  return <AnimatedPath animatedProps={props} fill={ink} />
}

export function NoiseGrain({ amount, height, reduced, ink }: { amount: SharedValue<number>; height: number; reduced: boolean; ink: string }) {
  const [w, onLayout] = useWidth()
  const time = useClock(reduced)
  // None: a faint level line, so the page never looks empty or broken.
  const lineProps = useAnimatedProps(() => ({ strokeOpacity: 0.4 * Math.max(0, 1 - amount.get() * 6) }))
  return (
    <View style={[styles.wrap, { height }]} onLayout={onLayout} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {w > 0 ? (
        <Svg width={w} height={height}>
          <AnimatedPath animatedProps={lineProps} d={`M${w * 0.12} ${height / 2}H${w * 0.88}`} stroke={ink} strokeWidth={1.5} strokeLinecap="round" />
          {TIERS.map((_, i) => (
            <GrainTier key={i} w={w} h={height} tier={i} amount={amount} time={time} ink={ink} />
          ))}
        </Svg>
      ) : null}
    </View>
  )
}

const LINES = 4
const NOTES = 6

function chordPath(w: number, h: number, a: number, t: number, s: number): string {
  'worklet'
  const k = h / 200
  let d = ''
  for (let i = 0; i <= 64; i++) {
    const u = i / 64
    const x = 12 + u * (w - 24)
    const env = Math.sin(Math.PI * u)
    const y =
      h / 2 +
      // Gathered at the ends, apart in the middle, like the mind's threads.
      (s - (LINES - 1) / 2) * (6 + 24 * a) * k * (0.3 + 0.7 * env) +
      Math.sin(u * Math.PI * 2 * (1 + s * 0.3) + t * (0.45 + s * 0.12)) * env * (3 + 34 * a) * k
    d += `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`
  }
  return d
}

function ChordLine({ w, h, index, amount, time, ink }: { w: number; h: number; index: number; amount: SharedValue<number>; time: SharedValue<number>; ink: string }) {
  const props = useAnimatedProps(() => ({
    d: chordPath(w, h, amount.get(), time.get(), index),
    strokeOpacity: (0.16 + 0.6 * amount.get()) * (1 - index * 0.16),
  }))
  return <AnimatedPath animatedProps={props} fill="none" stroke={ink} strokeWidth={2.1 - index * 0.3} strokeLinecap="round" />
}

export function ChordLines({ amount, height, reduced, ink }: { amount: SharedValue<number>; height: number; reduced: boolean; ink: string }) {
  const [w, onLayout] = useWidth()
  const time = useClock(reduced)
  // Notes drift along the lines, rising a little and fading at both ends; more of them with more chords.
  const notes = useDerivedValue(() => {
    const a = amount.get()
    const t = time.get()
    const k = height / 200
    const shown = Math.round(NOTES * a)
    let d = ''
    for (let i = 0; i < shown; i++) {
      const p = (((t * 0.06 + i / NOTES) % 1) + 1) % 1
      const fade = Math.sin(Math.PI * p)
      if (fade < 0.15) continue
      const x = 28 + p * (w - 56)
      const y = height / 2 + Math.sin(p * Math.PI * 2 + i) * 26 * a * k - p * 18 * k
      const r = (2 + 2.5 * a) * fade
      d += `M${(x - r).toFixed(1)} ${y.toFixed(1)}a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(2 * r).toFixed(2)} 0a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(-2 * r).toFixed(2)} 0`
    }
    return d
  })
  const noteProps = useAnimatedProps(() => ({ d: notes.get() }))
  return (
    <View style={[styles.wrap, { height }]} onLayout={onLayout} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {w > 0 ? (
        <Svg width={w} height={height}>
          {Array.from({ length: LINES }, (_, i) => (
            <ChordLine key={i} w={w} h={height} index={LINES - 1 - i} amount={amount} time={time} ink={ink} />
          ))}
          <AnimatedPath animatedProps={noteProps} fill={ink} fillOpacity={0.75} />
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
