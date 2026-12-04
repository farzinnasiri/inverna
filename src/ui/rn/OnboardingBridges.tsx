import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react'
import { StyleSheet, View } from 'react-native'
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg'
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
  type EasingFunction,
  type EasingFunctionFactory,
  type SharedValue,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import type { Schedule } from '@/core/night'
import type { SleepProfile } from '@/core/profile'
import type { CueName } from '@/core/sound/engine'
import { onboarding as copy } from '@/ui/copy'
import { feel } from '@/ui/feel'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { composeRecap } from '@/ui/onboardingRecap'
import { useAmbientTime, useCovered } from './ambientClock'
import { Button } from './controls'
import { useAppActive, useResponsiveLayout } from './hooks'
import { EASE_OUT } from './motion'
import { CleanSentence, ENTER_DELAY_MS, writePlan } from './WelcomeArc'

/**
 * The two bridges around the three questions share one image: three drops of
 * light, one a question. Going in (`ReadyBridge`) they fall into the rain and
 * rise into the step dots; coming out (`RecapBridge`) the dots come back down
 * as drops, and each one lights an answer said back to them.
 */

/** A drop's glow, and its bright core. */
const DROP = 34
const CORE = 7
const DROP_INK = '#FFE7BF'
/** The step dots' centres from the top bar's middle: an 18-wide pill, then two 6-wide dots, 6 apart. */
const DOT_OFFSETS = [-12, 6, 18] as const
/** The top bar's middle, below the safe area (Onboarding: paddingTop insets.top + 6, a 44pt bar). */
const dotsY = (insetTop: number) => insetTop + 6 + 22

const ease = (ms: number, curve: EasingFunction | EasingFunctionFactory = Easing.inOut(Easing.cubic)) => ({ duration: ms, easing: curve, reduceMotion: ReduceMotion.System })

/** One drop: falls or glides in (`come`), rings the water as it lands (`ring`), breathes while it waits. */
function Drop({
  i,
  come,
  ring,
  time,
  fromX,
  fromY,
  toX = 0,
  toY = 0,
  rise,
  fade = true,
}: {
  i: number
  /** 0 → 1: from (`fromX`, `fromY`) to where it rests. */
  come: SharedValue<number>
  ring: SharedValue<number>
  time: SharedValue<number>
  fromX: number
  fromY: number
  /** Where it goes when it leaves (`rise` 0 → 1), from where it rests. */
  toX?: number
  toY?: number
  rise?: SharedValue<number>
  /** Fade in on the way (falling from mid-air), or arrive whole (coming down from the dots). */
  fade?: boolean
}) {
  const glide = useAnimatedStyle(() => {
    const c = come.get()
    const r = rise?.get() ?? 0
    const breathe = 1 + 0.07 * Math.sin(time.get() * 1.3 + i * 1.7) * c
    return {
      opacity: (fade ? Math.min(1, c * 2.5) : c > 0 ? 1 : 0) * (1 - r * r),
      transform: [
        { translateX: fromX * (1 - c) + toX * r },
        { translateY: fromY * (1 - c) + toY * r },
        // Not glass: drawn light, so it can shrink into a dot.
        { scale: breathe * (1 - 0.72 * r) },
      ],
    }
  })
  const ringStyle = useAnimatedStyle(() => {
    const k = ring.get()
    return { opacity: k > 0 && k < 1 ? 0.5 * (1 - k) : 0, transform: [{ scale: 0.5 + 1.9 * k }] }
  })
  return (
    <View style={styles.dropSlot} pointerEvents="none">
      <Animated.View style={[styles.ring, { borderColor: DROP_INK }, ringStyle]} />
      <Animated.View style={[styles.drop, glide]}>
        <Svg width={DROP} height={DROP}>
          <Defs>
            <RadialGradient id={`drop${i}`} cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={DROP_INK} stopOpacity="0.9" />
              <Stop offset="0.3" stopColor={DROP_INK} stopOpacity="0.35" />
              <Stop offset="1" stopColor={DROP_INK} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx={DROP / 2} cy={DROP / 2} r={DROP / 2} fill={`url(#drop${i})`} />
          <Circle cx={DROP / 2} cy={DROP / 2} r={CORE / 2} fill="#FFF8EC" />
        </Svg>
      </Animated.View>
    </View>
  )
}

/** A drop landing: felt and heard, softly. */
function useLanding(reduced: boolean, onCue: (name: CueName, volume?: number) => void) {
  const cue = useRef(onCue)
  cue.current = onCue
  return (ring: SharedValue<number>) => {
    feel('tick')
    cue.current('drop', 0.3)
    ring.set(0)
    ring.set(reduced ? 1 : withTiming(1, ease(1100, Easing.out(Easing.quad))))
  }
}

/**
 * Into the questions, after the breath: "Three quick questions about your
 * nights." is written, then three drops of light fall into the rain one after
 * another, a question each. "I'm ready" lifts them into the step dots.
 */
export function ReadyBridge({
  reduced,
  onCue,
  onReady,
}: {
  reduced: boolean
  onCue: (name: CueName, volume?: number) => void
  onReady: () => void
}) {
  const { color } = useTokenColors()
  const { height, insets } = useResponsiveLayout()
  const covered = useCovered()
  const appActive = useAppActive()
  const time = useAmbientTime(!reduced && !covered && appActive)
  const comes = [useSharedValue(reduced ? 1 : 0), useSharedValue(reduced ? 1 : 0), useSharedValue(reduced ? 1 : 0)] as const
  const rings = [useSharedValue(0), useSharedValue(0), useSharedValue(0)] as const
  const rise = useSharedValue(0)
  const buttonIn = useSharedValue(reduced ? 1 : 0)
  const row = useRef<ComponentRef<typeof View>>(null)
  const [rowY, setRowY] = useState<number | null>(null)
  const leaving = useRef(false)
  const land = useLanding(reduced, onCue)

  const writtenAt = ENTER_DELAY_MS + writePlan(copy.ready.line).doneMs
  const landAt = (i: number) => writtenAt + 250 + i * 420
  const FALL_MS = 700

  useEffect(() => {
    if (reduced) return
    const landed = (i: number) => land(rings[i]!)
    comes.forEach((c, i) =>
      c.set(
        withDelay(
          landAt(i) - FALL_MS,
          // Gravity: slow off the top, quickest as it meets the water.
          withTiming(1, ease(FALL_MS, Easing.in(Easing.quad)), (done) => {
            'worklet'
            if (done) scheduleOnRN(landed, i)
          }),
        ),
      ),
    )
    buttonIn.set(withDelay(landAt(2) + 450, withTiming(1, ease(600, EASE_OUT))))
    // Mount only: the drops fall once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const ready = () => {
    if (leaving.current) return
    leaving.current = true
    if (reduced || rowY === null) return onReady()
    rise.set(
      withTiming(1, ease(560), (done) => {
        'worklet'
        if (done) scheduleOnRN(onReady)
      }),
    )
    buttonIn.set(withTiming(0, ease(300, EASE_OUT)))
  }

  const buttonStyle = useAnimatedStyle(() => ({ opacity: buttonIn.get(), transform: [{ translateY: (1 - buttonIn.get()) * 8 }] }))
  // Each drop rests SPACING apart around the middle; each rises to its own dot.
  const SPACING = 40
  const toY = rowY === null ? 0 : dotsY(insets.top) - (rowY + DROP / 2)

  return (
    <View style={styles.page}>
      <View style={styles.center}>
        <CleanSentence text={copy.ready.line} leaving={false} waitForClear finishNow={0} reduced={reduced} color={color.ink} />
        <View
          ref={row}
          style={styles.dropRow}
          onLayout={() => row.current?.measureInWindow((_x: number, y: number) => setRowY(y))}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {[0, 1, 2].map((i) => (
            <View key={i} style={{ marginLeft: i === 0 ? 0 : SPACING - DROP }}>
              <Drop
                i={i}
                come={comes[i]!}
                ring={rings[i]!}
                time={time}
                fromX={0}
                fromY={-height * 0.45}
                toX={DOT_OFFSETS[i] - (i - 1) * SPACING}
                toY={toY}
                rise={rise}
              />
            </View>
          ))}
        </View>
      </View>
      <Animated.View style={[styles.footer, buttonStyle]}>
        <Button variant="primary" block onPress={ready}>
          {copy.ready.button}
        </Button>
      </Animated.View>
    </View>
  )
}

/**
 * Out of the questions: "Got it.", then the three dots come back down as drops
 * of light, and each one lights an answer said back to them. Then "All set. Let’s
 * begin." as their own sound and its scene arrive
 * (`onShaped`) from the top, and "Let’s go".
 */
export function RecapBridge({
  profile,
  schedule,
  reduced,
  onCue,
  onShaped,
  onDone,
}: {
  profile: SleepProfile
  schedule: Schedule
  reduced: boolean
  onCue: (name: CueName, volume?: number) => void
  /** The answers are in: their own sound and its scene take over, as the closing line comes. */
  onShaped: () => void
  onDone: () => void
}) {
  const { color } = useTokenColors()
  const { width, insets } = useResponsiveLayout()
  const covered = useCovered()
  const appActive = useAppActive()
  const time = useAmbientTime(!reduced && !covered && appActive)
  const recap = useMemo(() => composeRecap(profile, schedule), [profile, schedule])
  const comes = [useSharedValue(reduced ? 1 : 0), useSharedValue(reduced ? 1 : 0), useSharedValue(reduced ? 1 : 0)] as const
  const rings = [useSharedValue(0), useSharedValue(0), useSharedValue(0)] as const
  const lit = [useSharedValue(reduced ? 1 : 0), useSharedValue(reduced ? 1 : 0), useSharedValue(reduced ? 1 : 0)] as const
  const closingIn = useSharedValue(reduced ? 1 : 0)
  const buttonIn = useSharedValue(reduced ? 1 : 0)
  const slots = [useRef<ComponentRef<typeof View>>(null), useRef<ComponentRef<typeof View>>(null), useRef<ComponentRef<typeof View>>(null)] as const
  const [from, setFrom] = useState<({ x: number; y: number } | null)[]>([null, null, null])
  const started = useRef(false)
  const land = useLanding(reduced, onCue)

  const titleDone = ENTER_DELAY_MS + writePlan(copy.recap.title).doneMs
  const GLIDE_MS = 900
  const STEP_MS = 650

  // Each drop starts where its dot was, so it's the dots that come down.
  const measure = (i: number) =>
    slots[i]!.current?.measureInWindow((x: number, y: number) => {
      const dx = width / 2 + DOT_OFFSETS[i] - (x + DROP / 2)
      const dy = dotsY(insets.top) - (y + DROP / 2)
      setFrom((cur) => (cur[i]?.x === dx && cur[i]?.y === dy ? cur : cur.map((f, k) => (k === i ? { x: dx, y: dy } : f))))
    })

  const shaped = useRef(onShaped)
  shaped.current = onShaped
  useEffect(() => {
    if (reduced) shaped.current()
  }, [reduced])

  const measured = from.every((f) => f !== null)
  useEffect(() => {
    if (reduced || !measured || started.current) return
    started.current = true
    const landed = (i: number) => {
      land(rings[i]!)
      lit[i]!.set(withTiming(1, ease(700, EASE_OUT)))
    }
    comes.forEach((c, i) =>
      c.set(
        withDelay(
          titleDone + 150 + i * STEP_MS,
          withTiming(1, ease(GLIDE_MS), (done) => {
            'worklet'
            if (done) scheduleOnRN(landed, i)
          }),
        ),
      ),
    )
    const lastLit = titleDone + 150 + 2 * STEP_MS + GLIDE_MS
    closingIn.set(withDelay(lastLit + 700, withTiming(1, ease(900, EASE_OUT))))
    // Their world arrives as the closing line does, while there's time to watch it.
    buttonIn.set(withDelay(lastLit + 1500, withTiming(1, ease(600, EASE_OUT))))
    const t = setTimeout(() => shaped.current(), lastLit + 500)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once, when the drops know where they start
  }, [measured, reduced])

  const lineStyles = lit.map((l) =>
    // eslint-disable-next-line react-hooks/rules-of-hooks -- a fixed three, always in this order
    useAnimatedStyle(() => ({ opacity: l.get(), transform: [{ translateY: (1 - l.get()) * 6 }] })),
  )
  const closingStyle = useAnimatedStyle(() => ({ opacity: closingIn.get(), transform: [{ translateY: (1 - closingIn.get()) * 6 }] }))
  const buttonStyle = useAnimatedStyle(() => ({ opacity: buttonIn.get(), transform: [{ translateY: (1 - buttonIn.get()) * 8 }] }))

  return (
    <View style={styles.page}>
      <View style={styles.center}>
        <CleanSentence text={copy.recap.title} leaving={false} waitForClear finishNow={0} reduced={reduced} color={color.ink} />
        <View style={styles.lines} accessible accessibilityLabel={[...recap.lines, recap.closing].join(' ')}>
          {recap.lines.map((line, i) => (
            <View key={i} style={styles.line}>
              <View ref={slots[i]} onLayout={() => measure(i)} collapsable={false}>
                <Drop i={i} come={comes[i]!} ring={rings[i]!} time={time} fromX={from[i]?.x ?? 0} fromY={from[i]?.y ?? 0} fade={false} />
              </View>
              <Animated.Text style={[styles.lineText, { color: color.ink }, lineStyles[i]]}>{line}</Animated.Text>
            </View>
          ))}
          <Animated.Text style={[styles.closing, { color: color.ink2 }, closingStyle]}>{recap.closing}</Animated.Text>
        </View>
      </View>
      <Animated.View style={[styles.footer, buttonStyle]}>
        <Button variant="primary" block onPress={onDone}>
          {copy.recap.button}
        </Button>
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dropRow: {
    flexDirection: 'row',
    marginTop: 44,
  },
  dropSlot: {
    width: DROP,
    height: DROP,
    alignItems: 'center',
    justifyContent: 'center',
  },
  drop: {
    position: 'absolute',
    width: DROP,
    height: DROP,
  },
  ring: {
    position: 'absolute',
    width: DROP,
    height: DROP,
    borderRadius: DROP / 2,
    borderWidth: 1,
  },
  lines: {
    marginTop: 34,
    alignSelf: 'stretch',
    gap: 18,
  },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  lineText: {
    flex: 1,
    fontSize: 19,
    lineHeight: 26,
    fontWeight: '400',
    letterSpacing: -0.2,
  },
  closing: {
    marginTop: 14,
    fontSize: 16,
    lineHeight: 23,
    textAlign: 'center',
  },
  footer: {
    flexDirection: 'row',
    paddingTop: 12,
    minHeight: 62,
    alignItems: 'center',
  },
})
