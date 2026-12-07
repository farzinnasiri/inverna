import { useEffect, useRef, type ComponentRef } from 'react'
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native'
import { MAX_FONT_SCALE, Text } from '@/ui/rn/Text'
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
/** Between the bar and the length pill. */
const GAP = 10

/** The text size the bar is laid out for (the system size, up to Inverna's ceiling). */
function useTextScale(): number {
  const { fontScale } = useWindowDimensions()
  return Math.min(MAX_FONT_SCALE, Math.max(1, fontScale))
}

/**
 * The bar's height for the current text size: 56 at normal sizes; with large
 * text it grows so "Get ready for bed" and the length fit whole, on two lines
 * if need be, rather than turn into "Get re…".
 */
export function useWindH(): number {
  const s = useTextScale()
  return s <= 1.15 ? WIND_H : Math.round(WIND_H + (s - 1) * 42)
}

/** The side pill changing shape: a soft spring with a little give, never a bounce. */
const MORPH = { duration: 700, dampingRatio: 0.82, reduceMotion: ReduceMotion.System } as const

/**
 * The bedtime bar, the width of the screen above the tab bar: a wide pill and
 * a small one, which keep their places and change what they hold.
 *
 * - Before: "Get ready for bed" (the moon on it), and beside it how long
 *   (tap to step 15, 30, 45, 60; remembered).
 * - Getting ready: the wide pill says so (tap it to stop; the countdown
 *   above says when the screen goes dark); the small one closes into a circle
 *   and the moon moves into it: "I'm going to sleep".
 *
 * - Daytime (not while getting ready): "Take a nap" fills the bar and the
 *   length folds away; a nap has no getting ready, so there's nothing to time.
 *
 * The moon is always the way to sleep, and it's never under the thumb that
 * just started getting ready, so a double tap can't send anyone to sleep.
 * Plain glass in both: brass means selected or done, and this is neither.
 */
export function WindDownBar({
  running,
  nap,
  minutes,
  lightsOut,
  reduced,
  onStart,
  onNap,
  onSleep,
  onEnd,
  onLength,
}: {
  running: boolean
  /** The daytime: "Take a nap" instead of "Get ready for bed" (only when not getting ready). */
  nap: boolean
  minutes: number
  /** When the screen goes dark, as a clock ("11:00 PM"), while getting ready (read out). */
  lightsOut: string
  reduced: boolean
  onStart: () => void
  onNap: () => void
  onSleep: () => void
  onEnd: () => void
  onLength: () => void
}) {
  const { color } = useTokenColors()
  const scale = useTextScale()
  const barH = useWindH()
  const large = barH > WIND_H
  const lengthW = Math.round(LENGTH_W * scale)
  // The hint can light "Get ready for bed" (not while getting ready: then it's Getting ready · Stop).
  const mainRef = useRef<ComponentRef<typeof View>>(null)
  const napping = nap && !running
  useHintTarget('windDown', mainRef, onStart, !running && !napping)

  const sideTo = running ? barH : napping ? 0 : lengthW
  const sideW = useSharedValue(sideTo)
  useEffect(() => {
    sideW.set(reduced ? sideTo : withSpring(sideTo, MORPH))
  }, [sideTo, reduced, sideW])
  // The gap closes with the pill, so "Take a nap" ends where the length did.
  const sideStyle = useAnimatedStyle(() => ({ width: sideW.get(), marginLeft: Math.min(GAP, sideW.get()) }))

  return (
    <View style={styles.windRow}>
      <View ref={mainRef} style={styles.windMain} collapsable={false}>
        {/* No scale on press: scaling iOS glass makes it resample and flicker. */}
        <Pressable
          onPress={running ? onEnd : napping ? onNap : onStart}
          accessibilityRole="button"
          accessibilityLabel={running ? copy.gettingReadyLabel(lightsOut) : napping ? copy.takeANap : copy.windDownFor(minutes)}
          accessibilityHint={running ? copy.endWindDownHint : napping ? copy.takeANapHint : copy.windDownHint}
          style={({ pressed }) => ({ opacity: pressed ? 0.72 : 1 })}
        >
          <GlassSurface variant="pill" radius={barH / 2} interactive style={[styles.windBar, { height: barH }]}>
            <FadeSwap swapKey={running ? 'running' : napping ? 'nap' : 'ready'} reduced={reduced} style={styles.windContent}>
              {running ? (
                <>
                  <Text style={[styles.windLabel, { color: color.ink }]} numberOfLines={large ? 2 : 1}>
                    {copy.gettingReady}
                  </Text>
                  <Text style={[styles.windStop, { color: color.ink3 }]}>· {copy.stopWindDown}</Text>
                </>
              ) : (
                <>
                  {large ? null : <Moon size={17} strokeWidth={1.7} color={color.ink2} />}
                  <Text style={[styles.windLabel, { color: color.ink }]} numberOfLines={large ? 2 : 1}>
                    {napping ? copy.takeANap : copy.windDown}
                  </Text>
                </>
              )}
            </FadeSwap>
          </GlassSurface>
        </Pressable>
      </View>

      <Animated.View style={[styles.sideClip, sideStyle]} pointerEvents={napping ? 'none' : 'auto'} accessibilityElementsHidden={napping} importantForAccessibility={napping ? 'no-hide-descendants' : 'auto'}>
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
          <GlassSurface variant="pill" radius={barH / 2} interactive style={[styles.windSide, { height: barH }]}>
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
  },
  sideClip: {
    overflow: 'hidden',
  },
  windMain: {
    flex: 1,
  },
  windBar: {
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
