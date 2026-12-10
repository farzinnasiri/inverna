import { useRef, useState } from 'react'
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native'
import Animated, { useAnimatedProps, useDerivedValue, type SharedValue } from 'react-native-reanimated'
import Svg, { Path } from 'react-native-svg'
import { GROGGY_DEPTH, NAP_MAX, NAP_MIN, NAP_STEP, napDepth, napKind } from '@/core/tonight'
import { Text } from '@/ui/rn/Text'
import { useAmbientTime } from './ambientClock'
import { MOON_INK } from './SleepMoon'

const AnimatedPath = Animated.createAnimatedComponent(Path)

/**
 * The pictures in the bedtime sheet. Both follow their slider under the
 * finger (UI-thread shared values, like onboarding's busy-mind page) and move
 * on the ambient clock, so they're alive but never busy.
 *
 * - SleepyMoon: a moon with a face over the water. How sleepy you are is in
 *   its face: wide awake it looks around and blinks; sleepy, its eyes droop;
 *   very sleepy, they close, it yawns and a few z's drift up. How busy your
 *   mind is, is the water: flat and still, or choppy.
 * - NapWaves: how a nap goes, light, then deep, then light again, as a row of
 *   softly breathing bars. The part you'd sleep through lights up, in green
 *   when you'd wake fresh, rose when you'd wake from deep sleep, moonlight
 *   for a full round of sleep.
 */

/** The moon's face, its water and its z's, in the app's night colours. */
const FACE = '#2A3358'
const BLUSH = '#C2A15F'
const WATER = '#A8B8D8'
export const NAP_FRESH = '#8FD6A8'
export const NAP_GROGGY = '#D99393'
export const NAP_FULL = '#A9B9FF'

/** The width a picture was laid out at: they draw edge to edge, to a number. */
export function useWidth() {
  const [w, setW] = useState(0)
  return [w, (e: LayoutChangeEvent) => setW(Math.round(e.nativeEvent.layout.width))] as const
}

function smooth(a: number, b: number, x: number): number {
  'worklet'
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** A circle as path commands (filled), at (x, y). */
export function dot(x: number, y: number, r: number): string {
  'worklet'
  if (r <= 0.05) return ''
  return `M${(x - r).toFixed(1)} ${y.toFixed(1)}a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(2 * r).toFixed(2)} 0a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(-2 * r).toFixed(2)} 0`
}

/** An ellipse as path commands. */
function oval(x: number, y: number, rx: number, ry: number): string {
  'worklet'
  if (rx <= 0.05 || ry <= 0.05) return ''
  return `M${(x - rx).toFixed(1)} ${y.toFixed(1)}a${rx.toFixed(2)} ${ry.toFixed(2)} 0 1 0 ${(2 * rx).toFixed(2)} 0a${rx.toFixed(2)} ${ry.toFixed(2)} 0 1 0 ${(-2 * rx).toFixed(2)} 0`
}

/** Where the moon is and how it leans: it sinks a little and nods as it gets sleepier. */
function moonPose(w: number, h: number, s: number, t: number) {
  'worklet'
  const r = Math.min(h * 0.19, 38)
  const cx = w / 2
  const cy = h * 0.34 + s * h * 0.07 + Math.sin(t * 0.6) * 1.4
  const tilt = s * 0.24 + Math.sin(t * 0.4) * 0.035 * (0.4 + s)
  return { r, cx, cy, cos: Math.cos(tilt), sin: Math.sin(tilt) }
}

/** A point on the face (x, y from the moon's centre, in units of its radius), leaning with it. */
function onFace(p: ReturnType<typeof moonPose>, x: number, y: number): [number, number] {
  'worklet'
  const lx = x * p.r
  const ly = y * p.r
  return [p.cx + lx * p.cos - ly * p.sin, p.cy + lx * p.sin + ly * p.cos]
}

/** How open the eyes are, 0..1: wide awake open with a quick blink now and then; closing as sleep comes. */
function eyesOpen(s: number, t: number): number {
  'worklet'
  const base = 1 - smooth(0.18, 0.92, s)
  const period = 4.2 + s * 3
  const phase = (t % period) / period
  const blink = phase > 0.94 ? Math.abs(phase - 0.97) / 0.03 : 1
  return base * Math.max(0, Math.min(1, blink))
}

/** A yawn, 0..1, every so often once they're sleepy. */
function yawnOf(s: number, t: number): number {
  'worklet'
  const wave = Math.max(0, Math.sin((t * 2 * Math.PI) / 7.5))
  return Math.pow(wave, 8) * smooth(0.55, 0.85, s)
}

function MoonFace({ w, h, sleepy, time }: { w: number; h: number; sleepy: SharedValue<number>; time: SharedValue<number> }) {
  const glow = useAnimatedProps(() => {
    const p = moonPose(w, h, sleepy.get(), time.get())
    return { d: dot(p.cx, p.cy, p.r * 2.1), fillOpacity: 0.07 - sleepy.get() * 0.03 }
  })
  const disk = useAnimatedProps(() => {
    const p = moonPose(w, h, sleepy.get(), time.get())
    return { d: dot(p.cx, p.cy, p.r) }
  })
  const craters = useAnimatedProps(() => {
    const p = moonPose(w, h, sleepy.get(), time.get())
    const [ax, ay] = onFace(p, 0.42, -0.5)
    const [bx, by] = onFace(p, -0.55, -0.38)
    return { d: dot(ax, ay, p.r * 0.13) + dot(bx, by, p.r * 0.08) }
  })
  const cheeks = useAnimatedProps(() => {
    const p = moonPose(w, h, sleepy.get(), time.get())
    const [ax, ay] = onFace(p, -0.52, 0.2)
    const [bx, by] = onFace(p, 0.52, 0.2)
    return { d: dot(ax, ay, p.r * 0.11) + dot(bx, by, p.r * 0.11), fillOpacity: 0.18 + sleepy.get() * 0.12 }
  })
  // Open eyes: ovals squashed from the top as the lids come down.
  const eyes = useAnimatedProps(() => {
    const s = sleepy.get()
    const t = time.get()
    const p = moonPose(w, h, s, t)
    const o = eyesOpen(s, t)
    const rx = p.r * 0.11
    const ry = p.r * 0.14 * Math.max(0.05, o)
    let d = ''
    for (const side of [-1, 1]) {
      const [x, y] = onFace(p, side * 0.34, -0.04 + 0.08 * (1 - o))
      d += oval(x, y, rx, ry)
    }
    return { d, fillOpacity: Math.min(1, o / 0.22) }
  })
  // Heavy lids: a line across the top of each eye while they're half open.
  const lids = useAnimatedProps(() => {
    const s = sleepy.get()
    const t = time.get()
    const p = moonPose(w, h, s, t)
    const o = eyesOpen(s, t)
    let d = ''
    for (const side of [-1, 1]) {
      const [a, b] = onFace(p, side * 0.34 - 0.17, -0.04 + 0.08 * (1 - o) - 0.14 * o)
      const [c, e] = onFace(p, side * 0.34 + 0.17, -0.04 + 0.08 * (1 - o) - 0.14 * o)
      d += `M${a.toFixed(1)} ${b.toFixed(1)}L${c.toFixed(1)} ${e.toFixed(1)}`
    }
    const half = o > 0.22 && o < 0.9 ? Math.sin(Math.PI * ((o - 0.22) / 0.68)) : 0
    return { d, strokeOpacity: half }
  })
  // Closed eyes: two soft curves.
  const shut = useAnimatedProps(() => {
    const s = sleepy.get()
    const t = time.get()
    const p = moonPose(w, h, s, t)
    const o = eyesOpen(s, t)
    let d = ''
    for (const side of [-1, 1]) {
      const [a, b] = onFace(p, side * 0.34 - 0.13, 0.02)
      const [c, e] = onFace(p, side * 0.34, 0.11)
      const [f, g] = onFace(p, side * 0.34 + 0.13, 0.02)
      d += `M${a.toFixed(1)} ${b.toFixed(1)}Q${c.toFixed(1)} ${e.toFixed(1)} ${f.toFixed(1)} ${g.toFixed(1)}`
    }
    return { d, strokeOpacity: Math.max(0, 1 - o / 0.22) }
  })
  // A glint in each open eye, looking around while they're awake.
  const glints = useAnimatedProps(() => {
    const s = sleepy.get()
    const t = time.get()
    const p = moonPose(w, h, s, t)
    const o = eyesOpen(s, t)
    const look = Math.sin(t * 0.7) * 0.05 * (1 - s)
    let d = ''
    for (const side of [-1, 1]) {
      const [x, y] = onFace(p, side * 0.34 + 0.04 + look, -0.09)
      d += dot(x, y, p.r * 0.035)
    }
    return { d, fillOpacity: smooth(0.45, 0.8, o) }
  })
  const smile = useAnimatedProps(() => {
    const s = sleepy.get()
    const t = time.get()
    const p = moonPose(w, h, s, t)
    const yawn = yawnOf(s, t)
    const curve = 0.12 - 0.07 * s
    const [a, b] = onFace(p, -0.15, 0.36)
    const [c, e] = onFace(p, 0, 0.36 + curve)
    const [f, g] = onFace(p, 0.15, 0.36)
    return { d: `M${a.toFixed(1)} ${b.toFixed(1)}Q${c.toFixed(1)} ${e.toFixed(1)} ${f.toFixed(1)} ${g.toFixed(1)}`, strokeOpacity: Math.max(0, 1 - yawn * 4) }
  })
  const mouth = useAnimatedProps(() => {
    const s = sleepy.get()
    const t = time.get()
    const p = moonPose(w, h, s, t)
    const yawn = yawnOf(s, t)
    const [x, y] = onFace(p, 0, 0.42)
    return { d: oval(x, y, p.r * 0.1, p.r * 0.17 * yawn), fillOpacity: Math.min(1, yawn * 4) }
  })
  // A few z's drifting up from the moon once they're sleepy.
  const zs = useAnimatedProps(() => {
    const s = sleepy.get()
    const t = time.get()
    const p = moonPose(w, h, s, t)
    const show = smooth(0.55, 0.85, s)
    let d = ''
    if (show > 0.01) {
      for (let i = 0; i < 3; i++) {
        const q = ((t / 3.6 + i / 3) % 1 + 1) % 1
        const z = p.r * (0.16 + 0.12 * q)
        const x = p.cx + p.r * (0.95 + 0.7 * q)
        const y = p.cy - p.r * (0.55 + 1.15 * q)
        d += `M${x.toFixed(1)} ${y.toFixed(1)}h${z.toFixed(1)}l${(-z).toFixed(1)} ${z.toFixed(1)}h${z.toFixed(1)}`
      }
    }
    return { d, strokeOpacity: show * 0.85 }
  })

  return (
    <>
      <AnimatedPath animatedProps={glow} fill={MOON_INK} />
      <AnimatedPath animatedProps={disk} fill={MOON_INK} />
      <AnimatedPath animatedProps={craters} fill={FACE} fillOpacity={0.1} />
      <AnimatedPath animatedProps={cheeks} fill={BLUSH} />
      <AnimatedPath animatedProps={eyes} fill={FACE} />
      <AnimatedPath animatedProps={glints} fill={MOON_INK} />
      <AnimatedPath animatedProps={lids} stroke={FACE} strokeWidth={2.2} strokeLinecap="round" fill="none" />
      <AnimatedPath animatedProps={shut} stroke={FACE} strokeWidth={2.2} strokeLinecap="round" fill="none" />
      <AnimatedPath animatedProps={smile} stroke={FACE} strokeWidth={2} strokeLinecap="round" fill="none" />
      <AnimatedPath animatedProps={mouth} fill={FACE} />
      <AnimatedPath animatedProps={zs} stroke={MOON_INK} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </>
  )
}

const WATER_LINES = 7

/** The water, choppier as the mind gets busier, with the moon's light broken on it. */
function Water({ w, h, mind, sleepy, time }: { w: number; h: number; mind: SharedValue<number>; sleepy: SharedValue<number>; time: SharedValue<number> }) {
  const shape = useDerivedValue(() => {
    const m = mind.get()
    const t = time.get()
    const top = h * 0.7
    const amp = 0.35 + 7.5 * Math.pow(m, 1.3)
    const k = 0.018 + 0.05 * m
    const speed = 0.35 + 2.6 * m
    let lines = ''
    let light = ''
    const p = moonPose(w, h, sleepy.get(), t)
    for (let i = 0; i < WATER_LINES; i++) {
      const y0 = top + 4 + i * ((h - top - 8) / (WATER_LINES - 1))
      const a = amp * (0.45 + i / WATER_LINES)
      for (let x = 0; x <= w; x += 6) {
        const y = y0 + a * Math.sin(x * k + t * speed + i * 1.7) + a * 0.5 * Math.sin(x * k * 2.3 - t * speed * 1.3 + i)
        lines += `${x === 0 ? 'M' : 'L'}${x} ${y.toFixed(1)}`
      }
      const half = p.r * (0.75 - i * 0.06)
      const jx = a * Math.sin(t * speed * 1.4 + i * 2.2)
      light += `M${(p.cx - half + jx).toFixed(1)} ${(y0 + 1).toFixed(1)}h${(half * 2).toFixed(1)}`
    }
    return { lines, light }
  })
  const lineProps = useAnimatedProps(() => ({ d: shape.get().lines }))
  const lightProps = useAnimatedProps(() => ({ d: shape.get().light, strokeOpacity: 0.34 - sleepy.get() * 0.12 }))
  return (
    <>
      <AnimatedPath animatedProps={lineProps} stroke={WATER} strokeOpacity={0.2} strokeWidth={1} fill="none" />
      <AnimatedPath animatedProps={lightProps} stroke={MOON_INK} strokeWidth={1.6} strokeLinecap="round" fill="none" />
    </>
  )
}

/** A fixed scatter of stars above the water, in three groups that twinkle out of step. */
const STARS = Array.from({ length: 27 }, (_, i) => ({ x: (Math.sin(i * 91.7) * 0.5 + 0.5) * 0.94 + 0.03, y: (Math.sin(i * 37.3) * 0.5 + 0.5) * 0.6 + 0.03, r: 0.6 + (i % 3) * 0.35 }))

function Stars({ w, h, group, sleepy, time }: { w: number; h: number; group: number; sleepy: SharedValue<number>; time: SharedValue<number> }) {
  const d = STARS.filter((_, i) => i % 3 === group)
    .map((s) => `M${(s.x * w - s.r).toFixed(1)} ${(s.y * h).toFixed(1)}a${s.r} ${s.r} 0 1 0 ${2 * s.r} 0a${s.r} ${s.r} 0 1 0 ${-2 * s.r} 0`)
    .join('')
  const props = useAnimatedProps(() => ({
    fillOpacity: (0.22 + 0.4 * (1 - sleepy.get())) * (0.55 + 0.45 * Math.sin(time.get() * (0.7 + group * 0.3) + group * 2.1)),
  }))
  return <AnimatedPath animatedProps={props} d={d} fill="#E6EBF5" />
}

export function SleepyMoon({
  sleepy,
  mind,
  height,
  active,
}: {
  sleepy: SharedValue<number>
  mind: SharedValue<number>
  height: number
  /** Moving (the sheet is up, the app in front, motion allowed). */
  active: boolean
}) {
  const [w, onLayout] = useWidth()
  const time = useAmbientTime(active)
  return (
    <View style={[styles.wrap, { height }]} onLayout={onLayout} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {w > 0 ? (
        <Svg width={w} height={height}>
          {[0, 1, 2].map((g) => (
            <Stars key={g} w={w} h={height} group={g} sleepy={sleepy} time={time} />
          ))}
          <Water w={w} h={height} mind={mind} sleepy={sleepy} time={time} />
          <MoonFace w={w} h={height} sleepy={sleepy} time={time} />
        </Svg>
      ) : null}
    </View>
  )
}

/* --- Naps ------------------------------------------------------------------ */

/** The curve runs a little past the longest nap, so a full one ends with light sleep showing after it. */
const SPAN_MIN = 100
const BARS = 46
const PAD_X = 10
const TOP = 26
const BOTTOM_PAD = 22

/** Slider position (0..1) to minutes, smoothly (the picture doesn't snap with the slider's steps). */
function minutesAt(x: number): number {
  'worklet'
  return NAP_MIN + Math.min(1, Math.max(0, x)) * (NAP_MAX - NAP_MIN)
}

type NapKind = ReturnType<typeof napKind>

function kindOf(minutes: number): NapKind {
  'worklet'
  return napKind(Math.round(minutes / 5) * 5)
}

interface NapBars {
  lit: string
  dim: string
  len: number
  kind: NapKind
  wake: string
  halo: string
}

/** The lit bars, the wake dot and its halo in one colour, drawn only while the length is that kind. */
function KindLayer({ bars, kind, color }: { bars: SharedValue<NapBars>; kind: NapKind; color: string }) {
  const lit = useAnimatedProps(() => ({ d: bars.get().kind === kind ? bars.get().lit : '' }))
  const halo = useAnimatedProps(() => ({ d: bars.get().kind === kind ? bars.get().halo : '' }))
  const wake = useAnimatedProps(() => ({ d: bars.get().kind === kind ? bars.get().wake : '' }))
  return (
    <>
      <AnimatedPath animatedProps={lit} fill={color} fillOpacity={0.9} />
      <AnimatedPath animatedProps={halo} fill={color} fillOpacity={0.22} />
      <AnimatedPath animatedProps={wake} fill={color} />
    </>
  )
}

/** Where the deep-sleep stretch begins and ends, in minutes. */
const DEEP = (() => {
  let from = -1
  let to = -1
  for (let m = 0; m <= SPAN_MIN; m++) {
    if (napDepth(m) > GROGGY_DEPTH) {
      if (from < 0) from = m
      to = m
    }
  }
  return { from, to }
})()

export function NapWaves({
  length,
  height,
  active,
  labels,
  onSeek,
}: {
  length: SharedValue<number>
  height: number
  active: boolean
  labels: { awake: string; deep: string }
  /** A tap or drag on the picture: the nap's length (0..1, as the slider has it) where the finger is. */
  onSeek?: (position: number) => void
}) {
  const [w, onLayout] = useWidth()
  // Where the finger is, as a length in the slider's own steps, so the picture and the slider agree.
  const last = useRef<number | null>(null)
  const seek = (x: number) => {
    if (!onSeek || w <= 0) return
    const m = ((x - PAD_X) / Math.max(1, w - PAD_X * 2)) * SPAN_MIN
    const minutes = Math.round(Math.min(NAP_MAX, Math.max(NAP_MIN, m)) / NAP_STEP) * NAP_STEP
    if (last.current === minutes) return
    last.current = minutes
    onSeek((minutes - NAP_MIN) / (NAP_MAX - NAP_MIN))
  }
  const time = useAmbientTime(active)
  const xOf = (m: number) => PAD_X + (m / SPAN_MIN) * (w - PAD_X * 2)
  const bars = useDerivedValue(() => {
    const t = time.get()
    const len = minutesAt(length.get())
    const span = height - TOP - BOTTOM_PAD
    let lit = ''
    let dim = ''
    for (let i = 0; i < BARS; i++) {
      const m = (i / (BARS - 1)) * SPAN_MIN
      const x = PAD_X + (m / SPAN_MIN) * (w - PAD_X * 2)
      // Each bar breathes a little, a slow wave running along the row.
      const breathe = 0.86 + 0.14 * Math.sin(t * 1.5 - i * 0.42)
      const depth = Math.max(0.05, napDepth(m))
      const bh = Math.max(3, depth * span * breathe)
      const d = `M${(x - 1.6).toFixed(1)} ${TOP}h3.2v${bh.toFixed(1)}h-3.2Z`
      if (m <= len + 0.01) lit += d
      else dim += d
    }
    // Where they'd wake: a glowing dot at the end of the lit stretch.
    const wx = PAD_X + (len / SPAN_MIN) * (w - PAD_X * 2)
    const wy = TOP + Math.max(0.05, napDepth(len)) * span
    return { lit, dim, len, kind: kindOf(len), wake: dot(wx, wy, 5.5), halo: dot(wx, wy, 11 + 2.5 * Math.sin(t * 2.2)) }
  })
  const dimProps = useAnimatedProps(() => ({ d: bars.get().dim }))
  const line = useAnimatedProps(() => {
    const len = bars.get().len
    const x = PAD_X + (len / SPAN_MIN) * (w - PAD_X * 2)
    return { d: `M${x.toFixed(1)} 8V${(height - 6).toFixed(1)}` }
  })
  return (
    <View
      style={[styles.wrap, { height }]}
      onLayout={onLayout}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      // The picture moves the nap's length too: tap where you'd wake, or drag along it.
      onStartShouldSetResponder={() => Boolean(onSeek)}
      onMoveShouldSetResponder={() => Boolean(onSeek)}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => {
        last.current = null
        seek(e.nativeEvent.locationX)
      }}
      onResponderMove={(e) => seek(e.nativeEvent.locationX)}
    >
      {w > 0 ? (
        <>
          <Svg width={w} height={height} pointerEvents="none">
            <Path d={`M${xOf(DEEP.from)} 4H${xOf(DEEP.to)}V${height - 4}H${xOf(DEEP.from)}Z`} fill={NAP_GROGGY} fillOpacity={0.07} />
            <AnimatedPath animatedProps={line} stroke="#FFFFFF" strokeOpacity={0.16} strokeWidth={1} strokeDasharray="3 4" />
            <AnimatedPath animatedProps={dimProps} fill="#FFFFFF" fillOpacity={0.13} />
            {/* One layer per colour, and only the one for this length has a shape: a colour
                changed as an animated prop didn't take (the lit bars stayed brass). */}
            <KindLayer bars={bars} kind="fresh" color={NAP_FRESH} />
            <KindLayer bars={bars} kind="groggy" color={NAP_GROGGY} />
            <KindLayer bars={bars} kind="full" color={NAP_FULL} />
          </Svg>
          <Text style={[styles.napLabel, { left: PAD_X, top: 4 }]}>{labels.awake}</Text>
          <Text style={[styles.napLabel, styles.deepLabel, { left: xOf(DEEP.from), width: xOf(DEEP.to) - xOf(DEEP.from), bottom: 2 }]}>{labels.deep}</Text>
        </>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
  },
  napLabel: {
    position: 'absolute',
    fontSize: 11.5,
    color: '#808896',
  },
  deepLabel: {
    textAlign: 'center',
    color: NAP_GROGGY,
    opacity: 0.8,
  },
})
