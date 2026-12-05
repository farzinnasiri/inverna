import { rotateMaskCW } from './generator'
import type { KumikoBand, KumikoTile, TileKind } from './types'

/**
 * A miter corner cuts across at this share of the way from the tile's centre
 * to its edge. The drawn strand and a closed shape's fill both use it, so the
 * fill meets the line at a cut corner (they once differed, and a black wedge
 * showed inside every chamfer).
 */
export const MITER_CUT = 0.52

/** Each mask is one continuous piece of material, in unrotated tile coordinates. */
export function strandMasks(tile: KumikoTile): number[] {
  if (tile.kind !== 'twin') return [tile.baseMask]
  return tile.canonicalParity === 0 ? [3, 12] : [6, 9]
}

export interface Strand {
  tile: number
  base: number
  mask: number
  loose: number
  closed: boolean
  /** Joined through the panel's edge: a thread that carries into the next panel or comes from the last. */
  ext: boolean
  /** Strands in this strand's connected component. */
  componentSize: number
  /** 0..1 fraction of ports in this connected component that are currently joined. */
  warmth: number
  /** Connected component id within this panel. */
  componentId: number
  /** Traversal index around the component (used to stagger the traveling brass light). */
  order: number
  /** Entry port bitmask (world orientation) along the traversal direction. */
  entry: number
}

const STEPS = [
  [-1, 0], // N (0)
  [0, 1],  // E (1)
  [1, 0],  // S (2)
  [0, -1], // W (3)
] as const

const PORT_OFFSET = [
  [0, -32], // N
  [32, 0],  // E
  [0, 32],  // S
  [-32, 0], // W
] as const

function bitToDir(bit: number): number {
  if (bit === 1) return 0
  if (bit === 2) return 1
  if (bit === 4) return 2
  return 3
}

/**
 * Analyze every continuous strand in a panel: loose ports, closure status,
 * progressive component warmth (0..1), and traversal `order` + `entry` port.
 * When `anchorTile` is supplied, traversal of its component begins at that tile
 * so the brass closure light radiates directly from the joint the player just made.
 */
export function analyzeBand(band: KumikoBand, anchorTile?: number) {
  const strands: Strand[] = []
  const ports = new Map<string, number>()
  band.tiles.forEach((tile, index) => {
    for (const base of strandMasks(tile)) {
      const mask = rotateMaskCW(base, tile.turns)
      for (let d = 0; d < 4; d++) {
        if (mask & (1 << d)) ports.set(`${tile.r},${tile.c},${d}`, strands.length)
      }
      strands.push({
        tile: index,
        base,
        mask,
        loose: 0,
        closed: false,
        ext: false,
        componentSize: 0,
        warmth: 0,
        componentId: -1,
        order: 0,
        entry: 0,
      })
    }
  })

  // Prioritize starting from `anchorTile` strands so closure light originates at the touched joint.
  const startOrder: number[] = []
  if (anchorTile !== undefined) {
    strands.forEach((s, idx) => {
      if (s.tile === anchorTile) startOrder.push(idx)
    })
  }
  strands.forEach((_, idx) => {
    if (anchorTile === undefined || strands[idx]!.tile !== anchorTile) startOrder.push(idx)
  })

  const visited = new Set<number>()
  let componentId = 0

  for (const start of startOrder) {
    if (visited.has(start)) continue
    const stack = [{ index: start, entry: 0 }]
    const component: Strand[] = []
    let totalPorts = 0
    let joinedPorts = 0

    while (stack.length) {
      const { index, entry } = stack.pop()!
      if (visited.has(index)) continue
      visited.add(index)
      const strand = strands[index]!
      strand.componentId = componentId
      strand.order = component.length
      strand.entry = entry
      component.push(strand)

      const tile = band.tiles[strand.tile]!
      STEPS.forEach(([dr, dc], d) => {
        const bit = 1 << d
        if (!(strand.mask & bit)) return
        totalPorts += 1
        const opposite = (d + 2) % 4
        const neighbor = ports.get(`${tile.r + dr},${tile.c + dc},${opposite}`)
        // Through the panel's top into the next panel, or its bottom from the last.
        const through =
          (d === 0 && tile.r === 0 && band.sockets.includes(tile.c)) ||
          (d === 2 && tile.r === band.tall - 1 && band.anchors.includes(tile.c))
        if (through) {
          joinedPorts += 1
          strand.ext = true
        } else if (neighbor === undefined) {
          strand.loose |= bit
        } else {
          joinedPorts += 1
          if (!visited.has(neighbor)) stack.push({ index: neighbor, entry: 1 << opposite })
        }
      })
    }

    const closed = component.every((strand) => !strand.loose)
    const warmth = totalPorts > 0 ? joinedPorts / totalPorts : 0
    const ext = component.some((strand) => strand.ext)
    for (const strand of component) {
      strand.warmth = warmth
      strand.closed = closed
      strand.ext = ext
      strand.componentSize = component.length
    }

    if (closed) {
      const first = component[0]!
      const second = component[1]
      if (second) first.entry = first.mask & ~rotateMaskCW(second.entry, 2)
    }

    componentId += 1
  }

  return { strands, complete: strands.length > 0 && strands.every((strand) => strand.closed) }
}

/**
 * Where a closing thread runs on below. `bands` are consecutive panels,
 * oldest first, ending with the panel whose `strands` (indexes into its
 * `analyzeBand` strands) just closed. Following every thread that leaves
 * through a panel's bottom into the panel before, it returns, for each
 * earlier panel the thread reaches (by index into `bands`), the indexes of
 * the strands it runs through, so the whole loop can light at once.
 */
export function threadBelow(bands: readonly KumikoBand[], strands: readonly number[]): Map<number, number[]> {
  const out = new Map<number, number[]>()
  const bottomColumns = (band: KumikoBand, list: readonly Strand[], idx: readonly number[]) =>
    idx.flatMap((i) => {
      const strand = list[i]
      const tile = strand ? band.tiles[strand.tile] : undefined
      return tile && tile.r === band.tall - 1 && strand!.mask & 4 && band.anchors.includes(tile.c) ? [tile.c] : []
    })
  const top = bands.at(-1)
  if (!top) return out
  let cols = bottomColumns(top, analyzeBand(top).strands, strands)
  for (let bi = bands.length - 2; bi >= 0 && cols.length; bi--) {
    const band = bands[bi]!
    const above = bands[bi + 1]!
    // Only panels that touch carry a thread.
    if (band.worldRowBase + band.tall !== above.worldRowBase) break
    const list = analyzeBand(band).strands
    const components = new Set(
      list
        .filter((s) => {
          const tile = band.tiles[s.tile]!
          return tile.r === 0 && s.mask & 1 && cols.includes(tile.c) && band.sockets.includes(tile.c)
        })
        .map((s) => s.componentId),
    )
    const idx = list.flatMap((s, i) => (components.has(s.componentId) ? [i] : []))
    if (!idx.length) break
    out.set(bi, idx)
    cols = bottomColumns(band, list, idx)
  }
  return out
}

/**
 * Append a single degree-2 segment from `inDir` to `outDir` inside tile `(r, c)`
 * in 64-unit panel space (cell center `(c * 64 + 32, r * 64 + 32)`).
 */
function segmentCommand(
  cx: number,
  cy: number,
  inDir: number,
  outDir: number,
  kind: TileKind,
): string {
  const [ix, iy] = PORT_OFFSET[inDir]!
  const [ox, oy] = PORT_OFFSET[outDir]!
  const ex = cx + ox
  const ey = cy + oy

  // Straight beam across opposite ports.
  if ((inDir + 2) % 4 === outDir) {
    return `L ${ex} ${ey}`
  }

  // Crisp 45° wooden miter bevel.
  if (kind === 'miter') {
    const p1x = cx + ix * MITER_CUT
    const p1y = cy + iy * MITER_CUT
    const p2x = cx + ox * MITER_CUT
    const p2y = cy + oy * MITER_CUT
    return `L ${p1x} ${p1y} L ${p2x} ${p2y} L ${ex} ${ey}`
  }

  // Smooth quarter-circle arc centered on the shared corner of the two ports.
  // Going clockwise in screen coordinates (e.g. N->E, E->S, S->W, W->N) bends inward (sweep=0),
  // whereas counter-clockwise (E->N, S->E, W->S, N->W) bends inward with sweep=1.
  const cw = (inDir + 1) % 4 === outDir
  const sweep = cw ? 0 : 1
  return `A 32 32 0 0 ${sweep} ${ex} ${ey}`
}

/**
 * Build closed SVG fill paths (`64-unit` panel coordinates) for every closed
 * degree-2 cycle in `band`. Powers **Shoji Light** — the flat translucent washi
 * wash glowing gently inside completed woodwork loops.
 */
export function closedLoopPaths(band: KumikoBand): string[] {
  const { strands } = analyzeBand(band)
  const byComp = new Map<number, Strand[]>()
  for (const s of strands) {
    if (!s.closed) continue
    const list = byComp.get(s.componentId) ?? []
    list.push(s)
    byComp.set(s.componentId, list)
  }

  const paths: string[] = []
  for (const comp of byComp.values()) {
    // Trace clean degree-2 simple cycles (covers rings, diamonds, lanterns, torii, shippō petals).
    if (comp.length < 4) continue
    const allDeg2 = comp.every((s) => {
      const m = s.mask
      return ((m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1) + ((m >> 3) & 1)) === 2
    })
    if (!allDeg2) continue

    const portMap = new Map<string, Strand>()
    for (const s of comp) {
      const tile = band.tiles[s.tile]!
      for (let d = 0; d < 4; d++) {
        if (s.mask & (1 << d)) portMap.set(`${tile.r},${tile.c},${d}`, s)
      }
    }

    const start = comp[0]!
    const startTile = band.tiles[start.tile]!
    let inDir = 0
    for (let d = 0; d < 4; d++) {
      if (start.mask & (1 << d)) {
        inDir = d
        break
      }
    }

    const startCx = startTile.c * 64 + 32
    const startCy = startTile.r * 64 + 32
    const [sx, sy] = PORT_OFFSET[inDir]!
    const cmds: string[] = [`M ${startCx + sx} ${startCy + sy}`]

    let cur = start
    let curInDir = inDir
    let guard = 0
    let ok = true

    while (guard < comp.length + 2) {
      guard++
      const tile = band.tiles[cur.tile]!
      const outMask = cur.mask & ~(1 << curInDir)
      if (outMask === 0) {
        ok = false
        break
      }
      const outDir = bitToDir(outMask)
      const cx = tile.c * 64 + 32
      const cy = tile.r * 64 + 32
      cmds.push(segmentCommand(cx, cy, curInDir, outDir, tile.kind))

      const [dr, dc] = STEPS[outDir]!
      const nextInDir = (outDir + 2) % 4
      const next = portMap.get(`${tile.r + dr},${tile.c + dc},${nextInDir}`)
      if (!next) {
        ok = false
        break
      }
      cur = next
      curInDir = nextInDir
      if (cur === start && curInDir === inDir) break
    }

    if (ok && cur === start && curInDir === inDir && cmds.length >= 5) {
      cmds.push('Z')
      paths.push(cmds.join(' '))
    }
  }

  return paths
}
