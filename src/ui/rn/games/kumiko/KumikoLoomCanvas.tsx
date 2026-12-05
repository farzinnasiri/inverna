/**
 * The Kumiko loom, drawn on one Skia canvas.
 *
 * One canvas for the whole weave, not one picture per tile: tiles drawn as
 * separate views landed a fraction of a pixel apart, so every joint showed a
 * bead or a hairline gap, and a finished panel was swapped for a different
 * picture as it left. Here:
 * - Pieces you can turn are drawn in place, each turning on the UI thread.
 *   Every stroke is a solid colour drawn with "lighten" (the brighter colour
 *   wins), so where two pieces meet nothing doubles and nothing drawn later
 *   can cut what's under it: glows don't bead, and a neighbour's line end
 *   never covers the thin light core.
 * - Every other panel is one path per look, so its joints are continuous.
 * - A panel looks the same live and finished; leaving, it only dims.
 */
import { memo, useEffect, useMemo, useRef } from 'react'
import { Canvas, Group, LinearGradient, Path, Skia, vec, type SkPath } from '@shopify/react-native-skia'
import {
  Easing,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import { cored, glows, latticeBleed, W, widthOf, type Look, type LoomPalette, type PlacedStrand } from './loomGeometry'

export interface LivePiece {
  key: string
  /** Centre in loom pixels. */
  x: number
  y: number
  turns: number
  strands: { d: string; look: Look; flashDelay: number | null }[]
}

export interface LoomPanelData {
  key: string
  alpha: number
  /** Fade in from nothing when it first appears (a panel coming into view), instead of showing at once. */
  fadeIn?: boolean
  strands: PlacedStrand[]
}

/** One room's lattice, clipped to the room's panels (loom pixels). */
const CLEAR = 'rgba(0,0,0,0)'

export interface RoomLattice {
  key: string
  d: string
  y0: number
  y1: number
}

export interface KumikoLoomProps {
  width: number
  height: number
  cell: number
  gridX: number
  cameraY: SharedValue<number>
  zoom: SharedValue<number>
  palette: LoomPalette
  lattice: RoomLattice[]
  panels: LoomPanelData[]
  /** Faint canonical outline of the crest being woven, under the live pieces. */
  guide: LoomPanelData | null
  /** Light inside the active panel's closed loops: paths in 64-unit panel space, and where the panel starts. */
  shoji: { paths: string[]; top: number }
  live: LivePiece[]
  /** Strands in earlier panels that a closing loop runs through: they light with it. */
  echo: PlacedStrand[]
  flashKey: number
  calmness: number
  reduced: boolean
}

const QUARTER = Math.PI / 2
const pathCache = new Map<string, SkPath>()
function pathOf(d: string): SkPath {
  let p = pathCache.get(d)
  if (!p) {
    p = Skia.Path.MakeFromSVGString(d) ?? Skia.Path.Make()
    pathCache.set(d, p)
  }
  return p
}

/** All of a panel's strands of one look as one path in loom pixels. */
function combine(strands: readonly PlacedStrand[], cell: number): Map<Look, SkPath> {
  const builders = new Map<Look, ReturnType<typeof Skia.PathBuilder.Make>>()
  for (const s of strands) {
    const m = Skia.Matrix()
    m.translate(s.x, s.y)
    m.rotate(s.turns * QUARTER)
    m.scale(cell / 64, cell / 64)
    let b = builders.get(s.look)
    if (!b) {
      b = Skia.PathBuilder.Make()
      builders.set(s.look, b)
    }
    b.addPath(pathOf(s.d), m)
  }
  return new Map([...builders].map(([look, b]) => [look, b.build()]))
}

function Strokes({ path, look, palette, scale }: { path: SkPath; look: Look; palette: LoomPalette; scale: number }) {
  return (
    <>
      {glows(look) && look !== 'joined' ? (
        <Path path={path} style="stroke" strokeWidth={W.haloFar * scale} strokeCap="round" strokeJoin="round" color={palette.haloFar[look]} blendMode="lighten" />
      ) : null}
      {glows(look) ? (
        <Path path={path} style="stroke" strokeWidth={W.haloNear * scale} strokeCap="round" strokeJoin="round" color={palette.haloNear[look]} blendMode="lighten" />
      ) : null}
      <Path path={path} style="stroke" strokeWidth={widthOf(look) * scale} strokeCap="round" strokeJoin="round" color={palette.line[look]} blendMode="lighten" />
      {cored(look) ? (
        <Path path={path} style="stroke" strokeWidth={W.core * scale} strokeCap="round" strokeJoin="round" color={palette.core[look]} blendMode="lighten" />
      ) : null}
    </>
  )
}

const StaticPanel = memo(function StaticPanel({
  panel,
  cell,
  palette,
  reduced,
}: {
  panel: LoomPanelData
  cell: number
  palette: LoomPalette
  reduced: boolean
}) {
  const paths = useMemo(() => combine(panel.strands, cell), [panel.strands, cell])
  const opacity = useSharedValue(panel.fadeIn && !reduced ? 0 : panel.alpha)
  useEffect(() => {
    opacity.set(reduced ? panel.alpha : withTiming(panel.alpha, { duration: 900, easing: Easing.out(Easing.quad) }))
  }, [panel.alpha, reduced, opacity])
  return (
    <Group opacity={opacity}>
      {[...paths].map(([look, path]) => (
        <Strokes key={look} path={path} look={look} palette={palette} scale={cell / 64} />
      ))}
    </Group>
  )
})

/** A strand's flash as its loop closes: every piece of the loop swells together, as one. */
function Flash({ path, look, palette, delay, flashKey, reduced, scale = 1 }: { path: SkPath; look: Look; palette: LoomPalette; delay: number; flashKey: number; reduced: boolean; scale?: number }) {
  const t = useSharedValue(0)
  useEffect(() => {
    if (reduced || flashKey === 0) return
    t.set(0)
    t.set(
      withDelay(
        delay,
        withSequence(
          withTiming(1, { duration: 280, easing: Easing.out(Easing.quad) }),
          withTiming(0, { duration: 1100, easing: Easing.inOut(Easing.quad) }),
        ),
      ),
    )
  }, [flashKey, delay, reduced, t])
  // Fade by opacity, never from black: where the canvas is empty, black would show over the room behind it.
  return <Path path={path} style="stroke" strokeWidth={W.flash * scale} strokeCap="round" strokeJoin="round" color={palette.flash[look]} opacity={t} blendMode="lighten" />
}

const Piece = memo(function Piece({
  piece,
  cell,
  palette,
  flashKey,
  calmness,
  reduced,
}: {
  piece: LivePiece
  cell: number
  palette: LoomPalette
  flashKey: number
  calmness: number
  reduced: boolean
}) {
  const angle = useSharedValue(piece.turns * 90)
  const target = useRef(piece.turns * 90)
  const prevTurns = useRef(piece.turns)
  useEffect(() => {
    const delta = (piece.turns - prevTurns.current + 4) % 4
    if (delta === 0) return
    prevTurns.current = piece.turns
    target.current += delta * 90
    if (reduced) {
      angle.set(target.current)
      return
    }
    // Stiff wooden spring: a 2–3° settle when alert, none when drowsy.
    const stiffness = Math.round(290 - calmness * 115)
    const damping = Math.round(18 + calmness * 16)
    angle.set(withSpring(target.current, { stiffness, damping, mass: 0.72 }))
  }, [piece.turns, calmness, reduced, angle])

  const { x, y } = piece
  const s = cell / 64
  const transform = useDerivedValue(
    () => [{ translateX: x }, { translateY: y }, { rotate: (angle.get() * Math.PI) / 180 }, { scale: s }],
    [x, y, s],
  )
  return (
    <Group transform={transform}>
      {piece.strands.map((st, i) => {
        const path = pathOf(st.d)
        return (
          <Group key={i}>
            <Strokes path={path} look={st.look} palette={palette} scale={1} />
            {st.flashDelay !== null ? (
              <Flash path={path} look={st.look} palette={palette} delay={st.flashDelay} flashKey={flashKey} reduced={reduced} />
            ) : null}
          </Group>
        )
      })}
    </Group>
  )
})

export default function KumikoLoomCanvas({
  width,
  height,
  cell,
  gridX,
  cameraY,
  zoom,
  palette,
  lattice,
  panels,
  guide,
  shoji,
  live,
  echo,
  flashKey,
  calmness,
  reduced,
}: KumikoLoomProps) {
  const echoPaths = useMemo(() => [...combine(echo, cell)], [echo, cell])
  const zoomTransform = useDerivedValue(() => [{ scale: zoom.get() }])
  const camera = useDerivedValue(() => [{ translateX: gridX }, { translateY: cameraY.get() }], [gridX])
  // Not cached: a room's lattice changes with every panel, and the cache lives all night.
  // A room's lattice is a long path: parse it once, not on every turn.
  const latticeParsed = useRef(new Map<string, SkPath | null>())
  const latticePaths = useMemo(() => {
    const parsed = latticeParsed.current
    if (parsed.size > 12) parsed.clear()
    return lattice.map((r) => {
      let path = parsed.get(r.d)
      if (path === undefined) {
        path = Skia.Path.MakeFromSVGString(r.d)
        parsed.set(r.d, path)
      }
      // Fades out across the room's ends rather than stopping on a straight line (see latticeBleed).
      const bleed = latticeBleed(cell)
      const y0 = r.y0 - bleed
      const span = Math.max(1, r.y1 + bleed - y0)
      const edge = Math.min(0.5, (2 * bleed) / span)
      return {
        key: r.key,
        path,
        clip: Skia.XYWHRect(-gridX - width * 2, y0, width * 5, span),
        from: vec(0, y0),
        to: vec(0, y0 + span),
        stops: [0, edge, 1 - edge, 1],
      }
    })
  }, [lattice, gridX, width, cell])
  const shojiPaths = useMemo(() => shoji.paths.map((d) => pathOf(d)), [shoji.paths])
  const shojiOpacity = useSharedValue(0)
  useEffect(() => {
    const target = shoji.paths.length > 0 ? 0.11 : 0
    shojiOpacity.set(reduced ? target : withTiming(target, { duration: 520, easing: Easing.out(Easing.quad) }))
  }, [shoji.paths.length, reduced, shojiOpacity])

  return (
    <Canvas style={{ width, height }}>
      <Group origin={{ x: width / 2, y: height / 2 }} transform={zoomTransform}>
        <Group transform={camera}>
          {latticePaths.map((r) =>
            r.path ? (
              <Group key={r.key} clip={r.clip}>
                <Path path={r.path} style="stroke" strokeWidth={1}>
                  <LinearGradient start={r.from} end={r.to} positions={r.stops} colors={[CLEAR, palette.lattice, palette.lattice, CLEAR]} />
                </Path>
              </Group>
            ) : null,
          )}
          {panels.map((p) => (
            <StaticPanel key={p.key} panel={p} cell={cell} palette={palette} reduced={reduced} />
          ))}
          <Group opacity={shojiOpacity} transform={[{ translateY: shoji.top }, { scale: cell / 64 }]}>
            {shojiPaths.map((p, i) => (
              <Path key={i} path={p} color={palette.shoji} fillType="evenOdd" />
            ))}
          </Group>
          {echoPaths.map(([look, path]) => (
            <Flash key={`e${look}`} path={path} look={look} palette={palette} delay={0} flashKey={flashKey} reduced={reduced} scale={cell / 64} />
          ))}
          {guide ? <StaticPanel key={guide.key} panel={guide} cell={cell} palette={palette} reduced={reduced} /> : null}
          {live.map((piece) => (
            <Piece key={piece.key} piece={piece} cell={cell} palette={palette} flashKey={flashKey} calmness={calmness} reduced={reduced} />
          ))}
        </Group>
      </Group>
    </Canvas>
  )
}
