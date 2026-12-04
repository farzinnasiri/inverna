import { useEffect, useRef, type ComponentRef } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated'
import { Moon } from 'lucide-react-native'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { play as copy } from '@/ui/copy'
import { GlassSurface } from '@/ui/rn/Glass'
import { FadeSwap } from '@/ui/rn/motion'
import { useHintTarget } from '@/ui/state/hints'

export const WIND_H = 56
/** The length pill at rest; while getting ready it closes into a round moon button. */
const LENGTH_W = 80

/** The side pill changing shape: a soft spring with a little give, never a bounce. */
const MORPH = { duration: 700, dampingRatio: 0.82, reduceMotion: ReduceMotion.System } as const

/**
 * The bedtime bar, the width of the screen above the tab bar: a wide pill and
 * a small one, which keep their places and change what they hold.
 *
 * - Before: "Get ready for bed" (the moon on it), and beside it how long
 *   (tap to step 15, 30, 45, 60; remembered).
 * - Getting ready: the wide pill says when lights out is (tap it to stop;
 *   the countdown above shows how far along); the small one closes into a circle and the moon moves
 *   into it: "I'm going to sleep".
 *
 * The moon is always the way to sleep, and it's never under the thumb that
 * just started getting ready, so a double tap can't send anyone to sleep.
 * Plain glass in both: brass means selected or done, and this is neither.
 */
export function WindDownBar({
  running,
  minutes,
  lightsOut,
  reduced,
  onStart,
  onSleep,
  onEnd,
  onLength,
}: {
  running: boolean
  minutes: number
  /** Lights out, as a clock ("11:00 PM"), while getting ready. */
  lightsOut: string
  reduced: boolean
  onStart: () => void
  onSleep: () => void
  onEnd: () => void
  onLength: () => void
}) {
  const { color } = useTokenColors()
  // The hint can light "Get ready for bed" (not while getting ready: then it's lights out and Stop).
  const mainRef = useRef<ComponentRef<typeof View>>(null)
  useHintTarget('windDown', mainRef, onStart, !running)

  const sideW = useSharedValue(running ? WIND_H : LENGTH_W)
  useEffect(() => {
    const to = running ? WIND_H : LENGTH_W
    sideW.set(reduced ? to : withSpring(to, MORPH))
  }, [running, reduced, sideW])
  const sideStyle = useAnimatedStyle(() => ({ width: sideW.get() }))

  return (
    <View style={styles.windRow}>
      <View ref={mainRef} style={styles.windMain} collapsable={false}>
        {/* No scale on press: scaling iOS glass makes it resample and flicker. */}
        <Pressable
          onPress={running ? onEnd : onStart}
          accessibilityRole="button"
          accessibilityLabel={running ? copy.lightsOutAt(lightsOut) : copy.windDownFor(minutes)}
          accessibilityHint={running ? copy.endWindDownHint : copy.windDownHint}
          style={({ pressed }) => ({ opacity: pressed ? 0.72 : 1 })}
        >
          <GlassSurface variant="pill" radius={WIND_H / 2} interactive style={styles.windBar}>
            <FadeSwap swapKey={running ? 'running' : 'ready'} reduced={reduced} style={styles.windContent}>
              {running ? (
                <>
                  <Text style={[styles.windLabel, { color: color.ink }]} numberOfLines={1}>
                    {copy.lightsOutAt(lightsOut)}
                  </Text>
                  <Text style={[styles.windStop, { color: color.ink3 }]}>· {copy.stopWindDown}</Text>
                </>
              ) : (
                <>
                  <Moon size={17} strokeWidth={1.7} color={color.ink2} />
                  <Text style={[styles.windLabel, { color: color.ink }]} numberOfLines={1}>
                    {copy.windDown}
                  </Text>
                </>
              )}
            </FadeSwap>
          </GlassSurface>
        </Pressable>
      </View>

      <Animated.View style={sideStyle}>
        <Pressable
          onPress={running ? onSleep : onLength}
          accessibilityRole={running ? 'button' : 'adjustable'}
          accessibilityLabel={running ? copy.goingToSleep : copy.windDownLength}
          accessibilityHint={running ? copy.goingToSleepHint : undefined}
          accessibilityValue={running ? undefined : { text: `${minutes} minutes` }}
          accessibilityActions={running ? undefined : [{ name: 'increment' }]}
          onAccessibilityAction={running ? undefined : onLength}
          style={({ pressed }) => ({ opacity: pressed ? 0.72 : 1 })}
        >
          <GlassSurface variant="pill" radius={WIND_H / 2} interactive style={styles.windSide}>
            <FadeSwap swapKey={running ? 'sleep' : 'length'} reduced={reduced}>
              {running ? (
                <Moon size={19} strokeWidth={1.75} color={color.ink} />
              ) : (
                <View style={styles.lengthText}>
                  <Text style={[styles.windLengthNum, { color: color.ink }]}>{minutes === 60 ? '1' : minutes}</Text>
                  <Text style={[styles.windLengthUnit, { color: color.ink3 }]}>{minutes === 60 ? 'hour' : 'min'}</Text>
                </View>
              )}
            </FadeSwap>
          </GlassSurface>
        </Pressable>
      </Animated.View>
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
    justifyContent: 'center',
    paddingHorizontal: 20,
    overflow: 'hidden',
  },
  windContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  windLabel: {
    flexShrink: 1,
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  windStop: {
    fontSize: 14,
    fontWeight: '500',
  },
  windSide: {
    height: WIND_H,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  lengthText: {
    flexDirection: 'row',
    alignItems: 'center',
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
