import { useEffect, useRef, type ComponentRef } from 'react'
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native'
import { MAX_FONT_SCALE, Text } from '@/ui/rn/Text'
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated'
import { AlarmClock, Moon } from 'lucide-react-native'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { alarm as alarmCopy, play as copy } from '@/ui/copy'
import { GlassSurface } from '@/ui/rn/Glass'
import { FadeSwap } from '@/ui/rn/motion'
import { useHintTarget } from '@/ui/state/hints'

export const WIND_H = 56
/** Between the bar and the moon. */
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

/** The moon arriving or leaving: a soft spring with a little give, never a bounce. */
const MORPH = { duration: 700, dampingRatio: 0.82, reduceMotion: ReduceMotion.System } as const

/**
 * The bedtime bar, the width of the screen above the tab bar.
 *
 * - Before: "Get ready for bed" (the moon on it) fills the bar. Tapping it
 *   opens the bedtime sheet, which asks how they feel, picks a sound and
 *   shows what will happen and when (the length is there, aimed at bedtime).
 * - Daytime (not while getting ready): "Take a nap", which opens the same
 *   sheet for a nap: how long, a sound, one breath.
 * - A nap's alarm is set (and getting ready isn't running): "Alarm at 3:15 PM ·
 *   Turn off". Tapping it turns that alarm off; it's the one place to.
 * - Getting ready: the bar says so (tap it to stop; the countdown above says
 *   when the screen goes dark), and a round moon opens beside it: "I'm going
 *   to sleep".
 *
 * The moon is always the way to sleep, and it's never under the thumb that
 * just started getting ready, so a double tap can't send anyone to sleep.
 * Plain glass in both: brass means selected or done, and this is neither.
 */
export function WindDownBar({
  running,
  nap,
  lightsOut,
  reduced,
  onStart,
  onNap,
  onSleep,
  onEnd,
  alarm,
  onAlarmOff,
}: {
  running: boolean
  /** The daytime: "Take a nap" instead of "Get ready for bed" (only when not getting ready). */
  nap: boolean
  /** When the screen goes dark, as a clock ("11:00 PM"), while getting ready (read out). */
  lightsOut: string
  reduced: boolean
  onStart: () => void
  onNap: () => void
  onSleep: () => void
  onEnd: () => void
  /** A nap's alarm that's set, as a clock ("3:15 PM"), or '' for none. */
  alarm: string
  onAlarmOff: () => void
}) {
  const { color } = useTokenColors()
  const barH = useWindH()
  const large = barH > WIND_H
  // The hint can light "Get ready for bed" (not while getting ready: then it's Getting ready · Stop).
  const mainRef = useRef<ComponentRef<typeof View>>(null)
  const ringing = !running && alarm !== ''
  const napping = nap && !running && !ringing
  useHintTarget('windDown', mainRef, onStart, !running && !napping && !ringing)

  const sideTo = running ? barH : 0
  const sideW = useSharedValue(sideTo)
  useEffect(() => {
    sideW.set(reduced ? sideTo : withSpring(sideTo, MORPH))
  }, [sideTo, reduced, sideW])
  // The gap closes with the moon, so the bar runs to the edge when it's gone.
  const sideStyle = useAnimatedStyle(() => ({ width: sideW.get(), marginLeft: Math.min(GAP, sideW.get()) }))

  return (
    <View style={styles.windRow}>
      <View ref={mainRef} style={styles.windMain} collapsable={false}>
        {/* No scale on press: scaling iOS glass makes it resample and flicker. */}
        <Pressable
          onPress={running ? onEnd : ringing ? onAlarmOff : napping ? onNap : onStart}
          accessibilityRole="button"
          accessibilityLabel={running ? copy.gettingReadyLabel(lightsOut) : ringing ? alarmCopy.napPill(alarm) : napping ? copy.takeANap : copy.windDown}
          accessibilityHint={running ? copy.endWindDownHint : ringing ? alarmCopy.turnOff : napping ? copy.takeANapHint : copy.windDownHint}
          style={({ pressed }) => ({ opacity: pressed ? 0.72 : 1 })}
        >
          <GlassSurface variant="pill" radius={barH / 2} interactive style={[styles.windBar, { height: barH }]}>
            <FadeSwap swapKey={running ? 'running' : ringing ? 'alarm' : napping ? 'nap' : 'ready'} reduced={reduced} style={styles.windContent}>
              {ringing ? (
                <>
                  {large ? null : <AlarmClock size={17} strokeWidth={1.7} color={color.accent} />}
                  <Text style={[styles.windLabel, { color: color.ink }]} numberOfLines={large ? 2 : 1}>
                    {alarmCopy.napPill(alarm)}
                  </Text>
                  <Text style={[styles.windStop, { color: color.ink3 }]}>· {alarmCopy.turnOffShort}</Text>
                </>
              ) : running ? (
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

      <Animated.View style={[styles.sideClip, sideStyle]} pointerEvents={running ? 'auto' : 'none'} accessibilityElementsHidden={!running} importantForAccessibility={running ? 'auto' : 'no-hide-descendants'}>
        <Pressable
          onPress={onSleep}
          disabled={!running}
          accessibilityRole="button"
          accessibilityLabel={copy.goingToSleep}
          accessibilityHint={copy.goingToSleepHint}
          style={({ pressed }) => ({ opacity: pressed ? 0.72 : 1 })}
        >
          <GlassSurface variant="pill" radius={barH / 2} interactive style={[styles.windSide, { width: barH, height: barH }]}>
            <Moon size={19} strokeWidth={1.75} color={color.ink} />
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
})
