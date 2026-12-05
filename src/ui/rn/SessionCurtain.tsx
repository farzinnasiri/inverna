import { useEffect, useState } from 'react'
import { AppState, Pressable, StyleSheet } from 'react-native'
import { Text } from '@/ui/rn/Text'
import Animated, { Easing, FadeIn, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { sessionDone, sessionEnd, sessionLevels } from '@/core/session'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { goodnight as copy } from '@/ui/copy'
import { clock12 } from './play/hero'
import { useCoverScreen } from './ambientClock'
import { useReducedMotion } from './hooks'
import { maybeAskForReview } from './reviewPrompt'
import { useSession } from '@/ui/state/session'
import { useSound } from '@/ui/state/sound'
import { lightsOut } from '@/ui/windDown'

/** How long the screen takes to go dark after "I'm going to sleep": slow and even, never a jump. */
export const GOODNIGHT_FADE_MS = 2800
/** The words come once it's dark. */
const WORDS_FADE_MS = 1400
/** Back in: the dark lifts, quicker than it fell. */
const LIFT_MS = 600
const EVEN = Easing.inOut(Easing.quad)

/**
 * Goodnight: the black screen after lights out. A wind down dims toward it
 * as lights out nears; "I'm going to sleep" fades to it from wherever they
 * are. Either way it says how long the sound plays on, and a tap comes back.
 */
export function SessionCurtain() {
  const { color } = useTokenColors()
  const reduced = useReducedMotion()
  const session = useSession((s) => s.session)
  const ended = useSession((s) => s.ended)
  const dismiss = useSession((s) => s.dismiss)

  const stopAt = useSound((s) => s.stopAt)
  const playing = useSound((s) => s.playing)
  const syncSessionPlayback = useSound((s) => s.syncSessionPlayback)

  const [curtainOpacity, setCurtainOpacity] = useState(0)
  const [lifting, setLifting] = useState(false)
  // Goodnight is opaque: everything moving underneath rests (games pause through useBackgroundPause).
  useCoverScreen(ended)

  useEffect(() => {
    const tick = () => {
      const now = Date.now()

      syncSessionPlayback(now)
      if (!session) {
        setCurtainOpacity(0)
        return
      }
      setCurtainOpacity(sessionLevels(session, now).fade)
      // Lights out was the deadline, even if the phone was asleep until later.
      if (sessionDone(session, now)) lightsOut(new Date(sessionEnd(session)))
    }

    tick()
    // Nothing to watch: no wind down in progress and no sound timer running.
    if (!session && !(playing && stopAt)) return
    const id = setInterval(tick, 1000)
    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') tick()
    })
    return () => {
      clearInterval(id)
      appSub.remove()
    }
  }, [session, playing, stopAt, syncSessionPlayback])

  // The wind down's dimming follows the clock; Goodnight eases the rest of the way to black.
  const opacity = useSharedValue(0)
  useEffect(() => {
    if (ended) {
      // From wherever the wind down's dimming had got to, at the same even pace.
      opacity.set(
        withTiming(1, {
          duration: reduced ? 200 : GOODNIGHT_FADE_MS * (1 - Math.min(1, opacity.get())),
          easing: EVEN,
          reduceMotion: ReduceMotion.System,
        }),
      )
    } else {
      opacity.set(curtainOpacity)
    }
  }, [ended, curtainOpacity, reduced, opacity])

  // Coming back to the app the next day: last night's Goodnight is over.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') useSession.getState().expire(Date.now())
    })
    return () => sub.remove()
  }, [])

  // A tap back in lifts the dark, then Goodnight is over (and a paused game's menu can open).
  const comeBack = () => {
    if (lifting) return
    setLifting(true)
    opacity.set(withTiming(0, { duration: reduced ? 150 : LIFT_MS, easing: EVEN, reduceMotion: ReduceMotion.System }))
    setTimeout(() => {
      dismiss()
      setLifting(false)
      // Back from Goodnight: a good moment, now and then, to ask for a rating.
      maybeAskForReview(2200)
    }, reduced ? 150 : LIFT_MS)
  }
  const curtainStyle = useAnimatedStyle(() => ({ opacity: opacity.get() }))

  if (!ended && curtainOpacity <= 0.01) return null

  const soundLine = !playing ? null : stopAt ? copy.playsUntil(clock12(new Date(stopAt))) : copy.playsAllNight

  return (
    <Animated.View pointerEvents={ended ? 'auto' : 'none'} style={[StyleSheet.absoluteFill, styles.curtain, curtainStyle]}>
      <Pressable
        disabled={!ended || lifting}
        accessibilityRole="button"
        accessibilityLabel={copy.title}
        accessibilityHint={copy.back}
        onPress={comeBack}
        style={styles.tap}
      >
        {ended && (
          <Animated.View entering={reduced ? undefined : FadeIn.delay(GOODNIGHT_FADE_MS).duration(WORDS_FADE_MS)} style={styles.restWrap}>
            <Text style={[styles.restTitle, { color: color.ink2 }]}>{copy.title}</Text>
            {soundLine ? <Text style={[styles.restSound, { color: color.ink3 }]}>{soundLine}</Text> : null}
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
  restTitle: {
    fontSize: 24,
    fontWeight: '300',
    letterSpacing: -0.4,
  },
  restSound: {
    fontSize: 15,
    textAlign: 'center',
  },
  restHint: {
    fontSize: 13,
    marginTop: 14,
  },
})
