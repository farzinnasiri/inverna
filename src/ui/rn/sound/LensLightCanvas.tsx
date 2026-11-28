/**
 * The light inside and on the sound orb's glass, drawn in Skia. The glass
 * itself is native (GlassLens); this layer is only light:
 *
 * - three closed rings of light floating inside the ball. Each is a small
 *   harmonograph (a circle with two slow turning patterns on it) tilted in
 *   space and slowly precessing, seen from the front: so the rings sit off
 *   centre, cross each other, and crowd toward the rim like orbits seen from
 *   the side. The half of each ring nearer to you is drawn crisp and in front
 *   of the core; the far half is dimmer and softer, behind it. Every sound
 *   has its own patterns and tilts (`shape`), its layers set how far the
 *   rings swing (`motion`), and the breath rate sets their pace. Paused, they
 *   relax toward plain circles, stop turning and dim, which is how the orb
 *   shows it isn't playing.
 * - a warm core at the heart that swells and settles with the sound's breath,
 *   so the rings read as inside something;
 * - the rim, lit where the scene's light falls (top right) with a thin
 *   reflection just inside it, a bounce of the scene's colour opposite, and a
 *   faint edge all round, as thick glass is brighter at its edges;
 * - light pooling low inside the glass, in the scene's colour, and the glass
 *   darkening toward its edge.
 *
 * Each ring is drawn as a soft blurred pass for the glow and a fine line on
 * top, so it reads as light rather than ink.
 *
 * Default export so the web build can load it after CanvasKit is ready.
 */
import { useEffect } from 'react'
import {
  BlurMask,
  Canvas,
  Circle,
  Group,
  LinearGradient,
  Path,
  RadialGradient,
  SweepGradient,
  vec,
  usePathValue,
  type SkPathBuilder,
} from '@shopify/react-native-skia'
import {
  Easing,
  ReduceMotion,
  useAnimatedReaction,
  useDerivedValue,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import { useAmbientTime } from '../ambientClock'

export interface LensLightProps {
  size: number
  playing: boolean
  /** Whether it may animate at all (on screen, app active, motion allowed). */
  animate: boolean
  /** 0..1: how much the sound moves (its layers); sets the rings' swing. */
  motion: number
  /** Which pattern pair this sound draws (any integer). */
  shape: number
  /** Breath rate of the sound, Hz (about 0.1). */
  breathHz: number
  /** Scene colours (hex): the light on the rim, and the scene's own colour. */
  light: string
  bounce: string
  accent: string
}

/** Per sound: for each ring, the two pattern counts. Chosen to look calm and distinct. */
const SHAPES: readonly (readonly [number, number])[][] = [
  [[3, 5], [4, 6], [5, 7]],
  [[2, 5], [3, 4], [5, 6]],
  [[3, 4], [5, 3], [4, 7]],
  [[4, 5], [2, 6], [6, 5]],
  [[3, 6], [4, 3], [5, 4]],
  [[2, 3], [4, 5], [6, 4]],
]
/** Ring radius and its offset from the centre along its own axis (fractions of the orb's size). */
const RADIUS = [0.4, 0.37, 0.33] as const
const OFFSET = [0.03, 0.07, 0.12] as const
/** How far each ring leans away from facing you (radians), and how fast it precesses. */
const TILT = [0.78, 0.98, 0.62] as const
const AZIMUTH = [0.4, 2.5, 4.5] as const
const PRECESS = [0.1, -0.075, 0.055] as const
/** How fast each ring's pattern turns along it. */
const SPIN = [0.42, -0.3, 0.2] as const
const STEPS = 120

function rgba(hex: string, a: number): string {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`
}

/** The ring's lean in space: its tilt and where it points right now. */
function ringAxis(k: number, phase: number, tilt: number, azimuth: number) {
  'worklet'
  const az = azimuth + phase * PRECESS[k]!
  return { st: Math.sin(tilt), ct: Math.cos(tilt), sa: Math.sin(az), ca: Math.cos(az) }
}

/**
 * The ring's nearest and farthest points on screen. A ring is flat, so its
 * depth changes evenly across the screen between these two: a straight
 * gradient between them fades it from near to far.
 */
function ringDepthEnds(k: number, size: number, phase: number, tilt: number, azimuth: number) {
  'worklet'
  const { st, ct, sa, ca } = ringAxis(k, phase, tilt, azimuth)
  const c = size / 2
  const d = OFFSET[k]! * size
  const r = RADIUS[k]! * size
  const x = c + st * ca * d
  const y = c + st * sa * d
  return { near: vec(x - ct * ca * r, y - ct * sa * r), far: vec(x + ct * ca * r, y + ct * sa * r) }
}

/** One ring, as seen from the front. */
function buildRing(
  b: SkPathBuilder,
  k: number,
  size: number,
  phase: number,
  level: number,
  motion: number,
  n: number,
  m: number,
  tilt: number,
  azimuth: number,
): void {
  'worklet'
  const c = size / 2
  const base = RADIUS[k]! * size
  // Swing relative to the ring's own size. Gentler than a flat ring's: seen at
  // an angle, any wobble is exaggerated, and the turning in space is the motion.
  const swing = 0.008 + (0.012 + 0.016 * motion) * level
  const ph = phase * SPIN[k]!
  const breathe = 1 + 0.018 * Math.sin(phase * 0.5 - k * 0.7) * level
  // The ring's axis, and two directions across its plane (z points at you).
  const { st, ct, sa, ca } = ringAxis(k, phase, tilt, azimuth)
  const d = OFFSET[k]! * size
  const ox = st * ca * d
  const oy = st * sa * d
  for (let i = 0; i <= STEPS; i++) {
    const th = (i / STEPS) * Math.PI * 2
    // Two slow turning harmonics on the radius: always a smooth closed curve.
    const r = base * breathe * (1 + swing * Math.sin(n * th + ph) + swing * 0.5 * Math.sin(m * th - ph * 1.3 + k))
    const u = Math.cos(th) * r
    const v = Math.sin(th) * r
    const x = c + ox + ct * ca * u - sa * v
    const y = c + oy + ct * sa * u + ca * v
    if (i === 0) b.moveTo(x, y)
    else b.lineTo(x, y)
  }
  b.close()
}

export default function LensLightCanvas({ size, playing, animate, motion, shape, breathHz, light, bounce, accent }: LensLightProps) {
  const c = size / 2
  const which = ((shape % SHAPES.length) + SHAPES.length) % SHAPES.length
  const pair = SHAPES[which]!
  // Each sound also leans its rings its own way.
  const lean = ((shape % 7) + 7) % 7
  const tilts = TILT.map((t, k) => t + 0.12 * Math.sin(lean * 1.7 + k * 2.1))
  const azimuths = AZIMUTH.map((a) => a + lean * 0.9 + which * 0.35)

  // The clock only runs while playing and visible; paused, everything rests.
  // Steps on the shared ambient clock (30 fps), only while playing and visible.
  const phase = useSharedValue(0)
  const rate = useSharedValue(0)
  useEffect(() => {
    rate.set(Math.PI * 2 * Math.max(0.06, breathHz) * 1.6)
  }, [breathHz, rate])
  const time = useAmbientTime(animate && playing)
  useAnimatedReaction(
    () => time.get(),
    (t, prev) => {
      if (prev !== null) phase.set(phase.get() + (t - prev) * rate.get())
    },
  )

  const level = useSharedValue(playing ? 1 : 0)
  useEffect(() => {
    level.set(withTiming(playing ? 1 : 0, { duration: 1100, easing: Easing.inOut(Easing.quad), reduceMotion: ReduceMotion.System }))
  }, [playing, level])

  const ring0 = usePathValue((b) => {
    'worklet'
    buildRing(b, 0, size, phase.get(), level.get(), motion, pair[0]![0], pair[0]![1], tilts[0]!, azimuths[0]!)
  })
  const ends0 = useDerivedValue(() => ringDepthEnds(0, size, phase.get(), tilts[0]!, azimuths[0]!))
  const near0 = useDerivedValue(() => ends0.get().near)
  const far0 = useDerivedValue(() => ends0.get().far)
  const ring1 = usePathValue((b) => {
    'worklet'
    buildRing(b, 1, size, phase.get(), level.get(), motion, pair[1]![0], pair[1]![1], tilts[1]!, azimuths[1]!)
  })
  const ends1 = useDerivedValue(() => ringDepthEnds(1, size, phase.get(), tilts[1]!, azimuths[1]!))
  const near1 = useDerivedValue(() => ends1.get().near)
  const far1 = useDerivedValue(() => ends1.get().far)
  const ring2 = usePathValue((b) => {
    'worklet'
    buildRing(b, 2, size, phase.get(), level.get(), motion, pair[2]![0], pair[2]![1], tilts[2]!, azimuths[2]!)
  })
  const ends2 = useDerivedValue(() => ringDepthEnds(2, size, phase.get(), tilts[2]!, azimuths[2]!))
  const near2 = useDerivedValue(() => ends2.get().near)
  const far2 = useDerivedValue(() => ends2.get().far)

  const glow = useDerivedValue(() => 0.16 + 0.34 * level.get())
  const line = useDerivedValue(() => 0.32 + 0.6 * level.get())
  const pool = useDerivedValue(() => 0.35 + 0.65 * level.get())
  const keyLight = useDerivedValue(() => 0.88 + 0.12 * Math.sin(phase.get() * 0.5))
  // The core breathes at the sound's breath rate (phase runs 1.6x the breath).
  const core = useDerivedValue(() => 0.18 + level.get() * (0.5 + 0.32 * Math.sin(phase.get() / 1.6)))

  // The outer ring is the farthest and softest; brass in the middle is the focus.
  // Each ring fades from its near side (`hi`) to its far side (`lo`).
  const rings = [
    { path: ring2, near: near2, far: far2, hue: light, line: 0.5, glow: 0.4, width: 1, blur: 8 },
    { path: ring1, near: near1, far: far1, hue: accent, line: 0.95, glow: 0.65, width: 1.5, blur: 5 },
    { path: ring0, near: near0, far: far0, hue: light, line: 0.62, glow: 0.45, width: 1, blur: 4 },
  ]
  const FAR = 0.18

  return (
    <Canvas style={{ width: size, height: size }} pointerEvents="none">
      {/* Thick glass darkens toward its edge: under the light, so the rings stay clear. */}
      <Circle cx={c} cy={c} r={c}>
        <RadialGradient
          c={vec(c, c)}
          r={c}
          positions={[0, 0.7, 0.9, 1]}
          colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.26)', 'rgba(0,0,0,0.46)']}
        />
      </Circle>

      {/* Light gathered on the lower-left inner wall, in the scene's colour. */}
      <Group opacity={pool}>
        <Circle cx={c} cy={c} r={c - 1}>
          <RadialGradient c={vec(size * 0.3, size * 0.76)} r={size * 0.3} colors={[rgba(bounce, 0.2), rgba(bounce, 0)]} />
        </Circle>
      </Group>

      {/* The warm heart, low and soft so the icon on top stays clear. */}
      <Group opacity={core} blendMode="plus">
        <Circle cx={c} cy={c + size * 0.02} r={size * 0.26}>
          <RadialGradient
            c={vec(c, c + size * 0.02)}
            r={size * 0.26}
            positions={[0, 0.3, 1]}
            colors={[rgba(accent, 0.4), rgba(accent, 0.16), rgba(accent, 0)]}
          />
        </Circle>
      </Group>

      {/* The rings, as light: a soft additive glow, then a fine line, both
          bright on the side nearer to you and fading toward the far side. */}
      {rings.map((r, i) => (
        <Group key={i}>
          <Path path={r.path} style="stroke" strokeWidth={r.width * 4} opacity={glow} blendMode="plus">
            <LinearGradient start={r.near} end={r.far} colors={[rgba(r.hue, r.glow), rgba(r.hue, r.glow * FAR)]} />
            <BlurMask blur={r.blur} style="normal" />
          </Path>
          <Path path={r.path} style="stroke" strokeWidth={r.width} opacity={line} strokeJoin="round">
            <LinearGradient start={r.near} end={r.far} colors={[rgba(r.hue, r.line), rgba(r.hue, r.line * FAR)]} />
          </Path>
        </Group>
      ))}

      {/* Thick glass catches a little light all the way round its edge. */}
      <Circle cx={c} cy={c} r={c - 2} style="stroke" strokeWidth={3} color={rgba(light, 0.1)} opacity={pool} blendMode="plus">
        <BlurMask blur={3} style="normal" />
      </Circle>

      {/* The rim: no line all round. Light catches it at half past one, softly
          blooming, with a wider faint reflection just inside; the scene's
          colour catches the opposite edge. */}
      <Group opacity={keyLight}>
        <Circle cx={c} cy={c} r={c - 1.2} style="stroke" strokeWidth={4.5} blendMode="plus">
          <SweepGradient
            c={vec(c, c)}
            positions={[0, 0.06, 0.74, 0.87, 0.96, 1]}
            colors={[rgba(light, 0.12), rgba(light, 0), rgba(light, 0), rgba(light, 0.4), rgba(light, 0.16), rgba(light, 0.12)]}
          />
          <BlurMask blur={4} style="normal" />
        </Circle>
        <Circle cx={c} cy={c} r={c - 0.9} style="stroke" strokeWidth={1}>
          <SweepGradient
            c={vec(c, c)}
            positions={[0, 0.06, 0.74, 0.87, 0.96, 1]}
            colors={[rgba(light, 0.3), rgba(light, 0), rgba(light, 0), rgba(light, 0.95), rgba(light, 0.45), rgba(light, 0.3)]}
          />
        </Circle>
        <Circle cx={c} cy={c} r={c - size * 0.034} style="stroke" strokeWidth={3.2}>
          <SweepGradient
            c={vec(c, c)}
            positions={[0, 0.76, 0.87, 0.97, 1]}
            colors={[rgba(light, 0), rgba(light, 0), rgba(light, 0.18), rgba(light, 0), rgba(light, 0)]}
          />
          <BlurMask blur={3.5} style="normal" />
        </Circle>
      </Group>
      <Circle cx={c} cy={c} r={c - 1.5} style="stroke" strokeWidth={2.4} opacity={pool}>
        <SweepGradient
          c={vec(c, c)}
          positions={[0, 0.26, 0.37, 0.48, 1]}
          colors={[rgba(bounce, 0), rgba(bounce, 0), rgba(bounce, 0.45), rgba(bounce, 0), rgba(bounce, 0)]}
        />
        <BlurMask blur={2} style="normal" />
      </Circle>
    </Canvas>
  )
}
