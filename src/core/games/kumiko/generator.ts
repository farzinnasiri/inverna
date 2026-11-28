/**
 * Deterministic Kumiko band generator: builds varied, guaranteed-solvable
 * Japanese geometric joinery bands (mitered diamonds, shippō twin-arc braids,
 * stepped pagoda frames, twin lanterns, serpentine ribbons, and curated crests).
 *
 * Pure TypeScript: uses `createRng`, never `Math.random`.
 */
import { createRng, type Rng } from '../../rng'
import { VERIFIED_CRESTS, type CrestPattern } from './patterns'
import {
  PORT_E,
  PORT_N,
  PORT_S,
  PORT_W,
  type DuskTone,
  type KumikoBand,
  type KumikoTile,
  type TileKind,
} from './types'

export const KUMIKO_COLS = 5

const N = PORT_N
const E = PORT_E
const S = PORT_S
const W = PORT_W
const ALL = N | E | S | W

const TONES: readonly DuskTone[] = ['ochre', 'straw', 'sage', 'clay', 'rosewood', 'stone', 'bone']

const DIRS = [
  { bit: N, opp: S, dr: -1, dc: 0 },
  { bit: E, opp: W, dr: 0, dc: 1 },
  { bit: S, opp: N, dr: 1, dc: 0 },
  { bit: W, opp: E, dr: 0, dc: -1 },
] as const

export function rotateMaskCW(mask: number, turns: number): number {
  let r = mask & 15
  const t = ((turns % 4) + 4) % 4
  for (let i = 0; i < t; i++) {
    r = ((r << 1) & 15) | (r & 8 ? 1 : 0)
  }
  return r
}

export function activeMaskOf(tile: Pick<KumikoTile, 'kind' | 'baseMask' | 'turns'>): number {
  if (tile.kind === 'twin') return ALL
  return rotateMaskCW(tile.baseMask, tile.turns)
}

export function twinParityOf(tile: Pick<KumikoTile, 'canonicalParity' | 'turns'>): 0 | 1 {
  return ((tile.canonicalParity + tile.turns) & 1) as 0 | 1
}

/** True when turning this tile changes its visible / logical state. */
export function isRotatableTile(tile: Pick<KumikoTile, 'kind' | 'baseMask'>): boolean {
  if (tile.kind === 'twin') return true
  return tile.baseMask !== 0 && tile.baseMask !== ALL
}

/** Minimum clockwise turns from `turns` to reach `canonicalMask` (or canonical parity for `twin`). */
export function turnsToCanonical(tile: Pick<KumikoTile, 'kind' | 'baseMask' | 'canonicalMask' | 'canonicalParity' | 'turns'>): number {
  if (tile.kind === 'twin') {
    return (tile.turns & 1) === 0 ? 0 : 1
  }
  for (let d = 0; d < 4; d++) {
    if (rotateMaskCW(tile.baseMask, tile.turns + d) === tile.canonicalMask) return d
  }
  return 0
}

/**
 * Scramble every connected component inside a band so no sub-knot starts
 * already solved, while scaling scramble density smoothly with `challenge`.
 */
function scrambleBandTiles(tiles: KumikoTile[], challenge: number, rng: Rng): void {
  const byPos = new Map(tiles.map((t) => [`${t.r},${t.c}`, t]))
  const visited = new Set<string>()
  const ratio = 0.42 + challenge * 0.42 // 42% at calmest -> 84% at alert

  for (const start of tiles) {
    const sk = `${start.r},${start.c}`
    if (visited.has(sk)) continue
    const q = [start]
    const comp: KumikoTile[] = []
    visited.add(sk)
    while (q.length > 0) {
      const cur = q.shift()!
      comp.push(cur)
      const mask = cur.kind === 'twin' ? ALL : cur.baseMask
      for (const d of DIRS) {
        if (!(mask & d.bit)) continue
        const nb = byPos.get(`${cur.r + d.dr},${cur.c + d.dc}`)
        if (nb && !visited.has(`${nb.r},${nb.c}`)) {
          visited.add(`${nb.r},${nb.c}`)
          q.push(nb)
        }
      }
    }

    // Separate boundary rotatable tiles (non-twin) from twin-arc tiles so the
    // knot definitely starts unclosed (twin tiles alone keep all 4 ports active).
    const boundaryRot = comp.filter((t) => t.kind !== 'twin' && isRotatableTile(t))
    const twinTiles = comp.filter((t) => t.kind === 'twin')

    let scrambled = 0
    const maxScrambled = 2 + Math.floor(8 * challenge)
    for (const t of rng.shuffle(boundaryRot)) {
      if (scrambled >= maxScrambled) break
      if (rng.next() < ratio) {
        const isStraight = t.baseMask === (N | S) || t.baseMask === (E | W)
        const maxTurns = isStraight || challenge < 0.3 ? 1 : challenge < 0.58 ? 2 : 3
        const delta = 4 - rng.int(1, maxTurns)
        t.turns = delta % 4
        scrambled++
      }
    }

    // Guarantee at least two boundary tiles (or one if tiny) are unaligned.
    const minNeeded = Math.min(boundaryRot.length, challenge < 0.25 ? 1 : 2)
    while (scrambled < minNeeded && boundaryRot.length > 0) {
      const candidate = boundaryRot.find((t) => t.turns === 0)
      if (!candidate) break
      candidate.turns = 3
      scrambled++
    }

    // Flip twin-arc tiles with moderate probability so crests reward observation.
    for (const t of twinTiles) {
      if (rng.next() < 0.65) {
        t.turns = 1
      }
    }
  }
}

/** A panel as the builders make it; `generateNextBand` places it in its room. */
type PanelBuild = Omit<KumikoBand, 'room' | 'roomLength' | 'roomStep'>

/** Build a band from one of the hand-authored Japanese crests. */
function buildCrestBand(
  crest: CrestPattern,
  bandId: number,
  worldRowBase: number,
  challenge: number,
  rng: Rng,
): PanelBuild {
  const tiles: KumikoTile[] = crest.tiles.map((spec) => ({
    r: spec.r,
    c: spec.c,
    kind: spec.kind,
    baseMask: spec.kind === 'twin' ? ALL : spec.mask,
    canonicalMask: spec.kind === 'twin' ? ALL : spec.mask,
    canonicalParity: spec.parity ?? 0,
    turns: 0,
  }))
  scrambleBandTiles(tiles, challenge, rng)
  return {
    id: bandId,
    worldRowBase,
    tall: crest.tall,
    tone: crest.tone,
    tiles,
    solved: false,
    crestId: crest.id,
    crestName: crest.name,
    crestKanji: crest.kanji,
    crestDiscovered: false,
    // A crest is whole in itself: no thread runs into or out of it.
    sockets: [],
    anchors: [],
  }
}

type DualSquare = readonly [number, number]

/**
 * Convert a set of dual 2×2 squares on a `(tall) × KUMIKO_COLS` grid into a
 * guaranteed-closed port mask table (overlaps cancel, so shared edges vanish).
 */
function masksFromDualSquares(tall: number, squares: readonly DualSquare[]): number[][] {
  const masks = Array.from({ length: tall }, () => Array<number>(KUMIKO_COLS).fill(0))
  for (const [dr, dc] of squares) loopSquare(masks, dr, dc)
  return masks
}

/**
 * XOR one 2×2 loop into `masks`, whose top-left cell is (dr, dc). Rows outside
 * the panel are skipped: a loop half above the top is a thread that carries up
 * into the next panel, half below the bottom one that comes in from the last.
 */
function loopSquare(masks: number[][], dr: number, dc: number): void {
  const flip = (r: number, c: number, bits: number) => {
    if (r >= 0 && r < masks.length) masks[r]![c]! ^= bits
  }
  flip(dr, dc, S | E)
  flip(dr, dc + 1, S | W)
  flip(dr + 1, dc, N | E)
  flip(dr + 1, dc + 1, N | W)
}

function bandFromMasks(
  masks: number[][],
  bandId: number,
  worldRowBase: number,
  kindAt: (r: number, c: number) => TileKind,
  rng: Rng,
): PanelBuild {
  const tall = masks.length
  const tiles: KumikoTile[] = []
  for (let r = 0; r < tall; r++) {
    for (let c = 0; c < KUMIKO_COLS; c++) {
      const mask = masks[r]![c]!
      if (mask === 0) continue
      const twin = mask === ALL
      tiles.push({
        r,
        c,
        kind: twin ? 'twin' : kindAt(r, c),
        baseMask: mask,
        canonicalMask: mask,
        canonicalParity: twin ? (rng.int(0, 1) as 0 | 1) : 0,
        turns: 0,
      })
    }
  }
  const colsWith = (r: number, bit: number) =>
    tiles.filter((t) => t.r === r && t.baseMask & bit).map((t) => t.c)
  return {
    id: bandId,
    worldRowBase,
    tall,
    tone: TONES[(bandId - 1) % TONES.length]!,
    tiles,
    solved: false,
    crestId: null,
    crestName: null,
    crestKanji: null,
    crestDiscovered: false,
    sockets: colsWith(0, N),
    anchors: colsWith(tall - 1, S),
  }
}

/**
 * The first three panels teach, one idea each: a ring one turn from closing,
 * a bevelled diamond two turns away, and a crossing piece (shippō).
 */
function buildOpeningBand(bandId: 1 | 2 | 3, worldRowBase: number, rng: Rng): PanelBuild {
  if (bandId === 3) {
    const flip = rng.next() < 0.5
    const band = bandFromMasks(
      masksFromDualSquares(3, flip ? [[0, 1], [1, 2]] : [[0, 2], [1, 1]]),
      bandId,
      worldRowBase,
      () => 'arc',
      rng,
    )
    const boundary = rng.shuffle(band.tiles.filter((tile) => tile.kind !== 'twin' && isRotatableTile(tile)))
    for (const piece of boundary.slice(0, 3)) piece.turns = rng.next() < 0.65 ? 3 : 2
    return band
  }
  const band = bandFromMasks(
    masksFromDualSquares(2, [[0, 1], [0, 2]]),
    bandId,
    worldRowBase,
    () => (bandId === 1 ? 'arc' : 'miter'),
    rng,
  )
  const corners = rng.shuffle(band.tiles.filter((t) => t.baseMask !== (N | S) && t.baseMask !== (E | W)))
  for (const corner of corners.slice(0, bandId)) corner.turns = 3
  return band
}

/**
 * The shape of a panel, wherever it sits on the loom: which pieces, of what
 * kind, joined how. Two panels with the same shape look the same to a player.
 */
export function panelShape(band: Pick<KumikoBand, 'tiles'>): string {
  let minC = KUMIKO_COLS
  for (const t of band.tiles) if (t.c < minC) minC = t.c
  return band.tiles
    .map((t) => `${t.r},${t.c - minC}:${t.kind[0]}${t.canonicalMask}`)
    .sort()
    .join(' ')
}

type KindStyle = 'arc' | 'miter' | 'checker' | 'rows' | 'sides'

/** Each room weaves in its own style, like rooms of one house. */
const ROOM_STYLES: readonly KindStyle[] = ['arc', 'miter', 'checker', 'rows', 'sides']

/** How a panel mixes curves and 45° bevels. */
function kindsFor(style: KindStyle, tall: number, rng: Rng): (r: number, c: number) => TileKind {
  const first: TileKind = rng.next() < 0.5 ? 'arc' : 'miter'
  const other: TileKind = first === 'arc' ? 'miter' : 'arc'
  switch (style) {
    case 'arc':
    case 'miter':
      return () => style
    case 'checker':
      return (r, c) => ((r + c) % 2 === 0 ? first : other)
    case 'rows': {
      const split = rng.int(1, tall - 1)
      return (r) => (r < split ? first : other)
    }
    case 'sides': {
      const split = rng.int(1, KUMIKO_COLS - 1)
      return (_r, c) => (c < split ? first : other)
    }
  }
}

/**
 * A woven panel: the full width of the loom, densely filled with overlapping
 * 2×2 loops, so most pieces have neighbours on every side and one turn decides
 * the next. Overlapping loops (XOR) stay closed, so any set is solvable. The
 * last panel's threads come in at the bottom (its sockets are these anchors),
 * and some of this panel's loops reach over the top into the next one.
 */
function buildWovenBand(
  bandId: number,
  worldRowBase: number,
  challenge: number,
  rng: Rng,
  anchors: readonly number[],
  withSockets: boolean,
  room: number,
): PanelBuild {
  const tall = challenge < 0.25 ? 3 : challenge < 0.6 ? rng.int(3, 4) : rng.int(4, 5)
  const density = 0.3 + 0.28 * challenge
  const masks = Array.from({ length: tall }, () => Array<number>(KUMIKO_COLS).fill(0))
  // The loops below that reach up into this panel, recovered from where they arrive.
  let open = false
  for (let c = 0; c < KUMIKO_COLS - 1; c++) {
    open = open !== anchors.includes(c)
    if (open) loopSquare(masks, tall - 1, c)
  }
  let inside = 0
  for (let dr = 0; dr <= tall - 2; dr++) {
    for (let c = 0; c < KUMIKO_COLS - 1; c++) {
      if (rng.next() < density) {
        loopSquare(masks, dr, c)
        inside++
      }
    }
  }
  if (inside === 0) loopSquare(masks, rng.int(0, tall - 2), rng.int(0, KUMIKO_COLS - 2))
  if (withSockets) {
    for (let c = 0; c < KUMIKO_COLS - 1; c++) if (rng.next() < density * 0.55) loopSquare(masks, -1, c)
  }
  const band = bandFromMasks(masks, bandId, worldRowBase, kindsFor(ROOM_STYLES[room % ROOM_STYLES.length]!, tall, rng), rng)
  scrambleBandTiles(band.tiles, challenge, rng)
  return band
}

/**
 * One well-mixed seed per deal. XOR-ing the step in left neighbouring deals
 * with near-identical streams, so runs of panels made the same choices.
 */
function dealSeed(seed: number, step: number): number {
  let h = (seed ^ Math.imul(step + 1, 0x9e3779b1)) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return (h ^ (h >>> 16)) >>> 0
}

/** The most pieces a crest dealt to a sleepy player has. */
export const GENTLE_CREST_TILES = 10

export interface NextBandOptions {
  seed: number
  rngStep: number
  bandId: number
  worldRowBase: number
  challenge: number
  allowCrests: boolean
  /** Sleepy: deal only the smaller crests (at most `GENTLE_CREST_TILES` pieces). */
  gentleCrests?: boolean
  bandsSinceCrest: number
  recentCrests: readonly string[]
  discoveredCrests: readonly string[]
  /** Columns where the previous panel's threads carry up into this one. */
  anchors?: readonly number[]
  /** The room this panel is woven in (rooms change at each crest). */
  room: number
  /** Panels in this room, its crest included: the crest comes as the last of them. */
  roomLength: number
  /** `panelShape`s of the last few panels, so the next one doesn't repeat them. */
  avoidShapes?: readonly string[]
}

/**
 * Deal the next panel in the endless stream. A curated crest closes each room
 * as its last panel. A thread can't run into a crest, so the panel before one is
 * woven without sockets.
 */
export function generateNextBand(opts: NextBandOptions): {
  band: KumikoBand
  rngStep: number
  bandsSinceCrest: number
  recentCrests: string[]
} {
  const rng = createRng(dealSeed(opts.seed, opts.rngStep))
  const anchors = opts.anchors ?? []
  const { room, roomLength } = opts
  // `since` panels of the room are dealt; the crest is the room's last panel.
  const placed = (build: PanelBuild): KumikoBand => ({ ...build, room, roomLength, roomStep: opts.bandsSinceCrest + 1 })
  const crestDue = (bandId: number, since: number) => opts.allowCrests && bandId >= 4 && since + 1 >= roomLength

  if (crestDue(opts.bandId, opts.bandsSinceCrest) && anchors.length === 0) {
    // Prefer undiscovered crests not seen recently, then any non-recent crest.
    const recentSet = new Set(opts.recentCrests)
    const discoveredSet = new Set(opts.discoveredCrests)
    const crests = opts.gentleCrests
      ? VERIFIED_CRESTS.filter((c) => c.tiles.length <= GENTLE_CREST_TILES)
      : VERIFIED_CRESTS
    let pool = crests.filter((c) => !discoveredSet.has(c.id) && !recentSet.has(c.id))
    if (pool.length === 0) pool = crests.filter((c) => !recentSet.has(c.id))
    if (pool.length === 0) pool = [...crests]

    const crest = rng.pick(pool)
    const band = buildCrestBand(crest, opts.bandId, opts.worldRowBase, opts.challenge, rng)
    return {
      band: placed(band),
      rngStep: opts.rngStep + 1,
      bandsSinceCrest: 0,
      recentCrests: [...opts.recentCrests, crest.id].slice(-6),
    }
  }

  let band: PanelBuild
  if (opts.bandId <= 3) {
    band = buildOpeningBand(opts.bandId as 1 | 2 | 3, opts.worldRowBase, rng)
  } else {
    const withSockets = !crestDue(opts.bandId + 1, opts.bandsSinceCrest + 1)
    const avoid = new Set(opts.avoidShapes ?? [])
    band = buildWovenBand(opts.bandId, opts.worldRowBase, opts.challenge, rng, anchors, withSockets, room)
    for (let attempt = 0; attempt < 4 && avoid.has(panelShape(band)); attempt++) {
      band = buildWovenBand(opts.bandId, opts.worldRowBase, opts.challenge, rng, anchors, withSockets, room)
    }
  }
  return {
    band: placed(band),
    rngStep: opts.rngStep + 1,
    bandsSinceCrest: opts.bandsSinceCrest + 1,
    recentCrests: [...opts.recentCrests],
  }
}
