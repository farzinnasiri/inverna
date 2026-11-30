import { useEffect } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { Moon } from 'lucide-react-native'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { play as copy } from '@/ui/copy'
import { GLASS_TINT, GlassSurface } from '@/ui/rn/Glass'
import { EASE_OUT } from '@/ui/rn/motion'

export const WIND_H = 56

/**
 * Wind down, the width of the screen above the tab bar. One tap starts it now,
 * for the length beside it; tapping the length steps it (15, 30, 45, 60) and
 * it's remembered. While it runs, the bar fills toward lights out, and a tap
 * ends it.
 */
export function WindDownBar({
  running,
  minutes,
  lightsOut,
  progress,
  reduced,
  onStart,
  onEnd,
  onLength,
}: {
  running: boolean
  minutes: number
  lightsOut: string
  progress: number
  reduced: boolean
  onStart: () => void
  onEnd: () => void
  onLength: () => void
}) {
  const { color } = useTokenColors()
  const fill = useSharedValue(progress)
  useEffect(() => {
    fill.set(reduced ? progress : withTiming(progress, { duration: 900, easing: EASE_OUT }))
  }, [progress, reduced, fill])
  const fillStyle = useAnimatedStyle(() => ({
    width: `${Math.round(fill.get() * 1000) / 10}%`,
  }))

  if (running) {
    return (
      <Pressable
        onPress={onEnd}
        accessibilityRole="button"
        accessibilityLabel={copy.lightsOutAt(lightsOut)}
        accessibilityHint={copy.endWindDown}
        style={({ pressed }) => [{ transform: [{ scale: pressed ? 0.98 : 1 }] }]}
      >
        <GlassSurface variant="pill" radius={WIND_H / 2} accent style={styles.windBar}>
          <Animated.View pointerEvents="none" style={[styles.windFill, { backgroundColor: color.accentWash }, fillStyle]} />
          <Moon size={17} strokeWidth={1.7} color={color.accent} />
          <Text style={[styles.windLabel, { color: color.accent }]} numberOfLines={1}>
            {copy.lightsOutAt(lightsOut)}
          </Text>
          <Text style={[styles.windEnd, { color: color.ink2 }]}>{copy.end}</Text>
        </GlassSurface>
      </Pressable>
    )
  }
  return (
    <View style={styles.windRow}>
      <Pressable
        onPress={onStart}
        accessibilityRole="button"
        accessibilityLabel={copy.windDownFor(minutes)}
        accessibilityHint={copy.windDownHint}
        style={({ pressed }) => [styles.windMain, { transform: [{ scale: pressed ? 0.98 : 1 }] }]}
      >
        <GlassSurface variant="pill" radius={WIND_H / 2} tint={GLASS_TINT.primary} style={styles.windBar}>
          <Moon size={17} strokeWidth={1.7} color={color.accent} />
          <Text style={[styles.windLabel, { color: color.ink }]} numberOfLines={1}>
            {copy.windDown}
          </Text>
        </GlassSurface>
      </Pressable>
      <Pressable
        onPress={onLength}
        accessibilityRole="adjustable"
        accessibilityLabel={copy.windDownLength}
        accessibilityValue={{ text: `${minutes} minutes` }}
        accessibilityActions={[{ name: 'increment' }]}
        onAccessibilityAction={onLength}
        style={({ pressed }) => [{ transform: [{ scale: pressed ? 0.95 : 1 }] }]}
      >
        <GlassSurface variant="pill" radius={WIND_H / 2} interactive style={styles.windLength}>
          <Text style={[styles.windLengthNum, { color: color.ink }]}>{minutes === 60 ? '1' : minutes}</Text>
          <Text style={[styles.windLengthUnit, { color: color.ink3 }]}>{minutes === 60 ? 'hour' : 'min'}</Text>
        </GlassSurface>
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  windRow: {
    flexDirection: 'row',
    gap: 10,
  },
  windMain: {
    flex: 1,
  },
  windBar: {
    height: WIND_H,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 20,
    overflow: 'hidden',
  },
  windFill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
  },
  windLabel: {
    flex: 1,
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  windEnd: {
    fontSize: 14,
    fontWeight: '500',
  },
  windLength: {
    height: WIND_H,
    minWidth: 76,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  windLengthNum: {
    fontSize: 18,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  windLengthUnit: {
    fontSize: 12.5,
    fontWeight: '500',
    marginTop: 3,
  },
})
