import { useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, Pressable, StyleSheet, View } from 'react-native'
import { Text } from '@/ui/rn/Text'
import Animated, { ReduceMotion, interpolate, useAnimatedStyle, withSpring, withTiming, type SharedValue } from 'react-native-reanimated'
import { Moon } from 'lucide-react-native'
import {
  carriedPace,
  gameReading,
  leaveNight,
  nightStart,
  noteDrag,
  noteOutcome,
  noteTouch,
  OUTCOMES_START,
  PACE_START,
  paceScore,
  resumeNight,
  sleepiness,
  stepPrompt,
  type Night,
  type Outcomes,
  type Pace,
  type SleepPrompt,
} from '@/core/sleepiness'
import { nightKey } from '@/core/night'
import { sessionElapsed } from '@/core/session'
import { goodnight as copy } from '@/ui/copy'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { useSession } from '@/ui/state/session'
import { currentSchedule, tonightFeelOf, useSettings } from '@/ui/state/settings'
import { useSound } from '@/ui/state/sound'
import { listenForSleepSignals } from '@/ui/sleepSignals'
import { GlassSurface } from './Glass'

/** How often it looks at how sleepy they seem while they play. */
const CHECK_MS = 5_000
const BUTTON = 44

/**
 * Moonlight: the sleep prompt's colour. Not brass (brass is chosen or done) and
 * not the paywall's indigo. A dim, cool blue that reads as quiet company at
 * 1 AM, not an alert: dark-adapted eyes and a warm, dim screen, so nothing
 * bright. Under the night light's warmth it softens to a lilac grey.
 */
export const MOON_FILL = 'rgba(138, 166, 255, 0.2)'
export const MOON_INK = '#D9E0FF'

/** Slow and soft: the moon opening into a sentence, never a pop. */
const OPEN = { duration: 1100, dampingRatio: 0.92, reduceMotion: ReduceMotion.System } as const
const CLOSE = { duration: 700, reduceMotion: ReduceMotion.System } as const

/** Tonight across every game (core/sleepiness `Night`), for as long as the app runs. */
let tonight: Night = nightStart('')

/**
 * The sleep engine for one visit to a game. It reads every touch and drag on
 * the game, hears what the game itself says (ui/sleepSignals), looks every few
 * seconds while they play, and says whether the moon should be asking. The
 * night (minutes played, how sleepy they last seemed, the asks) carries on
 * from game to game.
 */
export function useSleepPrompt({ playing }: { playing: boolean }) {
  const [showing, setShowing] = useState(() => tonight.prompt.showing)
  const pace = useRef<Pace>(PACE_START)
  const outcomes = useRef<Outcomes>(OUTCOMES_START)
  const own = useRef<number | null>(null)
  // Time actually playing this visit before now (paused, sheets and Goodnight don't count).
  const hereMs = useRef(0)

  useEffect(
    () =>
      listenForSleepSignals({
        outcome: (slipped) => {
          outcomes.current = noteOutcome(outcomes.current, slipped)
        },
        reading: (value) => {
          own.current = value
        },
      }),
    [],
  )

  const apply = (next: SleepPrompt) => {
    tonight = { ...tonight, prompt: next }
    setShowing(next.showing)
  }
  /** How sleepy they seem by their play: this game's reading, or the last game's while this one learns them. */
  const reading = (at: number) =>
    Math.max(paceScore(pace.current, at, gameReading(outcomes.current, own.current)), carriedPace(tonight, at))

  useEffect(() => {
    if (!playing) return
    const start = Date.now()
    tonight = resumeNight(tonight, nightKey(new Date(start)), start)
    setShowing(tonight.prompt.showing)
    // Time away (paused, a sheet) isn't stillness.
    pace.current = noteDrag(pace.current, start)
    const check = () => {
      const at = Date.now()
      const now = new Date(at)
      const st = useSettings.getState()
      const session = useSession.getState().session
      const sound = useSound.getState()
      const stretch = (at - start) / 60_000
      const minutesPlaying = tonight.minutes + stretch
      const score = sleepiness({
        now,
        schedule: currentSchedule(now),
        windDown: session ? Math.min(1, sessionElapsed(session, at) / (session.minutes * 60)) : null,
        feel: tonightFeelOf(st.tonightFeel, now),
        minutesPlaying,
        pace: reading(at),
        soundMinutesLeft: sound.playing && sound.stopAt !== null ? Math.max(0, (sound.stopAt - at) / 60_000) : null,
      })
      const minutesHere = hereMs.current / 60_000 + stretch
      apply(stepPrompt(tonight.prompt, { type: 'check', at, sleepiness: score, minutesPlaying, minutesHere }))
    }
    const id = setInterval(check, CHECK_MS)
    return () => {
      clearInterval(id)
      const at = Date.now()
      hereMs.current += at - start
      tonight = leaveNight(tonight, at, (at - start) / 60_000, reading(at))
    }
  }, [playing])

  // Leaving the game while the moon asks is a no, like playing on.
  useEffect(
    () => () => {
      tonight = { ...tonight, prompt: stepPrompt(tonight.prompt, { type: 'leave', at: Date.now() }) }
    },
    [],
  )

  const onTouch = () => {
    const at = Date.now()
    pace.current = noteTouch(pace.current, at)
    const next = stepPrompt(tonight.prompt, { type: 'touch', at })
    if (next !== tonight.prompt) apply(next)
  }
  /** A finger moving on the game; noted at most once a second. */
  const onDrag = () => {
    const at = Date.now()
    if (at - (pace.current.lastActiveAt ?? 0) >= 1_000) pace.current = noteDrag(pace.current, at)
  }

  return { showing, onTouch, onDrag }
}

/**
 * The moon by Back. At rest a round glass button ("I'm going to sleep"); when
 * the engine thinks they're sleepy it slowly opens to the right over the title
 * into one sentence in moonlight, "Sleepy? Let's sleep." Either way a tap is
 * the same: lights out, in place.
 *
 * `open` (0..1) is shared with the shell, which fades the title out under it
 * and brings a faded top bar back while it asks.
 */
export function SleepMoon({
  open,
  showing,
  width,
  reduced,
  onPress,
}: {
  open: SharedValue<number>
  showing: boolean
  /** How wide it opens: from where the moon sits to just before the buttons on the right. */
  width: number
  reduced: boolean
  onPress: () => void
}) {
  const { color } = useTokenColors()

  useEffect(() => {
    open.set(reduced ? (showing ? 1 : 0) : showing ? withSpring(1, OPEN) : withTiming(0, CLOSE))
    if (showing) AccessibilityInfo.announceForAccessibility(copy.sleepPrompt)
  }, [showing, reduced, open])

  const shape = useAnimatedStyle(() => ({ width: interpolate(open.get(), [0, 1], [BUTTON, Math.max(BUTTON, width)]) }))
  const light = useAnimatedStyle(() => ({ opacity: open.get() }))
  // The words wait until there's room for them, and leave first.
  const words = useAnimatedStyle(() => ({ opacity: interpolate(open.get(), [0.55, 1], [0, 1], 'clamp') }))

  return (
    // No scale on press: scaling iOS glass makes it resample and flicker.
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={showing ? copy.sleepPrompt : copy.goingToSleep}
      accessibilityHint={copy.goingToSleepHint}
      hitSlop={4}
      style={({ pressed }) => ({ opacity: pressed ? 0.78 : 1 })}
    >
      <Animated.View style={[styles.shape, shape]}>
        <GlassSurface variant="chrome" radius={BUTTON / 2} interactive style={StyleSheet.absoluteFill}>
          <View />
        </GlassSurface>
        <Animated.View pointerEvents="none" style={[styles.moonlight, light]} />
        <View pointerEvents="none" style={styles.icon}>
          <Moon size={18} strokeWidth={1.75} color={showing ? MOON_INK : color.ink2} />
        </View>
        <Animated.View pointerEvents="none" style={[styles.wordsWrap, words]}>
          <Text style={styles.words} numberOfLines={1}>
            {copy.sleepPrompt}
          </Text>
        </Animated.View>
      </Animated.View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  shape: {
    height: BUTTON,
    borderRadius: BUTTON / 2,
    overflow: 'hidden',
  },
  moonlight: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: BUTTON / 2,
    // A tint inside the glass, keeping the glass's own edge: no outline (DESIGN.md).
    backgroundColor: MOON_FILL,
  },
  icon: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: BUTTON,
    height: BUTTON,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wordsWrap: {
    position: 'absolute',
    left: BUTTON - 4,
    right: 16,
    top: 0,
    bottom: 0,
    justifyContent: 'center',
  },
  words: {
    color: MOON_INK,
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
})
