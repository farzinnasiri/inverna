import { useState } from 'react'
import { StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native'
import Animated, {
  interpolateColor,
  useAnimatedProps,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated'
import Svg, { Defs, Path, RadialGradient, Rect, Stop } from 'react-native-svg'
import type { SciencePillarKey } from '@/ui/copy'
import { onboarding as copy } from '@/ui/copy'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { useAmbientTime, useCovered } from './ambientClock'
import { GlassSurface } from './Glass'
import { useAppActive } from './hooks'
import { PillarIcon } from './ScienceSheet'

const AnimatedPath = Animated.createAnimatedComponent(Path)

/** One loop, in seconds: three beats, a short rest, then it starts again. */
const LOOP = 10
/** When each pillar's beat runs within the loop (start, end), in seconds. */
const BEATS: Record<SciencePillarKey, readonly [number, number]> = {
  attention: [0.5, 2.6],
  sound: [3.3, 5.4],
  light: [6.1, 8.0],
}
/** The picture fades out and back in across the loop's seam, so the restart never jumps. */
const FADE_OUT: readonly [number, number] = [9.2, 9.95]
/** Reduced motion: the finished picture, everything lit. */
const STILL_AT = 8.6

const ORDER: readonly SciencePillarKey[] = ['attention', 'sound', 'light']

/**
 * Each pillar's colour: violet for attention, sea blue for sound, ember for
 * light. The same three as the science sheet.
 */
export const PILLAR_TINT: Record<SciencePillarKey, { wash: string; edge: string; ink: string }> = {
  attention: { wash: 'rgba(142, 124, 255, 0.20)', edge: 'rgba(142, 124, 255, 0.45)', ink: '#C7BDFF' },
  sound: { wash: 'rgba(63, 184, 201, 0.18)', edge: 'rgba(63, 184, 201, 0.45)', ink: '#9EE3EC' },
  light: { wash: 'rgba(240, 154, 69, 0.20)', edge: 'rgba(240, 154, 69, 0.45)', ink: '#FFC98F' },
}

/** A restless mind's line is cool and bright; settled, it's candle-warm. */
const LINE_RESTLESS = '#B9C6FF'
const LINE_SETTLED = '#FFC98F'
const GLOW = '#F09A45'

const STRANDS = [
  { opacity: 0.95, width: 2.2 },
  { opacity: 0.5, width: 1.5 },
  { opacity: 0.28, width: 1.1 },
] as const
const POINTS = 120
const HEIGHT = 112

function ramp(t: number, [a, b]: readonly [number, number]): number {
  'worklet'
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)))
  return x * x * (3 - 2 * x)
}

/**
 * The line of thought: knotted loops while restless (they shrink as
 * attention settles), a wave that gets longer and slower as the sound slows.
 * `phase` only ever moves forward, so the line never jumps.
 */
function strandPath(w: number, h: number, knots: number, slow: number, phase: number, strand: number): string {
  'worklet'
  const TAU = Math.PI * 2
  const mid = h / 2
  let d = ''
  for (let i = 0; i <= POINTS; i++) {
    const t = i / POINTS
    const taper = Math.sin(t * Math.PI)
    const r = knots * h * 0.2 * (0.35 + 0.65 * taper)
    const ang = t * TAU * (5 + strand * 2) + phase * TAU * (strand + 1) * 1.6 + strand * 2.1
    const cycles = 2.6 - 1.5 * slow
    const wave = Math.sin(t * TAU * cycles + phase * TAU + strand * 1.3) * h * (0.1 + 0.06 * slow) * taper
    const x = t * w + r * Math.cos(ang) * taper
    const y = mid + wave + r * Math.sin(ang * (1 + strand * 0.5)) * taper
    d += `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`
  }
  return d
}

function Strand({ index, w, lt, phase }: { index: number; w: number; lt: SharedValue<number>; phase: SharedValue<number> }) {
  const spec = STRANDS[index]!
  const props = useAnimatedProps(() => {
    const t = lt.get()
    const knots = 1 - 0.92 * ramp(t, BEATS.attention)
    const slow = ramp(t, BEATS.sound)
    const warm = ramp(t, BEATS.light)
    const shown = Math.min(ramp(t, [0, 0.45]), 1 - ramp(t, FADE_OUT))
    return {
      d: strandPath(w, HEIGHT, knots, slow, phase.get(), index),
      stroke: interpolateColor(warm, [0, 1], [LINE_RESTLESS, LINE_SETTLED]),
      strokeOpacity: spec.opacity * shown,
    }
  })
  return <AnimatedPath animatedProps={props} fill="none" strokeWidth={spec.width} strokeLinecap="round" strokeLinejoin="round" />
}

function Pillar({ pillar, lt }: { pillar: (typeof copy.science.pillars)[number]; lt: SharedValue<number> }) {
  const { color } = useTokenColors()
  const tint = PILLAR_TINT[pillar.key]
  const style = useAnimatedStyle(() => {
    const t = lt.get()
    const lit = ramp(t, BEATS[pillar.key]) * (1 - ramp(t, FADE_OUT))
    return { opacity: 0.32 + 0.68 * lit, transform: [{ scale: 0.96 + 0.04 * lit }] }
  })
  return (
    <Animated.View style={[styles.pillar, style]}>
      <View style={[styles.badge, { backgroundColor: tint.wash, borderColor: tint.edge }]}>
        <PillarIcon pillar={pillar.key} size={18} color={tint.ink} />
      </View>
      <Text style={[styles.pillarTitle, { color: tint.ink }]}>{pillar.title}</Text>
      <Text style={[styles.pillarShort, { color: color.ink2 }]}>{pillar.short}</Text>
    </Animated.View>
  )
}

/**
 * Onboarding's "how it works", told in a few seconds without reading: a
 * restless line of thought untangles (attention), its wave slows (sound), and
 * it warms to candlelight (light), each pillar lighting as its part plays.
 * Then it rests and starts again. Runs on the shared ambient clock, still
 * while covered, in the background, or with Reduce Motion (shown finished).
 */
export function SignalsLoop({ reduced }: { reduced: boolean }) {
  const { color } = useTokenColors()
  const [w, setW] = useState(0)
  const covered = useCovered()
  const appActive = useAppActive()
  const time = useAmbientTime(!reduced && !covered && appActive)
  const lt = useSharedValue(reduced ? STILL_AT : 0)
  const phase = useSharedValue(0)

  useAnimatedReaction(
    () => time.get(),
    (t, prev) => {
      if (prev === null) return
      const dt = Math.min(0.1, Math.max(0, t - prev))
      const next = lt.get() + dt
      lt.set(next >= LOOP ? next - LOOP : next)
      // Restless lines run quick; slowed, about a third the pace.
      phase.set((phase.get() + dt * (0.34 - 0.22 * ramp(next, BEATS.sound))) % 1000)
    },
  )

  const glow = useAnimatedStyle(() => {
    const t = lt.get()
    return { opacity: 0.85 * ramp(t, BEATS.light) * (1 - ramp(t, FADE_OUT)) }
  })

  const label = copy.science.pillars.map((p) => `${p.title}: ${p.short}`).join('. ')

  return (
    <GlassSurface variant="card" radius={22} style={styles.card}>
      <View accessible accessibilityLabel={label}>
        <View style={styles.ends}>
          <Text style={[styles.end, { color: color.ink3 }]}>{copy.science.curveStart}</Text>
          <Text style={[styles.end, { color: color.accent }]}>{copy.science.curveEnd}</Text>
        </View>
        <View style={styles.stage} onLayout={(e: LayoutChangeEvent) => setW(Math.round(e.nativeEvent.layout.width))}>
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, glow]}>
            <Svg width="100%" height="100%">
              <Defs>
                <RadialGradient id="signalsGlow" cx="50%" cy="50%" rx="60%" ry="70%">
                  <Stop offset="0" stopColor={GLOW} stopOpacity="0.34" />
                  <Stop offset="0.6" stopColor={GLOW} stopOpacity="0.08" />
                  <Stop offset="1" stopColor={GLOW} stopOpacity="0" />
                </RadialGradient>
              </Defs>
              <Rect x="0" y="0" width="100%" height="100%" fill="url(#signalsGlow)" />
            </Svg>
          </Animated.View>
          {w > 0 ? (
            <Svg width={w} height={HEIGHT}>
              {STRANDS.map((_, i) => (
                <Strand key={i} index={STRANDS.length - 1 - i} w={w} lt={lt} phase={phase} />
              ))}
            </Svg>
          ) : null}
        </View>
        <View style={styles.pillars}>
          {ORDER.map((key) => {
            const pillar = copy.science.pillars.find((p) => p.key === key)!
            return <Pillar key={key} pillar={pillar} lt={lt} />
          })}
        </View>
      </View>
    </GlassSurface>
  )
}

const styles = StyleSheet.create({
  card: {
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 18,
  },
  ends: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  end: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  stage: {
    height: HEIGHT,
    marginTop: 4,
  },
  pillars: {
    flexDirection: 'row',
    marginTop: 12,
    gap: 6,
  },
  pillar: {
    flex: 1,
    alignItems: 'center',
  },
  badge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillarTitle: {
    fontSize: 14,
    fontWeight: '600',
    marginTop: 8,
  },
  pillarShort: {
    fontSize: 13,
    lineHeight: 17,
    textAlign: 'center',
    marginTop: 2,
  },
})
