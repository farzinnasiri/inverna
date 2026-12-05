import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react'
import { StyleSheet, View } from 'react-native'
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg'
import Animated, {
  Easing,
  interpolateColor,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
  type EasingFunction,
  type EasingFunctionFactory,
  type SharedValue,
} from 'react-native-reanimated'
import { AnimatedText } from '@/ui/rn/Text'
import { scheduleOnRN } from 'react-native-worklets'
import type { Schedule } from '@/core/night'
import type { SleepProfile } from '@/core/profile'
import type { CueName } from '@/core/sound/engine'
import { onboarding as copy } from '@/ui/copy'
import { feel } from '@/ui/feel'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import type { SoundIconId } from '@/core/sound/catalog'
import { composeRecap, type RecapExtras, type RecapLine } from '@/ui/onboardingRecap'
import { GlassLens } from './Glass'
import { SoundGlyph } from './SoundGlyph'
import { useAmbientTime, useCovered } from './ambientClock'
import { Button } from './controls'
import { useAppActive, useResponsiveLayout } from './hooks'
import { EASE_OUT } from './motion'
import { CleanSentence, ENTER_DELAY_MS, writePlan } from './WelcomeArc'

/**
 * The two bridges around the questions share one image: a drop of light for
 * each question. Going in (`ReadyBridge`) they fall into the rain and rise
 * into the step dots; coming out (`RecapBridge`) the dots come back down as
 * drops, and each one lights an answer said back to them.
 */

/** A drop's glow, and its bright core. */
const DROP = 34
const CORE = 7
const DROP_INK = '#FFE7BF'
/** The most questions there are: hooks below are made for this many drops, always in the same order. */
const MAX_DROPS = 7
/** A step dot (Onboarding's StepDot): 6 wide, the current one an 18-wide pill, 5 high. */
const DOT_W = 6
const PILL_W = 18
const DOT_H = 5
const DOT_INK = 'rgba(255,255,255,0.26)'

/** The step dots' centres from the top bar's middle: the `active` one an 18-wide pill, the rest 6-wide dots, 6 apart. */
function dotOffsets(count: number, active: number): number[] {
  const widths = Array.from({ length: count }, (_, i) => (i === active ? 18 : 6))
  let x = -(widths.reduce((a, b) => a + b, 0) + 6 * (count - 1)) / 2
  return widths.map((w) => {
    const centre = x + w / 2
    x += w + 6
    return centre
  })
}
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
  dot,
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
  /** Rising, it becomes this step dot: its glow goes and its core settles into the dot (or the pill, in `ink`). */
  dot?: { pill: boolean; ink: string }
  /** Fade in on the way (falling from mid-air), or arrive whole (coming down from the dots). */
  fade?: boolean
}) {
  const glide = useAnimatedStyle(() => {
    const c = come.get()
    const r = rise?.get() ?? 0
    const k = Math.min(1, Math.max(0, r))
    return {
      opacity: (fade ? Math.min(1, c * 2.5) : c > 0 ? 1 : 0) * (dot ? 1 : 1 - k * k),
      transform: [{ translateX: fromX * (1 - c) + toX * r }, { translateY: fromY * (1 - c) + toY * r }],
    }
  })
  // Not glass: drawn light, so it can shrink away.
  const glowStyle = useAnimatedStyle(() => {
    const c = come.get()
    const k = Math.min(1, Math.max(0, rise?.get() ?? 0))
    const breathe = 1 + 0.07 * Math.sin(time.get() * 1.3 + i * 1.7) * c * (1 - k)
    return { opacity: dot ? 1 - k : 1, transform: [{ scale: breathe * (1 - 0.72 * k) }] }
  })
  const coreStyle = useAnimatedStyle(() => {
    const k = dot ? Math.min(1, Math.max(0, rise?.get() ?? 0)) : 0
    const w = CORE + ((dot?.pill ? PILL_W : DOT_W) - CORE) * k
    const h = CORE + (DOT_H - CORE) * k
    return {
      width: w,
      height: h,
      borderRadius: h / 2,
      backgroundColor: interpolateColor(k, [0, 1], ['#FFF8EC', dot?.ink ?? '#FFF8EC']),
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
        <Animated.View style={[StyleSheet.absoluteFill, glowStyle]}>
          <Svg width={DROP} height={DROP}>
            <Defs>
              <RadialGradient id={`drop${i}`} cx="50%" cy="50%" r="50%">
                <Stop offset="0" stopColor={DROP_INK} stopOpacity="0.9" />
                <Stop offset="0.3" stopColor={DROP_INK} stopOpacity="0.35" />
                <Stop offset="1" stopColor={DROP_INK} stopOpacity="0" />
              </RadialGradient>
            </Defs>
            <Circle cx={DROP / 2} cy={DROP / 2} r={DROP / 2} fill={`url(#drop${i})`} />
          </Svg>
        </Animated.View>
        <Animated.View style={coreStyle} />
      </Animated.View>
    </View>
  )
}

/** One shared value per drop, MAX_DROPS of them: hooks can't depend on how many questions there are. */
function useDropValues(start: number): SharedValue<number>[] {
  const a = useSharedValue(start)
  const b = useSharedValue(start)
  const c = useSharedValue(start)
  const d = useSharedValue(start)
  const e = useSharedValue(start)
  const f = useSharedValue(start)
  const g = useSharedValue(start)
  return useMemo(() => [a, b, c, d, e, f, g], [a, b, c, d, e, f, g])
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
 * Into the questions, after the breath: "A few questions about your nights."
 * is written, both lines at once, then a drop of light for each question
 * falls into the rain, one after another. "I'm ready" lifts them to the top,
 * where they settle and become the step dots (the first, the pill), and the
 * questions begin under them.
 */
export function ReadyBridge({
  count,
  reduced,
  onCue,
  onReady,
}: {
  /** How many questions (step dots) follow. */
  count: number
  reduced: boolean
  onCue: (name: CueName, volume?: number) => void
  onReady: () => void
}) {
  const { color } = useTokenColors()
  const { width, height, insets } = useResponsiveLayout()
  const covered = useCovered()
  const appActive = useAppActive()
  const time = useAmbientTime(!reduced && !covered && appActive)
  const n = Math.min(MAX_DROPS, count)
  const comes = useDropValues(reduced ? 1 : 0)
  const rings = useDropValues(0)
  const rise = useSharedValue(0)
  const buttonIn = useSharedValue(reduced ? 1 : 0)
  const row = useRef<ComponentRef<typeof View>>(null)
  /** Where the row of drops is on screen, measured as they leave (the page has stopped moving by then). */
  const [rowAt, setRowAt] = useState<{ x: number; y: number } | null>(null)
  const leaving = useRef(false)
  const land = useLanding(reduced, onCue)

  const writtenAt = ENTER_DELAY_MS + writePlan(copy.ready.line, { together: true }).doneMs
  const landAt = (i: number) => writtenAt + 250 + i * 340
  const FALL_MS = 700

  useEffect(() => {
    if (reduced) return
    const landed = (i: number) => land(rings[i]!)
    comes.slice(0, n).forEach((c, i) =>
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
    buttonIn.set(withDelay(landAt(n - 1) + 450, withTiming(1, ease(600, EASE_OUT))))
    // Mount only: the drops fall once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const ready = () => {
    if (leaving.current) return
    leaving.current = true
    if (reduced || !row.current) return onReady()
    row.current.measureInWindow((x: number, y: number) => setRowAt({ x, y }))
    buttonIn.set(withTiming(0, ease(300, EASE_OUT)))
  }
  // Once each drop knows where its dot is: up, and settling into place.
  useEffect(() => {
    if (!rowAt) return
    rise.set(
      withTiming(1, ease(820, Easing.out(Easing.back(0.4))), (done) => {
        'worklet'
        if (done) scheduleOnRN(onReady)
      }),
    )
    // Once, when measured.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rowAt])

  const buttonStyle = useAnimatedStyle(() => ({ opacity: buttonIn.get(), transform: [{ translateY: (1 - buttonIn.get()) * 8 }] }))
  // Each drop rests SPACING apart around the middle; each rises to its own dot (the first is the pill).
  const SPACING = 40
  const toY = rowAt ? dotsY(insets.top) - (rowAt.y + DROP / 2) : 0
  const dots = dotOffsets(n, 0)
  const toX = (i: number) => (rowAt ? width / 2 + dots[i]! - (rowAt.x + i * SPACING + DROP / 2) : 0)

  return (
    <View style={styles.page}>
      <View style={styles.center}>
        <CleanSentence text={copy.ready.line} together leaving={false} waitForClear finishNow={0} reduced={reduced} color={color.ink} />
        <View
          ref={row}
          style={styles.dropRow}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {Array.from({ length: n }, (_, i) => (
            <View key={i} style={{ marginLeft: i === 0 ? 0 : SPACING - DROP }}>
              <Drop
                i={i}
                come={comes[i]!}
                ring={rings[i]!}
                time={time}
                fromX={0}
                fromY={-height * 0.45}
                toX={toX(i)}
                toY={toY}
                rise={rise}
                dot={{ pill: i === 0, ink: i === 0 ? color.accent : DOT_INK }}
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
 * Out of the questions: "Got it.", then the step dots come back down as drops
 * of light, and each one lights an answer said back to them. Then "All set.
 * Let’s begin." as their own sound and its scene arrive (`onShaped`) from the
 * top, and "Let’s go".
 */
export function RecapBridge({
  profile,
  schedule,
  extras,
  pages,
  reduced,
  onCue,
  onShaped,
  onDone,
}: {
  profile: SleepProfile
  schedule: Schedule
  /** The dials and the sound, when they set them. */
  extras: RecapExtras
  /** The question pages in order, one step dot each; the last was the one just left. */
  pages: readonly RecapLine['page'][]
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
  const recap = useMemo(() => composeRecap(profile, schedule, extras), [profile, schedule, extras])
  const n = Math.min(MAX_DROPS, recap.lines.length)
  const comes = useDropValues(reduced ? 1 : 0)
  const rings = useDropValues(0)
  const lit = useDropValues(reduced ? 1 : 0)
  const closingIn = useSharedValue(reduced ? 1 : 0)
  const buttonIn = useSharedValue(reduced ? 1 : 0)
  const slots = useRef<(ComponentRef<typeof View> | null)[]>([])
  const [from, setFrom] = useState<({ x: number; y: number } | null)[]>(() => Array.from({ length: n }, () => null))
  // Where each line's dot sat: the page it answers, with the last page's dot the pill.
  const dots = dotOffsets(pages.length, pages.length - 1)
  const dotFor = (i: number) => dots[Math.max(0, pages.indexOf(recap.lines[i]!.page))] ?? 0
  const started = useRef(false)
  const land = useLanding(reduced, onCue)

  const titleDone = ENTER_DELAY_MS + writePlan(copy.recap.title).doneMs
  const GLIDE_MS = 900
  const STEP_MS = 650

  // Each drop starts where its dot was, so it's the dots that come down.
  const measure = (i: number) =>
    slots.current[i]?.measureInWindow((x: number, y: number) => {
      const dx = width / 2 + dotFor(i) - (x + DROP / 2)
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
    comes.slice(0, n).forEach((c, i) =>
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
    const lastLit = titleDone + 150 + (n - 1) * STEP_MS + GLIDE_MS
    closingIn.set(withDelay(lastLit + 700, withTiming(1, ease(900, EASE_OUT))))
    // Their world arrives as the closing line does, while there's time to watch it.
    buttonIn.set(withDelay(lastLit + 1500, withTiming(1, ease(600, EASE_OUT))))
    const t = setTimeout(() => shaped.current(), lastLit + 500)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once, when the drops know where they start
  }, [measured, reduced])

  const lineStyles = lit.map((l) =>
    // eslint-disable-next-line react-hooks/rules-of-hooks -- a fixed MAX_DROPS, always in this order
    useAnimatedStyle(() => ({ opacity: l.get(), transform: [{ translateY: (1 - l.get()) * 6 }] })),
  )
  const closingStyle = useAnimatedStyle(() => ({ opacity: closingIn.get(), transform: [{ translateY: (1 - closingIn.get()) * 6 }] }))
  const buttonStyle = useAnimatedStyle(() => ({ opacity: buttonIn.get(), transform: [{ translateY: (1 - buttonIn.get()) * 8 }] }))

  return (
    <View style={styles.page}>
      <View style={styles.center}>
        <CleanSentence text={copy.recap.title} leaving={false} waitForClear finishNow={0} reduced={reduced} color={color.ink} />
        <View
          style={[styles.lines, n > 3 && styles.linesMany]}
          accessible
          accessibilityLabel={[...recap.lines.map((l) => l.text), recap.closing].join(' ')}
        >
          {recap.lines.slice(0, n).map((line, i) => (
            <View key={line.page} style={styles.line}>
              <View
                ref={(v) => {
                  slots.current[i] = v
                }}
                onLayout={() => measure(i)}
                collapsable={false}
              >
                <Drop i={i} come={comes[i]!} ring={rings[i]!} time={time} fromX={from[i]?.x ?? 0} fromY={from[i]?.y ?? 0} fade={false} />
              </View>
              <AnimatedText style={[styles.lineText, n > 3 && styles.lineTextMany, { color: color.ink }, lineStyles[i]]}>
                {line.text}
              </AnimatedText>
            </View>
          ))}
          <AnimatedText style={[styles.closing, { color: color.ink2 }, closingStyle]}>{recap.closing}</AnimatedText>
        </View>
      </View>
      <Animated.View style={[styles.footer, buttonStyle]}>
        <Button variant="primary" block onPress={onDone}>
          {recap.button}
        </Button>
      </Animated.View>
    </View>
  )
}

/**
 * After the recap, when they kept their own sound: "Meet", over where the
 * answers' drops of light come in from around and gather into one, which
 * opens into the sound's icon in glass, in its colour; then, under it, its
 * name ("Rainy pier"), "Made by you", and what's in it. Everything they told Inverna,
 * brought together into one sound. Then "Let's get started", into the finale.
 */
export function YourSoundBridge({
  name,
  hint,
  icon,
  ink,
  drops,
  reduced,
  onCue,
  onDone,
}: {
  name: string
  /** What's in it, as a short list ("Rain, waves and soft noise"). */
  hint: string
  icon: SoundIconId
  /** Its light: the colour of the sound that leads. */
  ink: string
  /** How many drops gather (one for each answer said back). */
  drops: number
  reduced: boolean
  onCue: (name: CueName, volume?: number) => void
  onDone: () => void
}) {
  const { color } = useTokenColors()
  const covered = useCovered()
  const appActive = useAppActive()
  const time = useAmbientTime(!reduced && !covered && appActive)
  const n = Math.max(3, Math.min(MAX_DROPS, drops))
  const comes = useDropValues(reduced ? 1 : 0)
  const rings = useDropValues(0)
  const merge = useSharedValue(reduced ? 1 : 0)
  const bloom = useSharedValue(reduced ? 1 : 0)
  const ripple = useSharedValue(reduced ? 1 : 0)
  const nameIn = useSharedValue(reduced ? 1 : 0)
  const hintIn = useSharedValue(reduced ? 1 : 0)
  const buttonIn = useSharedValue(reduced ? 1 : 0)
  const cue = useRef(onCue)
  cue.current = onCue

  const titleDone = ENTER_DELAY_MS + writePlan(copy.yourSound.title, { together: true }).doneMs
  const GATHER_MS = 1100
  const STEP_MS = 90
  const gatherAt = titleDone + 200
  const mergedAt = gatherAt + GATHER_MS + (n - 1) * STEP_MS
  // Where each drop starts: spaced around a circle, the first at the top.
  const R = 118
  const from = Array.from({ length: n }, (_, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n
    return { x: Math.cos(a) * R, y: Math.sin(a) * R }
  })

  useEffect(() => {
    if (reduced) return
    comes.slice(0, n).forEach((c, i) => c.set(withDelay(gatherAt + i * STEP_MS, withTiming(1, ease(GATHER_MS, Easing.inOut(Easing.cubic))))))
    const opened = () => {
      feel('commit')
      cue.current('resolve', 0.4)
    }
    merge.set(withDelay(mergedAt - 120, withTiming(1, ease(420, EASE_OUT))))
    bloom.set(
      withDelay(
        mergedAt - 80,
        withTiming(1, ease(900, EASE_OUT), (done) => {
          'worklet'
          if (done) scheduleOnRN(opened)
        }),
      ),
    )
    ripple.set(withDelay(mergedAt, withTiming(1, ease(1400, Easing.out(Easing.quad)))))
    nameIn.set(withDelay(mergedAt + 600, withTiming(1, ease(900, EASE_OUT))))
    hintIn.set(withDelay(mergedAt + 1000, withTiming(1, ease(800, EASE_OUT))))
    buttonIn.set(withDelay(mergedAt + 1600, withTiming(1, ease(600, EASE_OUT))))
    // Mount only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // The glass isn't scaled: it fades in, and its light behind it grows.
  const lensStyle = useAnimatedStyle(() => ({ opacity: bloom.get() }))
  const glowStyle = useAnimatedStyle(() => ({ opacity: bloom.get(), transform: [{ scale: 0.5 + 0.5 * bloom.get() }] }))
  const iconStyle = useAnimatedStyle(() => ({ opacity: bloom.get(), transform: [{ translateY: (1 - bloom.get()) * 4 }] }))
  const rippleStyle = useAnimatedStyle(() => {
    const k = ripple.get()
    return { opacity: k > 0 && k < 1 ? 0.45 * (1 - k) : 0, transform: [{ scale: 0.6 + 1.6 * k }] }
  })
  const nameStyle = useAnimatedStyle(() => ({ opacity: nameIn.get(), transform: [{ translateY: (1 - nameIn.get()) * 8 }] }))
  const hintStyle = useAnimatedStyle(() => ({ opacity: hintIn.get() }))
  const buttonStyle = useAnimatedStyle(() => ({ opacity: buttonIn.get(), transform: [{ translateY: (1 - buttonIn.get()) * 8 }] }))

  return (
    <View style={styles.page}>
      <View style={styles.center}>
        <CleanSentence text={copy.yourSound.title} together leaving={false} waitForClear finishNow={0} reduced={reduced} color={color.ink} />
        <View style={styles.revealBox} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {/* Its light, brightest behind the glass and gone well before its edge. */}
          <Animated.View pointerEvents="none" style={[styles.revealGlow, glowStyle]}>
            <Svg width={REVEAL_GLOW} height={REVEAL_GLOW}>
              <Defs>
                <RadialGradient id="revealGlow" cx="50%" cy="50%" r="50%">
                  <Stop offset="0" stopColor={ink} stopOpacity="0.7" />
                  <Stop offset="0.4" stopColor={ink} stopOpacity="0.32" />
                  <Stop offset="1" stopColor={ink} stopOpacity="0" />
                </RadialGradient>
              </Defs>
              <Circle cx={REVEAL_GLOW / 2} cy={REVEAL_GLOW / 2} r={REVEAL_GLOW / 2} fill="url(#revealGlow)" />
            </Svg>
          </Animated.View>
          <Animated.View style={[styles.revealRipple, { borderColor: ink }, rippleStyle]} />
          {from.map((f, i) => (
            <View key={i} style={styles.revealDrop}>
              <Drop i={i} come={comes[i]!} ring={rings[i]!} time={time} fromX={f.x} fromY={f.y} rise={merge} />
            </View>
          ))}
          <Animated.View style={lensStyle}>
            <GlassLens size={REVEAL_LENS} bounce={ink}>
              <Animated.View style={iconStyle}>
                <SoundGlyph icon={icon} size={40} color={ink} />
              </Animated.View>
            </GlassLens>
          </Animated.View>
        </View>
        {/* Under the glass: its name in the warm light, then whose it is, smaller. */}
        <AnimatedText
          style={[styles.revealName, { color: '#FFE2B0' }, nameStyle]}
          accessibilityRole="header"
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.7}
        >
          {name}
        </AnimatedText>
        <AnimatedText style={[styles.revealMadeBy, { color: color.ink3 }, hintStyle]}>{copy.yourSound.madeBy}</AnimatedText>
        <AnimatedText style={[styles.revealHint, { color: color.ink2 }, hintStyle]}>{hint}</AnimatedText>
      </View>
      <Animated.View style={[styles.footer, buttonStyle]}>
        <Button variant="primary" block onPress={onDone}>
          {copy.yourSound.button}
        </Button>
      </Animated.View>
    </View>
  )
}

/** The sound's glass on the reveal, and the room around it the drops come in from. */
const REVEAL_LENS = 112
const REVEAL_BOX = 280
const REVEAL_GLOW = REVEAL_BOX

const styles = StyleSheet.create({
  revealBox: {
    width: REVEAL_BOX,
    height: REVEAL_BOX,
    marginTop: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  revealGlow: {
    position: 'absolute',
    width: REVEAL_GLOW,
    height: REVEAL_GLOW,
  },
  revealRipple: {
    position: 'absolute',
    width: REVEAL_LENS,
    height: REVEAL_LENS,
    borderRadius: REVEAL_LENS / 2,
    borderWidth: 1,
  },
  revealDrop: {
    position: 'absolute',
  },
  revealName: {
    marginTop: 10,
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '400',
    letterSpacing: -0.5,
    textAlign: 'center',
  },
  revealHint: {
    marginTop: 14,
    fontSize: 15,
    lineHeight: 21,
    textAlign: 'center',
  },
  revealMadeBy: {
    marginTop: 6,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    textAlign: 'center',
  },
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
    alignItems: 'center',
    justifyContent: 'center',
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
  linesMany: {
    marginTop: 26,
    gap: 12,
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
  lineTextMany: {
    fontSize: 17,
    lineHeight: 23,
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
