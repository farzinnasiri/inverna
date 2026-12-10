import { useEffect, useMemo, useRef } from 'react'
import { StyleSheet, View, type GestureResponderEvent } from 'react-native'
import Animated, { useAnimatedProps, useAnimatedStyle, useDerivedValue, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated'
import Svg, { Circle, ClipPath, Defs, G, Line, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg'
import { Sun, Sunrise, Sunset, type LucideIcon } from 'lucide-react-native'
import { DAY_PARTS, dayPartsSoFar, FEEL_STAGES, type DayPartId, type MapSpot } from '@/core/tonight'
import { Text } from '@/ui/rn/Text'
import { useAmbientTime } from './ambientClock'
import { dot, useWidth } from './BedtimePictures'
import { OWNED_INK } from './Paywall'

const AnimatedPath = Animated.createAnimatedComponent(Path)
const AnimatedCircle = Animated.createAnimatedComponent(Circle)


/**
 * The pictures of "Help me pick a sound", built like the bedtime sheet's
 * (BedtimePictures): edge to edge, drawn to the height they're given, moved
 * by UI-thread shared values under the finger and by the ambient clock.
 * Each question's picture and its slider are one control: the marker sits
 * right above the slider's thumb, and a tap or drag on the picture moves both.
 *
 * - MindThread: a thread of thought, smooth on the left, tangled on the right.
 * - BodyPulse: a heartbeat, slow and calm on the left, fast and jumpy on the right.
 * - DayGlasses: the day so far as a glass per part, filled as hard as it
 *   was; drag the water up or down. No slider: the glasses are the control.
 * - SoundMap: a pad with every sound on it (steady to music, light to deep),
 *   each lighting it in its own colour, a big white "You" to drag, the three
 *   nearest lit, and Suggested (green), where their answers put them, which
 *   "You" snaps back to when dragged close.
 */

/** The slider thumb's centre from the track's edge (PillSlider: 6 inset + half a 24-wide thumb). */
const THUMB_CENTRE = 18

/** Each question's colours, left to right; the slider fills with the same. */
export const MIND_INKS = ['#8FB0FF', '#D9C5A0', '#F2944A'] as const
export const BODY_INKS = ['#A99BF2', '#8FD6A8', '#F2A07E'] as const
export const DAY_INKS = ['#9ED9C2', '#D9C5A0', '#E58F8F'] as const

/** The colour at v (0..1) along a few colours. */
export function inkAt(inks: readonly string[], v: number): string {
  const x = Math.min(1, Math.max(0, v)) * (inks.length - 1)
  const i = Math.min(inks.length - 2, Math.floor(x))
  const f = x - i
  const a = parseInt(inks[i]!.slice(1), 16)
  const b = parseInt(inks[i + 1]!.slice(1), 16)
  const mix = (sh: number) => Math.round(((a >> sh) & 255) * (1 - f) + ((b >> sh) & 255) * f)
  return `#${((1 << 24) + (mix(16) << 16) + (mix(8) << 8) + mix(0)).toString(16).slice(1)}`
}

/** One colour for each of the slider's words. */
const stageInks = (inks: readonly string[]) => Array.from({ length: FEEL_STAGES }, (_, k) => inkAt(inks, (k + 0.5) / FEEL_STAGES))

function clamp(v: number): number {
  'worklet'
  return Math.min(1, Math.max(0, v))
}

function stageAt(v: number): number {
  'worklet'
  return Math.min(FEEL_STAGES - 1, Math.max(0, Math.floor(v * FEEL_STAGES)))
}

/** x of a slider position, right above the thumb. */
function xAt(v: number, w: number): number {
  'worklet'
  return THUMB_CENTRE + clamp(v) * (w - THUMB_CENTRE * 2)
}

/** Tap or drag along a picture: the slider position under the finger. */
function useSeek(w: number, onSeek?: (v: number) => void) {
  return (e: GestureResponderEvent) => {
    if (!onSeek || w <= 0) return
    onSeek(clamp((e.nativeEvent.locationX - THUMB_CENTRE) / Math.max(1, w - THUMB_CENTRE * 2)))
  }
}

function responder(enabled: boolean, grant: (e: GestureResponderEvent) => void, move: (e: GestureResponderEvent) => void, end?: () => void) {
  return {
    // The picture itself is the only touch target: a finger on a label or on a
    // glass's VoiceOver box would otherwise give locationX/Y from that child's
    // corner, and the afternoon glass moved the morning's water.
    pointerEvents: 'box-only' as const,
    onStartShouldSetResponder: () => enabled,
    onMoveShouldSetResponder: () => enabled,
    onResponderTerminationRequest: () => false,
    onResponderGrant: grant,
    onResponderMove: move,
    onResponderRelease: end,
    onResponderTerminate: end,
  }
}

interface Marker {
  stage: number
  dot: string
  halo: string
}

/** The marker's glow and dot in one colour, drawn only at that word: a colour changed as an animated prop doesn't take. */
function StageLayer({ marker, stage, color }: { marker: SharedValue<Marker>; stage: number; color: string }) {
  const halo = useAnimatedProps(() => ({ d: marker.get().stage === stage ? marker.get().halo : '' }))
  const core = useAnimatedProps(() => ({ d: marker.get().stage === stage ? marker.get().dot : '' }))
  return (
    <>
      <AnimatedPath animatedProps={halo} fill={color} fillOpacity={0.22} />
      <AnimatedPath animatedProps={core} fill={color} />
    </>
  )
}

function MarkerLayers({ marker, inks }: { marker: SharedValue<Marker>; inks: readonly string[] }) {
  const colors = useMemo(() => stageInks(inks), [inks])
  return (
    <>
      {colors.map((c, k) => (
        <StageLayer key={k} marker={marker} stage={k} color={c} />
      ))}
    </>
  )
}

/** The dashed line from the marker down to the slider. */
function useMarkerLine(value: SharedValue<number>, w: number, h: number) {
  return useAnimatedProps(() => {
    const x = xAt(value.get(), w)
    return { d: `M${x.toFixed(1)} 8V${(h - 4).toFixed(1)}` }
  })
}

/** Left to right in a question's colours, in the picture's own units (a box-sized gradient on a thin line draws nothing). */
function InkGradient({ id, w, inks }: { id: string; w: number; inks: readonly string[] }) {
  return (
    <LinearGradient id={id} gradientUnits="userSpaceOnUse" x1={THUMB_CENTRE} y1="0" x2={w - THUMB_CENTRE} y2="0">
      {inks.map((c, i) => (
        <Stop key={i} offset={i / (inks.length - 1)} stopColor={c} />
      ))}
    </LinearGradient>
  )
}

/* --- Mind ------------------------------------------------------------------- */

const STRANDS = [
  { opacity: 0.96, width: 2.2 },
  { opacity: 0.52, width: 1.55 },
  { opacity: 0.3, width: 1.15 },
] as const

/**
 * A point on strand k at x: a slow, wide wave on the left blending into a
 * quick, tight, loopy one on the right. Each wave keeps its own speed, so the
 * thread never winds itself tighter as time goes on.
 */
function threadAt(x: number, w: number, h: number, t: number, k: number): [number, number] {
  'worklet'
  const b = Math.pow(clamp((x - THUMB_CENTRE) / Math.max(1, w - THUMB_CENTRE * 2)), 1.25)
  const amp = 5 + b * h * 0.26
  const slow = Math.sin(x * 0.045 + t * 0.5 + k * 2.1)
  const fast = Math.sin(x * 0.115 + t * 3.2 + k * 2.1) * (0.75 + 0.25 * Math.sin(x * 0.04 + t * 1.1 + k))
  const y = h * 0.5 + amp * ((1 - b) * slow + b * fast) + Math.sin(x * 0.02 + t * 0.4 + k) * (3 + 6 * b)
  return [x + b * b * 16 * Math.cos(x * 0.21 + t * 5 + k), y]
}

function Strand({ shape, k }: { shape: SharedValue<{ lit: string[]; dim: string[] }>; k: number }) {
  const lit = useAnimatedProps(() => ({ d: shape.get().lit[k] ?? '' }))
  const dim = useAnimatedProps(() => ({ d: shape.get().dim[k] ?? '' }))
  const s = STRANDS[k]!
  return (
    <>
      <AnimatedPath animatedProps={dim} stroke="#FFFFFF" strokeOpacity={0.13} strokeWidth={s.width} strokeLinejoin="round" fill="none" />
      <AnimatedPath animatedProps={lit} stroke="url(#pickMindInk)" strokeOpacity={s.opacity} strokeWidth={s.width} strokeLinejoin="round" fill="none" />
    </>
  )
}

export function MindThread({ mind, height, active, onSeek }: { mind: SharedValue<number>; height: number; active: boolean; onSeek?: (v: number) => void }) {
  const [w, onLayout] = useWidth()
  const time = useAmbientTime(active)
  const seek = useSeek(w, onSeek)
  const h = height
  const shape = useDerivedValue(() => {
    const t = time.get()
    const mx = xAt(mind.get(), w)
    const lit: string[] = []
    const dim: string[] = []
    for (let k = 0; k < STRANDS.length; k++) {
      let a = ''
      let b = ''
      for (let x = 4; x <= w - 4; x += 2) {
        const [px, py] = threadAt(x, w, h, t, k)
        const pt = `${px.toFixed(1)} ${py.toFixed(1)}`
        if (x <= mx) a += (a ? 'L' : 'M') + pt
        // The dim part starts where the lit one ends, so the thread never breaks.
        if (x >= mx - 2) b += (b ? 'L' : 'M') + pt
      }
      lit.push(a)
      dim.push(b)
    }
    return { lit, dim }
  })
  const marker = useDerivedValue<Marker>(() => {
    const v = mind.get()
    const t = time.get()
    const mx = xAt(v, w)
    const [, my] = threadAt(mx, w, h, t, 0)
    return { stage: stageAt(v), dot: dot(mx, my, 5.5), halo: dot(mx, my, 11 + 2.5 * Math.sin(t * 2.2)) }
  })
  const line = useMarkerLine(mind, w, h)
  return (
    <View style={[styles.wrap, { height }]} onLayout={onLayout} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" {...responder(Boolean(onSeek), seek, seek)}>
      {w > 0 ? (
        <Svg width={w} height={h} pointerEvents="none">
          <Defs>
            <InkGradient id="pickMindInk" w={w} inks={MIND_INKS} />
          </Defs>
          {STRANDS.map((_, k) => (
            <Strand key={k} shape={shape} k={k} />
          ))}
          <AnimatedPath animatedProps={line} stroke="#FFFFFF" strokeOpacity={0.16} strokeWidth={1} strokeDasharray="3 4" />
          <MarkerLayers marker={marker} inks={MIND_INKS} />
        </Svg>
      ) : null}
    </View>
  )
}

/* --- Body ------------------------------------------------------------------- */

/** A heartbeat's shape around its peak, d in units of the beat's width: a small bump, the spike, a dip, a slow bump. */
function beatShape(px: number, width: number): number {
  'worklet'
  const d = px / width
  const g = (z: number, s: number) => Math.exp(-((z / s) * (z / s)))
  // The spike stays at least a pixel and a half wide, so quick beats still draw it.
  const spike = Math.max(0.045, 1.5 / width)
  return 0.14 * g(d + 0.62, 0.1) - 0.14 * g(d + 0.1, 0.04) + g(d, spike) - 0.32 * g(d - 0.1, 0.05) + 0.26 * g(d - 0.5, 0.13)
}

/** Beats a second at u (0..1): slow and calm on the left, quick on the right. */
function rateAt(u: number): number {
  'worklet'
  return 0.8 + 1.8 * u
}

export function BodyPulse({ body, height, active, onSeek }: { body: SharedValue<number>; height: number; active: boolean; onSeek?: (v: number) => void }) {
  const [w, onLayout] = useWidth()
  const time = useAmbientTime(active)
  const seek = useSeek(w, onSeek)
  const h = height
  // Where the beats are: far apart on the left, close together on the right.
  const beats = useMemo(() => {
    const out: { x: number; u: number; s: number }[] = []
    const span = Math.max(1, w - THUMB_CENTRE * 2)
    for (let x = THUMB_CENTRE + 14; x < w - 6; ) {
      const u = clamp((x - THUMB_CENTRE) / span)
      const s = 66 - 44 * u
      out.push({ x, u, s })
      x += s
    }
    return out
  }, [w])
  const shape = useDerivedValue(() => {
    const t = time.get()
    const mx = xAt(body.get(), w)
    const cy = h * 0.56
    let lit = ''
    let dim = ''
    let j = 0
    for (let x = 2; x <= w - 2; x += 1) {
      while (j < beats.length - 1 && Math.abs(beats[j + 1]!.x - x) < Math.abs(beats[j]!.x - x)) j++
      const beat = beats[j]
      let y = cy
      if (beat) {
        // Each beat fires on its own clock and fades: the slow ones rarely, the quick ones often.
        const phase = t * rateAt(beat.u) + j * 0.29
        const since = phase - Math.floor(phase)
        const strength = 0.45 + 0.55 * Math.exp(-since * 5)
        const amp = h * (0.2 + 0.2 * beat.u) * strength
        // A restless body trembles between beats.
        const shake = beat.u * beat.u * 2.6 * Math.sin(x * 0.9 + t * 7) * Math.sin(x * 0.13 + t * 2.3)
        y = cy - amp * beatShape(x - beat.x, beat.s * 0.5) + shake
      }
      const pt = `${x} ${y.toFixed(1)}`
      if (x <= mx) lit += (lit ? 'L' : 'M') + pt
      if (x >= mx - 1) dim += (dim ? 'L' : 'M') + pt
    }
    return { lit, dim }
  })
  const marker = useDerivedValue<Marker>(() => {
    const v = body.get()
    const t = time.get()
    const mx = xAt(v, w)
    // The glow at the marker beats at the heart's pace there.
    const phase = t * rateAt(v)
    const beat = Math.exp(-(phase - Math.floor(phase)) * 5)
    return { stage: stageAt(v), dot: dot(mx, h * 0.56, 5.5), halo: dot(mx, h * 0.56, 10 + 5 * beat) }
  })
  const litProps = useAnimatedProps(() => ({ d: shape.get().lit }))
  const dimProps = useAnimatedProps(() => ({ d: shape.get().dim }))
  const line = useMarkerLine(body, w, h)
  return (
    <View style={[styles.wrap, { height }]} onLayout={onLayout} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" {...responder(Boolean(onSeek), seek, seek)}>
      {w > 0 ? (
        <Svg width={w} height={h} pointerEvents="none">
          <Defs>
            <InkGradient id="pickBodyInk" w={w} inks={BODY_INKS} />
          </Defs>
          <AnimatedPath animatedProps={dimProps} stroke="#FFFFFF" strokeOpacity={0.14} strokeWidth={1.6} strokeLinejoin="round" fill="none" />
          <AnimatedPath animatedProps={litProps} stroke="url(#pickBodyInk)" strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" fill="none" />
          <AnimatedPath animatedProps={line} stroke="#FFFFFF" strokeOpacity={0.16} strokeWidth={1} strokeDasharray="3 4" />
          <MarkerLayers marker={marker} inks={BODY_INKS} />
        </Svg>
      ) : null}
    </View>
  )
}

/* --- Day -------------------------------------------------------------------- */

/** Each part of the day: its icon and the colour of the sky then. */
const PART_LOOK: Record<DayPartId, { icon: LucideIcon; ink: string }> = {
  morning: { icon: Sunrise, ink: '#F6B98A' },
  afternoon: { icon: Sun, ink: '#F2D27A' },
  evening: { icon: Sunset, ink: '#E39AC0' },
}

const GLASS_GAP = 10
const GLASS_R = 22
/** Room at the top of each glass for its icon and name. */
const GLASS_HEAD = 60
/** A glass is never quite empty: an easy part still shows a little. */
const GLASS_FLOOR = 10

function glassFillPath(x0: number, cw: number, h: number, v: number, t: number, phase: number): string {
  'worklet'
  const span = h - GLASS_HEAD - GLASS_FLOOR
  const level = GLASS_HEAD + (1 - v) * span
  // Calm water when it was easy; choppier the harder it was.
  const amp = 1.2 + 4.5 * v
  const speed = 0.8 + 2.6 * v
  let d = ''
  for (let x = 0; x <= cw; x += 4) {
    const y = level + amp * Math.sin(x * (0.07 + 0.05 * v) + t * speed + phase) + amp * 0.4 * Math.sin(x * 0.19 - t * speed * 1.3 + phase)
    d += `${d ? 'L' : 'M'}${(x0 + x).toFixed(1)} ${y.toFixed(1)}`
  }
  return `${d}L${(x0 + cw).toFixed(1)} ${h + 2}L${x0.toFixed(1)} ${h + 2}Z`
}

/** The level a finger at y means, in a glass this tall. */
function levelAtY(y: number, h: number): number {
  return clamp(1 - (y - GLASS_HEAD) / Math.max(1, h - GLASS_HEAD - GLASS_FLOOR))
}

/**
 * The day so far as glasses, one per part (morning, afternoon, evening), each
 * filled as hard as that part was. Drag a glass's water up or down (or tap
 * where it should be). The parts still to come wait, empty and dashed.
 */
export function DayGlasses({
  values,
  hour,
  height,
  active,
  names,
  words,
  later,
  onPart,
}: {
  values: readonly [number, number, number]
  /** The hour of their day (core dayHour): 26 is 2 AM. */
  hour: number
  height: number
  active: boolean
  names: Record<DayPartId, string>
  /** The word for a level (0..1): "Easy" to "Hard". */
  words: (v: number) => string
  later: string
  onPart: (part: number, value: number) => void
}) {
  const [w, onLayout] = useWidth()
  const time = useAmbientTime(active)
  const h = height
  const open = dayPartsSoFar(hour)
  const cw = (w - GLASS_GAP * 2) / 3
  const x0 = (i: number) => i * (cw + GLASS_GAP)
  const held = useRef(-1)
  const levels = [useSharedValue(values[0]), useSharedValue(values[1]), useSharedValue(values[2])] as const

  // Outside changes (opening again) glide in; while a finger holds one, it follows the finger.
  useEffect(() => {
    values.forEach((v, i) => {
      if (held.current !== i) levels[i]!.set(withTiming(v, { duration: 260 }))
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [values[0], values[1], values[2]])

  const partAt = (x: number) => {
    const i = Math.min(2, Math.max(0, Math.floor(x / Math.max(1, cw + GLASS_GAP))))
    return Math.min(i, open - 1)
  }
  const set = (i: number, y: number, glide: boolean) => {
    const v = Math.round(levelAtY(y, h) * 100) / 100
    levels[i]!.set(glide ? withTiming(v, { duration: 160 }) : v)
    onPart(i, v)
  }

  return (
    <View
      style={[styles.wrap, { height }]}
      onLayout={onLayout}
      {...responder(
        true,
        (e) => {
          held.current = partAt(e.nativeEvent.locationX)
          set(held.current, e.nativeEvent.locationY, true)
        },
        (e) => {
          if (held.current >= 0) set(held.current, e.nativeEvent.locationY, false)
        },
        () => {
          held.current = -1
        },
      )}
    >
      {w > 0 ? (
        <>
          <Svg width={w} height={h} pointerEvents="none">
            <Defs>
              {DAY_PARTS.map((p, i) => (
                <ClipPath key={p.id} id={`pickGlass${i}`}>
                  <Rect x={x0(i)} y={0} width={cw} height={h} rx={GLASS_R} />
                </ClipPath>
              ))}
              {DAY_PARTS.map((p, i) => (
                // The water in the colour of that part's sky, brightest at its surface.
                <LinearGradient key={p.id} id={`pickWater${i}`} gradientUnits="userSpaceOnUse" x1="0" y1={GLASS_HEAD} x2="0" y2={h}>
                  <Stop offset="0" stopColor={PART_LOOK[p.id].ink} stopOpacity={0.62} />
                  <Stop offset="1" stopColor={PART_LOOK[p.id].ink} stopOpacity={0.16} />
                </LinearGradient>
              ))}
            </Defs>
            {DAY_PARTS.map((p, i) =>
              i < open ? (
                <Glass key={p.id} i={i} x={x0(i)} cw={cw} h={h} level={levels[i]!} time={time} />
              ) : (
                <Rect key={p.id} x={x0(i) + 0.5} y={0.5} width={cw - 1} height={h - 1} rx={GLASS_R} fill="none" stroke="#FFFFFF" strokeOpacity={0.14} strokeDasharray="3 5" />
              ),
            )}
          </Svg>
          {DAY_PARTS.map((p, i) => {
            const look = PART_LOOK[p.id]
            const Icon = look.icon
            const now = i === open - 1
            return (
              <View key={p.id} style={[styles.glassHead, { left: x0(i), width: cw }]} pointerEvents="none">
                <Icon size={17} strokeWidth={1.9} color={i < open ? look.ink : '#545B68'} />
                <Text style={[styles.glassName, { color: i >= open ? '#545B68' : now ? look.ink : '#A8B0BC' }]} numberOfLines={1}>
                  {names[p.id]}
                </Text>
              </View>
            )
          })}
          {DAY_PARTS.map((p, i) =>
            i < open ? (
              <GlassWord key={p.id} x={x0(i)} cw={cw} h={h} level={levels[i]!} word={words(values[i])} ink={PART_LOOK[p.id].ink} />
            ) : (
              <Text key={p.id} style={[styles.glassLater, { left: x0(i), width: cw, top: h / 2 - 8 }]} pointerEvents="none">
                {later}
              </Text>
            ),
          )}
          {/* VoiceOver: each part so far is its own adjustable control. */}
          {DAY_PARTS.slice(0, open).map((p, i) => (
            <View
              key={p.id}
              style={[styles.glassA11y, { left: x0(i), width: cw }]}
              accessible
              accessibilityRole="adjustable"
              accessibilityLabel={names[p.id]}
              accessibilityValue={{ text: words(values[i]) }}
              accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
              onAccessibilityAction={(e) => onPart(i, clamp(values[i] + (e.nativeEvent.actionName === 'increment' ? 0.25 : -0.25)))}
            />
          ))}
        </>
      ) : null}
    </View>
  )
}

function Glass({ i, x, cw, h, level, time }: { i: number; x: number; cw: number; h: number; level: SharedValue<number>; time: SharedValue<number> }) {
  const fill = useAnimatedProps(() => ({ d: glassFillPath(x, cw, h, level.get(), time.get(), i * 1.7) }))
  // The handle on the water: what says "drag me".
  const grip = useAnimatedProps(() => {
    const y = GLASS_HEAD + (1 - level.get()) * (h - GLASS_HEAD - GLASS_FLOOR)
    const cx = x + cw / 2
    return { d: `M${(cx - 14).toFixed(1)} ${y.toFixed(1)}H${(cx + 14).toFixed(1)}` }
  })
  return (
    <>
      <Rect x={x} y={0} width={cw} height={h} rx={GLASS_R} fill="#FFFFFF" fillOpacity={0.045} />
      <G clipPath={`url(#pickGlass${i})`}>
        <AnimatedPath animatedProps={fill} fill={`url(#pickWater${i})`} />
      </G>
      <Rect x={x + 0.5} y={0.5} width={cw - 1} height={h - 1} rx={GLASS_R} fill="none" stroke="#FFFFFF" strokeOpacity={0.12} />
      <AnimatedPath animatedProps={grip} stroke="#FFFFFF" strokeOpacity={0.92} strokeWidth={5} strokeLinecap="round" />
    </>
  )
}

/** The part's word, riding just above its water. */
function GlassWord({ x, cw, h, level, word, ink }: { x: number; cw: number; h: number; level: SharedValue<number>; word: string; ink: string }) {
  const style = useAnimatedStyle(() => {
    const y = GLASS_HEAD + (1 - level.get()) * (h - GLASS_HEAD - GLASS_FLOOR)
    // Inside the water once it's near the top, so it never runs into the name.
    return { transform: [{ translateY: y < GLASS_HEAD + 30 ? y + 12 : y - 30 }] }
  })
  return (
    <Animated.View style={[styles.glassWordWrap, { left: x, width: cw }, style]} pointerEvents="none">
      <Text style={[styles.glassWord, { color: ink }]} numberOfLines={1}>
        {word}
      </Text>
    </Animated.View>
  )
}

/* --- The sound map ---------------------------------------------------------- */

export interface MapStar {
  id: string
  spot: MapSpot
  ink: string
}

/** Room inside the pad's edge for "Steady", "Music", "Light" and "Deep". */
const MAP_X = 52
const MAP_Y = 24
/** Too short to read as a map (a small phone getting ready for bed): left empty. */
const MAP_MIN_H = 84
const PAD_R = 24
/** The dot grid's spacing. */
const GRID = 18
const BRASS = '#D6BA80'
/** The pad itself: a night darker than the sheet, so the sounds' colours glow on it. */
const PAD_GROUND = '#070A14'
/** Where their answers put them: green, the colour of "this is yours" (Premium owned, the checkmarks). */
const SUGGEST_INK = OWNED_INK
/** "You" comes to rest on Suggested within this many points of it, and stays until dragged this far off. */
const SNAP_IN = 18
const SNAP_OUT = 30

export function SoundMap({
  stars,
  lit,
  selected,
  playing,
  you,
  home,
  away,
  height,
  active,
  labels,
  onMove,
  onSelect,
  onBack,
}: {
  stars: readonly MapStar[]
  /** The three offered. */
  lit: readonly string[]
  selected: string | null
  playing: string | null
  you: MapSpot
  /** Where their answers put them ("Suggested"). */
  home: MapSpot
  /** They've moved themselves off it: Suggested shows, to come back to. */
  away: boolean
  height: number
  active: boolean
  labels: { steady: string; music: string; light: string; deep: string; you: string; suggested: string }
  /** Tapped or dragged somewhere on the map: they'd rather be there. */
  onMove: (spot: MapSpot) => void
  /** Tapped one of the three. */
  onSelect: (id: string) => void
  /** Back where their answers put them: tapped Suggested, or dragged close and snapped to it. */
  onBack: () => void
}) {
  const [w, onLayout] = useWidth()
  const time = useAmbientTime(active)
  const h = height
  const px = (p: MapSpot): [number, number] => [MAP_X + p.x * (w - MAP_X * 2), MAP_Y + p.y * (h - MAP_Y * 2)]
  const spotAt = (x: number, y: number): MapSpot => ({ x: clamp((x - MAP_X) / Math.max(1, w - MAP_X * 2)), y: clamp((y - MAP_Y) / Math.max(1, h - MAP_Y * 2)) })
  const mode = useRef<'move' | 'other'>('move')
  /** Resting on Suggested: small moves don't pull it off (a detent, as a slider's). */
  const snapped = useRef(false)
  const [hx, hy] = px(home)
  const fromHome = (x: number, y: number) => Math.hypot(hx - x, hy - y)
  const grant = (e: GestureResponderEvent) => {
    const { locationX: x, locationY: y } = e.nativeEvent
    const [yx, yy] = px(you)
    // On "You": pick it up and move it.
    if (Math.hypot(yx - x, yy - y) < 22) {
      mode.current = 'move'
      snapped.current = !away
      return
    }
    const hit = stars.find((s) => {
      if (!lit.includes(s.id)) return false
      const [sx, sy] = px(s.spot)
      return Math.hypot(sx - x, sy - y) < 20
    })
    if (hit) {
      mode.current = 'other'
      onSelect(hit.id)
      return
    }
    if (away && fromHome(x, y) < 22) {
      mode.current = 'other'
      onBack()
      return
    }
    mode.current = 'move'
    snapped.current = false
    onMove(spotAt(x, y))
  }
  const move = (e: GestureResponderEvent) => {
    if (mode.current !== 'move') return
    const { locationX: x, locationY: y } = e.nativeEvent
    const d = fromHome(x, y)
    if (snapped.current) {
      if (d < SNAP_OUT) return
      snapped.current = false
    } else if (d < SNAP_IN) {
      snapped.current = true
      if (away) onBack()
      return
    }
    onMove(spotAt(x, y))
  }

  const [yx, yy] = px(you)
  // Worked out here, not on the UI thread: the worklet only gets numbers.
  const sel = stars.find((s) => s.id === selected && lit.includes(s.id))
  const play = stars.find((s) => s.id === playing && lit.includes(s.id))
  const [sx, sy] = sel ? px(sel.spot) : [0, 0]
  const [qx, qy] = play ? px(play.spot) : [0, 0]
  const hasSel = Boolean(sel)
  const hasPlay = Boolean(play)
  const pulse = useDerivedValue(() => {
    const t = time.get()
    const wave = (t * 0.8) % 1
    return {
      ring: hasSel ? dot(sx, sy, 10 + Math.sin(t * 2)) : '',
      wave: hasPlay ? dot(qx, qy, 14 + 12 * wave) : '',
      waveOpacity: hasPlay ? 0.35 * (1 - wave) : 0,
      you: dot(yx, yy, 14 + 2 * Math.sin(t * 1.6)),
      // The three offered glow, each breathing a little out of step with the others.
      glow: [0, 1, 2].map((i) => 0.62 + 0.16 * Math.sin(t * 0.9 + i * 2.1)),
    }
  })
  const ringProps = useAnimatedProps(() => ({ d: pulse.get().ring }))
  const waveProps = useAnimatedProps(() => ({ d: pulse.get().wave, fillOpacity: pulse.get().waveOpacity }))
  const youGlow = useAnimatedProps(() => ({ d: pulse.get().you }))
  const glow0 = useAnimatedProps(() => ({ opacity: pulse.get().glow[0] }))
  const glow1 = useAnimatedProps(() => ({ opacity: pulse.get().glow[1] }))
  const glow2 = useAnimatedProps(() => ({ opacity: pulse.get().glow[2] }))
  const glows = [glow0, glow1, glow2]

  const tall = h >= MAP_MIN_H
  // The dot grid, brighter along the row and the column "You" is on, as a pad does.
  const grid = useMemo(() => {
    if (w <= 0 || !tall) return { dots: '', cross: '' }
    let dots = ''
    let cross = ''
    const cols = Math.floor((w - 24) / GRID)
    const rows = Math.floor((h - 24) / GRID)
    const ox = (w - cols * GRID) / 2
    const oy = (h - rows * GRID) / 2
    const col = Math.round((yx - ox) / GRID)
    const row = Math.round((yy - oy) / GRID)
    for (let c = 0; c <= cols; c++) {
      for (let r = 0; r <= rows; r++) {
        const d = dot(ox + c * GRID, oy + r * GRID, 1.1)
        if (c === col || r === row) cross += d
        else dots += d
      }
    }
    return { dots, cross }
  }, [w, h, tall, yx, yy])
  // Each sound lights the pad around it in its own colour: the map is the sounds' scenes, seen from above.
  const reach = Math.max(32, Math.min(w, h) * 0.36)

  return (
    <View style={[styles.wrap, { height }]} onLayout={onLayout} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" {...responder(tall, grant, move)}>
      {w > 0 && tall ? (
        <>
          <Svg width={w} height={h} pointerEvents="none">
            <Defs>
              <ClipPath id="pickPadClip">
                <Rect x={0} y={0} width={w} height={h} rx={PAD_R} />
              </ClipPath>
              <LinearGradient id="pickPadDown" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.05} />
                <Stop offset="1" stopColor="#000000" stopOpacity={0.4} />
              </LinearGradient>
              {stars.map((s) => {
                const [x, y] = px(s.spot)
                const on = lit.includes(s.id)
                return (
                  <RadialGradient key={s.id} id={`pickHalo-${s.id}`} cx={x} cy={y} r={on ? reach : reach * 0.62} gradientUnits="userSpaceOnUse">
                    <Stop offset="0" stopColor={s.ink} stopOpacity={on ? 0.6 : 0.42} />
                    <Stop offset="0.4" stopColor={s.ink} stopOpacity={on ? 0.22 : 0.14} />
                    <Stop offset="1" stopColor={s.ink} stopOpacity={0} />
                  </RadialGradient>
                )
              })}
              <RadialGradient id="pickSuggest" cx={hx} cy={hy} r={34} gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor={SUGGEST_INK} stopOpacity={0.32} />
                <Stop offset="1" stopColor={SUGGEST_INK} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <G clipPath="url(#pickPadClip)">
              {/* The pad: its own night, lit by the sounds on it, darker as it goes deep. */}
              <Rect x={0} y={0} width={w} height={h} fill={PAD_GROUND} fillOpacity={0.88} />
              {stars
                .filter((s) => !lit.includes(s.id))
                .map((s) => {
                  const [x, y] = px(s.spot)
                  return <Circle key={`h${s.id}`} cx={x} cy={y} r={reach * 0.62} fill={`url(#pickHalo-${s.id})`} />
                })}
              {lit.map((id, i) => {
                const s = stars.find((st) => st.id === id)
                if (!s) return null
                const [x, y] = px(s.spot)
                return <AnimatedCircle key={`h${id}`} cx={x} cy={y} r={reach} fill={`url(#pickHalo-${id})`} animatedProps={glows[i]} />
              })}
              <Rect x={0} y={0} width={w} height={h} fill="url(#pickPadDown)" />
              <Path d={grid.dots} fill="#FFFFFF" fillOpacity={0.1} />
              <Path d={grid.cross} fill="#FFFFFF" fillOpacity={0.5} />
            </G>
            <Rect x={0.5} y={0.5} width={w - 1} height={h - 1} rx={PAD_R} fill="none" stroke="#FFFFFF" strokeOpacity={0.14} />
            {stars
              .filter((s) => !lit.includes(s.id))
              .map((s) => {
                const [x, y] = px(s.spot)
                return <Path key={s.id} d={dot(x, y, 3.2)} fill={s.ink} fillOpacity={0.8} />
              })}
            {away ? (
              <G>
                <Circle cx={hx} cy={hy} r={34} fill="url(#pickSuggest)" />
                <Path d={dot(hx, hy, 11)} fill="none" stroke={SUGGEST_INK} strokeOpacity={0.9} strokeWidth={1.6} strokeDasharray="3 3" />
                <Path d={dot(hx, hy, 3)} fill={SUGGEST_INK} />
              </G>
            ) : null}
            {lit.map((id) => {
              const s = stars.find((st) => st.id === id)
              if (!s) return null
              const [x, y] = px(s.spot)
              return <Line key={`t${id}`} x1={yx} y1={yy} x2={x} y2={y} stroke={s.ink} strokeOpacity={0.7} strokeWidth={1.2} strokeDasharray="2 4" />
            })}
            <AnimatedPath animatedProps={waveProps} fill={play?.ink ?? '#FFFFFF'} />
            {lit.map((id) => {
              const s = stars.find((st) => st.id === id)
              if (!s) return null
              const [x, y] = px(s.spot)
              return (
                <G key={id}>
                  <Path d={dot(x, y, id === selected ? 7.5 : 6.5)} fill={s.ink} />
                  <Path d={dot(x, y, 2.2)} fill="#FFFFFF" fillOpacity={0.9} />
                </G>
              )
            })}
            <AnimatedPath animatedProps={ringProps} stroke={BRASS} strokeWidth={2} fill="none" />
            {/* You: the big white dot you can drag, glowing a little. */}
            <AnimatedPath animatedProps={youGlow} fill="#FFFFFF" fillOpacity={0.16} />
            <Path d={dot(yx, yy, 9)} fill="#FFFFFF" />
          </Svg>
          <Text style={[styles.axis, { left: 12, top: h / 2 - 8 }]}>{labels.steady}</Text>
          <Text style={[styles.axis, { right: 12, top: h / 2 - 8 }]}>{labels.music}</Text>
          <Text style={[styles.axis, styles.axisMid, { top: 6 }]}>{labels.light}</Text>
          <Text style={[styles.axis, styles.axisMid, { bottom: 6 }]}>{labels.deep}</Text>
          <Text style={[styles.you, { left: yx - 40, top: yy < 40 ? yy + 13 : yy - 29 }]}>{labels.you}</Text>
          {away ? <Text style={[styles.suggested, { left: hx - 50, top: hy > h - 40 ? hy - 30 : hy + 14 }]}>{labels.suggested}</Text> : null}
        </>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
  },
  glassHead: {
    position: 'absolute',
    top: 12,
    alignItems: 'center',
    gap: 3,
  },
  glassName: {
    fontSize: 12,
    fontWeight: '600',
  },
  glassLater: {
    position: 'absolute',
    textAlign: 'center',
    fontSize: 12,
    color: '#545B68',
  },
  glassWordWrap: {
    position: 'absolute',
    top: 0,
    alignItems: 'center',
  },
  glassWord: {
    fontSize: 13,
    fontWeight: '600',
  },
  glassA11y: {
    position: 'absolute',
    top: 0,
    bottom: 0,
  },
  axis: {
    position: 'absolute',
    fontSize: 11,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.62)',
  },
  axisMid: {
    left: 0,
    right: 0,
    textAlign: 'center',
  },
  you: {
    position: 'absolute',
    width: 80,
    textAlign: 'center',
    fontSize: 11.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  suggested: {
    position: 'absolute',
    width: 100,
    textAlign: 'center',
    fontSize: 10.5,
    fontWeight: '600',
    color: SUGGEST_INK,
  },
})
