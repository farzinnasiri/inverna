/**
 * The Composer's picture of the sound: a row for every sound it can hold,
 * always in the same place, drawn the same way, like tracks in a mixer.
 * Steps on the shared ambient clock (30 fps) while open. Loudness changes glide.
 *
 * Default export so the web build can load it after CanvasKit is ready.
 */
import { memo, useEffect } from 'react'
import { Canvas, Path, usePathValue, type SkPathBuilder } from '@shopify/react-native-skia'
import { useAnimatedReaction, useDerivedValue, useSharedValue, type SharedValue } from 'react-native-reanimated'
import { rgba } from '@/core/color'
import { useAmbientTime } from '../ambientClock'

/** Row kinds, in LAYERS order, then chords and pulse. */
export const ROW_CHORDS = 7
export const ROW_PULSE = 8
export const ROW_COUNT = 9
export const ROW_H = 16
/** The picture's height: every row, always. */
export const SCOPE_H = ROW_COUNT * ROW_H

const ROW_INDICES = [0, 1, 2, 3, 4, 5, 6, ROW_CHORDS, ROW_PULSE] as const
const STEP = 3

export interface StudioScopeProps {
  width: number
  /** Loudness per kind, 0..1 (pulse: its strength). */
  levels: readonly number[]
  /** Colour per kind (hex). */
  colors: readonly string[]
  /** Pulse rate in Hz, 0 = off. */
  pulseHz: number
  /** Playing: full light; stopped: the same picture, dimmer and still. */
  playing: boolean
  animate: boolean
}

/** The line's shape for one kind at x (0..1), -1..1. Slow wiggles are low sounds, fast ones high. */
function shape(k: number, u: number, t: number, pulseHz: number): number {
  'worklet'
  const TAU = Math.PI * 2
  if (k === 0) return 0.6 * Math.sin(TAU * (u * 13 - t * 1.6)) + 0.4 * Math.sin(TAU * (u * 21 + t * 1.1) + 1.3)
  if (k === 1) {
    const swell = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(TAU * (u * 0.9 - t * 0.09)), 2)
    return swell * Math.sin(TAU * (u * 3.2 - t * 0.5))
  }
  if (k === 2) {
    const base = 0.75 * Math.sin(TAU * (u * 6 - t * 0.9)) * (0.8 + 0.2 * Math.sin(TAU * (t * 0.7 + u * 2)))
    const crackle = Math.pow(Math.max(0, Math.sin(TAU * (u * 2.3 + t * 0.37)) * Math.sin(TAU * (u * 5.1 - t * 0.53))), 6)
    return base + 0.9 * crackle * Math.sin(TAU * u * 22)
  }
  if (k === 3) return Math.sin(TAU * (u * 1.6 - t * 0.12) + 0.8 * Math.sin(TAU * t * 0.05))
  if (k === 4) return Math.sin(TAU * (u * 2 - t * 0.18))
  if (k === 5) return 0.7 * Math.sin(TAU * (u * 6 - t * 0.35)) + 0.3 * Math.sin(TAU * (u * 2 + t * 0.2))
  if (k === 6) return 0.55 * Math.sin(TAU * (u * 17 - t * 1.2)) + 0.45 * Math.sin(TAU * (u * 24 + t * 0.9))
  if (k === ROW_CHORDS) {
    return (
      0.3 *
      (Math.sin(TAU * (u * 3 - t * 0.2)) +
        Math.sin(TAU * (u * 3.6 - t * 0.23)) +
        Math.sin(TAU * (u * 4.5 - t * 0.17)) +
        Math.sin(TAU * (u * 5.4 - t * 0.26)))
    )
  }
  return Math.sin(TAU * (u * Math.max(1, pulseHz * 1.1) - t * 0.45))
}

function buildRow(
  b: SkPathBuilder,
  k: number,
  level: number,
  width: number,
  t: number,
  pulseHz: number,
  sway: number,
): void {
  'worklet'
  const mid = (k + 0.5) * ROW_H
  const amp = (ROW_H / 2 + 2) * (k === ROW_PULSE ? (level > 0 ? 0.45 + 0.4 * level : 0) : Math.pow(level, 0.75) * sway)
  // Silent / muted rows stay flat: 1 segment instead of ~120 trig evaluations per frame.
  if (amp < 0.12) {
    b.moveTo(0, mid)
    b.lineTo(width, mid)
    return
  }
  for (let x = 0; x <= width + STEP; x += STEP) {
    const u = x / width
    const env = Math.min(1, Math.sin(Math.PI * Math.min(1, Math.max(0, u))) * 3)
    const y = mid + shape(k, u, t, pulseHz) * amp * env
    if (x === 0) b.moveTo(x, y)
    else b.lineTo(x, y)
  }
}

function ScopeRow({
  k,
  width,
  color,
  cur,
  time,
  pulse,
  sway,
}: {
  k: number
  width: number
  color: string
  cur: SharedValue<number[]>
  time: SharedValue<number>
  pulse: SharedValue<number>
  sway: SharedValue<number>
}) {
  const path = usePathValue((b) => {
    'worklet'
    buildRow(b, k, cur.get()[k] ?? 0, width, time.get(), pulse.get(), k === ROW_PULSE ? 1 : sway.get())
  })
  return <Path path={path} style="stroke" strokeWidth={k >= ROW_CHORDS ? 1.8 : 1.5} strokeJoin="round" strokeCap="round" color={color} />
}

function StudioScopeCanvasView({ width, levels, colors, pulseHz, playing, animate }: StudioScopeProps) {
  const time = useAmbientTime(animate && playing)
  const target = useSharedValue<number[]>([...levels])
  const cur = useSharedValue<number[]>([...levels])
  const pulse = useSharedValue(pulseHz)
  const pulsePhase = useSharedValue(0)

  useEffect(() => {
    target.set([...levels])
    if (!(animate && playing)) cur.set([...levels])
  }, [levels, animate, playing, target, cur])
  useEffect(() => {
    pulse.set(pulseHz)
  }, [pulseHz, pulse])

  useAnimatedReaction(
    () => time.get(),
    (t, prev) => {
      if (prev === null) return
      const dt = Math.max(0, t - prev)
      const k = Math.min(1, dt * 7)
      const goal = target.get()
      const now = cur.get()
      let maxDiff = 0
      for (let i = 0; i < goal.length; i++) {
        const d = Math.abs((goal[i] ?? 0) - (now[i] ?? 0))
        if (d > maxDiff) maxDiff = d
      }
      // Avoid per-frame array allocation once smoothed levels have converged.
      if (maxDiff > 1e-4) {
        const next: number[] = []
        for (let i = 0; i < goal.length; i++) {
          const a = now[i] ?? 0
          next.push(a + ((goal[i] ?? 0) - a) * k)
        }
        cur.set(next)
      }
      pulsePhase.set(pulsePhase.get() + dt * Math.PI * 2 * pulse.get() * 0.1)
    },
  )

  // Computed once per frame rather than per row.
  const sway = useDerivedValue(() => {
    const strength = cur.get()[ROW_PULSE] ?? 0
    return pulse.get() > 0 ? 1 - 0.22 * strength * (0.5 + 0.5 * Math.sin(pulsePhase.get())) : 1
  })

  const alpha = playing ? 0.95 : 0.55

  return (
    <Canvas style={{ width, height: SCOPE_H }} pointerEvents="none">
      {ROW_INDICES.map((k) => (
        <ScopeRow
          key={k}
          k={k}
          width={width}
          color={rgba(colors[k] ?? '#ffffff', (levels[k] ?? 0) > 0.02 ? alpha : 0.16)}
          cur={cur}
          time={time}
          pulse={pulse}
          sway={sway}
        />
      ))}
    </Canvas>
  )
}

export default memo(StudioScopeCanvasView)
