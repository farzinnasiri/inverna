import { useEffect } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import Svg, { Path } from 'react-native-svg'
import type { Level, NatureId } from '@/core/sound/simpleSound'
import { useAmbientTime, useCovered } from './ambientClock'
import { useAppActive } from './hooks'

/**
 * A sound of nature's icon that plays while the sound does: rain falls, waves
 * roll, fire flickers, wind blows. Louder is faster and bigger (wind at High
 * gusts hard); Low is slow and small; off, it's the still icon. The same
 * lucide icons as everywhere else (CloudRain, Waves, Flame, Wind), drawn from
 * their own paths so each part can move. Steps on the ambient clock.
 */

/** Lucide's paths (24 × 24), as SoundGlyph draws them. */
const PATHS = {
  rain: {
    still: ['M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242'],
    moving: ['M8 14v6', 'M12 16v6', 'M16 14v6'],
  },
  waves: { still: [], moving: ['M2 5q2.5 2 5 0t5 0 5 0 5 0', 'M2 12q2.5 2 5 0t5 0 5 0 5 0', 'M2 19q2.5 2 5 0t5 0 5 0 5 0'] },
  fire: { still: [], moving: ['M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4'] },
  wind: { still: [], moving: ['M9.8 4.4A2 2 0 1 1 11 8H2', 'M17.5 8a2.5 2.5 0 1 1 2 4H2', 'M12.8 19.6A2 2 0 1 0 14 16H2'] },
} as const satisfies Record<NatureId, { still: readonly string[]; moving: readonly string[] }>

/** Cycles a second at Low, Medium and High: how fast each one moves. */
const SPEED: Record<NatureId, readonly [number, number, number, number]> = {
  rain: [0, 0.7, 1.25, 2.1],
  waves: [0, 0.22, 0.4, 0.75],
  fire: [0, 0.8, 1.4, 2.4],
  wind: [0, 0.3, 0.6, 1.25],
}
/** How big the movement is at each level. */
const SIZE = [0, 0.45, 0.72, 1] as const

const STROKE = 1.65
const change = { duration: 420, easing: Easing.inOut(Easing.quad), reduceMotion: ReduceMotion.System }

/** 0..1 → a soft flicker, never quite repeating. */
function flicker(p: number): number {
  'worklet'
  return 0.6 * Math.sin(p * Math.PI * 2) + 0.4 * Math.sin(p * Math.PI * 2 * 2.3 + 1.1)
}

function Part({
  d,
  size,
  color,
  index,
  kind,
  phase,
  amount,
}: {
  d: string
  size: number
  color: string
  index: number
  kind: NatureId
  phase: SharedValue<number>
  amount: SharedValue<number>
}) {
  const unit = size / 24
  const style = useAnimatedStyle(() => {
    const a = amount.get()
    const p = phase.get()
    if (a < 0.001) return { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { scaleX: 1 }, { scaleY: 1 }, { rotate: '0deg' }] }
    if (kind === 'rain') {
      // Each drop falls from the cloud and fades, a third of a fall after the one before.
      const f = (p + index / 3) % 1
      const fade = Math.sin(Math.PI * f)
      return {
        opacity: 1 - a + a * fade,
        transform: [{ translateX: 0 }, { translateY: a * (f - 0.3) * (2.5 + 3 * a) * unit }, { scaleX: 1 }, { scaleY: 1 }, { rotate: '0deg' }],
      }
    }
    if (kind === 'waves') {
      // Each line rolls side to side, a little behind the one above, and swells taller when louder.
      const s = Math.sin((p + index * 0.17) * Math.PI * 2)
      const swell = 0.5 + 0.5 * Math.sin((p + index * 0.17) * Math.PI * 2 + 1.2)
      return {
        opacity: 1,
        transform: [
          { translateX: s * a * (0.8 + 1.6 * a) * unit },
          { translateY: 0 },
          { scaleX: 1 },
          { scaleY: 1 + a * a * 0.9 * swell },
          { rotate: '0deg' },
        ],
      }
    }
    if (kind === 'fire') {
      const f = flicker(p)
      return {
        opacity: 1 - a * 0.12 * (1 - f),
        transform: [
          { translateX: 0 },
          { translateY: 0 },
          { scaleX: 1 - a * 0.06 * f },
          { scaleY: 1 + a * (0.06 + 0.08 * a) * f },
          { rotate: `${a * a * 4 * flicker(p * 0.7 + 0.3)}deg` },
        ],
      }
    }
    // Wind: each line blows across and stretches out behind, in gusts; at High, hard and fast.
    const g = Math.sin((p + index * 0.29) * Math.PI * 2)
    const gust = g * Math.abs(g)
    return {
      opacity: 1 - a * 0.25 * (0.5 - 0.5 * g),
      transform: [
        { translateX: gust * a * (1 + 2.6 * a) * unit },
        { translateY: 0 },
        { scaleX: 1 + a * 0.22 * (0.5 + 0.5 * g) },
        { scaleY: 1 },
        { rotate: '0deg' },
      ],
    }
  })
  // Waves swell about their own line; fire flickers up from its base; wind stretches back from where it curls.
  const origin =
    kind === 'waves' ? `50% ${[5.5, 12.5, 19.5][index]! / 0.24}%` : kind === 'fire' ? '50% 92%' : kind === 'wind' ? '85% 50%' : '50% 50%'
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: origin }, style]}>
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={STROKE} strokeLinecap="round" strokeLinejoin="round">
        <Path d={d} />
      </Svg>
    </Animated.View>
  )
}

export function PlayingGlyph({
  kind,
  size,
  color,
  level,
  reduced,
}: {
  kind: NatureId
  size: number
  color: string
  /** 0 is off (the still icon); 1–3 low to high. */
  level: Level
  reduced: boolean
}) {
  const covered = useCovered()
  const appActive = useAppActive()
  const moving = !reduced && level > 0
  const time = useAmbientTime(moving && !covered && appActive)
  const phase = useSharedValue(0)
  const rate = useSharedValue<number>(SPEED[kind][level])
  const amount = useSharedValue<number>(moving ? SIZE[level] : 0)

  // A new level eases in: faster or slower, bigger or smaller, never a jump.
  useEffect(() => {
    rate.set(withTiming(SPEED[kind][level], change))
    amount.set(reduced ? 0 : withTiming(SIZE[level], change))
  }, [kind, level, reduced, rate, amount])

  useAnimatedReaction(
    () => time.get(),
    (t, prev) => {
      if (prev !== null) phase.set((phase.get() + Math.min(0.1, Math.max(0, t - prev)) * rate.get()) % 1000)
    },
  )

  const { still, moving: parts } = PATHS[kind]
  return (
    <View style={{ width: size, height: size }} pointerEvents="none">
      {still.length > 0 ? (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={STROKE} strokeLinecap="round" strokeLinejoin="round" style={StyleSheet.absoluteFill}>
          {still.map((d) => (
            <Path key={d} d={d} />
          ))}
        </Svg>
      ) : null}
      {parts.map((d, i) => (
        <Part key={d} d={d} size={size} color={color} index={i} kind={kind} phase={phase} amount={amount} />
      ))}
    </View>
  )
}
