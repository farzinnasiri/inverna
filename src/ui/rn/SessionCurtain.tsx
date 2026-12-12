import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AppState, Pressable, StyleSheet, View } from 'react-native'
import { router, usePathname } from 'expo-router'
import { Lock, Sunrise } from 'lucide-react-native'
import { Text } from '@/ui/rn/Text'
import Animated, { Easing, FadeIn, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { sessionLevels } from '@/core/session'
import { descentOf, fadesToDark, isDark, isUp } from '@/core/sessionState'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { greetingPart, lineOfTheDay, minutesRested, NAP_BACK_MIN } from '@/core/goodnight'
import { alarm as alarmCopy, goodnight as copy, morning as morningCopy, napBack } from '@/ui/copy'
import { clock12 } from './play/hero'
import { useCoverScreen } from './ambientClock'
import { Button } from './controls'
import { useReducedMotion, useTimers } from './hooks'
import { maybeAskForReview } from './reviewPrompt'
import { useSession } from '@/ui/state/session'
import { useSettings } from '@/ui/state/settings'
import { playTonightsSound, useAmbientToggle, useSound } from '@/ui/state/sound'
import { keepTime, lockedWhileUp, openedApp, tapAwake, wakeUp } from '@/ui/windDown'

/** How long the screen takes to go dark after "I'm going to sleep": slow and even, never a jump. */
export const GOODNIGHT_FADE_MS = 2800
/** The words come once it's dark. */
const WORDS_FADE_MS = 1400
/** Back in: the dark lifts, quicker than it fell. */
const LIFT_MS = 600
/** Leaving a game for Sounds or Play under the dark: the route's own fade settles before the dark lifts. */
const ROUTE_SETTLE_MS = 320
/** Good morning's sun: the warm of first light, against the moon's cool blue. */
const SUN_INK = '#FFD9A8'

/**
 * Takes the app to Sounds or Play, leaving a game if one is open (it saved
 * when Goodnight fell). Happens under the dark, so it's never seen.
 */
function goTo(to: 'sounds' | 'play', pathname: string): void {
  const href = to === 'sounds' ? '/sounds' : '/'
  if (pathname === href || pathname.startsWith('/onboarding')) return
  try {
    if (router.canDismiss()) router.dismissAll()
    router.navigate(href)
  } catch {
    /* navigation not ready (just launched): Play is the first screen anyway */
  }
}
const EVEN = Easing.inOut(Easing.quad)

/**
 * Goodnight: the black screen after lights out. A wind down dims toward it
 * as lights out nears; "I'm going to sleep" fades to it from wherever they
 * are. Either way it says they can lock the phone and how long the sound
 * plays on, and a tap comes back.
 *
 * Coming back is read from the clock (core/goodnight): within a few minutes
 * the tap returns to where they were; later, never to the game (Sounds at
 * night, Play in the day); and the first visit the morning after a night's
 * sleep is good morning instead, on the same dark.
 *
 * While their sound still plays, the tap only lifts it for a moment (`up`
 * in core/sessionState): Play offers "Back to sleep" (Play, not Sounds, since
 * that's where it is), leaving the app brings Goodnight straight back, and
 * it's over only once the sound stops with the app in front.
 */
export function SessionCurtain() {
  const reduced = useReducedMotion()
  const phase = useSession((s) => s.phase)
  /** The dark, the night's or a nap's. */
  const asleep = phase.kind === 'asleep' || phase.kind === 'napping'
  const morning = phase.kind === 'morning'
  const up = isUp(phase)
  /** Getting ready for bed ends in the dark by itself. A play timer and playing before a nap don't: they ask. */
  const fadesOut = fadesToDark(phase)
  /** Something timed is running: a curve toward sleep, or the question a nap's ends in. */
  const timed = descentOf(phase) !== null

  const stopAt = useSound((s) => s.stopAt)
  const playing = useSound((s) => s.playing)
  const interrupted = useSound((s) => s.interrupted)

  const [fading, setFading] = useState(false)
  const [lifting, setLifting] = useState(false)
  // Goodnight and good morning are opaque: everything moving underneath rests (games pause through useBackgroundPause).
  useCoverScreen(asleep || morning)

  // The wind down's last stretch follows the clock; Goodnight eases the rest of the way to black.
  // Good morning is there as the app opens, before the first frame: no fade in.
  const opacity = useSharedValue(0)
  const fadedToGoodnight = useRef(false)
  const fadeRef = useRef(0)

  const ticking = timed || (playing && stopAt !== null)
  useEffect(() => {
    const tick = () => {
      const now = Date.now()
      keepTime(now)
      const fade = fadesOut ? sessionLevels(fadesOut, now).fade : 0
      fadeRef.current = fade
      setFading(fade > 0.01)
      if (!isDark(useSession.getState().phase)) opacity.set(fade)
    }
    tick()
    if (!ticking) return
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [fadesOut, ticking, opacity])

  useLayoutEffect(() => {
    if (morning) {
      fadedToGoodnight.current = false
      opacity.set(1)
    } else if (asleep) {
      if (fadedToGoodnight.current) return
      fadedToGoodnight.current = true
      opacity.set(
        withTiming(1, {
          duration: reduced ? 200 : GOODNIGHT_FADE_MS * (1 - Math.min(1, opacity.get())),
          easing: EVEN,
          reduceMotion: ReduceMotion.System,
        }),
      )
    } else {
      fadedToGoodnight.current = false
      opacity.set(fadeRef.current)
    }
  }, [morning, asleep, reduced, opacity])

  const pathname = usePathname()
  const pathRef = useRef(pathname)
  pathRef.current = pathname

  // Opening the app, or coming back to it: first whatever the clock ended
  // meanwhile, then last night's Goodnight may be over, good morning may be
  // due, and after a real sleep it isn't the game that waits.
  useEffect(() => {
    const open = () => {
      keepTime()
      const to = openedApp()
      if (to) goTo(to, pathRef.current)
    }
    open()
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') open()
      // Up for a moment, then the phone locked (or another app): back to sleep,
      // already dark when they look again, with no fade to watch.
      if (state === 'background' && isUp(useSession.getState().phase)) {
        fadedToGoodnight.current = true
        opacity.set(1)
        lockedWhileUp()
      }
    })
    return () => sub.remove()
  }, [opacity])

  // Up for a moment and the sound stopped (it faded, or they stopped it) with
  // the app in front: they're up, so it's over like any return from Goodnight.
  useEffect(() => {
    if (up && !playing && !interrupted && AppState.currentState === 'active') wakeUp()
  }, [up, playing, interrupted])

  const timers = useTimers()

  // A tap lifts the dark onto where they'll be (the game only if they came straight back), then it's over.
  const comeBack = () => {
    if (lifting) return
    setLifting(true)
    const wasMorning = useSession.getState().phase.kind === 'morning'
    // Their sound still plays: up for a moment, not done sleeping.
    const staying = !wasMorning && useSound.getState().playing
    const landing = wasMorning ? null : openedApp()
    const to = staying && landing === 'sounds' ? 'play' : landing
    if (to) goTo(to, pathRef.current)
    // The night ran into the morning with the app open: good morning takes the tap's place.
    if (!wasMorning && useSession.getState().phase.kind === 'morning') {
      setLifting(false)
      return
    }
    const lift = reduced ? 150 : LIFT_MS
    const settle = to && !reduced ? ROUTE_SETTLE_MS : 0
    timers.clear()
    timers.later(() => {
      opacity.set(withTiming(0, { duration: lift, easing: EVEN, reduceMotion: ReduceMotion.System }))
    }, settle)
    timers.later(() => {
      tapAwake(staying)
      setLifting(false)
      // Back from Goodnight for good: a good moment, now and then, to ask for a rating.
      if (!wasMorning && !staying) maybeAskForReview(2200)
    }, settle + lift)
  }
  const curtainStyle = useAnimatedStyle(() => ({ opacity: opacity.get() }))

  if (!asleep && !morning && !fading) return null
  return <SessionCurtainBody ended={asleep} morning={morning} lifting={lifting} reduced={reduced} curtainStyle={curtainStyle} onComeBack={comeBack} />
}

/** Mounted only while the curtain is visible so idle renders never subscribe to userName/ambientName/tokens. */
function SessionCurtainBody({
  ended,
  morning,
  lifting,
  reduced,
  curtainStyle,
  onComeBack,
}: {
  ended: boolean
  morning: boolean
  lifting: boolean
  reduced: boolean
  curtainStyle: ReturnType<typeof useAnimatedStyle>
  onComeBack: () => void
}) {
  const { color } = useTokenColors()
  const nap = useSession((s) => s.phase.kind === 'napping')
  const endedAt = useSession((s) => (s.phase.kind === 'asleep' || s.phase.kind === 'napping' ? s.phase.at : null))
  // Coming back to the app is when a nap's dark turns into welcome back.
  const [, setBack] = useState(0)
  useEffect(() => {
    if (!nap) return
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setBack(Date.now())
    })
    return () => sub.remove()
  }, [nap])
  const stopAt = useSound((s) => s.stopAt)
  const playing = useSound((s) => s.playing)
  const name = useSettings((s) => s.userName.trim())
  const ambientName = useAmbientToggle().name
  // The nap's alarm, when one is set (Premium).
  const napAlarmAt = useSettings((s) => s.napAlarmAt)
  const alarmAt = nap && napAlarmAt !== null && napAlarmAt > Date.now() ? new Date(napAlarmAt) : null

  if (morning) {
    const now = new Date()
    const lines = morningCopy.lines
    return (
      <Animated.View accessibilityViewIsModal style={[StyleSheet.absoluteFill, styles.curtain, curtainStyle]}>
        <Pressable
          disabled={lifting}
          accessibilityRole="button"
          accessibilityLabel={morningCopy.title(greetingPart(now), name)}
          accessibilityHint={morningCopy.back}
          onPress={onComeBack}
          style={styles.tap}
        >
          <View style={styles.restWrap}>
            <Sunrise size={36} strokeWidth={1.5} color={SUN_INK} style={styles.sun} />
            <Text style={[styles.restTitle, { color: color.ink }]}>{morningCopy.title(greetingPart(now), name)}</Text>
            <Text style={[styles.restLine, { color: color.ink2 }]}>{lines[lineOfTheDay(now, lines.length)]}</Text>
            <Text style={[styles.restHint, { color: color.ink4 }]}>{morningCopy.back}</Text>
          </View>
        </Pressable>
      </Animated.View>
    )
  }

  const napNow = new Date()
  if (ended && nap && endedAt !== null && napNow.getTime() - endedAt >= NAP_BACK_MIN * 60_000) {
    const title = napBack.title(greetingPart(napNow), name)
    return (
      <Animated.View accessibilityViewIsModal style={[StyleSheet.absoluteFill, styles.curtain, curtainStyle]}>
        <Pressable
          disabled={lifting}
          accessibilityRole="button"
          accessibilityLabel={title}
          accessibilityHint={napBack.back}
          onPress={onComeBack}
          style={styles.tap}
        >
          <View style={styles.restWrap}>
            <Text style={[styles.restTitle, { color: color.ink }]}>{title}</Text>
            <Text style={[styles.restLine, { color: color.ink2 }]}>{napBack.rested(minutesRested(endedAt, napNow))}</Text>
            <Text style={[styles.restHint, { color: color.ink4 }]}>{napBack.back}</Text>
          </View>
        </Pressable>
      </Animated.View>
    )
  }

  const title = nap ? copy.napTitleFor(name) : copy.titleFor(name)
  const soundLine = !playing ? null : stopAt ? copy.playsUntil(clock12(new Date(stopAt))) : copy.playsAllNight
  // The sound has faded and they're up in the night: the same sound again, for
  // the same half hour as lights out, and the screen stays dark. Not a lights
  // out (nothing recorded, bedtime unmoved).
  const playAgain = () => {
    playTonightsSound(useSettings.getState().sleepTimer)
    useSound.getState().lightsOut(Date.now())
  }

  return (
    // Over everything for VoiceOver too, once it's Goodnight: the game underneath can't be reached.
    <Animated.View
      pointerEvents={ended ? 'auto' : 'none'}
      accessibilityViewIsModal={ended}
      style={[StyleSheet.absoluteFill, styles.curtain, curtainStyle]}
    >
      <Pressable
        disabled={!ended || lifting}
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityHint={copy.back}
        onPress={onComeBack}
        style={styles.tap}
      >
        {ended && (
          <Animated.View entering={reduced ? undefined : FadeIn.delay(GOODNIGHT_FADE_MS).duration(WORDS_FADE_MS)} style={styles.restWrap}>
            <Text style={[styles.restTitle, { color: color.ink }]}>{title}</Text>
            <LockLine ink={color.ink2} strong={color.ink} />
            {alarmAt ? <Text style={[styles.restLine, { color: color.ink2 }]}>{alarmCopy.ringsAt(clock12(alarmAt))}</Text> : null}
            {soundLine ? (
              <Text style={[styles.restLine, { color: color.ink2 }]}>{soundLine}</Text>
            ) : (
              <Button size="sm" onPress={playAgain} style={styles.playAgain}>
                {copy.playAgain(ambientName)}
              </Button>
            )}
            <Text style={[styles.restHint, { color: color.ink4 }]}>{copy.back}</Text>
          </Animated.View>
        )}
      </Pressable>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  curtain: {
    backgroundColor: '#000000',
    zIndex: 95,
  },
  tap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  restWrap: {
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 32,
  },
  sun: {
    marginBottom: 6,
  },
  restTitle: {
    fontSize: 38,
    lineHeight: 44,
    fontWeight: '400',
    letterSpacing: -0.6,
    textAlign: 'center',
    marginBottom: 8,
  },
  lockLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  restLine: {
    fontSize: 17,
    lineHeight: 23,
    textAlign: 'center',
  },
  playAgain: {
    marginTop: 6,
    paddingHorizontal: 20,
  },
  restHint: {
    fontSize: 13,
    marginTop: 18,
    textAlign: 'center',
  },
})

/** "You can lock your phone now.", with "lock" bold and a lock beside it: the one thing to do next. */
function LockLine({ ink, strong }: { ink: string; strong: string }) {
  const at = copy.lockNow.indexOf(copy.lockWord)
  const before = at < 0 ? copy.lockNow : copy.lockNow.slice(0, at)
  const after = at < 0 ? '' : copy.lockNow.slice(at + copy.lockWord.length)
  return (
    <View style={styles.lockLine}>
      <Lock size={16} strokeWidth={2} color={strong} />
      <Text style={[styles.restLine, { color: ink }]}>
        {before}
        {at < 0 ? null : <Text style={{ color: strong, fontWeight: '700' }}>{copy.lockWord}</Text>}
        {after}
      </Text>
    </View>
  )
}
