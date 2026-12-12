import { useEffect, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { Timer } from 'lucide-react-native'
import Animated, { Extrapolation, interpolate, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withSpring } from 'react-native-reanimated'
import { allowedTimer } from '@/core/access'
import { timerFace } from '@/core/sound/timerFace'
import { soundTimer as copy } from '@/ui/copy'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { useSettings } from '@/ui/state/settings'
import { resolveTimer, useSound } from '@/ui/state/sound'
import { useIsUnlocked } from '@/ui/state/unlock'
import { HoldMenu } from './HoldMenu'
import { clock12 } from './play/hero'
import { Text } from './Text'
import { timerMenu } from './TimerSheet'

export const TIMER_BUTTON_H = 48
/** How far the words follow the text size: the button doesn't grow. */
const MAX_SCALE = 1.25
const TICK_MS = 5_000

/** The pill's two widths, for "60 min" and for "12:45 AM": set, so a countdown never moves what's beside it. */
const MINUTES_W = 104
const CLOCK_W = 130
const ICON = 18
const GAP = 7
/** Opening and closing: no bounce, which would knock what's beside it. */
const SPRING = { duration: 420, dampingRatio: 1, reduceMotion: ReduceMotion.System } as const
/** iOS folds its menu back into the button first; a button changing shape under it would tear. */
const MENU_CLOSES_MS = 400

/** The sound timer's choice in force: the playing sound's own, else the one kept for the next. */
export function useTimerChoice(): number {
  const unlocked = useIsUnlocked()
  const playing = useSound((s) => s.playing)
  const current = useSound((s) => s.timer)
  const kept = useSettings((s) => s.sleepTimer)
  return allowedTimer(playing ? current : kept, unlocked)
}

/**
 * The sound timer's button, the same on Play and Sounds. With no timer (all
 * night) it's a circle. A timer set opens it into a pill that says it: the
 * minutes left while the sound plays ("28 min"), or what it will be ("30 min",
 * "1:15 AM"), and what's beside it (flex) gives up the room. A tap opens the
 * sheet; a hold picks right here.
 *
 * One number moves: the width. The words' room and how much they show are read
 * from it, so being changed again halfway can't leave them apart.
 */
export function TimerButton({ onPress }: { onPress: () => void }) {
  const { color } = useTokenColors()
  const unlocked = useIsUnlocked()
  const playing = useSound((s) => s.playing)
  const stopAt = useSound((s) => s.stopAt)
  const setTimer = useSound((s) => s.setTimer)
  const choice = useTimerChoice()

  // The minutes left count down while the sound plays; the interval only runs then.
  const [now, setNow] = useState(() => Date.now())
  const counting = playing && stopAt !== null
  useEffect(() => {
    setNow(Date.now())
    if (!counting) return
    const id = setInterval(() => setNow(Date.now()), TICK_MS)
    return () => clearInterval(id)
  }, [counting, stopAt, choice])

  const face = timerFace({ choice, playing, stopAt, now, resolve: (c) => resolveTimer(c, new Date(now)) })
  const words = face === null ? null : face.kind === 'minutes' ? copy.minutes(face.minutes) : clock12(new Date(face.at))
  const said = words === null ? copy.allNight : counting ? copy.fadingAt(clock12(new Date(stopAt))) : face?.kind === 'clock' ? copy.untilEnd(words) : copy.after(choice)
  const target = face === null ? TIMER_BUTTON_H : face.kind === 'clock' ? CLOCK_W : MINUTES_W

  // Closing, the pill still says what it said while its words fade.
  const [shown, setShown] = useState({ words: words ?? '', width: target })
  if (words !== null && (words !== shown.words || target !== shown.width)) setShown({ words, width: target })

  const width = useSharedValue(target)
  const pickedAt = useRef(0)
  useEffect(() => {
    const menuClosing = Date.now() - pickedAt.current < MENU_CLOSES_MS
    width.set(menuClosing ? withDelay(MENU_CLOSES_MS, withSpring(target, SPRING), ReduceMotion.Never) : withSpring(target, SPRING))
  }, [target, width])

  const slot = useAnimatedStyle(() => ({ width: width.get() }))
  // What the pill has over the circle is all for the words, so the icon keeps its place in the circle.
  const room = useAnimatedStyle(() => {
    const extra = width.get() - TIMER_BUTTON_H
    return { width: Math.max(0, extra), opacity: interpolate(extra, [14, 44], [0, 1], Extrapolation.CLAMP) }
  })

  return (
    <Animated.View style={[styles.slot, slot]}>
      <HoldMenu
        glass
        onPress={onPress}
        accessibilityLabel={copy.label(said)}
        accessibilityHint={copy.hint}
        style={styles.fill}
        sections={timerMenu({
          value: choice,
          unlocked,
          onSelect: (c) => {
            pickedAt.current = Date.now()
            setTimer(c)
          },
        })}
      >
        <View style={styles.face}>
          <Timer size={ICON} strokeWidth={1.7} color={words !== null ? color.accent : color.ink2} />
          <Animated.View style={[styles.room, room]}>
            <View style={[styles.said, { width: Math.max(0, shown.width - TIMER_BUTTON_H - GAP) }]}>
              <Text style={[styles.words, { color: color.ink }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={MAX_SCALE}>
                {shown.words}
              </Text>
            </View>
          </Animated.View>
        </View>
      </HoldMenu>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  slot: {
    height: TIMER_BUTTON_H,
  },
  fill: {
    flex: 1,
  },
  face: {
    height: 28,
    flexDirection: 'row',
    alignItems: 'center',
  },
  room: {
    height: 28,
    overflow: 'hidden',
  },
  said: {
    position: 'absolute',
    left: GAP,
    top: 0,
    bottom: 0,
    justifyContent: 'center',
  },
  words: {
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: -0.1,
    fontVariant: ['tabular-nums'],
  },
})
