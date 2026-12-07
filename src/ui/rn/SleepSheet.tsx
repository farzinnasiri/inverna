import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { Text } from '@/ui/rn/Text'
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { Moon } from 'lucide-react-native'
import { breath as breathCopy, goodnight as copy } from '@/ui/copy'
import { feel } from '@/ui/feel'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { Sheet } from './controls'
import { GlassLens, RadialGlow } from './Glass'
import { useFeedback, useLatest, useReducedMotion, useTimers } from './hooks'
import { FadeSwap } from './motion'
import { GOODNIGHT_FADE_MS } from './SessionCurtain'
import { MOON_INK } from './SleepMoon'

/** One breath before sleep: in while the moon is held, a short hold, then let go and out. */
const IN_MS = 3000
const HOLD_MS = 2000
const OUT_MS = 4200
/** Still holding this long after "Let go of the moon": the plainer line. */
const NUDGE_AFTER_MS = 4000
/**
 * Letting go is lights out at once: Goodnight darkens the screen while
 * "Breathe out" shows, and the sheet darkens with it (Sheet's `darkenMs`), so
 * it's all one black when the sheet goes. It isn't slid away: sliding over the
 * black stuttered as lights out re-rendered the app, and lifting the sheet's
 * backdrop early flashed the screen behind it.
 */
const CLOSE_AFTER_MS = GOODNIGHT_FADE_MS + 200
const LENS = 132
/** The moonlight's colour: the moon's cool blue-white. */
const MOON_GLOW = '#B9C6FF'

type Phase = 'idle' | 'in' | 'hold' | 'ready' | 'nudge' | 'out'

/**
 * The moon's sheet in a game: "Ready for sleep?" (or "Ready for a nap?" in
 * the daytime), and one breath. Hold the moon to breathe in; it fills with
 * moonlight over three seconds, holds, and asks them to let go. Letting go is
 * the out-breath: Goodnight fades in over the game while it lasts. Let go
 * during the in-breath and nothing happens; it simply empties again.
 *
 * Felt as they cause it: a tick each second in, a settle when the breath is
 * full, and the commit of lights out on letting go.
 */
const MOON_GLOW_STOPS = [[0, 0.5], [0.45, 0.28], [0.8, 0.08], [1, 0]] as const

interface SleepSheetProps {
  open: boolean
  /** Daytime: a nap, not tonight's lights out. */
  nap: boolean
  onClose: () => void
  /** The breath is let out: lights out (or the nap) now. */
  onSleep: () => void
}

export function SleepSheet(props: SleepSheetProps) {
  const [mounted, setMounted] = useState(props.open)
  if (props.open && !mounted) setMounted(true)
  if (!mounted) return null
  return <SleepSheetBody {...props} onDismiss={() => setMounted(false)} />
}

function SleepSheetBody({ open, nap, onClose, onSleep, onDismiss }: SleepSheetProps & { onDismiss: () => void }) {
  const { color } = useTokenColors()
  const { cue } = useFeedback()
  const reduced = useReducedMotion()
  const [phase, setPhase] = useState<Phase>('idle')
  const fill = useSharedValue(0)
  const timers = useTimers()
  const onSleepRef = useLatest(onSleep)
  const onCloseRef = useLatest(onClose)

  // Each time it opens it starts from an empty moon. Closing keeps the look (it's
  // sliding away, mid out-breath) and only stops what was still to come.
  useEffect(() => {
    timers.clear()
    if (!open) return
    setPhase('idle')
    fill.set(0)
  }, [open, fill, timers])

  const ease = (to: number, ms: number) =>
    withTiming(to, { duration: ms, easing: Easing.inOut(Easing.sin), reduceMotion: ReduceMotion.Never })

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
    onSleepRef.current()
    timers.later(() => onCloseRef.current(), CLOSE_AFTER_MS)
  }

  const pressOut = () => {
    if (phase === 'in') {
      // Let go too soon: it empties, nothing else.
      timers.clear()
      setPhase('idle')
      fill.set(ease(0, 500))
      return
    }
    if (phase === 'hold' || phase === 'ready' || phase === 'nudge') breatheOut()
  }

  // Moonlight inside the glass, brightening with the in-breath and dimming with the out.
  // A soft glow with no edge, that only changes in strength: a flat disc that
  // grew under the glass showed as a circle with a ring round it, and shrank back the same way.
  const light = useAnimatedStyle(() => ({ opacity: 0.12 + 0.88 * fill.get() }))

  // Above the moon, where the thumb holding it doesn't cover them.
  const words =
    phase === 'in'
      ? breathCopy.in
      : phase === 'hold'
        ? breathCopy.hold
        : phase === 'ready'
          ? copy.letGoMoon
          : phase === 'nudge'
            ? copy.liftFinger
            : phase === 'out'
            ? breathCopy.out
            : null
  const title = nap ? copy.readyForNap : copy.readyForSleep
  const lit = phase === 'ready' || phase === 'nudge' || phase === 'hold'

  return (
    <Sheet
      open={open}
      onClose={phase === 'out' ? () => {} : onClose}
      onDismiss={onDismiss}
      label={title}
      compact
      keepOverCurtain
      darkenMs={phase === 'out' ? (reduced ? 200 : GOODNIGHT_FADE_MS) : null}
    >
      <View style={styles.body}>
        <View style={styles.topSlot}>
          {/* Plain opacity, not Reanimated's entering/exiting: an exiting animation
              outlives the sheet, and its copy of the card came back over Goodnight's black. */}
          <FadeSwap swapKey={words ?? 'ask'} reduced={reduced} style={styles.slotFill}>
            {words === null ? (
              <View style={styles.slotFill}>
                <Text style={[styles.title, { color: color.ink }]} accessibilityRole="header">
                  {title}
                </Text>
                <Text style={[styles.hint, { color: color.ink2 }]}>{copy.holdToBreathe}</Text>
              </View>
            ) : (
              <Text
                style={[styles.slotFill, styles.title, styles.breathWords, { color: MOON_INK }]}
                numberOfLines={1}
                accessibilityLiveRegion="polite"
              >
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
          accessibilityLabel={copy.holdLabel}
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
    </Sheet>
  )
}

const styles = StyleSheet.create({
  body: {
    alignItems: 'center',
    paddingTop: 4,
    paddingBottom: 8,
  },
  title: {
    fontSize: 22,
    lineHeight: 26,
    fontWeight: '600',
    letterSpacing: -0.33,
    textAlign: 'center',
  },
  lensWrap: {
    marginTop: 24,
    marginBottom: 12,
  },
  lens: {
    width: LENS,
    height: LENS,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topSlot: {
    alignSelf: 'stretch',
    height: 58,
  },
  slotFill: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    alignItems: 'center',
  },
  hint: {
    marginTop: 8,
    fontSize: 15,
    lineHeight: 20,
    textAlign: 'center',
  },
  breathWords: {
    top: 8,
    textAlign: 'center',
  },
})
