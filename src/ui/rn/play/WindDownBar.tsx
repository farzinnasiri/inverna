import { useEffect, useRef, useState, type ComponentRef } from 'react'
import { AppState, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native'
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'
import { MAX_FONT_SCALE, Text } from '@/ui/rn/Text'
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated'
import { AlarmClock, Moon } from 'lucide-react-native'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { alarm as alarmCopy, play as copy } from '@/ui/copy'
import { GLASS_TINT, GlassSurface } from '@/ui/rn/Glass'
import { MOON_INK } from '@/ui/rn/SleepMoon'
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

/** The light that crosses the lit bar once: how wide it is (of the bar), and how long it takes. */
const SWEEP_W = 0.45
const SWEEP_MS = 1800
/** After the bar has risen into place. */
const SWEEP_DELAY = 900

/** The moon arriving or leaving: a soft spring with a little give, never a bounce. */
const MORPH = { duration: 700, dampingRatio: 0.82, reduceMotion: ReduceMotion.System } as const

/**
 * The bedtime bar, the width of the screen above the tab bar.
 *
 * - Before: "Get ready for bed" (the moon on it) fills the bar. Tapping it
 *   opens the bedtime sheet, which asks how they feel, picks a sound and
 *   shows what will happen and when (the length is there, aimed at bedtime).
 * - When getting ready counts (`lit`: from 90 minutes before the wind-down
 *   window, and once bedtime has passed): the bar fills with moonlight, the
 *   way to sleep everywhere, and says how long until bed ("· 43 min"). One
 *   soft light crosses it when the app opens; it never pulses or loops.
 * - Daytime (not while getting ready): "Take a nap", which opens the same
 *   sheet for a nap: how long, a sound, one breath.
 * - A nap's alarm is set (and getting ready isn't running): "Alarm at 3:15 PM ·
 *   Turn off". Tapping it asks, then turns that alarm off; it's the one place to.
 * - Up for a moment after lights out (Goodnight lifted while the sound plays):
 *   "Back to sleep" and how long the sound plays (or the nap's alarm). One tap
 *   and it's Goodnight again: no sheet, no breath.
 * - Getting ready: the bar says so and when the screen goes dark; tapping it
 *   asks before stopping (StopSheet, with the timeline). A round moon opens
 *   beside it: "I'm going to sleep". Playing before a nap is the same, with
 *   "Nap coming up" and when; its moon starts the nap.
 *
 * The moon is always the way to sleep, and it's never under the thumb that
 * just started getting ready, so a double tap can't send anyone to sleep.
 * Plain glass in both: brass means selected or done, and this is neither.
 */
export function WindDownBar({
  running,
  toNap,
  nap,
  lightsOut,
  reduced,
  onStart,
  onNap,
  onSleep,
  onEnd,
  alarm,
  onAlarmOff,
  rest,
  onBackToSleep,
  lit,
  toBed,
}: {
  running: boolean
  /** What's running is playing before a nap: the bar counts to that instead. */
  toNap: boolean
  /** The daytime: "Take a nap" instead of "Get ready for bed" (only when not getting ready). */
  nap: boolean
  /** When the screen goes dark (or their nap starts), as a clock ("11:00 PM"), while getting ready. */
  lightsOut: string
  reduced: boolean
  onStart: () => void
  onNap: () => void
  onSleep: () => void
  onEnd: () => void
  /** A nap's alarm that's set, as a clock ("3:15 PM"), or '' for none. */
  alarm: string
  onAlarmOff: () => void
  /** Goodnight lifted for a moment: the bar's words for going back, or null. */
  rest: { label: string; line: string } | null
  onBackToSleep: () => void
  /** Getting ready counts now: moonlight on "Get ready for bed" (see bedtimeCounts). */
  lit: boolean
  /** How long until bed ("43 min"), said after "Get ready for bed", or null. */
  toBed: string | null
}) {
  const { color } = useTokenColors()
  const barH = useWindH()
  const large = barH > WIND_H
  // The hint can light "Get ready for bed" (not while getting ready: then the bar says so, and Stop).
  const mainRef = useRef<ComponentRef<typeof View>>(null)
  const resting = !running && rest !== null
  const ringing = !running && !resting && alarm !== ''
  const napping = nap && !running && !resting && !ringing
  useHintTarget('windDown', mainRef, onStart, !running && !resting && !napping && !ringing)
  // Moonlight only on "Get ready for bed" itself, never on the nap, the alarm or the way back.
  const moonlit = lit && !running && !resting && !ringing && !napping
  const sweep = useBedSweep(moonlit, reduced)
  const [barW, setBarW] = useState(0)
  const sweepStyle = useAnimatedStyle(() => {
    const w = barW * SWEEP_W
    return { width: w, opacity: sweep.get() > 0 && sweep.get() < 1 ? 1 : 0, transform: [{ translateX: -w + sweep.get() * (barW + w) }] }
  })

  const sideTo = running ? barH : 0
  const sideW = useSharedValue(sideTo)
  useEffect(() => {
    sideW.set(reduced ? sideTo : withSpring(sideTo, MORPH))
  }, [sideTo, reduced, sideW])
  // The gap closes with the moon, so the bar runs to the edge when it's gone.
  // Never below 0: the spring dips just under it as the moon leaves, and a
  // negative width means no width at all to the layout, so the moon popped
  // back at full size until the spring settled.
  const sideStyle = useAnimatedStyle(() => {
    const w = Math.max(0, sideW.get())
    return { width: w, marginLeft: Math.min(GAP, w) }
  })

  return (
    <View style={styles.windRow}>
      <View ref={mainRef} style={styles.windMain} collapsable={false}>
        {/* No scale on press: scaling iOS glass makes it resample and flicker. */}
        <Pressable
          onPress={running ? onEnd : resting ? onBackToSleep : ringing ? onAlarmOff : napping ? onNap : onStart}
          accessibilityRole="button"
          accessibilityLabel={
            running
              ? (toNap ? copy.napNextLabel : copy.gettingReadyLabel)(lightsOut)
              : rest && resting
                ? `${rest.label}. ${rest.line}`
                : ringing
                  ? alarmCopy.napPill(alarm)
                  : napping
                    ? copy.takeANap
                    : toBed && moonlit
                      ? copy.timeToBedLabel(toBed)
                      : copy.windDown
          }
          accessibilityHint={
            running ? copy.endWindDownHint : resting ? copy.backToSleepHint : ringing ? alarmCopy.turnOff : napping ? copy.takeANapHint : copy.windDownHint
          }
          style={({ pressed }) => ({ opacity: pressed ? 0.72 : 1 })}
        >
          <GlassSurface
            variant="pill"
            radius={barH / 2}
            tint={moonlit ? GLASS_TINT.moon : undefined}
            interactive
            style={[styles.windBar, { height: barH }]}
          >
            <View style={StyleSheet.absoluteFill} pointerEvents="none" onLayout={(e) => setBarW(e.nativeEvent.layout.width)}>
              {moonlit && barW > 0 ? (
                <Animated.View style={[styles.sweep, sweepStyle]}>
                  <Svg width="100%" height="100%">
                    <Defs>
                      <LinearGradient id="bedSweep" x1="0" y1="0" x2="1" y2="0">
                        <Stop offset="0" stopColor={MOON_INK} stopOpacity={0} />
                        <Stop offset="0.5" stopColor={MOON_INK} stopOpacity={0.16} />
                        <Stop offset="1" stopColor={MOON_INK} stopOpacity={0} />
                      </LinearGradient>
                    </Defs>
                    <Rect x="0" y="0" width="100%" height="100%" fill="url(#bedSweep)" />
                  </Svg>
                </Animated.View>
              ) : null}
            </View>
            <FadeSwap
              swapKey={running ? 'running' : resting ? 'rest' : ringing ? 'alarm' : napping ? 'nap' : moonlit ? 'lit' : 'ready'}
              reduced={reduced}
              style={styles.windContent}
            >
              {rest && resting ? (
                <>
                  {large ? null : <Moon size={17} strokeWidth={1.7} color={color.ink2} />}
                  <View style={styles.windWords}>
                    <Text style={[styles.windLabel, { color: color.ink }]} numberOfLines={1}>
                      {rest.label}
                    </Text>
                    {large ? null : (
                      <Text style={[styles.windSub, { color: color.ink2 }]} numberOfLines={1}>
                        {rest.line}
                      </Text>
                    )}
                  </View>
                </>
              ) : ringing ? (
                <>
                  {large ? null : <AlarmClock size={17} strokeWidth={1.7} color={color.accent} />}
                  <Text style={[styles.windLabel, { color: color.ink }]} numberOfLines={large ? 2 : 1}>
                    {alarmCopy.napPill(alarm)}
                  </Text>
                  <Text style={[styles.windStop, { color: color.ink3 }]}>· {alarmCopy.turnOffShort}</Text>
                </>
              ) : running ? (
                <>
                  <View style={styles.windWords}>
                    <Text style={[styles.windLabel, { color: color.ink }]} numberOfLines={1}>
                      {toNap ? copy.napNext : copy.gettingReady}
                    </Text>
                    {large ? null : (
                      <Text style={[styles.windSub, { color: color.ink2 }]} numberOfLines={1}>
                        {(toNap ? copy.napNextAt : copy.gettingReadyDark)(lightsOut)}
                      </Text>
                    )}
                  </View>
                  <Text style={[styles.windStop, { color: color.ink3 }]}>{copy.stopWindDown}</Text>
                </>
              ) : (
                <>
                  {large ? null : <Moon size={17} strokeWidth={1.7} color={moonlit ? MOON_INK : color.ink2} />}
                  <Text style={[styles.windLabel, { color: moonlit ? MOON_INK : color.ink }]} numberOfLines={large ? 2 : 1}>
                    {napping ? copy.takeANap : copy.windDown}
                  </Text>
                  {toBed && moonlit ? <Text style={[styles.windStop, { color: color.ink2 }]}>{copy.timeToBed(toBed)}</Text> : null}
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
          accessibilityLabel={toNap ? copy.startNap : copy.goingToSleep}
          accessibilityHint={toNap ? copy.startNapHint : copy.goingToSleepHint}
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

/**
 * 0 → 1 once, a while after the bar is lit: when Play mounts lit, when it
 * becomes lit, and each time the app comes back to the front while lit.
 * Nothing with Reduce Motion: the moonlight alone says it.
 */
function useBedSweep(lit: boolean, reduced: boolean) {
  const sweep = useSharedValue(0)
  useEffect(() => {
    if (!lit || reduced) {
      sweep.set(0)
      return
    }
    const run = () => {
      sweep.set(0)
      sweep.set(withDelay(SWEEP_DELAY, withTiming(1, { duration: SWEEP_MS, easing: Easing.inOut(Easing.cubic) })))
    }
    run()
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') run()
    })
    return () => sub.remove()
  }, [lit, reduced, sweep])
  return sweep
}

const styles = StyleSheet.create({
  sweep: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
  },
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
  windWords: {
    flexShrink: 1,
    alignItems: 'center',
  },
  windSub: {
    fontSize: 13,
    fontWeight: '500',
    marginTop: 1,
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
