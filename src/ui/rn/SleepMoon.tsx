import { useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, StyleSheet, View } from 'react-native'
import Svg, { Circle } from 'react-native-svg'
import { Text } from '@/ui/rn/Text'
import Animated, { ReduceMotion, interpolate, useAnimatedStyle, withSpring, withTiming, type SharedValue } from 'react-native-reanimated'
import { Moon } from 'lucide-react-native'
import {
  carriedPace,
  dozedAt,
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
import { sessionEnd, sessionProgress } from '@/core/session'
import { descentOf, napOf, playTimeUp } from '@/core/sessionState'
import { goodnight as copy, playTimer as timerCopy } from '@/ui/copy'
import { PLAY_TIMER_LENGTHS } from '@/core/playTimer'
import { feel } from '@/ui/feel'
import { clearPlayTimer, setPlayTimer } from '@/ui/windDown'
import { HoldMenu, type HoldMenuSection } from './HoldMenu'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { useSession } from '@/ui/state/session'
import { currentSchedule, tonightFeelOf, useSettings } from '@/ui/state/settings'
import { useSound } from '@/ui/state/sound'
import { listenForSleepSignals } from '@/ui/sleepSignals'
import { GLASS_TINT, GlassSurface } from './Glass'
import { useLatest } from './hooks'

/** How often it looks at how sleepy they seem while they play. */
const CHECK_MS = 5_000
const BUTTON = 44
/** The play timer's ring: just inside the glass's edge, thin. */
const RING_W = 1.6
const RING_R = BUTTON / 2 - 3
const RING_C = 2 * Math.PI * RING_R
const RING_TICK_MS = 15_000
/** How long the moon says a new timer's length. */
const NOTE_MS = 3_000

/**
 * Moonlight: the sleep prompt's colour. Not brass (brass is chosen or done) and
 * not the paywall's indigo. A dim, cool blue that reads as quiet company at
 * 1 AM, not an alert: dark-adapted eyes and a warm, dim screen, so nothing
 * bright. Under the night light's warmth it softens to a lilac grey.
 */
export const MOON_FILL = GLASS_TINT.moon
export const MOON_INK = '#D9E0FF'

/** Slow and soft: the moon opening into a sentence, never a pop. */
const OPEN = { duration: 1100, dampingRatio: 0.92, reduceMotion: ReduceMotion.System } as const
const CLOSE = { duration: 700, reduceMotion: ReduceMotion.System } as const

/** Tonight across every game (core/sleepiness `Night`), for as long as the app runs. */
let tonight: Night = nightStart('')

/** Which stretch of playing this is: the night, or the one before this nap (so a nap doesn't use up the night's asks). */
function whichNight(now: number): string {
  const { phase } = useSession.getState()
  return phase.kind === 'beforeNap' || phase.kind === 'napDue' ? `nap-${phase.startedAt}` : nightKey(new Date(now))
}

/**
 * The sleep engine for one visit to a game. It reads every touch and drag on
 * the game, hears what the game itself says (ui/sleepSignals), looks every few
 * seconds while they play, and says whether the moon should be asking. The
 * night (minutes played, how sleepy they last seemed, the asks) carries on
 * from game to game.
 */
export function useSleepPrompt({ playing, onDozed }: { playing: boolean; /** They've dozed off over the game, as of their last touch. */ onDozed: (at: number) => void }) {
  const onDozedRef = useLatest(onDozed)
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
    tonight = resumeNight(tonight, whichNight(start), start)
    setShowing(tonight.prompt.showing)
    // Time away (paused, a sheet) isn't stillness.
    pace.current = noteDrag(pace.current, start)
    const check = () => {
      const at = Date.now()
      const now = new Date(at)
      const st = useSettings.getState()
      const { phase } = useSession.getState()
      const session = descentOf(phase)
      const sound = useSound.getState()
      const stretch = (at - start) / 60_000
      const minutesPlaying = tonight.minutes + stretch
      const score = sleepiness({
        now,
        schedule: currentSchedule(now),
        windDown: session ? sessionProgress(session, at) : null,
        nap: napOf(phase) !== null,
        feel: tonightFeelOf(st.tonightFeel, now),
        minutesPlaying,
        pace: reading(at),
        soundMinutesLeft: sound.playing && sound.stopAt !== null ? Math.max(0, (sound.stopAt - at) / 60_000) : null,
      })
      const minutesHere = hereMs.current / 60_000 + stretch
      const timerUpAt = playTimeUp(phase, at) && session ? sessionEnd(session) : null
      apply(stepPrompt(tonight.prompt, { type: 'check', at, sleepiness: score, minutesPlaying, minutesHere, timerUpAt }))
      const dozed = dozedAt(tonight.prompt, pace.current, at)
      if (dozed !== null) onDozedRef.current(dozed)
    }
    const id = setInterval(check, CHECK_MS)
    return () => {
      clearInterval(id)
      const at = Date.now()
      hereMs.current += at - start
      tonight = leaveNight(tonight, at, (at - start) / 60_000, reading(at))
    }
  }, [playing, onDozedRef])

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
 * the engine thinks they're sleepy, or their play timer is up, it slowly opens
 * to the right over the title into one sentence in moonlight, "Sleepy? Let's
 * sleep." Either way a tap is the same: lights out, in place.
 *
 * With a play timer running (core/playTimer), a thin ring around the moon
 * fills as the time goes, with no numbers counting down. As a timer starts or
 * changes, the moon opens for a moment to say how long. A hold lists the
 * lengths, and No timer.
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
  const nap = useSession((s) => napOf(s.phase) !== null)
  const ask = nap ? copy.napPrompt : copy.sleepPrompt
  const timer = useSession((s) => (s.phase.kind === 'playTimer' || s.phase.kind === 'beforeNap' ? s.phase : null))

  // The ring moves slowly: a look every quarter of a minute is plenty.
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!timer) return
    setNow(Date.now())
    const id = setInterval(() => setNow(Date.now()), RING_TICK_MS)
    return () => clearInterval(id)
  }, [timer])
  const end = timer ? sessionEnd(timer) : 0
  const progress = timer ? Math.min(1, Math.max(0, (now - timer.startedAt) / (timer.minutes * 60_000))) : 0
  const left = timer ? Math.max(0, Math.ceil((end - now) / 60_000)) : 0

  // A timer that starts or changes says how long, for a moment, in the moon's own words.
  const [note, setNote] = useState<string | null>(null)
  const timerKey = timer ? `${timer.startedAt}:${timer.minutes}` : null
  useEffect(() => {
    if (timerKey === null) {
      setNote(null)
      return
    }
    const minutes = Math.round((end - Date.now()) / 60_000)
    if (minutes <= 0) return
    setNote(timerCopy.note(minutes))
    const t = setTimeout(() => setNote(null), NOTE_MS)
    return () => clearTimeout(t)
    // Only a new or changed timer says so, not every look at the clock.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timerKey])

  const opened = showing || note !== null
  const said = showing || note === null ? ask : note
  useEffect(() => {
    open.set(reduced ? (opened ? 1 : 0) : opened ? withSpring(1, OPEN) : withTiming(0, CLOSE))
    if (opened) AccessibilityInfo.announceForAccessibility(said)
  }, [opened, reduced, open, said])

  const shape = useAnimatedStyle(() => ({ width: interpolate(open.get(), [0, 1], [BUTTON, Math.max(BUTTON, width)]) }))
  const light = useAnimatedStyle(() => ({ opacity: open.get() }))
  // The words wait until there's room for them, and leave first.
  const words = useAnimatedStyle(() => ({ opacity: interpolate(open.get(), [0.55, 1], [0, 1], 'clamp') }))

  const pick = (minutes: number) => {
    feel('tick')
    setPlayTimer(minutes)
  }
  const sections: HoldMenuSection[] = [
    {
      key: 'lengths',
      title: timerCopy.menuTitle,
      items: PLAY_TIMER_LENGTHS.map((m) => ({ key: String(m), title: timerCopy.length(m), onSelect: () => pick(m) })),
    },
    // Before a nap the time to play is the nap's; there's no going without it.
    ...(nap ? [] : [{ key: 'off', items: [{ key: 'off', title: timerCopy.off, onSelect: () => (feel('tick'), clearPlayTimer()) }] }]),
  ]

  return (
    // No scale on press: scaling iOS glass makes it resample and flicker.
    <HoldMenu
      onPress={onPress}
      sections={sections}
      shape="capsule"
      accessibilityLabel={showing ? ask : timer ? `${copy.goingToSleep}. ${timerCopy.label(left)}` : copy.goingToSleep}
      accessibilityHint={copy.goingToSleepTimerHint}
    >
      <Animated.View style={[styles.shape, shape]}>
        <GlassSurface variant="chrome" radius={BUTTON / 2} interactive style={StyleSheet.absoluteFill}>
          <View />
        </GlassSurface>
        <Animated.View pointerEvents="none" style={[styles.moonlight, light]} />
        {timer ? (
          <Svg pointerEvents="none" width={BUTTON} height={BUTTON} style={styles.ring}>
            <Circle
              cx={BUTTON / 2}
              cy={BUTTON / 2}
              r={RING_R}
              stroke={MOON_INK}
              strokeOpacity={0.55}
              strokeWidth={RING_W}
              strokeLinecap="round"
              fill="none"
              strokeDasharray={`${RING_C} ${RING_C}`}
              strokeDashoffset={RING_C * (1 - progress)}
              // From the top, clockwise.
              transform={`rotate(-90 ${BUTTON / 2} ${BUTTON / 2})`}
            />
          </Svg>
        ) : null}
        <View pointerEvents="none" style={styles.icon}>
          <Moon size={18} strokeWidth={1.75} color={opened ? MOON_INK : color.ink2} />
        </View>
        <Animated.View pointerEvents="none" style={[styles.wordsWrap, words]}>
          <Text style={styles.words} numberOfLines={1}>
            {said}
          </Text>
        </Animated.View>
      </Animated.View>
    </HoldMenu>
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
  ring: {
    position: 'absolute',
    left: 0,
    top: 0,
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
