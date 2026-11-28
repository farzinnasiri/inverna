/**
 * The Lanterns tower on one Skia canvas.
 *
 * - The floor being lit: every pipe is drawn dark, and light is drawn over
 *   it as it flows, at one steady speed: in through one pipe to the middle of
 *   a piece, then out through the others, piece after piece from the source.
 *   A lantern lights as the light reaches it: it fills from the middle and a
 *   ring of light leaves it.
 * - Every other floor (lit ones below, the next one above) is drawn as a few
 *   whole paths, not piece by piece, so the tower costs little to draw.
 * - A landing's light is one colour everywhere, and every stroke is a solid
 *   colour drawn with "lighten", so where pipes meet nothing doubles, beads
 *   or seams.
 */
import { memo, useEffect, useMemo, useRef } from 'react'
import { Canvas, Circle, Group, Path, Skia, type SkPath } from '@shopify/react-native-skia'
import {
  Easing,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import { piecePaths } from './lanternGeometry'

/** The colours of one landing's light. */
export interface LanternLook {
  dark: string
  ghost: string
  lit: string
  glow: string
  core: string
}

export interface ActivePiece {
  key: string
  x: number
  y: number
  base: number
  turns: number
  /** Port the light enters by (in the piece's turned frame), or null when dark. */
  enter: number | null
  /** Wait before the light reaches this piece (ms); null when it was already lit. */
  delay: number | null
}

export interface StaticFloor {
  key: string
  alpha: number
  /** Lit floors below glow in their landing's light; the next floor waits dark. */
  lit: boolean
  look: LanternLook
  pieces: { x: number; y: number; base: number; turns: number }[]
}

export interface TowerSocket {
  key: string
  x: number
  y: number
  lit: boolean
  look: LanternLook
}

export interface LanternsCanvasProps {
  width: number
  height: number
  cell: number
  gridX: number
  cameraY: SharedValue<number>
  active: ActivePiece[]
  activeLook: LanternLook
  floors: StaticFloor[]
  sockets: TowerSocket[]
  /** ms for light to cross one piece. */
  stepMs: number
  calmness: number
  reduced: boolean
}

const cache = new Map<string, SkPath>()
function pathOf(d: string): SkPath {
  let p = cache.get(d)
  if (!p) {
    p = Skia.Path.MakeFromSVGString(d) ?? Skia.Path.Make()
    cache.set(d, p)
  }
  return p
}

const LINE = 3.4
const HALO = 9
const CORE = 1.2
const LANTERN_R = 9
const BLACK = '#000000'

const Piece = memo(function Piece({
  x,
  y,
  base,
  turns,
  enter,
  delay,
  look,
  cell,
  stepMs,
  calmness,
  reduced,
}: Omit<ActivePiece, 'key'> & { look: LanternLook; cell: number; stepMs: number; calmness: number; reduced: boolean }) {
  const enterLocal = enter === null ? -1 : (enter - turns + 4) % 4
  const paths = useMemo(() => piecePaths(base, enterLocal), [base, enterLocal])
  const inPath = pathOf(paths.in)
  const outPaths = paths.out.map(pathOf)
  const lit = enter !== null

  // Turning: a stiff spring, softer when sleepy.
  const angle = useSharedValue(turns * 90)
  const target = useRef(turns * 90)
  const prev = useRef(turns)
  useEffect(() => {
    const delta = (turns - prev.current + 4) % 4
    if (delta === 0) return
    prev.current = turns
    target.current += delta * 90
    angle.set(
      reduced
        ? target.current
        : withSpring(target.current, { stiffness: Math.round(290 - calmness * 115), damping: Math.round(18 + calmness * 16), mass: 0.72 }),
    )
  }, [turns, calmness, reduced, angle])

  // Light: 0 dark, 1 at the middle, 2 out through every pipe. A lantern: `ignite` fills it, `ring` leaves it.
  const flow = useSharedValue(lit ? 2 : 0)
  const ignite = useSharedValue(lit ? 1 : 0)
  const ring = useSharedValue(1)
  useEffect(() => {
    if (!lit) {
      flow.set(reduced ? 0 : withTiming(0, { duration: 160 }))
      ignite.set(reduced ? 0 : withTiming(0, { duration: 160 }))
      return
    }
    if (delay === null || reduced) {
      flow.set(2)
      ignite.set(1)
      return
    }
    flow.set(0)
    flow.set(withDelay(delay, withTiming(2, { duration: stepMs, easing: Easing.linear })))
    if (paths.lantern) {
      const arrive = delay + stepMs / 2
      ignite.set(0)
      ignite.set(withDelay(arrive, withTiming(1, { duration: 260, easing: Easing.out(Easing.cubic) })))
      ring.set(0)
      ring.set(withDelay(arrive, withTiming(1, { duration: 1200, easing: Easing.out(Easing.quad) })))
    }
  }, [lit, delay, enter, stepMs, reduced, paths.lantern, flow, ignite, ring])

  const s = cell / 64
  const transform = useDerivedValue(() => [{ translateX: x }, { translateY: y }, { rotate: (angle.get() * Math.PI) / 180 }, { scale: s }], [x, y, s])
  const bend = paths.out.length === 0 && !paths.lantern
  const inEnd = useDerivedValue(() => (bend ? flow.get() / 2 : Math.min(1, flow.get())))
  const outEnd = useDerivedValue(() => Math.max(0, flow.get() - 1))
  const fillR = useDerivedValue(() => (LANTERN_R + LINE / 2) * ignite.get())
  // Fade by opacity, never from black: over the room behind the canvas, black would show.
  const ringR = useDerivedValue(() => LANTERN_R * (1.1 + 2.2 * ring.get()))
  const ringOpacity = useDerivedValue(() => 1 - ring.get())
  const coreR = useDerivedValue(() => LANTERN_R * 0.42 * ignite.get())

  return (
    <Group transform={transform}>
      <Path path={inPath} style="stroke" strokeWidth={LINE} strokeCap="round" color={look.dark} blendMode="lighten" />
      {outPaths.map((p, i) => (
        <Path key={i} path={p} style="stroke" strokeWidth={LINE} strokeCap="round" color={look.dark} blendMode="lighten" />
      ))}
      {lit ? (
        <>
          {[
            [HALO, look.glow],
            [LINE, look.lit],
            [CORE, look.core],
          ].map(([w, c]) => (
            <Group key={String(w)}>
              <Path path={inPath} style="stroke" strokeWidth={w as number} strokeCap="round" color={c as string} blendMode="lighten" end={inEnd} />
              {outPaths.map((p, i) => (
                <Path key={i} path={p} style="stroke" strokeWidth={w as number} strokeCap="round" color={c as string} blendMode="lighten" end={outEnd} />
              ))}
            </Group>
          ))}
        </>
      ) : null}
      {paths.lantern ? (
        <>
          {lit ? <Circle cx={0} cy={0} r={LANTERN_R * 2.2} color={look.glow} opacity={ignite} blendMode="lighten" /> : null}
          <Circle cx={0} cy={0} r={LANTERN_R} color={BLACK} />
          <Circle cx={0} cy={0} r={LANTERN_R} style="stroke" strokeWidth={LINE} color={look.dark} />
          {lit ? (
            <>
              <Circle cx={0} cy={0} r={fillR} color={look.lit} />
              <Circle cx={0} cy={0} r={coreR} color={look.core} blendMode="lighten" />
              <Circle cx={0} cy={0} r={ringR} style="stroke" strokeWidth={1.6} color={look.core} opacity={ringOpacity} blendMode="lighten" />
            </>
          ) : null}
        </>
      ) : null}
    </Group>
  )
})

/** A whole floor as a few paths: all its pipes as one, its lanterns as a list. */
const Floor = memo(function Floor({ floor, cell }: { floor: StaticFloor; cell: number }) {
  const { pipes, lanterns } = useMemo(() => {
    const b = Skia.PathBuilder.Make()
    const lamps: { x: number; y: number }[] = []
    for (const p of floor.pieces) {
      const paths = piecePaths(p.base, -1)
      const m = Skia.Matrix()
      m.translate(p.x, p.y)
      m.rotate((p.turns * Math.PI) / 2)
      m.scale(cell / 64, cell / 64)
      b.addPath(pathOf(paths.in), m)
      for (const d of paths.out) b.addPath(pathOf(d), m)
      if (paths.lantern) lamps.push({ x: p.x, y: p.y })
    }
    return { pipes: b.build(), lanterns: lamps }
  }, [floor.pieces, cell])
  const opacity = useSharedValue(floor.alpha)
  useEffect(() => {
    opacity.set(withTiming(floor.alpha, { duration: 900, easing: Easing.out(Easing.quad) }))
  }, [floor.alpha, opacity])
  const s = cell / 64
  const { look } = floor
  return (
    <Group opacity={opacity}>
      {floor.lit ? (
        <>
          <Path path={pipes} style="stroke" strokeWidth={HALO * s} strokeCap="round" color={look.glow} blendMode="lighten" />
          <Path path={pipes} style="stroke" strokeWidth={LINE * s} strokeCap="round" color={look.lit} blendMode="lighten" />
          <Path path={pipes} style="stroke" strokeWidth={CORE * s} strokeCap="round" color={look.core} blendMode="lighten" />
        </>
      ) : (
        <Path path={pipes} style="stroke" strokeWidth={LINE * s} strokeCap="round" color={look.ghost} blendMode="lighten" />
      )}
      {lanterns.map((l, i) => (
        <Group key={i}>
          {floor.lit ? <Circle cx={l.x} cy={l.y} r={LANTERN_R * 2.2 * s} color={look.glow} blendMode="lighten" /> : null}
          <Circle cx={l.x} cy={l.y} r={(LANTERN_R + LINE / 2) * s} color={floor.lit ? look.lit : BLACK} />
          {floor.lit ? (
            <Circle cx={l.x} cy={l.y} r={LANTERN_R * 0.42 * s} color={look.core} />
          ) : (
            <Circle cx={l.x} cy={l.y} r={LANTERN_R * s} style="stroke" strokeWidth={LINE * s} color={look.ghost} />
          )}
        </Group>
      ))}
    </Group>
  )
})

/** A source lantern between floors: the light the floor above starts from. */
function Socket({ socket, r, line }: { socket: TowerSocket; r: number; line: number }) {
  const on = useSharedValue(socket.lit ? 1 : 0)
  useEffect(() => {
    on.set(withTiming(socket.lit ? 1 : 0, { duration: 700, easing: Easing.out(Easing.cubic) }))
  }, [socket.lit, on])
  const { look } = socket
  return (
    <Group>
      <Circle cx={socket.x} cy={socket.y} r={r * 2.4} color={look.glow} opacity={on} blendMode="lighten" />
      <Circle cx={socket.x} cy={socket.y} r={r} color={BLACK} />
      <Circle cx={socket.x} cy={socket.y} r={r} color={look.lit} opacity={on} />
      <Circle cx={socket.x} cy={socket.y} r={r} style="stroke" strokeWidth={line} color={look.lit} />
      <Circle cx={socket.x} cy={socket.y} r={r * 0.42} color={look.core} opacity={on} blendMode="lighten" />
    </Group>
  )
}

export default function LanternsCanvas({
  width,
  height,
  cell,
  gridX,
  cameraY,
  active,
  activeLook,
  floors,
  sockets,
  stepMs,
  calmness,
  reduced,
}: LanternsCanvasProps) {
  const camera = useDerivedValue(() => [{ translateX: gridX }, { translateY: cameraY.get() }], [gridX])
  const s = cell / 64
  return (
    <Canvas style={{ width, height }}>
      <Group transform={camera}>
        {floors.map((f) => (
          <Floor key={f.key} floor={f} cell={cell} />
        ))}
        {active.map(({ key, ...p }) => (
          <Piece key={key} {...p} look={activeLook} cell={cell} stepMs={stepMs} calmness={calmness} reduced={reduced} />
        ))}
        {sockets.map((sk) => (
          <Socket key={sk.key} socket={sk} r={LANTERN_R * 1.15 * s} line={LINE * s} />
        ))}
      </Group>
    </Canvas>
  )
}
