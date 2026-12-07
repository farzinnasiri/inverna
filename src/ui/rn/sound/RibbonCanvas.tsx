/**
 * The sound ribbon on Play: a few strands of light across the screen that
 * move with the sound playing. A brass strand at the heart, the scene's
 * colour either side.
 *
 * Default export so the web build can load it after CanvasKit is ready.
 */
import { memo, useEffect, useMemo } from 'react'
import { BlurMask, Canvas, Group, LinearGradient, Path, vec, usePathValue, type SkPathBuilder } from '@shopify/react-native-skia'
import { Easing, ReduceMotion, useAnimatedReaction, useDerivedValue, useSharedValue, withTiming } from 'react-native-reanimated'
import { rgba } from '@/core/color'
import { useAmbientTime } from '../ambientClock'

export interface RibbonProps {
  width: number
  height: number
  playing: boolean
  animate: boolean
  /** 0..1: how much the sound moves. */
  motion: number
  breathHz: number
  /** Scene colour (hex) for the outer strands, and the brass for the heart. */
  tint: string
  accent: string
  /** Empty space above and below the waves so their glow isn't clipped at the canvas edge. */
  pad?: number
}

const STRANDS = 5
const STEP = 6
const FADE_POS = [0, 0.18, 0.5, 0.82, 1]

function buildStrand(b: SkPathBuilder, k: number, w: number, h: number, pad: number, phase: number, level: number, motion: number): void {
  'worklet'
  const mid = h / 2
  const band = h - pad * 2
  const spread = (k - (STRANDS - 1) / 2) * (1.4 + 2 * level)
  const amp = band * (0.03 + (0.12 + 0.08 * motion) * level)
  for (let x = 0; x <= w + STEP; x += STEP) {
    const u = x / w
    const env = Math.sin(Math.PI * Math.min(1, Math.max(0, u)))
    const wave =
      Math.sin(u * Math.PI * 2 * 1.1 + phase + k * 0.35) +
      0.45 * Math.sin(u * Math.PI * 2 * 2.6 - phase * 0.7 + k * 0.6) +
      0.2 * Math.sin(u * Math.PI * 2 * 4.3 + phase * 1.3)
    const y = mid + spread * env + wave * amp * env
    if (x === 0) b.moveTo(x, y)
    else b.lineTo(x, y)
  }
}

function RibbonCanvasView({ width, height, playing, animate, motion, breathHz, tint, accent, pad = 0 }: RibbonProps) {
  const phase = useSharedValue(0)
  const rate = useSharedValue(0)
  useEffect(() => {
    rate.set(Math.PI * 2 * Math.max(0.06, breathHz) * 2.2)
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
    level.set(withTiming(playing ? 1 : 0, { duration: 1400, easing: Easing.inOut(Easing.quad), reduceMotion: ReduceMotion.System }))
  }, [playing, level])

  // Batch matching outer strands (0+4 and 1+3) so 5 blur passes + 10 gradients collapse into 3 blur passes + 6 gradients.
  const outer = usePathValue((b) => {
    'worklet'
    buildStrand(b, 0, width, height, pad, phase.get(), level.get(), motion)
    buildStrand(b, 4, width, height, pad, phase.get(), level.get(), motion)
  })
  const inner = usePathValue((b) => {
    'worklet'
    buildStrand(b, 1, width, height, pad, phase.get(), level.get(), motion)
    buildStrand(b, 3, width, height, pad, phase.get(), level.get(), motion)
  })
  const heart = usePathValue((b) => {
    'worklet'
    buildStrand(b, 2, width, height, pad, phase.get(), level.get(), motion)
  })

  const glow = useDerivedValue(() => 0.12 + 0.55 * level.get())
  const line = useDerivedValue(() => 0.3 + 0.62 * level.get())
  const start = useMemo(() => vec(0, 0), [])
  const end = useMemo(() => vec(width, 0), [width])

  const bands = [
    { path: outer, color: tint, width: 0.8, alpha: 0.45 },
    { path: inner, color: tint, width: 1, alpha: 0.65 },
    { path: heart, color: accent, width: 1.5, alpha: 1 },
  ]
  const gradColors = (hex: string, a: number) => [rgba(hex, 0), rgba(hex, a * 0.7), rgba(hex, a), rgba(hex, a * 0.7), rgba(hex, 0)]

  return (
    <Canvas style={{ width, height }} pointerEvents="none">
      {bands.map((st, i) => (
        <Group key={i}>
          <Path path={st.path} style="stroke" strokeWidth={st.width * 4} opacity={glow}>
            <LinearGradient start={start} end={end} positions={FADE_POS} colors={gradColors(st.color, st.alpha * 0.8)} />
            <BlurMask blur={5} style="normal" />
          </Path>
          <Path path={st.path} style="stroke" strokeWidth={st.width} opacity={line} strokeJoin="round" strokeCap="round">
            <LinearGradient start={start} end={end} positions={FADE_POS} colors={gradColors(st.color, st.alpha)} />
          </Path>
        </Group>
      ))}
    </Canvas>
  )
}

export default memo(RibbonCanvasView)
