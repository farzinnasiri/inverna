import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Flame, Lamp, Lightbulb, Moon, Sun, SunDim, Sunset, type LucideIcon } from 'lucide-react-native'
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg'
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import { canPlayPreset } from '@/core/access'
import { BECKON_SECONDS } from '@/core/backdrop/sim'
import { GAMES, type GameId } from '@/core/games/catalog'
import { soundOrder, type SleepProfile } from '@/core/profile'
import type { CueName } from '@/core/sound/engine'
import { onboarding as copy } from '@/ui/copy'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { useAmbientTime, useCovered } from './ambientClock'
import { breathFrames, breathSignal } from './backdrop/breath'
import { GameGlyph } from './GameGlyph'
import { GlassLens } from './Glass'
import { useAppActive } from './hooks'
import { InvernaMark } from './InvernaMark'
import { MOON_INK } from './SleepMoon'
import { SoundGlyph } from './SoundGlyph'

/**
 * How a word arrives and leaves:
 * - `wave`: a wave runs through the letters, as a sound would (sounds).
 * - `kindle`: it lights up from the middle out, warm (light).
 * - `place`: the letters settle into place one after another, from just to the right (games).
 * - `gather`: the letters draw together out of the last word's (Let's Unplug).
 * - `spread`: the letters drift apart and fade, so the next word seems to form out of them.
 * - `lightsOut`: it goes out like a filament: a dip, a last glow, then dark.
 */
type Arrive = 'wave' | 'kindle' | 'place' | 'gather'
type Leave = 'spread' | 'lightsOut' | 'stay'

const WELCOME = 0
const SOUNDS = 1
const LIGHT = 2
const GAMES_BEAT = 3
const CLIMAX = 4

/** Each beat's word, under "Inverna": none while it's the welcome. */
const WORDS: readonly ({ word: string; arrive: Arrive; leave: Leave; leaveMs: number } | null)[] = [
  null,
  { word: copy.night.sound, arrive: 'wave', leave: 'spread', leaveMs: 600 },
  { word: copy.night.light, arrive: 'kindle', leave: 'lightsOut', leaveMs: 800 },
  { word: copy.night.games, arrive: 'place', leave: 'spread', leaveMs: 600 },
  { word: copy.night.unplug, arrive: 'gather', leave: 'stay', leaveMs: 0 },
]
const WORD_IN_MS = 1000

/** How long each beat runs before the next; something is always moving in it. */
const BEAT_MS = [2600, 3400, 3400, 3400] as const
/** How long "Let's Unplug" holds, read in full, before the light rises. */
const CLIMAX_HOLD_MS = 2600
/** How far the page drifts up after the light, toward the island. */
const CLIMAX_RISE = 120
/**
 * From `onEnterPlay` to Play's exhale: Onboarding begins the handoff 820 ms in
 * (`finish`) and Play lets the breath out 260 ms after that (app/(tabs)/index.tsx).
 */
const HANDOFF_EXHALE_MS = 1080

/** The ring of sounds: how many, their two sizes (glass can't scale, so depth is size and light), one turn's time. */
const RING = 8
const RING_NEAR = 68
const RING_FAR = 54
const TURN_S = 30
/** The games field, laid out for a 393 × 650 stage and scaled to the real one: [x, y, near]. */
const FIELD: readonly (readonly [number, number, boolean])[] = [
  [-24, 31, true],
  [134, 10, false],
  [275, 42, true],
  [409, 83, false],
  [63, 114, false],
  [197, 135, true],
  [338, 176, true],
  [-16, 238, true],
  [126, 258, false],
  [269, 289, false],
  [47, 371, false],
  [173, 412, true],
  [362, 391, false],
  [310, 504, false],
]
const REF_W = 393
const REF_H = 650
const NEAR = 104
const FAR = 72
/** The lights, day to night, laid out like the games: [x, y, near]. */
const LIGHTS: readonly (readonly [LucideIcon, number, number, boolean])[] = [
  [Sun, 196, 22, false],
  [SunDim, 318, 96, false],
  [Sunset, 62, 118, true],
  [Lamp, 368, 330, true],
  [Lightbulb, 24, 372, false],
  [Flame, 118, 548, true],
  [Moon, 300, 566, false],
]
/** Cool daylight to candle amber: the night light's whole journey. */
const LIGHT_COOL = '#EAF1FF'
const LIGHT_WARM = '#FFAE57'
const LIGHT_INK = '#FFF5E8'
/** A light's halo, as a multiple of its lens. */
const HALO = 2.1
const LIGHT_NEAR = 86
const LIGHT_FAR = 64
const FLY_LIGHT = 0.16
/** How fast the games open out past them, per second: the near ones pass quicker. */
const FLY_NEAR = 0.26
const FLY_FAR = 0.15
/** The flight's length, about the page's: the scene behind is closest as "Let's Unplug" holds. */
const FLIGHT_S = 16

const WORD_H = 52
/** "is" ends this far left of the centre line, and the word starts IS_GAP after it. */
const IS_INSET = 46
const IS_GAP = 10
const STAGGER = 0.12

const clamp01 = (v: number) => {
  'worklet'
  return Math.min(1, Math.max(0, v))
}
const smooth = (v: number) => {
  'worklet'
  const k = clamp01(v)
  return k * k * (3 - 2 * k)
}
/** A filament going out: a dip, a last glow, then dark. */
const filament = (x: number) => {
  'worklet'
  if (x < 0.2) return 1 - 0.6 * smooth(x / 0.2)
  if (x < 0.36) return 0.4 + 0.18 * smooth((x - 0.2) / 0.16)
  return 0.58 * (1 - smooth((x - 0.36) / 0.64))
}

/** One letter's look as its word arrives (`a`, 0..1) and leaves (`l`, 0..1). */
function letterLook(arrive: Arrive, leave: Leave, a: number, l: number, i: number, n: number) {
  'worklet'
  const mid = (n - 1) / 2
  const staggered = (p: number) => clamp01(p * (1 + STAGGER * (n - 1)) - STAGGER * i)
  let opacity = 1
  let x = 0
  let y = 0
  if (arrive === 'wave') {
    const p = staggered(a)
    opacity = smooth(p * 1.6)
    y = (1 - p) * 10 - Math.sin(Math.PI * p) * 9
  } else if (arrive === 'kindle') {
    const p = clamp01(a * 1.35 - (Math.abs(i - mid) / Math.max(1, mid)) * 0.35)
    opacity = smooth(p)
  } else if (arrive === 'place') {
    const p = smooth(staggered(a))
    x = (1 - p) * 12
    opacity = p
  } else {
    const p = smooth(a)
    x = (i - mid) * 16 * (1 - p)
    opacity = p
  }
  if (leave === 'spread') {
    // Opens to the right: the word hangs off the "is" before it, so it never runs back into it.
    x += i * 14 * smooth(l)
    opacity *= 1 - smooth(l)
  } else if (leave === 'lightsOut') {
    opacity *= filament(l)
  }
  return { opacity, transform: [{ translateX: x }, { translateY: y }] }
}

function Letter({
  ch,
  i,
  n,
  arrive,
  leave,
  a,
  l,
  style,
}: {
  ch: string
  i: number
  n: number
  arrive: Arrive
  leave: Leave
  a: SharedValue<number>
  l: SharedValue<number>
  style: object
}) {
  const look = useAnimatedStyle(() => letterLook(arrive, leave, a.get(), l.get(), i, n))
  return <Animated.Text style={[style, look]}>{ch === ' ' ? ' ' : ch}</Animated.Text>
}

/** A word a letter at a time, arriving and leaving its own way. */
function BeatWord({
  word,
  arrive,
  leave,
  a,
  l,
  style,
}: {
  word: string
  arrive: Arrive
  leave: Leave
  a: SharedValue<number>
  l: SharedValue<number>
  style: object
}) {
  const letters = useMemo(() => Array.from(word), [word])
  return (
    <View style={styles.letters}>
      {letters.map((ch, i) => (
        <Letter key={i} ch={ch} i={i} n={letters.length} arrive={arrive} leave={leave} a={a} l={l} style={style} />
      ))}
    </View>
  )
}

/**
 * One sound in the ring circling the words. It spirals in from off screen
 * (`come`), turns slowly on the ambient clock (dimmer at the back of the ring),
 * opens as they fly on through it (`through`), and rises away like lanterns
 * as the light comes (`away`).
 */
function RingLens({
  i,
  id,
  chosen,
  cx,
  cy,
  rx,
  ry,
  time,
  through,
  come,
  away,
  height,
}: {
  i: number
  id: string
  chosen: boolean
  cx: number
  cy: number
  rx: number
  ry: number
  time: SharedValue<number>
  /** Seconds since the ring arrived: it keeps opening as they fly on through it. */
  through: SharedValue<number>
  come: SharedValue<number>
  away: SharedValue<number>
  height: number
}) {
  const { color } = useTokenColors()
  const size = i % 2 === 0 ? RING_NEAR : RING_FAR
  const place = useAnimatedStyle(() => {
    const c = smooth(come.get() * 1.5 - i * 0.06)
    const w = smooth(away.get() * 1.5 - (i % 4) * 0.12)
    // Spiralling in: from far out and a quarter turn back, onto the ring.
    const angle = (i / RING) * Math.PI * 2 + (time.get() / TURN_S) * Math.PI * 2 - (1 - c) * 1.2
    // Flying on: the ring keeps opening, faster as it nears, until they pass through it.
    const fly = 1 + 0.05 * through.get() + 0.006 * through.get() * through.get()
    const reach = (1 + (1 - c) * 0.9) * fly
    const x = cx + Math.cos(angle) * rx * reach
    const y = cy + Math.sin(angle) * ry * reach - w * height * 0.75
    const back = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(angle))
    return {
      opacity: c * back * (1 - w),
      transform: [{ translateX: x - size / 2 }, { translateY: y - size / 2 }],
    }
  })
  return (
    <Animated.View style={[styles.lens, { width: size, height: size }, place]} pointerEvents="none">
      <GlassLens size={size}>
        <SoundGlyph id={id} size={Math.round(size * 0.36)} color={chosen ? color.accent : color.ink} />
      </GlassLens>
    </Animated.View>
  )
}

/**
 * A light, in glass: a glow seen through the lens, with its halo around it and
 * what gives it drawn over (sun to moon). Like the games they come out of the
 * distance and pass by (`rate`, `t`). They arrive cool and bright, and warm
 * to amber and dim with the screen as the night light comes (`warm`).
 */
function LightLens({
  x,
  y,
  vx,
  vy,
  size,
  rate,
  i,
  t,
  come,
  warm,
  away,
  Icon,
}: {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  rate: number
  i: number
  t: SharedValue<number>
  come: SharedValue<number>
  warm: SharedValue<number>
  away: SharedValue<number>
  Icon: LucideIcon
}) {
  const halo = size * HALO
  const place = useAnimatedStyle(() => {
    const c = smooth(come.get() * 1.4 - i * 0.05)
    const a = away.get()
    const spread = 0.22 + rate * t.get() + 1.8 * a * a
    return {
      opacity: c * Math.min(1, spread * 1.3) * (1 - a * a),
      transform: [{ translateX: vx + (x - vx) * spread - size / 2 }, { translateY: vy + (y - vy) * spread - size / 2 }],
    }
  })
  // One after another, the way a room's lights go down.
  const warmth = useDerivedValue(() => smooth(warm.get() * 1.5 - i * 0.07))
  const cool = useAnimatedStyle(() => ({ opacity: (1 - warmth.get()) * (1 - 0.3 * warmth.get()) }))
  const amber = useAnimatedStyle(() => ({ opacity: warmth.get() * 0.72 }))
  return (
    <Animated.View style={[styles.lens, { width: size, height: size }, place]} pointerEvents="none">
      <Animated.View style={[styles.lensLight, { left: (size - halo) / 2, top: (size - halo) / 2 }, cool]}>
        <Glow size={halo} color={LIGHT_COOL} id={`light-${i}-cool`} />
      </Animated.View>
      <Animated.View style={[styles.lensLight, { left: (size - halo) / 2, top: (size - halo) / 2 }, amber]}>
        <Glow size={halo} color={LIGHT_WARM} id={`light-${i}-warm`} />
      </Animated.View>
      <GlassLens size={size}>
        <Icon size={Math.round(size * 0.36)} strokeWidth={1.6} color={LIGHT_INK} />
      </GlassLens>
    </Animated.View>
  )
}

/** Soft light: brightest in the middle, gone at the edge. */
function Glow({ size, color, id }: { size: number; color: string; id: string }) {
  return (
    <Svg width={size} height={size}>
      <Defs>
        <RadialGradient id={id} cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor={color} stopOpacity="0.95" />
          <Stop offset="0.22" stopColor={color} stopOpacity="0.55" />
          <Stop offset="0.5" stopColor={color} stopOpacity="0.14" />
          <Stop offset="1" stopColor={color} stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={`url(#${id})`} />
    </Svg>
  )
}

/**
 * One game in the field. They fly on through it: each comes out of the dark
 * near the words (the distance) and spreads out past them and off the screen,
 * the near ones faster (`rate`), as if passing them. Glass can't scale, so
 * depth is size, speed and light.
 */
function FieldLens({
  x,
  y,
  vx,
  vy,
  size,
  rate,
  i,
  t,
  come,
  away,
  children,
}: {
  x: number
  y: number
  /** Where they fly toward: the words. */
  vx: number
  vy: number
  size: number
  /** How fast it opens out, per second. */
  rate: number
  i: number
  t: SharedValue<number>
  come: SharedValue<number>
  away: SharedValue<number>
  children: ReactNode
}) {
  const place = useAnimatedStyle(() => {
    const c = smooth(come.get() * 1.4 - i * 0.03)
    const a = away.get()
    const spread = 0.22 + rate * t.get() + 1.8 * a * a
    return {
      opacity: c * Math.min(1, spread * 1.3) * (1 - a * a),
      transform: [{ translateX: vx + (x - vx) * spread - size / 2 }, { translateY: vy + (y - vy) * spread - size / 2 }],
    }
  })
  return (
    <Animated.View style={[styles.lens, { width: size, height: size }, place]} pointerEvents="none">
      <GlassLens size={size}>{children}</GlassLens>
    </Animated.View>
  )
}

/**
 * Onboarding's last page. "Welcome to", over the mark and the name side by
 * side; the welcome goes, and the line under the name says what Inverna is,
 * each with the glass around it:
 * 1. is sounds: their sounds, in glass, spiral in from off screen and circle
 *    the words; theirs is brass, and it starts playing (`onSound`: Onboarding
 *    owns the playing, and the scene follows the sound).
 * 2. is light: the sounds rise away like lanterns, and lights in glass (sun
 *    to moon) come out of the distance, cool and bright, warming to amber and
 *    dimming one after another as the screen warms (`onStep`).
 * 3. is games: the games, in glass, come out of the distance by the words
 *    and pass by on every side, near ones faster than far ones.
 * The whole page is one flight forward (`flight`): the scene behind comes
 * closer toward the island, the ring of sounds opens until they pass through
 * it, and the games fly past.
 * 4. "Let's Unplug" gathers as the games drift off. It holds, then the
 *    scene's light rises into the island and the page follows it; as it
 *    arrives Play takes over, its breath leaving the island as the handoff's
 *    one exhale.
 * A tap moves to the next beat; with Reduce Motion nothing turns or drifts.
 */
export function NightArc({
  profile,
  whole,
  reduced,
  unlocked,
  onStep,
  onCue,
  onSound,
  onEnterPlay,
  flight,
}: {
  profile: SleepProfile
  whole: boolean
  reduced: boolean
  unlocked: boolean
  /** 0 until the light beat, then 1: Onboarding warms and dims the screen with it. */
  onStep: (step: number) => void
  onCue: (name: CueName, volume?: number) => void
  /** Their sleep sound should play now (Onboarding owns the playing, through the sound store). */
  onSound: (presetId: string) => void
  onEnterPlay: () => void
  /** 0..1 through the flight; Onboarding brings the scene closer with it. */
  flight: SharedValue<number>
}) {
  const { color } = useTokenColors()
  const covered = useCovered()
  const appActive = useAppActive()
  const [stage, setStage] = useState<{ w: number; h: number } | null>(null)

  // The first sound in their order that they can play: a locked one would be a promise Play can't keep.
  const order = useMemo(() => soundOrder(profile), [profile])
  const sound = useMemo(() => order.find((s) => canPlayPreset(s, unlocked)) ?? 'theta-rain', [order, unlocked])
  const ring = useMemo(() => [sound, ...order.filter((s) => s !== sound)].slice(0, RING), [order, sound])
  const games = useMemo<GameId[]>(() => GAMES.map((g) => g.id).slice(0, FIELD.length), [])

  const [idx, setIdx] = useState(() => (whole ? CLIMAX : WELCOME))
  const [leavingIdx, setLeavingIdx] = useState<number | null>(null)
  const [ringGone, setRingGone] = useState(false)
  const [lightsGone, setLightsGone] = useState(false)

  const welcome = useSharedValue(0)
  const brand = useSharedValue(whole ? 1 : 0)
  const isShown = useSharedValue(0)
  const arrive = [useSharedValue(0), useSharedValue(0), useSharedValue(0), useSharedValue(0), useSharedValue(whole ? 1 : 0)] as const
  const leave = [useSharedValue(0), useSharedValue(0), useSharedValue(0), useSharedValue(0), useSharedValue(0)] as const
  const ringCome = useSharedValue(0)
  const lightCome = useSharedValue(0)
  const warm = useSharedValue(0)
  const lightAway = useSharedValue(0)
  const ringAway = useSharedValue(0)
  const gamesCome = useSharedValue(0)
  const gamesAway = useSharedValue(0)
  const climaxRise = useSharedValue(0)

  const running = !whole && !reduced && !covered && appActive
  const time = useAmbientTime(running)
  // The ring and the games each have their own clock, from when they arrive.
  const ringTime = useAmbientTime(running && idx >= SOUNDS)
  const lightTime = useAmbientTime(running && idx >= LIGHT)
  const fieldTime = useAmbientTime(running && idx >= GAMES_BEAT)
  // The whole page is one flight forward: the scene behind comes closer the whole way, and a last
  // push as the light rises into the island.
  useAnimatedReaction(
    () => Math.min(1, time.get() / FLIGHT_S) * 0.85 + climaxRise.get() * 0.15,
    (f) => flight.set(f),
  )
  useEffect(
    () => () => {
      // Back out of the last page: the scene settles back to where it was.
      flight.set(withTiming(0, { duration: 600, reduceMotion: ReduceMotion.System }))
    },
    [flight],
  )

  const climaxFiredRef = useRef(false)
  const soundSentRef = useRef(false)
  /** The light is rising and Play hasn't taken it over yet. */
  const beckoningRef = useRef(false)
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([])

  const props = useRef({ onStep, onCue, onSound, onEnterPlay })
  props.current = { onStep, onCue, onSound, onEnterPlay }

  useEffect(
    () => () => {
      timersRef.current.forEach(clearTimeout)
      // Left mid-rise (Back): the scene goes back to its own pace.
      if (beckoningRef.current) breathFrames.set(false)
    },
    [],
  )

  const later = (ms: number, fn: () => void) => {
    timersRef.current.push(setTimeout(fn, ms))
  }
  const ease = (ms: number, curve = Easing.inOut(Easing.quad)) => ({ duration: ms, easing: curve, reduceMotion: ReduceMotion.System })
  const to = (sv: SharedValue<number>, v: number, ms: number, delay = 0, curve?: (t: number) => number) =>
    sv.set(reduced ? v : withDelay(delay, withTiming(v, ease(ms, curve))))

  const sendSound = () => {
    if (soundSentRef.current) return
    soundSentRef.current = true
    props.current.onSound(sound)
  }

  useEffect(() => {
    props.current.onStep(idx >= LIGHT ? 1 : 0)
  }, [idx])

  useEffect(() => {
    if (leavingIdx === null) return
    const t = setTimeout(() => setLeavingIdx((cur) => (cur === leavingIdx ? null : cur)), (WORDS[leavingIdx]?.leaveMs ?? 0) + 60)
    return () => clearTimeout(t)
  }, [leavingIdx])

  /** The beat `from` gives way to the next. */
  const step = (from: number) => {
    const w = WORDS[from]
    if (w) to(leave[from], 1, w.leaveMs, 0, w.leave === 'lightsOut' ? Easing.linear : undefined)
    if (from === WELCOME) to(welcome, 0, 600)
    setLeavingIdx(from)
    setIdx(from + 1)
  }

  useEffect(() => {
    if (whole) {
      if (!climaxFiredRef.current) {
        climaxFiredRef.current = true
        sendSound()
        const t = setTimeout(() => props.current.onEnterPlay(), 900)
        return () => clearTimeout(t)
      }
      return undefined
    }

    // The word comes in as the last one goes: overlapping after a spread (a morph), after a beat of dark after lights out.
    const prev = idx > 0 ? WORDS[idx - 1] : null
    const wordAt = idx === SOUNDS ? 450 : prev ? (prev.leave === 'lightsOut' ? prev.leaveMs + 150 : prev.leaveMs * 0.4) : 0
    if (WORDS[idx]) to(arrive[idx], 1, WORD_IN_MS, wordAt)

    if (idx === WELCOME) {
      to(welcome, 1, 900, 250, Easing.out(Easing.cubic))
      to(brand, 1, 900, 250, Easing.out(Easing.cubic))
      later(BEAT_MS[WELCOME], () => step(WELCOME))
      return undefined
    }
    if (idx === SOUNDS) {
      to(isShown, 1, 700, 300)
      to(ringCome, 1, 2200, 0, Easing.out(Easing.cubic))
      later(300, sendSound)
      later(BEAT_MS[SOUNDS], () => step(SOUNDS))
      return undefined
    }
    if (idx === LIGHT) {
      // The sounds rise away like lanterns as the lights come out of the distance, cool, and warm with the screen.
      to(ringAway, 1, 1500, 0, Easing.in(Easing.quad))
      later(1700, () => setRingGone(true))
      to(lightCome, 1, 1800, 150, Easing.out(Easing.cubic))
      to(warm, 1, 2600, 600, Easing.inOut(Easing.sin))
      later(200, () => props.current.onCue('exhale', 0.4))
      later(BEAT_MS[LIGHT], () => step(LIGHT))
      return undefined
    }
    if (idx === GAMES_BEAT) {
      to(lightAway, 1, 1800, 0, Easing.in(Easing.quad))
      to(gamesCome, 1, 2000, 250, Easing.out(Easing.cubic))
      later(2000, () => setLightsGone(true))
      later(700, () => props.current.onCue('place', 0.3))
      later(BEAT_MS[GAMES_BEAT], () => step(GAMES_BEAT))
      return undefined
    }

    // "Let's Unplug": the games drift off, it holds, then the light rises into the island and Play takes over around it.
    if (climaxFiredRef.current) return undefined
    climaxFiredRef.current = true
    sendSound()
    to(isShown, 0, 600)
    to(gamesAway, 1, 1800, 0, Easing.in(Easing.quad))
    later(wordAt + 300, () => props.current.onCue('resolve', 0.62))
    const rise = wordAt + CLIMAX_HOLD_MS
    later(rise, () => {
      beckoningRef.current = true
      breathFrames.set(true)
      const sig = breathSignal.get()
      breathSignal.set({ ...sig, beckonId: sig.beckonId + 1 })
      climaxRise.set(withTiming(1, ease(BECKON_SECONDS * 1000, Easing.inOut(Easing.cubic))))
    })
    // Play's breath leaves the island as the light arrives (it also returns the scene to its pace).
    later(rise + BECKON_SECONDS * 1000 - HANDOFF_EXHALE_MS, () => {
      beckoningRef.current = false
      props.current.onEnterPlay()
    })
    return undefined
    // Helpers are read when a beat starts; a new render mustn't restart its timers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx, whole, reduced])

  // A tap moves to the next beat; "Let's Unplug" plays out.
  const advanceNow = () => {
    if (idx >= CLIMAX) return
    timersRef.current.forEach(clearTimeout)
    timersRef.current = []
    // Lenses mid-flight away: their timer to unmount is gone, so finish them here.
    if (idx === LIGHT) setRingGone(true)
    if (idx === GAMES_BEAT) setLightsGone(true)
    step(idx)
  }

  // --- Layout, from the stage's size ---
  const w = stage?.w ?? 0
  const h = stage?.h ?? 0
  const cx = w / 2
  const cy = h * 0.44
  const rx = Math.min(w * 0.47, 200)
  const ry = Math.min(h * 0.24, 170)
  const k = Math.min(1.15, Math.max(0.85, w / REF_W))

  const climaxStyle = useAnimatedStyle(() => {
    const r = climaxRise.get()
    return { opacity: 1 - r * r, transform: [{ translateY: -CLIMAX_RISE * r }] }
  })
  const welcomeStyle = useAnimatedStyle(() => ({ opacity: welcome.get(), transform: [{ translateY: (1 - welcome.get()) * 6 }] }))
  const lockupStyle = useAnimatedStyle(() => ({ opacity: brand.get() }))
  const isStyle = useAnimatedStyle(() => ({ opacity: isShown.get() }))
  const showRing = stage && !whole && idx >= SOUNDS && idx <= LIGHT && !ringGone
  const showLights = stage && !whole && idx >= LIGHT && idx <= GAMES_BEAT && !lightsGone
  const showGames = stage && !whole && idx >= GAMES_BEAT
  const wordStyle = [styles.word, { color: color.ink }]
  const styleFor = (beat: number) =>
    beat === LIGHT ? [styles.word, { color: MOON_INK }] : beat === CLIMAX ? [styles.word, styles.unplug, { color: color.ink }] : wordStyle
  const current = WORDS[idx]?.word

  // Far ones first, so the near ones pass in front.
  const renderField = (near: boolean) =>
    games.map((id, i) => {
      const [x, y, isNear] = FIELD[i]!
      if (isNear !== near) return null
      const size = Math.round((near ? NEAR : FAR) * k)
      // Where it would sit at full spread: the layout, opened out around the words so most pass beyond the edges.
      const lx = (x / REF_W) * w
      const ly = 24 + (y / REF_H) * h * 1.25
      return (
        <FieldLens
          key={id}
          x={cx + (lx - cx) * 1.6}
          y={cy + (ly - cy) * 1.35}
          vx={cx}
          vy={cy}
          size={size}
          rate={near ? FLY_NEAR : FLY_FAR}
          i={i}
          t={fieldTime}
          come={gamesCome}
          away={gamesAway}
        >
          <GameGlyph id={id} size={Math.round(size * 0.42)} />
        </FieldLens>
      )
    })

  return (
    <Pressable style={styles.root} onPress={advanceNow} accessible={false}>
      <View
        style={styles.stage}
        pointerEvents="none"
        onLayout={(e) => setStage({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      >
        {showGames ? (
          <>
            {renderField(false)}
            {renderField(true)}
          </>
        ) : null}
        {showLights
          ? [false, true].map((near) =>
              LIGHTS.map(([Icon, lx, ly, isNear], i) => {
                if (isNear !== near) return null
                const size = Math.round((near ? LIGHT_NEAR : LIGHT_FAR) * k)
                const px = (lx / REF_W) * w
                const py = 24 + (ly / REF_H) * h * 1.25
                return (
                  <LightLens
                    key={i}
                    x={cx + (px - cx) * 1.6}
                    y={cy + (py - cy) * 1.35}
                    vx={cx}
                    vy={cy}
                    size={size}
                    rate={near ? FLY_LIGHT * 1.5 : FLY_LIGHT}
                    i={i}
                    t={lightTime}
                    come={lightCome}
                    warm={warm}
                    away={lightAway}
                    Icon={Icon}
                  />
                )
              }),
            )
          : null}
        {showRing
          ? ring.map((id, i) => (
              <RingLens
                key={id}
                i={i}
                id={id}
                chosen={id === sound}
                cx={cx}
                cy={cy}
                rx={rx}
                ry={ry}
                time={time}
                through={ringTime}
                come={ringCome}
                away={ringAway}
                height={h}
              />
            ))
          : null}

        {stage ? (
          <Animated.View
            style={[styles.words, { top: cy - 74 }, climaxStyle]}
            accessible
            accessibilityLabel={
              idx === WELCOME
                ? `${copy.night.welcome} ${copy.intro.name}`
                : idx === CLIMAX
                  ? `${copy.intro.name}. ${current}`
                  : `${copy.intro.name} ${copy.night.is} ${current}`
            }
          >
            <Animated.Text style={[styles.welcome, { color: color.ink2 }, welcomeStyle]}>{copy.night.welcome}</Animated.Text>
            <Animated.View style={[styles.lockup, lockupStyle]}>
              <InvernaMark size={46} color={color.ink} />
              <Text style={[styles.brandName, { color: color.ink }]}>{copy.intro.name}</Text>
            </Animated.View>
            {/* One "is" that stays put; only the word after it changes. "Let's Unplug" stands alone, centred. */}
            <View style={styles.wordLine}>
              <Animated.Text style={[styles.isWord, { color: color.ink3 }, isStyle]}>{copy.night.is}</Animated.Text>
              {WORDS.map((b, beat) =>
                b && (idx === beat || leavingIdx === beat) ? (
                  <View key={beat} style={beat === CLIMAX ? styles.wordRowCentred : styles.wordRow}>
                    <BeatWord word={b.word} arrive={b.arrive} leave={b.leave} a={arrive[beat]} l={leave[beat]} style={styleFor(beat)} />
                  </View>
                ) : null,
              )}
            </View>
          </Animated.View>
        ) : null}
      </View>
      {/* The same bottom zone as every other page, left empty: nothing to press here. */}
      <View style={styles.footerSpacer} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    overflow: 'visible',
  },
  stage: {
    flex: 1,
  },
  fill: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  lens: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
  lensLight: {
    position: 'absolute',
  },
  words: {
    position: 'absolute',
    left: -40,
    right: -40,
    alignItems: 'center',
  },
  welcome: {
    height: 30,
    fontSize: 21,
    lineHeight: 30,
    fontWeight: '300',
    letterSpacing: 0.3,
  },
  lockup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 6,
  },
  brandName: {
    fontSize: 40,
    fontWeight: '200',
    letterSpacing: 1.4,
  },
  wordLine: {
    marginTop: 10,
    height: WORD_H,
    alignSelf: 'stretch',
  },
  // The word starts just left of the centre line, after the "is".
  wordRow: {
    position: 'absolute',
    top: 0,
    left: '50%',
    marginLeft: IS_GAP - IS_INSET,
    right: 0,
    height: WORD_H,
    flexDirection: 'row',
    alignItems: 'flex-end',
  },
  wordRowCentred: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: WORD_H,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  // Ends just left of the centre line and sits on the word's baseline.
  isWord: {
    position: 'absolute',
    right: '50%',
    marginRight: IS_INSET,
    bottom: 6,
    fontSize: 22,
    fontWeight: '300',
    letterSpacing: 0.3,
  },
  letters: {
    flexDirection: 'row',
  },
  word: {
    fontSize: 42,
    lineHeight: WORD_H,
    fontWeight: '300',
    letterSpacing: -0.4,
  },
  unplug: {
    fontWeight: '500',
  },
  footerSpacer: {
    minHeight: 64,
  },
})
