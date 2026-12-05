/**
 * What the Kumiko loom draws, as plain data: no Skia here, so the board can
 * work it out before the web build has loaded Skia.
 *
 * Every strand is an SVG path in a 64-unit tile centred on (0, 0), turned and
 * placed by the canvas. Strand *looks* carry meaning:
 * - loose: touches nothing yet (dim ink)
 * - joined: part of something still open (white)
 * - loop: a closed loop (brass)
 * - big: a closed loop of nine pieces or more (vermilion)
 * - thread: closed, and carries on into the next panel or comes from the last (moon blue)
 */
import { analyzeBand, KUMIKO_COLS, type KumikoBand, type TileKind } from '@/core/games/kumiko/engine'
import { MITER_CUT, type Strand } from '@/core/games/kumiko/strands'
import { hexToRgb, rgbToHex, type ResolvedTokens } from '@/design/tokens'

export type Look = 'loose' | 'joined' | 'loop' | 'big' | 'thread' | 'ghost' | 'guide'

/** A closed loop this many pieces long or more is a big one. */
export const BIG_LOOP = 9

const PORT_POINTS = [
  [0, -32],
  [32, 0],
  [0, 32],
  [-32, 0],
] as const

/** One strand's path in local tile space (unrotated ports). */
export function strandPath(mask: number, kind: TileKind): string {
  const dirs = [0, 1, 2, 3].filter((d) => mask & (1 << d))
  const corner = (a: number, b: number) => {
    const [x1, y1] = PORT_POINTS[a]!
    const [x2, y2] = PORT_POINTS[b]!
    if ((a + 2) % 4 === b) return `M ${x1} ${y1} L ${x2} ${y2}`
    if (kind === 'miter') {
      const k = MITER_CUT
      return `M ${x1} ${y1} L ${x1 * k} ${y1 * k} L ${x2 * k} ${y2 * k} L ${x2} ${y2}`
    }
    // A quarter circle around the corner the two ports share.
    const sweep = (a + 1) % 4 === b ? 0 : 1
    return `M ${x1} ${y1} A 32 32 0 0 ${sweep} ${x2} ${y2}`
  }
  if (dirs.length === 2) return corner(dirs[0]!, dirs[1]!)
  if (dirs.length === 4) return 'M 0 -32 L 0 32 M -32 0 L 32 0'
  if (dirs.length === 3) {
    // A junction: the straight run plus a stem to the centre.
    const a = dirs.find((d) => dirs.includes((d + 2) % 4))
    if (a === undefined) return dirs.map((d) => `M 0 0 L ${PORT_POINTS[d]![0]} ${PORT_POINTS[d]![1]}`).join(' ')
    const stem = dirs.find((d) => d !== a && d !== (a + 2) % 4)!
    const [ax, ay] = PORT_POINTS[a]!
    const [bx, by] = PORT_POINTS[(a + 2) % 4]!
    const [sx, sy] = PORT_POINTS[stem]!
    return `M ${ax} ${ay} L ${bx} ${by} M ${sx} ${sy} L 0 0`
  }
  return dirs.map((d) => `M ${PORT_POINTS[d]![0]} ${PORT_POINTS[d]![1]} L 0 0`).join(' ')
}

/** The pieces of material in one tile: a twin is two arcs, anything else one strand. */
export function tileMasks(tile: KumikoBand['tiles'][number]): number[] {
  if (tile.kind !== 'twin') return [tile.baseMask]
  return tile.canonicalParity === 0 ? [3, 12] : [6, 9]
}

export function lookOf(strand: Strand): Look {
  if (strand.closed) return strand.ext ? 'thread' : strand.componentSize >= BIG_LOOP ? 'big' : 'loop'
  return strand.loose !== strand.mask ? 'joined' : 'loose'
}

/** `top` laid over `under` at `alpha`, as one solid colour. */
export function over(top: string, under: string, alpha: number): string {
  const a = hexToRgb(top)
  const b = hexToRgb(under)
  return rgbToHex(...([0, 1, 2].map((i) => a[i]! * alpha + b[i]! * (1 - alpha)) as [number, number, number]))
}

export interface LoomPalette {
  line: Record<Look, string>
  /** Solid colours a glow shows as over black; drawn with "lighten" so overlaps never double. */
  haloNear: Record<Look, string>
  haloFar: Record<Look, string>
  core: Record<Look, string>
  flash: Record<Look, string>
  lattice: string
  shoji: string
}

const BLACK = '#000000'

export function loomPalette(tokens: ResolvedTokens, shoji: string): LoomPalette {
  const { color, pieces } = tokens
  const line: Record<Look, string> = {
    loose: color.ink3,
    joined: color.ink,
    loop: color.accent,
    // Vermilion and moon blue come from the oxblood and slate stones, so they warm with the night like everything else.
    big: over(pieces.sage, color.accent, 0.62),
    thread: over(pieces.clay, color.ink, 0.55),
    ghost: color.ink4,
    guide: color.accentDim,
  }
  const each = (fn: (look: Look) => string) =>
    Object.fromEntries((Object.keys(line) as Look[]).map((look) => [look, fn(look)])) as Record<Look, string>
  return {
    line,
    haloNear: each((look) => over(line[look], BLACK, look === 'joined' ? 0.08 : 0.22)),
    haloFar: each((look) => over(line[look], BLACK, 0.09)),
    core: each((look) => over(color.ink, line[look], 0.72)),
    flash: each((look) => over(color.ink, line[look], 0.45)),
    // Seen on a phone: 0.42 was too much (the diamonds of 櫓), 0.2 in a 0.75 line barely there at night (the scales of 鱗).
    lattice: over(color.ink4, BLACK, 0.27),
    shoji,
  }
}

/** Stroke widths in the 64-unit tile. */
export const W = {
  loose: 3.0,
  joined: 3.3,
  closed: 3.7,
  ghost: 2.6,
  guide: 1.6,
  core: 1.2,
  haloNear: 6.6,
  haloFar: 11,
  flash: 8,
} as const

export function widthOf(look: Look): number {
  return look === 'loose' ? W.loose : look === 'joined' ? W.joined : look === 'ghost' ? W.ghost : look === 'guide' ? W.guide : W.closed
}

export const glows = (look: Look) => look === 'joined' || look === 'loop' || look === 'big' || look === 'thread'
export const cored = (look: Look) => look === 'loop' || look === 'big' || look === 'thread'

/** A strand placed on the loom (centre in loom pixels, turned by quarter turns). */
export interface PlacedStrand {
  d: string
  look: Look
  x: number
  y: number
  turns: number
}

/** Every strand of a panel, placed, with its look; `as` forces one look (the preview, the crest guide). */
export function placePanel(band: KumikoBand, cell: number, topY: number, as?: Look, canonical = false): PlacedStrand[] {
  const analysis = as ? null : analyzeBand(band)
  const out: PlacedStrand[] = []
  let si = 0
  band.tiles.forEach((tile) => {
    for (const mask of tileMasks(tile)) {
      const strand = analysis?.strands[si]
      si++
      out.push({
        d: strandPath(mask, tile.kind),
        look: as ?? (strand ? lookOf(strand) : 'loose'),
        x: (tile.c + 0.5) * cell,
        y: topY + (tile.r + 0.5) * cell,
        turns: canonical ? 0 : tile.turns,
      })
    }
  })
  return out
}

/** A rectangle in loom pixels. */
export interface Box {
  x0: number
  x1: number
  y0: number
  y1: number
}

/** Traditional lattices a room can have behind its weave. */
export type LatticeKind = 'tategoshi' | 'hishi' | 'shippo' | 'asanoha' | 'seigaiha' | 'kikko' | 'kagome' | 'uroko'

/**
 * The lattice of the room each crest opens. Where the crest is a pattern, the
 * room is that pattern (close 麻の葉 and the room behind the weave is
 * asanoha), so crests are learned by eye. A figure crest gets the lattice it
 * calls to mind: the crane its partner the tortoise shell, the crescent moon
 * the sea, timber and paper the upright shoji bars.
 */
export const ROOM_LATTICE: Readonly<Record<string, LatticeKind>> = {
  hishi: 'hishi',
  shippo: 'shippo',
  torii: 'tategoshi',
  chochin: 'tategoshi',
  asanoha: 'asanoha',
  seigaiha: 'seigaiha',
  kikko: 'kikko',
  tsuki: 'seigaiha',
  kagome: 'kagome',
  tsuru: 'kikko',
  yagura: 'hishi',
  uroko: 'uroko',
}

/** The lattice of a panel's room: none before the first crest. */
export function roomLattice(roomCrest: string | undefined): LatticeKind | null {
  return roomCrest ? (ROOM_LATTICE[roomCrest] ?? null) : null
}

const r1 = (n: number) => Math.round(n * 10) / 10

/**
 * Parallel lines running at `angle` degrees (90 = upright), `spacing` apart,
 * anchored to the loom's origin so every panel of a room lines up. They run
 * past the box; the canvas clips each room to its own panels.
 */
function lineFamily(out: string[], box: Box, angle: number, spacing: number, offset = 0): void {
  const a = (angle * Math.PI) / 180
  const dx = Math.cos(a)
  const dy = Math.sin(a)
  const nx = -dy
  const ny = dx
  const ds = [box.x0 * nx + box.y0 * ny, box.x1 * nx + box.y0 * ny, box.x0 * nx + box.y1 * ny, box.x1 * nx + box.y1 * ny]
  const lo = Math.min(...ds)
  const hi = Math.max(...ds)
  const cx = (box.x0 + box.x1) / 2
  const cy = (box.y0 + box.y1) / 2
  const cn = cx * nx + cy * ny
  const len = Math.hypot(box.x1 - box.x0, box.y1 - box.y0)
  for (let k = Math.ceil((lo - offset) / spacing); k * spacing + offset <= hi; k++) {
    const d = k * spacing + offset
    const px = cx + (d - cn) * nx
    const py = cy + (d - cn) * ny
    out.push(`M ${r1(px - dx * len)} ${r1(py - dy * len)} L ${r1(px + dx * len)} ${r1(py + dy * len)}`)
  }
}

/** The three line families of a triangle grid with upright sides (no level lines). */
const TRI_ANGLES = [90, 30, 150] as const

function asanoha(out: string[], box: Box, h: number): void {
  for (const angle of TRI_ANGLES) lineFamily(out, box, angle, h)
  // Grid points: a and b step along two of the families.
  const ax = h
  const ay = h / Math.sqrt(3)
  const bx = 0
  const by = (2 * h) / Math.sqrt(3)
  const iMin = Math.floor(box.x0 / ax) - 1
  const iMax = Math.ceil(box.x1 / ax) + 1
  for (let i = iMin; i <= iMax; i++) {
    const jMin = Math.floor((box.y0 - i * ay) / by) - 1
    const jMax = Math.ceil((box.y1 - i * ay) / by) + 1
    for (let j = jMin; j <= jMax; j++) {
      const px = i * ax + j * bx
      const py = i * ay + j * by
      const tris = [
        [px, py, px + ax, py + ay, px + bx, py + by],
        [px + ax, py + ay, px + ax + bx, py + ay + by, px + bx, py + by],
      ]
      for (const [x1, y1, x2, y2, x3, y3] of tris as [number, number, number, number, number, number][]) {
        const gx = (x1 + x2 + x3) / 3
        const gy = (y1 + y2 + y3) / 3
        // The hemp leaf: a spoke from the middle of each triangle to its corners.
        out.push(
          `M ${r1(x1)} ${r1(y1)} L ${r1(gx)} ${r1(gy)} L ${r1(x2)} ${r1(y2)} M ${r1(gx)} ${r1(gy)} L ${r1(x3)} ${r1(y3)}`,
        )
      }
    }
  }
}

function shippo(out: string[], box: Box, R: number): void {
  // Circles on a checkerboard: tangent side to side, overlapping corner to corner into four-petal flowers.
  for (let m = Math.floor(box.x0 / R) - 1; m <= Math.ceil(box.x1 / R) + 1; m++) {
    for (let n = Math.floor(box.y0 / R) - 1; n <= Math.ceil(box.y1 / R) + 1; n++) {
      if ((m + n) % 2 !== 0) continue
      const cx = m * R
      const cy = n * R
      out.push(`M ${r1(cx + R)} ${r1(cy)} A ${r1(R)} ${r1(R)} 0 1 0 ${r1(cx - R)} ${r1(cy)} A ${r1(R)} ${r1(R)} 0 1 0 ${r1(cx + R)} ${r1(cy)}`)
    }
  }
}

/** Seigaiha rings, as shares of the wave's radius. */
const WAVE_RINGS = [1, 0.7, 0.4] as const

/**
 * Where a ring of radius `ring` (wave radius 1) first shows from behind the
 * two waves in front of it (centred half a step down and one radius aside):
 * the angle from level at which it comes out.
 */
function waveRise(ring: number): number {
  const hidden = (t: number) => Math.hypot(ring * Math.cos(t) - 1, -ring * Math.sin(t) - 0.5) < 1
  let lo = 0
  let hi = Math.PI / 2
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2
    if (hidden(mid)) lo = mid
    else hi = mid
  }
  return hi
}
const WAVE_RISE = WAVE_RINGS.map(waveRise)

function seigaiha(out: string[], box: Box, R: number): void {
  const rowStep = R / 2
  for (let j = Math.floor(box.y0 / rowStep) - 2; j <= Math.ceil(box.y1 / rowStep) + 2; j++) {
    const shift = j % 2 !== 0 ? R : 0
    for (let i = Math.floor((box.x0 - shift) / (2 * R)) - 1; i <= Math.ceil((box.x1 - shift) / (2 * R)) + 1; i++) {
      const cx = i * 2 * R + shift
      const cy = j * rowStep
      WAVE_RINGS.forEach((k, ri) => {
        const r = k * R
        const t = WAVE_RISE[ri]!
        const ex = r * Math.cos(t)
        const ey = cy - r * Math.sin(t)
        out.push(`M ${r1(cx + ex)} ${r1(ey)} A ${r1(r)} ${r1(r)} 0 0 0 ${r1(cx - ex)} ${r1(ey)}`)
      })
    }
  }
}

function kikko(out: string[], box: Box, R: number): void {
  // Pointed-top hexagons, so the shell has upright sides and no level ones.
  const colStep = Math.sqrt(3) * R
  const rowStep = 1.5 * R
  const hex = (cx: number, cy: number, r: number) =>
    [0, 1, 2, 3, 4, 5]
      .map((k) => {
        const t = ((60 * k + 30) * Math.PI) / 180
        return `${k === 0 ? 'M' : 'L'} ${r1(cx + r * Math.cos(t))} ${r1(cy + r * Math.sin(t))}`
      })
      .join(' ') + ' Z'
  for (let j = Math.floor(box.y0 / rowStep) - 1; j <= Math.ceil(box.y1 / rowStep) + 1; j++) {
    const shift = j % 2 !== 0 ? colStep / 2 : 0
    for (let i = Math.floor((box.x0 - shift) / colStep) - 1; i <= Math.ceil((box.x1 - shift) / colStep) + 1; i++) {
      const cx = i * colStep + shift
      const cy = j * rowStep
      out.push(hex(cx, cy, R))
      out.push(hex(cx, cy, R * 0.55))
    }
  }
}

/**
 * A room's lattice doesn't stop on a straight line where the room ends: it
 * fades over this many tiles, centred on the edge, so the pattern reaches the
 * room's last panel (a crest included) and two rooms cross-fade.
 */
export const LATTICE_FADE_CELLS = 1.5
/** How far a room's lattice reaches past its ends, fading out. */
export const latticeBleed = (cell: number) => (LATTICE_FADE_CELLS * cell) / 2

/**
 * A room's lattice: faint, behind the weave, the same across every panel of
 * the room. Never level lines across the loom: those read as separators
 * between panels.
 */
export function latticePath(kind: LatticeKind | null, box: Box, cell: number): string {
  if (!kind) return ''
  const out: string[] = []
  switch (kind) {
    case 'tategoshi':
      lineFamily(out, box, 90, cell)
      break
    case 'hishi':
      lineFamily(out, box, 60, cell * 0.5)
      lineFamily(out, box, 120, cell * 0.5)
      break
    case 'uroko':
      for (const angle of TRI_ANGLES) lineFamily(out, box, angle, cell * 0.7)
      break
    case 'kagome':
      // The basket weave: the triangle grid with one family shifted half a step, so no three lines meet.
      lineFamily(out, box, 90, cell * 0.6)
      lineFamily(out, box, 30, cell * 0.6)
      lineFamily(out, box, 150, cell * 0.6, cell * 0.3)
      break
    case 'asanoha':
      asanoha(out, box, cell * 0.8)
      break
    case 'shippo':
      shippo(out, box, cell * 0.5)
      break
    case 'seigaiha':
      seigaiha(out, box, cell * 0.62)
      break
    case 'kikko':
      kikko(out, box, cell * 0.56)
      break
  }
  return out.join(' ')
}

/** Points along a strand path from `strandPath` (only M, L and quarter arcs between ports). */
function samplePath(d: string): [number, number][] {
  const t = d.trim().split(/\s+/)
  const pts: [number, number][] = []
  let px = 0
  let py = 0
  let i = 0
  while (i < t.length) {
    const cmd = t[i++]
    if (cmd === 'M') {
      px = Number(t[i++])
      py = Number(t[i++])
      pts.push([px, py])
    } else if (cmd === 'L') {
      const x = Number(t[i++])
      const y = Number(t[i++])
      const n = Math.max(1, Math.ceil(Math.hypot(x - px, y - py) / 4))
      for (let k = 1; k <= n; k++) pts.push([px + ((x - px) * k) / n, py + ((y - py) * k) / n])
      px = x
      py = y
    } else if (cmd === 'A') {
      i += 5
      const x = Number(t[i++])
      const y = Number(t[i++])
      // A quarter circle between two ports turns around the tile corner they share.
      const cx = px + x
      const cy = py + y
      const a0 = Math.atan2(py - cy, px - cx)
      let da = Math.atan2(y - cy, x - cx) - a0
      if (da > Math.PI) da -= 2 * Math.PI
      if (da < -Math.PI) da += 2 * Math.PI
      const r = Math.hypot(px - cx, py - cy)
      for (let k = 1; k <= 10; k++) pts.push([cx + r * Math.cos(a0 + (da * k) / 10), cy + r * Math.sin(a0 + (da * k) / 10)])
      px = x
      py = y
    } else {
      break
    }
  }
  return pts
}

/** The seal's size in loom pixels: one column of `chars` characters, `glyph` tall each. */
export function sealSize(chars: number, cell: number, scale = 1): { w: number; h: number; glyph: number; pad: number } {
  const glyph = Math.round(cell * 0.2 * scale)
  const pad = Math.max(2, Math.round(glyph * 0.28))
  return { w: glyph + 2 * pad, h: chars * glyph + 2 * pad, glyph, pad }
}

/** How far a seal keeps from every line and from the panel's edges. */
export const SEAL_CLEAR = 0.09

/**
 * Where a crest's seal is pressed: the clear space nearest the heart of the
 * crest (the inside of a lantern, the middle of a ring), never on a line and
 * never over the panel's edge, where the next panel's lines arrive. If no
 * space is clear at full size it tries smaller seals, then gives the clearest
 * spot. Centre in loom pixels.
 */
export function sealSpot(
  band: KumikoBand,
  cell: number,
  topY: number,
  chars: number,
): { x: number; y: number; scale: number; clear: number } {
  const s = cell / 64
  const pts: [number, number][] = []
  for (const tile of band.tiles) {
    const a = (tile.turns * Math.PI) / 2
    const cos = Math.cos(a)
    const sin = Math.sin(a)
    const ox = (tile.c + 0.5) * cell
    const oy = topY + (tile.r + 0.5) * cell
    for (const mask of tileMasks(tile)) {
      for (const [x, y] of samplePath(strandPath(mask, tile.kind))) {
        pts.push([ox + (x * cos - y * sin) * s, oy + (x * sin + y * cos) * s])
      }
    }
  }
  const heartX = (band.tiles.reduce((n, t) => n + t.c, 0) / band.tiles.length + 0.5) * cell
  const heartY = topY + (band.tiles.reduce((n, t) => n + t.r, 0) / band.tiles.length + 0.5) * cell
  const margin = cell * SEAL_CLEAR
  const step = cell / 8
  let best = { x: heartX, y: heartY, scale: 1, clear: -Infinity }
  for (const scale of [1, 0.85, 0.7]) {
    const { w, h } = sealSize(chars, cell, scale)
    let pick: { x: number; y: number; far: number; clear: number } | null = null
    for (let x = w / 2 + margin; x <= KUMIKO_COLS * cell - w / 2 - margin; x += step) {
      for (let y = topY + h / 2 + margin; y <= topY + band.tall * cell - h / 2 - margin; y += step) {
        let clear = Infinity
        for (const [px, py] of pts) {
          const d = Math.hypot(Math.max(0, Math.abs(px - x) - w / 2), Math.max(0, Math.abs(py - y) - h / 2))
          if (d < clear) clear = d
        }
        if (clear > best.clear) best = { x, y, scale, clear }
        if (clear < margin) continue
        const far = Math.hypot(x - heartX, y - heartY)
        if (!pick || far < pick.far) pick = { x, y, far, clear }
      }
    }
    if (pick) return { x: pick.x, y: pick.y, scale, clear: pick.clear }
  }
  return best
}
