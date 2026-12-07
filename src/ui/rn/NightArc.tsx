import { useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { AnimatedText, Text } from '@/ui/rn/Text'
import { Flame, Lamp, Lightbulb, Moon, MoonStar, Sun, SunDim, Sunset, type LucideIcon } from 'lucide-react-native'
import Svg, { Ellipse } from 'react-native-svg'
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedProps,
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
import { GAMES, type GameId, type GameMood } from '@/core/games/catalog'
import { profileIntent, soundOrder, type SleepProfile } from '@/core/profile'
import type { CueName } from '@/core/sound/engine'
import { onboarding as copy } from '@/ui/copy'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { HANDOFF_EXHALE_MS } from './arrival'
import { useAmbientTime, useCovered } from './ambientClock'
import { breathFrames, breathSignal } from './backdrop/breath'
import { GameGlyph } from './GameGlyph'
import { GlassLens, RadialGlow } from './Glass'
import { useAppActive, useTimers } from './hooks'
import { InvernaMark } from './InvernaMark'
import { SoundGlyph } from './SoundGlyph'

/**
 * How a word arrives and leaves:
 * - `wave`: a wave runs through the letters, as a sound would (sounds).
 * - `kindle`: it lights up from the middle out, warm (light).
 * - `place`: the letters settle into place one after another, from just to the right (games).
 * - `ink`: written like the opening lines, a pen passing left to right with the ink coming up
 *   behind a soft edge, each letter settling a hair (Let's Unplug).
 * - `spread`: the letters drift apart and fade, so the next word seems to form out of them.
 * - `lightsOut`: it goes out like a filament: a dip, a last glow, then dark.
 */
type Arrive = 'wave' | 'kindle' | 'place' | 'ink'
type Leave = 'spread' | 'lightsOut' | 'stay'

/**
 * The arrival's words are display type (21–38pt) set into measured slots that
 * rise, slide and swap: they keep their size at any text size (grown, "games"
 * was cut along its bottom).
 */
const SCENE_TEXT_SCALE = 1

const WELCOME = 0
const SOUNDS = 1
const LIGHT = 2
const GAMES_BEAT = 3
const CLIMAX = 4

/** Each beat's word, under "Inverna": none while it's the welcome. */
const WORDS: readonly ({ word: string; arrive: Arrive; leave: Leave; leaveMs: number } | null)[] = [
  null,
  { word: copy.night.sound, arrive: 'wave', leave: 'spread', leaveMs: 520 },
  { word: copy.night.light, arrive: 'kindle', leave: 'lightsOut', leaveMs: 680 },
  { word: copy.night.games, arrive: 'place', leave: 'spread', leaveMs: 520 },
  { word: copy.night.unplug, arrive: 'ink', leave: 'stay', leaveMs: 0 },
]
const WORD_IN_MS = 860
/** "Let's Unplug" is written, slower than the beats' words, then read in full before the light rises. */
const UNPLUG_INK_MS = 1500
/** The pen's soft edge, in letters: the ink comes up across this many at once. */
const INK_EDGE = 4

/** How long each beat runs before the next. The welcome takes its time: the words, then the mark drawn, then the name. */
const BEAT_MS = [4300, 2900, 3300, 3100] as const
/** How long "Let's Unplug" holds once written, read in full, before the light rises to the island. */
const CLIMAX_HOLD_MS = 1100
/** How far the brand block glides upward into the rising light beam. */
const CLIMAX_RISE = 72
/** The mark starts drawing once "Welcome to" is up. */
const MARK_DELAY_MS = 1000
/** Before "Let's Unplug", the mark and the name go: it's written in their place once they're gone. */
const LOGO_OUT_MS = 600
/** From the name's line down to the word line (the mark's height plus the gap): "Let's Unplug" sits up there instead. */
const UNPLUG_LIFT = 50 + 12

/**
 * One ring of glass carries the whole page: the same eight lenses hold their
 * sounds, then their lights, then their games, and all of it draws together
 * for "Let's Unplug". Each change travels around the ring as a wave of light,
 * lens to lens, so they hand it on to each other rather than taking turns.
 */
const RING = 8
const RING_NEAR = 66
const RING_FAR = 52
const TURN_S = 32
/** How much of the ring a hand-over covers at once, as a share of the way round. */
const WAVE_W = 0.35
/** How long the wave takes to go round. */
const PASS_MS = 1900
/** The lights the ring carries, day to night, one a lens from the top. */
const LIGHT_ICONS: readonly LucideIcon[] = [Sun, SunDim, Sunset, Lamp, Lightbulb, Flame, Moon, MoonStar]

/** Cool daylight to candle amber: the night light's whole journey. */
const LIGHT_COOL = '#EAF1FF'
const LIGHT_WARM = '#FFAE57'
const LIGHT_INK = '#FFF5E8'
/** The wave's own light, and the thread it runs along. */
const PASS_INK = '#FFEBC8'
/** Warm ivory-gold for the word "light" so it glows instead of reading dull grey. */
const LIGHT_WORD_INK = '#F0E4CE'
/** A light's halo, as a multiple of its lens. */
const HALO = 2.05
/** The flight's length, matching the finale's run. */
const FLIGHT_S = 13
/** Top clearance (px inside stage) so lenses fade out before reaching the Dynamic Island / mute button. */
const TOP_FADE_Y = 74

const WORD_H = 50
/** Between "is" and the word after it. */
const IS_GAP = 10
/** How long the one "is" takes to slide to where the next pair is centred. */
const IS_SLIDE_MS = 700
const STAGGER = 0.11

/**
 * Their sound: the first in their order that they can play (a locked one would
 * be a promise Play can't keep). It arrives on the recap, and the finale's ring
 * leads with it.
 */
export function matchedSound(profile: SleepProfile, unlocked: boolean): string {
  return soundOrder(profile).find((s) => canPlayPreset(s, unlocked)) ?? 'theta-rain'
}

/** When a beat's word starts coming in: as the last one opens out, or after a beat of dark after lights out. */
function wordAtFor(idx: number) {
  if (idx === SOUNDS) return 340
  if (idx === CLIMAX) return LOGO_OUT_MS + 150
  const prev = idx > 0 ? WORDS[idx - 1] : null
  return prev ? (prev.leave === 'lightsOut' ? prev.leaveMs + 100 : prev.leaveMs * 0.85) : 0
}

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

/**
 * Guarantees a lens fades to zero if it ever nears the central wordmark ellipse or
 * drifts up into the top chrome zone — zero visual collisions on any screen size.
 */
function safeZoneAlpha(x: number, y: number, cx: number, cy: number, halfSize: number): number {
  'worklet'
  const topFade = smooth((y - halfSize - TOP_FADE_Y * 0.45) / 56)
  const dx = (x - cx) / (152 + halfSize * 0.85)
  const dy = (y - cy) / (98 + halfSize * 0.85)
  const dist = Math.sqrt(dx * dx + dy * dy)
  const centerFade = smooth((dist - 0.86) / 0.26)
  return topFade * centerFade
}

/** How far the wave (`p`, 0..1 round the ring) has passed lens `i`: 0 before it, 1 once by. */
function passAt(p: number, i: number): number {
  'worklet'
  return smooth((p * (1 + WAVE_W) - i / RING) / WAVE_W)
}

/** Where on the ring lens `i` sits (radians), and how far out (1 = on the ring). */
function ringPlace(i: number, time: number, come: number, through: number, gather: number) {
  'worklet'
  const angle = -Math.PI / 2 + (i / RING) * Math.PI * 2 + (time / TURN_S) * Math.PI * 2 - (1 - come) * 1.1
  // It opens a little as the page flies on, and draws in for "Let's Unplug".
  const reach = (1 + (1 - come) * 0.85) * (1 + 0.012 * through) * (1 - 0.08 * gather)
  return { angle, reach }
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
    y = (1 - p) * 10 - Math.sin(Math.PI * p) * 8
  } else if (arrive === 'kindle') {
    const p = clamp01(a * 1.35 - (Math.abs(i - mid) / Math.max(1, mid)) * 0.35)
    opacity = smooth(p)
  } else if (arrive === 'place') {
    const p = smooth(staggered(a))
    x = (1 - p) * 12
    opacity = p
  } else {
    // The pen is at `a * (n + INK_EDGE)` letters; each letter inks across the edge behind it.
    const k = smooth(clamp01((a * (n + INK_EDGE) - i) / INK_EDGE))
    opacity = k
    y = (1 - k) * 3
  }
  if (leave === 'spread') {
    // Opens to the right, away from the "is" before it, so it never runs back into it.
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
  return <AnimatedText maxFontSizeMultiplier={SCENE_TEXT_SCALE} style={[style, look]}>{ch === ' ' ? '\u00A0' : ch}</AnimatedText>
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
 * One lens of the ring. It spirals in carrying a sound (theirs in brass); as
 * the light wave passes, its sound gives way to a light glowing in it, cool at
 * first, warming to amber; as the next wave passes, a game settles into it and
 * the light stays on, low, behind. For "Let's Unplug" the ring draws in, and
 * rises with the light into the island.
 */
function OrbitLens({
  i,
  size,
  chosen,
  soundId,
  LightIcon,
  gameId,
  cx,
  cy,
  rx,
  ry,
  height,
  time,
  through,
  come,
  toLight,
  toGames,
  warm,
  gather,
  rise,
}: {
  i: number
  size: number
  chosen: boolean
  soundId: string
  LightIcon: LucideIcon
  gameId: GameId
  cx: number
  cy: number
  rx: number
  ry: number
  height: number
  time: SharedValue<number>
  /** Seconds since the ring arrived: it keeps opening a little as they fly on. */
  through: SharedValue<number>
  come: SharedValue<number>
  /** The light wave's way round, 0..1, then the games'. */
  toLight: SharedValue<number>
  toGames: SharedValue<number>
  warm: SharedValue<number>
  gather: SharedValue<number>
  rise: SharedValue<number>
}) {
  const { color } = useTokenColors()
  const halo = size * HALO
  const place = useAnimatedStyle(() => {
    const c = smooth(come.get() * 1.5 - i * 0.06)
    const r = rise.get()
    const { angle, reach } = ringPlace(i, time.get(), c, through.get(), gather.get())
    const x = cx + Math.cos(angle) * rx * reach
    // With the light, into the island.
    const y = cy + Math.sin(angle) * ry * reach - r * r * height * 0.55
    const depth = chosen ? 1 : 0.62 + 0.38 * (0.5 + 0.5 * Math.sin(angle))
    return {
      opacity: c * depth * safeZoneAlpha(x, y, cx, cy, size / 2) * (1 - smooth(r / 0.6)),
      transform: [{ translateX: x - size / 2 }, { translateY: y - size / 2 }],
    }
  })
  const lit = useDerivedValue(() => passAt(toLight.get(), i))
  const played = useDerivedValue(() => passAt(toGames.get(), i))
  // The room's lights go down one after another, following the wave round.
  const warmth = useDerivedValue(() => smooth(warm.get() * 1.4 - (i / RING) * 0.4))
  /** The wave's flash as it hands a lens its game. */
  const flash = useDerivedValue(() => {
    const g = played.get()
    return g > 0 && g < 1 ? Math.sin(Math.PI * g) : 0
  })
  const glowLevel = useDerivedValue(() => lit.get() * (1 - 0.72 * played.get()) + 0.55 * flash.get())
  const cool = useAnimatedStyle(() => ({ opacity: glowLevel.get() * (1 - warmth.get()) }))
  const amber = useAnimatedStyle(() => ({ opacity: glowLevel.get() * warmth.get() * 0.82 }))
  /** Glyphs quieten as the ring draws together, so what's left is its light. */
  const hush = useDerivedValue(() => 1 - 0.55 * gather.get())
  const soundStyle = useAnimatedStyle(() => ({
    opacity: (1 - lit.get()) * hush.get(),
    transform: [{ scale: 1 - 0.3 * lit.get() }],
  }))
  const lightStyle = useAnimatedStyle(() => ({
    opacity: lit.get() * (1 - played.get()) * hush.get(),
    transform: [{ scale: 0.7 + 0.3 * lit.get() - 0.3 * played.get() }],
  }))
  const gameStyle = useAnimatedStyle(() => ({
    opacity: played.get() * hush.get(),
    transform: [{ scale: 0.7 + 0.3 * played.get() }],
  }))
  const glyph = Math.round(size * 0.38)
  return (
    <Animated.View style={[styles.lens, { width: size, height: size }, place]} pointerEvents="none">
      <Animated.View style={[styles.lensLight, { left: (size - halo) / 2, top: (size - halo) / 2 }, cool]}>
        <Glow size={halo} color={LIGHT_COOL} id={`orbit-${i}-cool`} />
      </Animated.View>
      <Animated.View style={[styles.lensLight, { left: (size - halo) / 2, top: (size - halo) / 2 }, amber]}>
        <Glow size={halo} color={LIGHT_WARM} id={`orbit-${i}-warm`} />
      </Animated.View>
      <GlassLens size={size} bounce={chosen ? color.accent : '#C2A15F'} light={chosen ? '#FFF0D4' : '#EAF4F2'}>
        <Animated.View style={[styles.glyph, soundStyle]}>
          <SoundGlyph id={soundId} size={glyph} color={chosen ? color.accent : color.ink} />
        </Animated.View>
        <Animated.View style={[styles.glyph, lightStyle]}>
          <LightIcon size={Math.round(size * 0.36)} strokeWidth={1.6} color={LIGHT_INK} />
        </Animated.View>
        <Animated.View style={[styles.glyph, gameStyle]}>
          <GameGlyph id={gameId} size={Math.round(size * 0.42)} />
        </Animated.View>
      </GlassLens>
    </Animated.View>
  )
}

const AnimatedEllipse = Animated.createAnimatedComponent(Ellipse)
const SPARK = 46

/**
 * What ties the ring together: a faint thread along it, and the wave's own
 * light running round it lens to lens while it hands each one its next thing.
 */
function RingThread({
  cx,
  cy,
  rx,
  ry,
  w,
  h,
  time,
  through,
  come,
  toLight,
  toGames,
  gather,
  rise,
}: {
  cx: number
  cy: number
  rx: number
  ry: number
  w: number
  h: number
  time: SharedValue<number>
  through: SharedValue<number>
  come: SharedValue<number>
  toLight: SharedValue<number>
  toGames: SharedValue<number>
  gather: SharedValue<number>
  rise: SharedValue<number>
}) {
  /** The wave under way (the games' once the light's is round), and how strongly it shows. */
  const wave = useDerivedValue(() => {
    const g = toGames.get()
    const p = g > 0 ? g : toLight.get()
    return { p, on: p > 0 && p < 1 ? Math.sin(Math.PI * p) : 0 }
  })
  const threadProps = useAnimatedProps(() => {
    const { reach } = ringPlace(0, 0, 1, through.get(), gather.get())
    return {
      rx: rx * reach,
      ry: ry * reach,
      strokeOpacity: (0.06 + 0.12 * wave.get().on) * smooth(come.get() * 1.3 - 0.3) * (1 - smooth(rise.get() / 0.4)),
    }
  })
  const sparkStyle = useAnimatedStyle(() => {
    const { p, on } = wave.get()
    // Where the wave's middle is: the lens it's handing over to right now.
    const { angle, reach } = ringPlace(0, time.get(), 1, through.get(), gather.get())
    const a = angle + Math.PI * 2 * (p * (1 + WAVE_W) - WAVE_W / 2)
    const x = cx + Math.cos(a) * rx * reach
    const y = cy + Math.sin(a) * ry * reach
    return { opacity: on * 0.95, transform: [{ translateX: x - SPARK / 2 }, { translateY: y - SPARK / 2 }] }
  })
  return (
    <>
      <Svg width={w} height={h} style={StyleSheet.absoluteFill} pointerEvents="none">
        <AnimatedEllipse cx={cx} cy={cy} fill="none" stroke={PASS_INK} strokeWidth={1} animatedProps={threadProps} />
      </Svg>
      <Animated.View style={[styles.lens, { width: SPARK, height: SPARK }, sparkStyle]} pointerEvents="none">
        <Glow size={SPARK} color={PASS_INK} id="ring-spark" />
      </Animated.View>
    </>
  )
}

const GLOW_STOPS = [[0, 0.95], [0.22, 0.55], [0.5, 0.14], [1, 0]] as const

/** Soft light: brightest in the middle, gone at the edge. */
function Glow({ size, color }: { size: number; color: string; id?: string }) {
  return <RadialGlow size={size} color={color} stops={GLOW_STOPS} />
}

/**
 * Onboarding's one true brand climax and arrival into Play:
 * 0. Welcome to [ink-drawing InvernaMark] Inverna — the single brand reveal.
 * 1. is sounds — their matched sound begins playing & its scene washes in as sounds orbit.
 * 2. is light — the real night light warms the screen to candlelight as outer lights warm.
 * 3. is games — their matched games lead an outer constellation, 100% clear of the words.
 * 4. Let's Unplug — the mark and the name go first, then it's written in their place; it holds in warm antique brass, then dissolves cleanly into the rising light
 *    beam toward the Dynamic Island BEFORE Play's exhale wave explodes outward around
 *    "See you tonight".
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

  // Their matched sound (from onboarding answers) leads the halo and begins playing on Beat 1.
  const order = useMemo(() => soundOrder(profile), [profile])
  const sound = useMemo(() => matchedSound(profile, unlocked), [profile, unlocked])
  const ring = useMemo(() => [sound, ...order.filter((s) => s !== sound)].slice(0, RING), [order, sound])

  // Their matched game mood leads the outer game constellation.
  const games = useMemo<GameId[]>(() => {
    const intent = profileIntent(profile)
    const wantedMood: GameMood = intent === 'melt' ? 'calm' : intent
    const sorted = [...GAMES].sort((a, b) => Number(b.mood === wantedMood) - Number(a.mood === wantedMood))
    return sorted.map((g) => g.id).slice(0, RING)
  }, [profile])

  const [idx, setIdx] = useState(() => (whole ? CLIMAX : WELCOME))
  const [leavingIdx, setLeavingIdx] = useState<number | null>(null)
  /**
   * One "is" stays on screen through the three beats and slides to where each
   * new pair sits centred; a fresh "is" per word blinked out and jumped. The
   * pairs are centred from measured widths (`isW`, `wordW`).
   */
  const [isW, setIsW] = useState(0)
  const [wordW, setWordW] = useState<Record<number, number>>({})
  const isX = useSharedValue(0)
  const isShown = useSharedValue(0)

  const welcome = useSharedValue(0)
  const brand = useSharedValue(whole ? 1 : 0)
  /** The mark and the name, until "Let's Unplug" takes their place. */
  const logo = useSharedValue(whole ? 0 : 1)
  const arrive = [useSharedValue(0), useSharedValue(0), useSharedValue(0), useSharedValue(0), useSharedValue(whole ? 1 : 0)] as const
  const leave = [useSharedValue(0), useSharedValue(0), useSharedValue(0), useSharedValue(0), useSharedValue(0)] as const
  const ringCome = useSharedValue(0)
  /** The light wave's way round the ring, then the games'. */
  const toLight = useSharedValue(0)
  const toGames = useSharedValue(0)
  const warm = useSharedValue(0)
  /** The ring drawing together for "Let's Unplug". */
  const gather = useSharedValue(0)
  const climaxRise = useSharedValue(0)

  const running = !whole && !reduced && !covered && appActive
  const time = useAmbientTime(running)
  const ringTime = useAmbientTime(running && idx >= SOUNDS)

  useAnimatedReaction(
    () => Math.min(1, time.get() / FLIGHT_S) * 0.85 + climaxRise.get() * 0.15,
    (f) => flight.set(f),
  )
  useEffect(
    () => () => {
      flight.set(withTiming(0, { duration: 600, reduceMotion: ReduceMotion.System }))
    },
    [flight],
  )

  const climaxFiredRef = useRef(false)
  const soundSentRef = useRef(false)
  const beckoningRef = useRef(false)
  const timers = useTimers()

  const props = useRef({ onStep, onCue, onSound, onEnterPlay })
  props.current = { onStep, onCue, onSound, onEnterPlay }

  useEffect(
    () => () => {
      if (beckoningRef.current) breathFrames.set(false)
    },
    [],
  )

  const later = (ms: number, fn: () => void) => timers.later(fn, ms)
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

  const step = (from: number) => {
    const w = WORDS[from]
    if (w) to(leave[from], 1, w.leaveMs, 0, w.leave === 'lightsOut' ? Easing.linear : undefined)
    if (from === WELCOME) to(welcome, 0, 500)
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

    const wordAt = wordAtFor(idx)
    if (WORDS[idx]) to(arrive[idx], 1, idx === CLIMAX ? UNPLUG_INK_MS : WORD_IN_MS, wordAt, idx === CLIMAX ? Easing.inOut(Easing.sin) : undefined)

    // The welcome takes its time: "Welcome to" comes up slowly, the mark draws itself (`MARK_DELAY_MS`),
    // and the name follows the mark (its `onDrawn`).
    if (idx === WELCOME) {
      to(welcome, 1, 1200, 450, Easing.out(Easing.cubic))
      later(BEAT_MS[WELCOME], () => step(WELCOME))
      return undefined
    }
    if (idx === SOUNDS) {
      to(ringCome, 1, 2000, 0, Easing.out(Easing.cubic))
      later(220, sendSound)
      later(BEAT_MS[SOUNDS], () => step(SOUNDS))
      return undefined
    }
    // The same lenses, handed on round the ring: their sounds become lights, warming as the screen does...
    if (idx === LIGHT) {
      to(toLight, 1, PASS_MS, 150, Easing.inOut(Easing.sin))
      to(warm, 1, 2400, 700, Easing.inOut(Easing.sin))
      later(180, () => props.current.onCue('exhale', 0.4))
      later(BEAT_MS[LIGHT], () => step(LIGHT))
      return undefined
    }
    // ...and the lights settle in behind their games.
    if (idx === GAMES_BEAT) {
      to(toLight, 1, 200)
      to(toGames, 1, PASS_MS, 150, Easing.inOut(Easing.sin))
      later(300, () => props.current.onCue('place', 0.34))
      later(BEAT_MS[GAMES_BEAT], () => step(GAMES_BEAT))
      return undefined
    }

    // "Let's Unplug": the ring draws together around it, holds, then rises with the light into the island.
    if (climaxFiredRef.current) return undefined
    climaxFiredRef.current = true
    sendSound()
    to(logo, 0, LOGO_OUT_MS, 0, Easing.inOut(Easing.quad))
    to(toLight, 1, 200)
    to(toGames, 1, 200)
    to(gather, 1, 1600, 0, Easing.inOut(Easing.cubic))
    later(wordAt + 240, () => props.current.onCue('resolve', 0.62))
    const rise = wordAt + UNPLUG_INK_MS + CLIMAX_HOLD_MS
    later(rise, () => {
      beckoningRef.current = true
      breathFrames.set(true)
      const sig = breathSignal.get()
      breathSignal.set({ ...sig, beckonId: sig.beckonId + 1 })
      climaxRise.set(withTiming(1, ease(BECKON_SECONDS * 1000, Easing.inOut(Easing.cubic))))
    })
    // Play's exhale fires right as the rising beckon ring strikes the Dynamic Island;
    // "Inverna / Let's Unplug" has already dissolved to 0% opacity before onEnterPlay runs.
    later(rise + BECKON_SECONDS * 1000 - HANDOFF_EXHALE_MS, () => {
      beckoningRef.current = false
      props.current.onEnterPlay()
    })
    return undefined
    // eslint-disable-next-line react-hooks/exhaustive-deps -- helpers read refs; timers belong to each beat once
  }, [idx, whole, reduced])

  const advanceNow = () => {
    if (idx >= CLIMAX) return
    timers.clear()
    step(idx)
  }

  // --- Layout, from the stage's size ---
  const w = stage?.w ?? 0
  const h = stage?.h ?? 0
  const cx = w / 2
  const cy = h * 0.46
  const rx = Math.min(w * 0.44, 184)
  const ry = Math.min(h * 0.28, 215)
  const k = Math.min(1.12, Math.max(0.86, w / 393))
  /** The word line spans the words block, which reaches 24 past each side of the stage. */
  const lineW = w + 48
  const measured = isW > 0 && wordW[SOUNDS] !== undefined && wordW[LIGHT] !== undefined && wordW[GAMES_BEAT] !== undefined
  const isLeftFor = (beat: number) => (lineW - (isW + IS_GAP + (wordW[beat] ?? 0))) / 2

  // The "is" comes in with the first word, slides as each new word comes in, and goes as "Let's Unplug" gathers.
  const isBeatRef = useRef<number | null>(null)
  useEffect(() => {
    if (whole || !measured) return
    if (idx >= SOUNDS && idx <= GAMES_BEAT) {
      const target = isLeftFor(idx)
      const at = wordAtFor(idx)
      const first = isBeatRef.current === null
      if (first || reduced || isBeatRef.current === idx) isX.set(target)
      else isX.set(withDelay(at, withTiming(target, ease(IS_SLIDE_MS, Easing.inOut(Easing.cubic)))))
      if (first) to(isShown, 1, 700, at)
      isBeatRef.current = idx
    } else if (idx === CLIMAX && isBeatRef.current !== null && isBeatRef.current !== CLIMAX) {
      to(isShown, 0, 500)
      isBeatRef.current = CLIMAX
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- isLeftFor/ease/to are derived from the listed values
  }, [idx, measured, isW, wordW, lineW, whole, reduced])
  const isStyle = useAnimatedStyle(() => ({ opacity: isShown.get(), transform: [{ translateX: isX.get() }] }))

  // "Inverna / Let's Unplug" drifts up with the rising light and is gone by half the rise
  // (about 850 ms in), before "See you tonight" appears (about 1040 ms in).
  const climaxStyle = useAnimatedStyle(() => {
    const r = climaxRise.get()
    const alpha = 1 - smooth(r / 0.5)
    return {
      opacity: alpha,
      transform: [{ translateY: -CLIMAX_RISE * r }],
    }
  })
  const welcomeStyle = useAnimatedStyle(() => ({
    opacity: welcome.get(),
    transform: [{ translateY: (1 - welcome.get()) * 6 }],
  }))
  const logoStyle = useAnimatedStyle(() => ({ opacity: logo.get() }))
  const brandNameStyle = useAnimatedStyle(() => ({
    opacity: brand.get(),
    transform: [{ translateY: (1 - brand.get()) * 5 }],
  }))
  const showRing = stage && !whole && idx >= SOUNDS

  const styleFor = (beat: number) =>
    beat === LIGHT
      ? [styles.word, { color: LIGHT_WORD_INK }]
      : beat === CLIMAX
        ? [styles.unplugWord, { color: color.accent }]
        : [styles.word, { color: color.ink }]
  const current = WORDS[idx]?.word

  return (
    <Pressable style={styles.root} onPress={advanceNow} accessible={false}>
      <View
        style={styles.stage}
        pointerEvents="none"
        onLayout={(e) => setStage({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      >
        {showRing ? (
          <>
            <RingThread
              cx={cx}
              cy={cy}
              rx={rx}
              ry={ry}
              w={w}
              h={h}
              time={time}
              through={ringTime}
              come={ringCome}
              toLight={toLight}
              toGames={toGames}
              gather={gather}
              rise={climaxRise}
            />
            {ring.map((id, i) => (
              <OrbitLens
                key={id}
                i={i}
                size={Math.round((id === sound ? RING_NEAR + 4 : i % 2 === 0 ? RING_NEAR : RING_FAR) * k)}
                chosen={id === sound}
                soundId={id}
                LightIcon={LIGHT_ICONS[i]!}
                gameId={games[i]!}
                cx={cx}
                cy={cy}
                rx={rx}
                ry={ry}
                height={h}
                time={time}
                through={ringTime}
                come={ringCome}
                toLight={toLight}
                toGames={toGames}
                warm={warm}
                gather={gather}
                rise={climaxRise}
              />
            ))}
          </>
        ) : null}

        {stage ? (
          <Animated.View
            style={[styles.words, { top: cy - 72 }, climaxStyle]}
            accessible
            accessibilityLabel={
              idx === WELCOME
                ? `${copy.night.welcome} ${copy.intro.name}`
                : idx === CLIMAX
                  ? `${current}`
                  : `${copy.intro.name} ${copy.night.is} ${current}`
            }
          >
            <AnimatedText maxFontSizeMultiplier={SCENE_TEXT_SCALE} style={[styles.welcome, { color: color.ink2 }, welcomeStyle]}>{copy.night.welcome}</AnimatedText>
            <Animated.View style={[styles.lockup, logoStyle]}>
              <InvernaMark
                size={50}
                inkDraw={!whole && !reduced}
                delay={MARK_DELAY_MS}
                duration={1600}
                color={color.ink}
                onDrawn={() => {
                  if (whole) return
                  props.current.onCue('resolve', 0.52)
                  to(brand, 1, 1000, 0, Easing.out(Easing.cubic))
                }}
              />
              <AnimatedText maxFontSizeMultiplier={SCENE_TEXT_SCALE} style={[styles.brandName, { color: color.ink }, brandNameStyle]}>{copy.intro.name}</AnimatedText>
            </Animated.View>

            {/* Each pair sits centred under Inverna; one "is" stays and slides, only the word after it changes.
                "Let's Unplug" stands alone, centred. */}
            <View style={styles.wordLine}>
              {measured ? <AnimatedText maxFontSizeMultiplier={SCENE_TEXT_SCALE} style={[styles.isWord, { color: color.ink3 }, isStyle]}>{copy.night.is}</AnimatedText> : null}
              {WORDS.map((b, beat) =>
                b && (idx === beat || leavingIdx === beat) ? (
                  <View
                    key={beat}
                    style={
                      beat === CLIMAX
                        ? [styles.wordRowCentred, { transform: [{ translateY: -UNPLUG_LIFT }] }]
                        : measured
                          ? [styles.wordRow, { left: isLeftFor(beat) + isW + IS_GAP }]
                          : styles.wordRowCentred
                    }
                  >
                    <BeatWord word={b.word} arrive={b.arrive} leave={b.leave} a={arrive[beat]} l={leave[beat]} style={styleFor(beat)} />
                  </View>
                ) : null,
              )}
            </View>
            {/* Measures the "is" and each word as drawn, so every pair can be centred. */}
            <View style={styles.measure} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Text maxFontSizeMultiplier={SCENE_TEXT_SCALE} style={styles.isWord} onLayout={(e) => setIsW(e.nativeEvent.layout.width)}>
                {copy.night.is}
              </Text>
              {[SOUNDS, LIGHT, GAMES_BEAT].map((beat) => (
                <View
                  key={beat}
                  style={styles.letters}
                  onLayout={(e) => {
                    const width = e.nativeEvent.layout.width
                    setWordW((cur) => (cur[beat] === width ? cur : { ...cur, [beat]: width }))
                  }}
                >
                  {Array.from(WORDS[beat]!.word).map((ch, i) => (
                    <Text key={i} maxFontSizeMultiplier={SCENE_TEXT_SCALE} style={styleFor(beat)}>
                      {ch === ' ' ? '\u00A0' : ch}
                    </Text>
                  ))}
                </View>
              ))}
            </View>
          </Animated.View>
        ) : null}
      </View>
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
  lens: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
  lensLight: {
    position: 'absolute',
  },
  glyph: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  words: {
    position: 'absolute',
    left: -24,
    right: -24,
    alignItems: 'center',
  },
  welcome: {
    height: 28,
    fontSize: 19,
    lineHeight: 28,
    fontWeight: '400',
    letterSpacing: 0.2,
  },
  lockup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    marginTop: 6,
  },
  brandName: {
    fontSize: 38,
    fontWeight: '400',
    letterSpacing: 0.5,
  },
  wordLine: {
    marginTop: 12,
    height: WORD_H,
    alignSelf: 'stretch',
  },
  wordRow: {
    position: 'absolute',
    top: 0,
    height: WORD_H,
    flexDirection: 'row',
    alignItems: 'flex-end',
  },
  measure: {
    position: 'absolute',
    top: 0,
    left: 0,
    opacity: 0,
    alignItems: 'flex-start',
  },
  wordRowCentred: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: WORD_H,
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    gap: 10,
  },
  // Sits on the word's baseline.
  isWord: {
    position: 'absolute',
    left: 0,
    bottom: 6,
    fontSize: 21,
    fontWeight: '300',
    letterSpacing: 0.2,
  },
  letters: {
    flexDirection: 'row',
  },
  word: {
    fontSize: 38,
    lineHeight: WORD_H,
    fontWeight: '300',
    letterSpacing: -0.4,
  },
  unplugWord: {
    fontSize: 32,
    lineHeight: WORD_H,
    fontWeight: '400',
    letterSpacing: -0.2,
  },
  footerSpacer: {
    minHeight: 64,
  },
})
