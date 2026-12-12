import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { Moon } from 'lucide-react-native'
import { breath as breathCopy, goodnight as goodnightCopy } from '@/ui/copy'
import { feel } from '@/ui/feel'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { Text } from '@/ui/rn/Text'
import { GlassLens, RadialGlow } from '../Glass'
import { useFeedback, useLatest, useReducedMotion, useTimers } from '../hooks'
import { FadeSwap } from '../motion'
import { MOON_INK } from '../SleepMoon'

/** One breath before sleep: in while the moon is held, a short hold, then let go and out. */
const IN_MS = 3000
const HOLD_MS = 2000
const OUT_MS = 4200
const NUDGE_AFTER_MS = 4000
const LENS = 132
const MOON_GLOW = '#B9C6FF'
const MOON_GLOW_STOPS = [[0, 0.5], [0.45, 0.28], [0.8, 0.08], [1, 0]] as const

export type BreathPhase = 'idle' | 'in' | 'hold' | 'ready' | 'nudge' | 'out'

/**
 * One breath before sleep, as the moon's sheet always had it: hold the moon
 * to breathe in; it fills with moonlight, holds, and asks them to let go.
 * Letting go is the out-breath: Goodnight fades in while it lasts. Let go
 * during the in-breath and it simply empties again.
 */
export function BreathStep({ nap, active, onPhase, onOut }: { nap: boolean; active: boolean; onPhase: (p: BreathPhase) => void; onOut: () => void }) {
  const { color } = useTokenColors()
  const { cue } = useFeedback()
  const reduced = useReducedMotion()
  const [phase, setPhaseState] = useState<BreathPhase>('idle')
  const fill = useSharedValue(0)
  const timers = useTimers()
  const onOutRef = useLatest(onOut)
  const onPhaseRef = useLatest(onPhase)
  const setPhase = (p: BreathPhase) => {
    setPhaseState(p)
    onPhaseRef.current(p)
  }

  useEffect(() => {
    timers.clear()
    if (!active) return
    setPhaseState('idle')
    onPhaseRef.current('idle')
    fill.set(0)
  }, [active, fill, timers, onPhaseRef])

  const ease = (to: number, ms: number) => withTiming(to, { duration: ms, easing: Easing.inOut(Easing.sin), reduceMotion: ReduceMotion.Never })

  const pressIn = () => {
    if (phase !== 'idle') return
    setPhase('in')
    fill.set(ease(1, IN_MS))
    timers.later(() => feel('tick'), 1000)
    timers.later(() => feel('tick'), 2000)
    timers.later(() => {
      feel('settle')
      setPhase('hold')
    }, IN_MS)
    timers.later(() => setPhase('ready'), IN_MS + HOLD_MS)
    timers.later(() => setPhase('nudge'), IN_MS + HOLD_MS + NUDGE_AFTER_MS)
  }

  const breatheOut = () => {
    timers.clear()
    setPhase('out')
    cue('exhale', 0.7)
    fill.set(ease(0, OUT_MS))
    onOutRef.current()
  }

  const pressOut = () => {
    if (phase === 'in') {
      timers.clear()
      setPhase('idle')
      fill.set(ease(0, 500))
      return
    }
    if (phase === 'hold' || phase === 'ready' || phase === 'nudge') breatheOut()
  }

  const light = useAnimatedStyle(() => ({ opacity: 0.12 + 0.88 * fill.get() }))
  const words =
    phase === 'in'
      ? breathCopy.in
      : phase === 'hold'
        ? breathCopy.hold
        : phase === 'ready'
          ? goodnightCopy.letGoMoon
          : phase === 'nudge'
            ? goodnightCopy.liftFinger
            : phase === 'out'
              ? breathCopy.out
              : null
  const title = nap ? goodnightCopy.readyForNap : goodnightCopy.readyForSleep
  const lit = phase === 'ready' || phase === 'nudge' || phase === 'hold'

  return (
    <View style={styles.breath}>
      {/* Where every step's title is: the ask, then the breath's own words. */}
      <View style={styles.topSlot}>
        <FadeSwap swapKey={words ?? 'ask'} reduced={reduced} style={styles.slotFill}>
          {words === null ? (
            <View style={styles.slotFill}>
              <Text style={[styles.breathTitle, { color: color.ink }]} accessibilityRole="header">
                {title}
              </Text>
              <Text style={[styles.hint, { color: color.ink2 }]}>{goodnightCopy.holdToBreathe}</Text>
            </View>
          ) : (
            <Text style={[styles.slotFill, styles.breathTitle, styles.breathWords, { color: MOON_INK }]} numberOfLines={1} accessibilityLiveRegion="polite">
              {words}
            </Text>
          )}
        </FadeSwap>
      </View>
      <Pressable
        onPressIn={pressIn}
        onPressOut={pressOut}
        disabled={phase === 'out'}
        accessibilityRole="button"
        accessibilityLabel={goodnightCopy.holdLabel}
        accessibilityActions={[{ name: 'activate' }]}
        onAccessibilityAction={() => {
          if (phase === 'idle') breatheOut()
        }}
        style={styles.lensWrap}
      >
        <View style={styles.lens}>
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, light]}>
            <RadialGlow size={LENS} color={MOON_GLOW} stops={MOON_GLOW_STOPS} />
          </Animated.View>
          <GlassLens size={LENS}>
            <Moon size={34} strokeWidth={1.6} color={lit ? MOON_INK : color.ink} fill={lit ? MOON_INK : 'transparent'} />
          </GlassLens>
        </View>
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  breath: {
    flex: 1,
    alignSelf: 'stretch',
    alignItems: 'center',
    paddingTop: 2,
    paddingBottom: 8,
    minHeight: 280,
  },
  topSlot: {
    alignSelf: 'stretch',
    height: 62,
  },
  slotFill: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    alignItems: 'center',
  },
  breathTitle: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '600',
    letterSpacing: -0.45,
    textAlign: 'center',
  },
  hint: {
    marginTop: 4,
    fontSize: 15,
    lineHeight: 20,
    textAlign: 'center',
  },
  breathWords: {
    top: 6,
    textAlign: 'center',
  },
  lensWrap: {
    flex: 1,
    justifyContent: 'center',
  },
  lens: {
    width: LENS,
    height: LENS,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
