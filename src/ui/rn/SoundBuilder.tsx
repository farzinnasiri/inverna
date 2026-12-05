import { memo, useEffect, useMemo, useRef, type ComponentProps, type ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { Text } from '@/ui/rn/Text'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from 'react-native-svg'
import { AudioLines, Minus, Music2, Piano, Plus } from 'lucide-react-native'
import { NATURE, sameSound, type Level, type NatureId, type SimpleSound } from '@/core/sound/simpleSound'
import { onboarding as copy } from '@/ui/copy'
import { feel } from '@/ui/feel'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { GlassLens } from './Glass'
import { EASE_OUT } from './motion'
import { SoundGlyph } from './SoundGlyph'

/**
 * Onboarding's sound, over two pages (core/sound/simpleSound). It arrives as
 * the sound their answers matched: the lenses come and the ones their
 * answers suggest light up, quickly. Each is a glass lens in a ring of three
 * parts. A tap on the glass turns the sound on or off (back on, it's as loud
 * as it was). The ring shows how loud, in the sound's colour (rain blue, the
 * sea's green, firelight, the wind's pale light, soft noise's lavender,
 * music's rose), and so does the light in the glass; − and + under it, either
 * side of its name, take it a step down or up, and a finger along the ring
 * sets it too. Every change shows at once and is one touch to undo. The first time, the first lens's ring shows a step on its own. First
 * the four sounds of nature, two by two; then, on the next page, how much
 * soft noise and music under them. Heard at once (the parent plays
 * `onChange`).
 */

/**
 * Each sound's light: rain blue, the sea's green, firelight, the wind's pale
 * light. The colours of their scenes, made stronger: the scenes' own pale
 * light all looks the same under a warm screen.
 */
export const NATURE_INK: Record<NatureId, string> = {
  rain: '#6FA8FF',
  waves: '#45D6C4',
  fire: '#FF9A48',
  wind: '#F4F7FF',
}
/**
 * Soft noise and music, each in its own colour too, apart from the four of
 * nature: soft noise a deep lavender (the colour of the deep, slow scene),
 * music a soft rose.
 */
export const EXTRA_INK = {
  hum: '#B4A5FF',
  music: '#F7A6C8',
} as const
const ease = (ms: number) => ({ duration: ms, easing: EASE_OUT, reduceMotion: ReduceMotion.System })
/** The lenses come a beat apart, and the suggested ones light as they come: the page is ready at once. */
const ARRIVE_STEP_MS = 60
const LIGHT_AFTER_MS = 260
const LIGHT_STEP_MS = 70
/** A change shows at once: the light follows in a moment, the ring with no wait at all. */
const LIGHT_MS = 140

/** The ring sits just outside the glass. */
const RING_GAP = 9
const RING_STROKE = 4
/** The ring's unlit parts: faint, but there, so the ring reads as something with steps. */
const RING_TRACK = 'rgba(255, 255, 255, 0.16)'
/** Degrees from the top, clockwise: the ring runs from lower left, over the top, to lower right. */
const RING_FROM = -135
const RING_SWEEP = 270
const SEG_PAD = 4
/** − and +: real buttons under the ring, either side of the name, well clear of the glass. */
const END = 38
const LABEL_W = 78
/** Under the ring: − name +. It tucks a little into the ring's gap. */
const UNDER_H = END
const UNDER_TUCK = 6
/** The grid's gaps. */
const COL_GAP = 30
const ROW_GAP = 18

/** The level a touch at this angle (degrees from the top, clockwise) points to; -1 in the gap. */
const levelAtAngle = (a: number) => {
  'worklet'
  if (a < RING_FROM - 8 || a > RING_FROM + RING_SWEEP + 8) return -1
  const t = (a - RING_FROM) / RING_SWEEP
  if (t < 0.06) return 0
  return Math.max(1, Math.min(3, Math.ceil(t * 3)))
}

/** An arc of the ring, from one angle to another (degrees from the top, clockwise). */
function arcPath(c: number, r: number, from: number, to: number): string {
  const at = (deg: number) => {
    const a = (deg * Math.PI) / 180
    return `${(c + r * Math.sin(a)).toFixed(2)} ${(c - r * Math.cos(a)).toFixed(2)}`
  }
  return `M ${at(from)} A ${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${at(to)}`
}

/** − or +: a round glass-like button, there even when it can't go further (faded). */
function EndButton({
  kind,
  can,
  pulse,
  onPress,
}: {
  kind: 'down' | 'up'
  can: boolean
  /** The demo's pulse, on the one it shows. */
  pulse: ComponentProps<typeof Animated.View>['style'] | null
  onPress: () => void
}) {
  const { color } = useTokenColors()
  return (
    <Animated.View style={pulse}>
      <Pressable
        onPressIn={onPress}
        disabled={!can}
        hitSlop={6}
        style={({ pressed }) => [
          styles.end,
          { borderColor: color.lineStrong, opacity: can ? 1 : 0.35, backgroundColor: pressed ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.06)' },
        ]}
      >
        {kind === 'down' ? <Minus size={16} strokeWidth={2} color={color.ink} /> : <Plus size={16} strokeWidth={2} color={color.ink} />}
      </Pressable>
    </Animated.View>
  )
}

/** The square a lens's ring needs. */
const ringBox = (size: number) => Math.round(size + 2 * (RING_GAP + RING_STROKE))

type LensId = NatureId | 'hum' | 'music'

interface LensProps {
  /** Which sound; also names its glow (an SVG gradient id). */
  id: LensId
  size: number
  /** 0 off, 1–3 low to high. */
  level: Level
  /** The colour of its light. */
  ink: string
  label: string
  /** Arrival order: each lens comes a beat after the one before. */
  index: number
  reduced: boolean
  /** Once, the first time the page opens: the ring shows a step on its own, so they see what it does. */
  demo?: boolean
  /** Stable: which sound, and the level it's set to. */
  onSet: (id: LensId, next: Level) => void
  children: ReactNode
}

/**
 * One sound's lens. Drawn again only when its own level changes (not when
 * another lens's does), and nothing in it waits: the ring changes in the
 * same frame as the touch, the light a moment after.
 */
const Lens = memo(
  function Lens({ id, size, level, ink, label, index, reduced, demo = false, onSet, children }: LensProps) {
    const { color } = useTokenColors()
    const lit = useSharedValue(reduced ? level / 3 : 0)
    const come = useSharedValue(reduced ? 1 : 0)
    const ghost = useSharedValue(0)
    const levelNow = useSharedValue<number>(level)
    const arrived = useRef(reduced)
    // Turned off and on again, it comes back as loud as it was.
    const lastOn = useRef<Level>(level > 0 ? level : 2)
    if (level > 0) lastOn.current = level
    // The parent's handler, read when touched: the gesture below is made once.
    const onSetRef = useRef(onSet)
    onSetRef.current = onSet
    const setFromRing = useRef((l: number) => onSetRef.current(id, l as Level)).current

    useEffect(() => {
      levelNow.set(level)
      if (reduced) {
        lit.set(level / 3)
        return
      }
      if (arrived.current) lit.set(withTiming(level / 3, ease(LIGHT_MS)))
      else lit.set(withDelay(LIGHT_AFTER_MS + index * LIGHT_STEP_MS, withTiming(level / 3, ease(320))))
      arrived.current = true
    }, [level, lit, levelNow, reduced, index])
    useEffect(() => {
      if (!reduced) come.set(withDelay(index * ARRIVE_STEP_MS, withTiming(1, ease(320))))
    }, [come, index, reduced])
    // The demo: once every lens has lit, the next part of the ring fills on its own and goes back, twice.
    useEffect(() => {
      if (!demo || reduced) return
      const pulse = withSequence(withTiming(1, ease(380)), withDelay(320, withTiming(0, ease(380))))
      ghost.set(withDelay(LIGHT_AFTER_MS + 4 * LIGHT_STEP_MS + 500, withSequence(pulse, withDelay(220, pulse))))
      // Once, on arrival.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [demo])

    const box = ringBox(size)
    const c = box / 2
    const r = size / 2 + RING_GAP
    const segs = useMemo(
      () => [0, 1, 2].map((i) => arcPath(c, r, RING_FROM + i * 90 + SEG_PAD, RING_FROM + (i + 1) * 90 - SEG_PAD)),
      [c, r],
    )

    // Along the ring only: a touch on the glass is a tap.
    const pan = useMemo(
      () =>
        Gesture.Pan()
          .minDistance(6)
          .onUpdate((e) => {
            'worklet'
            const dx = e.x - c
            const dy = e.y - c
            if (Math.sqrt(dx * dx + dy * dy) < size * 0.36) return
            const l = levelAtAngle((Math.atan2(dx, -dy) * 180) / Math.PI)
            if (l >= 0 && l !== levelNow.get()) {
              levelNow.set(l)
              scheduleOnRN(setFromRing, l)
            }
          }),
      [c, size, levelNow, setFromRing],
    )

    const light = useAnimatedStyle(() => {
      const k = lit.get()
      return { opacity: k <= 0.001 ? 0 : 0.3 + 0.7 * k }
    })
    const arrive = useAnimatedStyle(() => ({ opacity: come.get(), transform: [{ translateY: (1 - come.get()) * 10 }] }))
    // The demo shows the step above (or, at the loudest, the top step going dark).
    const demoUp = level < 3
    const ghostStyle = useAnimatedStyle(() => ({ opacity: ghost.get() }))
    const demoEnd = useAnimatedStyle(() => ({ transform: [{ scale: 1 + 0.2 * ghost.get() }] }))

    const on = level > 0
    const glow = `lensGlow-${id}`
    const toggle = () => onSet(id, on ? 0 : lastOn.current)
    const down = () => level > 0 && onSet(id, (level - 1) as Level)
    const up = () => level < 3 && onSet(id, (level + 1) as Level)

    return (
      <Animated.View
        style={[styles.lensCol, arrive]}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text: copy.sound.levels[level] }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }, { name: 'activate' }]}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === 'increment') up()
          else if (e.nativeEvent.actionName === 'decrement') down()
          else toggle()
        }}
      >
        <GestureDetector gesture={pan}>
          <View style={{ width: box, height: box }}>
            {/* The ring: three parts, lit up to the level in the sound's colour, in the same frame as the touch. */}
            <Svg width={box} height={box} style={StyleSheet.absoluteFill} pointerEvents="none">
              {segs.map((d, i) => (
                <Path key={i} d={d} stroke={i < level ? ink : RING_TRACK} strokeWidth={RING_STROKE} strokeLinecap="round" fill="none" />
              ))}
            </Svg>
            {demo ? (
              <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, ghostStyle]}>
                <Svg width={box} height={box}>
                  <Path
                    d={segs[demoUp ? level : 2]!}
                    stroke={demoUp ? ink : '#0B0D11'}
                    strokeWidth={demoUp ? RING_STROKE : RING_STROKE + 1}
                    strokeLinecap="round"
                    fill="none"
                  />
                </Svg>
              </Animated.View>
            ) : null}

            {/* The glass: a touch turns the sound on or off, as the finger lands. */}
            <Pressable
              onPressIn={toggle}
              style={[styles.glass, { left: c - size / 2, top: c - size / 2, width: size, height: size }]}
            >
              {/* A glow, brightest at the middle and still there at the rim, so the icon on it reads. */}
              <Animated.View pointerEvents="none" style={[styles.light, { width: size, height: size }, light]}>
                <Svg width={size} height={size}>
                  <Defs>
                    <RadialGradient id={glow} cx="50%" cy="50%" r="50%">
                      <Stop offset="0" stopColor={ink} stopOpacity="0.8" />
                      <Stop offset="0.6" stopColor={ink} stopOpacity="0.5" />
                      <Stop offset="0.85" stopColor={ink} stopOpacity="0.3" />
                      <Stop offset="1" stopColor={ink} stopOpacity="0.18" />
                    </RadialGradient>
                  </Defs>
                  <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={`url(#${glow})`} />
                </Svg>
              </Animated.View>
              <GlassLens size={size} bounce={ink}>
                <View style={{ opacity: on ? 1 : 0.55 }}>{children}</View>
              </GlassLens>
            </Pressable>
          </View>
        </GestureDetector>

        {/* Under the ring: − its name +. Buttons that look like buttons, clear of the glass. */}
        <View style={styles.under}>
          <EndButton kind="down" can={level > 0} pulse={demo && !demoUp ? demoEnd : null} onPress={down} />
          <Text style={[styles.lensLabel, { color: on ? color.ink2 : color.ink3 }]} numberOfLines={1}>
            {label}
          </Text>
          <EndButton kind="up" can={level < 3} pulse={demo && demoUp ? demoEnd : null} onPress={up} />
        </View>
      </Animated.View>
    )
  },
  // Only what changes how it looks; `children` (its icon) follows its level and colour, `onSet` is read when touched.
  (a, b) =>
    a.id === b.id &&
    a.size === b.size &&
    a.level === b.level &&
    a.ink === b.ink &&
    a.label === b.label &&
    a.index === b.index &&
    a.reduced === b.reduced &&
    a.demo === b.demo,
)

export function SoundBuilder({
  part,
  value,
  hasPiano,
  width,
  height,
  reduced,
  demo = false,
  onChange,
}: {
  /** `nature`: which sounds and how loud. `extras`: how much soft noise and music under them. */
  part: 'nature' | 'extras'
  value: SimpleSound
  /** The matched sound's music has a piano in it: the music lens shows one. */
  hasPiano: boolean
  /** The room the page gives it. */
  width: number
  height: number
  reduced: boolean
  /** The first time the page opens: show what the ring does, once. */
  demo?: boolean
  onChange: (next: SimpleSound) => void
}) {
  const { color } = useTokenColors()
  // Two by two, as large as the page allows: each lens's ring, then − name + under it; two rows.
  const ring = ringBox(0)
  const size = Math.round(
    Math.max(72, Math.min(112, (width - COL_GAP) / 2 - ring, (height - ROW_GAP) / 2 - (UNDER_H - UNDER_TUCK) - ring)),
  )

  // One handler for every lens, made once: it reads the sound as it is when touched.
  const valueRef = useRef(value)
  valueRef.current = value
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  const onSet = useRef((id: LensId, level: Level) => {
    const v = valueRef.current
    const next =
      id === 'hum' ? { ...v, hum: level } : id === 'music' ? { ...v, music: level } : { ...v, nature: { ...v.nature, [id]: level } }
    if (sameSound(next, v)) return
    // Felt first, as the finger lands; then heard.
    feel('tick')
    valueRef.current = next
    onChangeRef.current(next)
  }).current

  // A sound that's on draws its icon in its own colour.
  const iconInk = (on: boolean, ink: string) => (on ? ink : color.ink2)
  const glyph = Math.round(size * 0.34)
  const MusicIcon = hasPiano ? Piano : Music2

  if (part === 'extras') {
    return (
      <View style={styles.row}>
        <Lens id="hum" size={size} level={value.hum} ink={EXTRA_INK.hum} label={copy.extras.hum} index={0} reduced={reduced} onSet={onSet}>
          <AudioLines size={glyph} strokeWidth={1.6} color={iconInk(value.hum > 0, EXTRA_INK.hum)} />
        </Lens>
        <Lens id="music" size={size} level={value.music} ink={EXTRA_INK.music} label={copy.extras.music} index={1} reduced={reduced} onSet={onSet}>
          <MusicIcon size={glyph} strokeWidth={1.6} color={iconInk(value.music > 0, EXTRA_INK.music)} />
        </Lens>
      </View>
    )
  }

  const lens = (id: NatureId, i: number) => (
    <Lens
      key={id}
      id={id}
      size={size}
      level={value.nature[id]}
      ink={NATURE_INK[id]}
      label={copy.sound.nature[id]}
      index={i}
      reduced={reduced}
      demo={demo && i === 0}
      onSet={onSet}
    >
      <SoundGlyph icon={id} size={glyph} color={iconInk(value.nature[id] > 0, NATURE_INK[id])} />
    </Lens>
  )
  return (
    <View style={styles.grid}>
      <View style={styles.row}>{NATURE.slice(0, 2).map((id, i) => lens(id, i))}</View>
      <View style={styles.row}>{NATURE.slice(2).map((id, i) => lens(id, i + 2))}</View>
    </View>
  )
}

const styles = StyleSheet.create({
  grid: {
    gap: ROW_GAP,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: COL_GAP,
  },
  lensCol: {
    alignItems: 'center',
  },
  light: {
    position: 'absolute',
  },
  glass: {
    position: 'absolute',
  },
  under: {
    flexDirection: 'row',
    alignItems: 'center',
    height: UNDER_H,
    marginTop: -UNDER_TUCK,
  },
  end: {
    width: END,
    height: END,
    borderRadius: END / 2,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lensLabel: {
    width: LABEL_W,
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '500',
  },
})
