import { useEffect, useRef, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { Text } from '@/ui/rn/Text'
import Animated, { Easing, FadeIn, FadeOut, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { Moon } from 'lucide-react-native'
import { breath as breathCopy, goodnight as copy } from '@/ui/copy'
import { feel } from '@/ui/feel'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { Sheet } from './controls'
import { GlassLens } from './Glass'
import { useFeedback } from './hooks'
import { GOODNIGHT_FADE_MS } from './SessionCurtain'
import { MOON_FILL, MOON_INK } from './SleepMoon'

/** One breath before sleep: in while the moon is held, a short hold, then let go and out. */
const IN_MS = 3000
const HOLD_MS = 2000
const OUT_MS = 4200
/** Still holding this long after "Let go of the moon": the plainer line. */
const NUDGE_AFTER_MS = 4000
/**
 * Letting go is lights out at once: Goodnight starts darkening behind the sheet
 * while "Breathe out" shows, and the sheet slides away once the screen behind
 * it is fully black. Going sooner lifted the sheet's own dark backdrop off a
 * screen that wasn't black yet, so it brightened for a moment before the black
 * (on the phone, in a dark room, a flash).
 */
const CLOSE_AFTER_MS = GOODNIGHT_FADE_MS + 200
/** The title gives way to the breath's words (and back) slowly: each line leaves before the next comes, never two on top of each other. */
const WORDS_IN_MS = 520
const WORDS_OUT_MS = 380
const LENS = 132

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
export function SleepSheet({
  open,
  nap,
  onClose,
  onSleep,
}: {
  open: boolean
  /** Daytime: a nap, not tonight's lights out. */
  nap: boolean
  onClose: () => void
  /** The breath is let out: lights out (or the nap) now. */
  onSleep: () => void
}) {
  const { color } = useTokenColors()
  const { cue } = useFeedback()
  const [phase, setPhase] = useState<Phase>('idle')
  const fill = useSharedValue(0)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  const clear = () => {
    timers.current.forEach(clearTimeout)
    timers.current = []
  }
  const later = (ms: number, fn: () => void) => {
    timers.current.push(setTimeout(fn, ms))
  }
  const onSleepRef = useRef(onSleep)
  onSleepRef.current = onSleep
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  // Each time it opens it starts from an empty moon. Closing keeps the look (it's
  // sliding away, mid out-breath) and only stops what was still to come.
  useEffect(() => {
    clear()
    if (!open) return
    setPhase('idle')
    fill.set(0)
  }, [open, fill])
  useEffect(() => clear, [])

  const ease = (to: number, ms: number) =>
    withTiming(to, { duration: ms, easing: Easing.inOut(Easing.sin), reduceMotion: ReduceMotion.Never })

  const pressIn = () => {
    if (phase !== 'idle') return
    setPhase('in')
    fill.set(ease(1, IN_MS))
    later(1000, () => feel('tick'))
    later(2000, () => feel('tick'))
    later(IN_MS, () => {
      feel('settle')
      setPhase('hold')
    })
    later(IN_MS + HOLD_MS, () => setPhase('ready'))
    later(IN_MS + HOLD_MS + NUDGE_AFTER_MS, () => setPhase('nudge'))
  }

  const breatheOut = () => {
    clear()
    setPhase('out')
    cue('exhale', 0.7)
    fill.set(ease(0, OUT_MS))
    onSleepRef.current()
    later(CLOSE_AFTER_MS, () => onCloseRef.current())
  }

  const pressOut = () => {
    if (phase === 'in') {
      // Let go too soon: it empties, nothing else.
      clear()
      setPhase('idle')
      fill.set(ease(0, 500))
      return
    }
    if (phase === 'hold' || phase === 'ready' || phase === 'nudge') breatheOut()
  }

  // Moonlight inside the glass, growing with the breath (the light, not the glass, changes size).
  const light = useAnimatedStyle(() => ({
    opacity: 0.25 + 0.75 * fill.get(),
    transform: [{ scale: 0.35 + 0.65 * fill.get() }],
  }))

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
    <Sheet open={open} onClose={phase === 'out' ? () => {} : onClose} label={title} compact>
      <View style={styles.body}>
        <View style={styles.topSlot}>
          {words === null ? (
            <Animated.View
              key="ask"
              entering={FadeIn.delay(WORDS_OUT_MS).duration(WORDS_IN_MS)}
              exiting={FadeOut.duration(WORDS_OUT_MS)}
              style={styles.slotFill}
            >
              <Text style={[styles.title, { color: color.ink }]} accessibilityRole="header">
                {title}
              </Text>
              <Text style={[styles.hint, { color: color.ink2 }]}>{copy.holdToBreathe}</Text>
            </Animated.View>
          ) : (
            <Animated.Text
              key={words}
              entering={FadeIn.delay(WORDS_OUT_MS).duration(WORDS_IN_MS)}
              exiting={FadeOut.duration(WORDS_OUT_MS)}
              style={[styles.slotFill, styles.title, styles.breathWords, { color: MOON_INK }]}
              numberOfLines={1}
              accessibilityLiveRegion="polite"
            >
              {words}
            </Animated.Text>
          )}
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
            <Animated.View pointerEvents="none" style={[styles.light, light]} />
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
  light: {
    position: 'absolute',
    left: LENS * 0.08,
    top: LENS * 0.08,
    width: LENS * 0.84,
    height: LENS * 0.84,
    borderRadius: LENS * 0.42,
    backgroundColor: MOON_FILL,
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
