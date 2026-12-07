/**
 * The light inside and on the sound orb's glass, drawn in Skia.
 * Default export so the web build can load it after CanvasKit is ready.
 */
import { memo, useEffect, useMemo } from 'react'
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
  type SharedValue,
} from 'react-native-reanimated'
import { rgba } from '@/core/color'
import { useAmbientTime } from '../ambientClock'

export interface LensLightProps {
  size: number
  playing: boolean
  animate: boolean
  motion: number
  shape: number
  breathHz: number
  light: string
  bounce: string
  accent: string
}

const SHAPES: readonly (readonly [number, number])[][] = [
  [[3, 5], [4, 6], [5, 7]],
  [[2, 5], [3, 4], [5, 6]],
  [[3, 4], [5, 3], [4, 7]],
  [[4, 5], [2, 6], [6, 5]],
  [[3, 6], [4, 3], [5, 4]],
  [[2, 3], [4, 5], [6, 4]],
]
const RADIUS = [0.4, 0.37, 0.33] as const
const OFFSET = [0.03, 0.07, 0.12] as const
const TILT = [0.78, 0.98, 0.62] as const
const AZIMUTH = [0.4, 2.5, 4.5] as const
const PRECESS = [0.1, -0.075, 0.055] as const
const SPIN = [0.42, -0.3, 0.2] as const
const STEPS = 72
const FAR = 0.18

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
  const swing = 0.008 + (0.012 + 0.016 * motion) * level
  const ph = phase * SPIN[k]!
  const breathe = 1 + 0.018 * Math.sin(phase * 0.5 - k * 0.7) * level
  const az = azimuth + phase * PRECESS[k]!
  const st = Math.sin(tilt)
  const ct = Math.cos(tilt)
  const sa = Math.sin(az)
  const ca = Math.cos(az)
  const d = OFFSET[k]! * size
  const ox = st * ca * d
  const oy = st * sa * d
  for (let i = 0; i <= STEPS; i++) {
    const th = (i / STEPS) * Math.PI * 2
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

function RingLayer({
  k,
  size,
  phase,
  level,
  motion,
  n,
  m,
  tilt,
  azimuth,
  hue,
  lineAlpha,
  glowAlpha,
  strokeWidth,
  blur,
  glow,
  line,
}: {
  k: number
  size: number
  phase: SharedValue<number>
  level: SharedValue<number>
  motion: number
  n: number
  m: number
  tilt: number
  azimuth: number
  hue: string
  lineAlpha: number
  glowAlpha: number
  strokeWidth: number
  blur: number
  glow: SharedValue<number>
  line: SharedValue<number>
}) {
  const path = usePathValue((b) => {
    'worklet'
    buildRing(b, k, size, phase.get(), level.get(), motion, n, m, tilt, azimuth)
  })
  const near = useDerivedValue(() => {
    const az = azimuth + phase.get() * PRECESS[k]!
    const st = Math.sin(tilt)
    const ct = Math.cos(tilt)
    const sa = Math.sin(az)
    const ca = Math.cos(az)
    const c = size / 2
    const d = OFFSET[k]! * size
    const r = RADIUS[k]! * size
    return vec(c + st * ca * d - ct * ca * r, c + st * sa * d - ct * sa * r)
  })
  const far = useDerivedValue(() => {
    const az = azimuth + phase.get() * PRECESS[k]!
    const st = Math.sin(tilt)
    const ct = Math.cos(tilt)
    const sa = Math.sin(az)
    const ca = Math.cos(az)
    const c = size / 2
    const d = OFFSET[k]! * size
    const r = RADIUS[k]! * size
    return vec(c + st * ca * d + ct * ca * r, c + st * sa * d + ct * sa * r)
  })
  const glowColors = useMemo(() => [rgba(hue, glowAlpha), rgba(hue, glowAlpha * FAR)], [hue, glowAlpha])
  const lineColors = useMemo(() => [rgba(hue, lineAlpha), rgba(hue, lineAlpha * FAR)], [hue, lineAlpha])

  return (
    <Group>
      <Path path={path} style="stroke" strokeWidth={strokeWidth * 4} opacity={glow} blendMode="plus">
        <LinearGradient start={near} end={far} colors={glowColors} />
        <BlurMask blur={blur} style="normal" />
      </Path>
      <Path path={path} style="stroke" strokeWidth={strokeWidth} opacity={line} strokeJoin="round">
        <LinearGradient start={near} end={far} colors={lineColors} />
      </Path>
    </Group>
  )
}

function LensLightCanvasView({ size, playing, animate, motion, shape, breathHz, light, bounce, accent }: LensLightProps) {
  const c = size / 2
  const which = ((shape % SHAPES.length) + SHAPES.length) % SHAPES.length
  const pair = SHAPES[which]!
  const lean = ((shape % 7) + 7) % 7
  const { tilts, azimuths } = useMemo(
    () => ({
      tilts: TILT.map((t, k) => t + 0.12 * Math.sin(lean * 1.7 + k * 2.1)),
      azimuths: AZIMUTH.map((a) => a + lean * 0.9 + which * 0.35),
    }),
    [lean, which],
  )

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

  const glow = useDerivedValue(() => 0.16 + 0.34 * level.get())
  const line = useDerivedValue(() => 0.32 + 0.6 * level.get())
  const pool = useDerivedValue(() => 0.35 + 0.65 * level.get())
  const keyLight = useDerivedValue(() => 0.88 + 0.12 * Math.sin(phase.get() * 0.5))
  const core = useDerivedValue(() => 0.18 + level.get() * (0.5 + 0.32 * Math.sin(phase.get() / 1.6)))
  const center = useMemo(() => vec(c, c), [c])
  const poolC = useMemo(() => vec(size * 0.3, size * 0.76), [size])
  const coreC = useMemo(() => vec(c, c + size * 0.02), [c, size])

  const ringSpecs = [
    { k: 2, hue: light, lineAlpha: 0.5, glowAlpha: 0.4, strokeWidth: 1, blur: 8 },
    { k: 1, hue: accent, lineAlpha: 0.95, glowAlpha: 0.65, strokeWidth: 1.5, blur: 5 },
    { k: 0, hue: light, lineAlpha: 0.62, glowAlpha: 0.45, strokeWidth: 1, blur: 4 },
  ] as const

  return (
    <Canvas style={{ width: size, height: size }} pointerEvents="none">
      <Circle cx={c} cy={c} r={c}>
        <RadialGradient
          c={center}
          r={c}
          positions={[0, 0.7, 0.9, 1]}
          colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.26)', 'rgba(0,0,0,0.46)']}
        />
      </Circle>

      <Group opacity={pool}>
        <Circle cx={c} cy={c} r={c - 1}>
          <RadialGradient c={poolC} r={size * 0.3} colors={[rgba(bounce, 0.2), rgba(bounce, 0)]} />
        </Circle>
      </Group>

      <Group opacity={core} blendMode="plus">
        <Circle cx={c} cy={c + size * 0.02} r={size * 0.26}>
          <RadialGradient
            c={coreC}
            r={size * 0.26}
            positions={[0, 0.3, 1]}
            colors={[rgba(accent, 0.4), rgba(accent, 0.16), rgba(accent, 0)]}
          />
        </Circle>
      </Group>

      {ringSpecs.map((r) => (
        <RingLayer
          key={r.k}
          k={r.k}
          size={size}
          phase={phase}
          level={level}
          motion={motion}
          n={pair[r.k]![0]}
          m={pair[r.k]![1]}
          tilt={tilts[r.k]!}
          azimuth={azimuths[r.k]!}
          hue={r.hue}
          lineAlpha={r.lineAlpha}
          glowAlpha={r.glowAlpha}
          strokeWidth={r.strokeWidth}
          blur={r.blur}
          glow={glow}
          line={line}
        />
      ))}

      <Circle cx={c} cy={c} r={c - 2} style="stroke" strokeWidth={3} color={rgba(light, 0.1)} opacity={pool} blendMode="plus">
        <BlurMask blur={3} style="normal" />
      </Circle>

      <Group opacity={keyLight}>
        <Circle cx={c} cy={c} r={c - 1.2} style="stroke" strokeWidth={4.5} blendMode="plus">
          <SweepGradient
            c={center}
            positions={[0, 0.06, 0.74, 0.87, 0.96, 1]}
            colors={[rgba(light, 0.12), rgba(light, 0), rgba(light, 0), rgba(light, 0.4), rgba(light, 0.16), rgba(light, 0.12)]}
          />
          <BlurMask blur={4} style="normal" />
        </Circle>
        <Circle cx={c} cy={c} r={c - 0.9} style="stroke" strokeWidth={1}>
          <SweepGradient
            c={center}
            positions={[0, 0.06, 0.74, 0.87, 0.96, 1]}
            colors={[rgba(light, 0.3), rgba(light, 0), rgba(light, 0), rgba(light, 0.95), rgba(light, 0.45), rgba(light, 0.3)]}
          />
        </Circle>
        <Circle cx={c} cy={c} r={c - size * 0.034} style="stroke" strokeWidth={3.2}>
          <SweepGradient
            c={center}
            positions={[0, 0.76, 0.87, 0.97, 1]}
            colors={[rgba(light, 0), rgba(light, 0), rgba(light, 0.18), rgba(light, 0), rgba(light, 0)]}
          />
          <BlurMask blur={3.5} style="normal" />
        </Circle>
      </Group>
      <Circle cx={c} cy={c} r={c - 1.5} style="stroke" strokeWidth={2.4} opacity={pool}>
        <SweepGradient
          c={center}
          positions={[0, 0.26, 0.37, 0.48, 1]}
          colors={[rgba(bounce, 0), rgba(bounce, 0), rgba(bounce, 0.45), rgba(bounce, 0), rgba(bounce, 0)]}
        />
        <BlurMask blur={2} style="normal" />
      </Circle>
    </Canvas>
  )
}

export default memo(LensLightCanvasView)
