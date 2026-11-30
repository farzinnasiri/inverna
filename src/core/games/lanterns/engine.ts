/**
 * Lanterns: carry light up a tower of floors.
 *
 * Each floor is a small grid of pipe pieces. Light comes in at the bottom
 * (from the lantern below the first floor, or from where the last floor's
 * light left), and flows through every pipe it can reach. Turn pieces until
 * the light reaches every one, every lantern at a pipe's end glows, and no
 * pipe leaks. The floor's light then leaves through the top and becomes the
 * next floor's source.
 *
 * Every floor is a tree grown from its sources, so its authored orientation
 * always lights it; any other orientation that lights everything with no
 * loose ends counts too.
 *
 * There are no difficulty levels: the tower reads how each floor went (spare
 * turns, hints, time per needed turn) and deals the floors after it a little
 * bigger and more scrambled, or smaller, and every floor eases off as the
 * night winds down. Every five floors is a landing, where the light changes.
 * Pure TypeScript and deterministic: time comes in as an argument.
 */
import { createRng, type Rng } from '../../rng'
import { isArrayOf, isNumber, isRecord } from '../../decode'

/** Ports: North=1, East=2, South=4, West=8 (local row 0 is the top). */
const N = 1
const E = 2
const S = 4
const W = 8
const DR = [-1, 0, 1, 0]
const DC = [0, 1, 0, -1]

export const LANTERN_COLS = 5

export interface LanternPiece {
  r: number
  c: number
  /** Ports in the authored orientation. */
  base: number
  /** Quarter turns clockwise from the authored orientation. */
  turns: number
}

export interface LanternFloor {
  id: number
  /** World rows below this floor (floors stack upward and touch). */
  rowBase: number
  tall: number
  /** Columns where light comes in at the bottom. */
  entries: number[]
  /** Columns where light leaves at the top, into the next floor. */
  exits: number[]
  pieces: LanternPiece[]
  /** Quarter turns the floor needed as dealt. */
  par: number
}

export interface LanternsState {
  version: 3
  seed: number
  rngStep: number
  /** `[floor being lit, next floor]`. */
  floors: LanternFloor[]
  /** Floors already lit tonight, oldest first (a few kept to show below). */
  lit: LanternFloor[]
  floorsLit: number
  /** How hard floors are dealt, 0..1, learned from how floors go. */
  challenge: number
  /** How far into the wind-down the night was at the last deal, 0..1. */
  windDown: number
  /** Turns and hints spent on the floor being lit. */
  turns: number
  hints: number
}

/** Floors per landing: the light changes colour at each one. */
export const LANDING_FLOORS = 5

/** Which landing a floor is on (0 for the first five floors). */
export const landingOf = (floorId: number) => Math.floor((Math.max(1, floorId) - 1) / LANDING_FLOORS)

const clamp01 = (v: number) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0))

/** How hard the next floors are: the learned challenge, eased as the night winds down. */
const effective = (state: Pick<LanternsState, 'challenge' | 'windDown'>) => clamp01(state.challenge * (1 - 0.6 * state.windDown))

export function rotateMask(mask: number, turns: number): number {
  let m = mask & 15
  const t = ((turns % 4) + 4) % 4
  for (let i = 0; i < t; i++) m = ((m << 1) & 15) | (m & 8 ? 1 : 0)
  return m
}

export const portsOf = (mask: number) => [0, 1, 2, 3].filter((d) => mask & (1 << d))
const isStraight = (mask: number) => mask === (N | S) || mask === (E | W)

/** Width and height of floor `index`: two small teaching floors, then the full width, taller as `hard` grows. */
export function floorSize(index: number, hard: number): { width: number; tall: number; c0: number } {
  if (index === 0) return { width: 3, tall: 2, c0: 1 }
  if (index === 1) return { width: 3, tall: 3, c0: 1 }
  if (index === 2) return { width: 5, tall: 3, c0: 0 }
  return { width: 5, tall: 3 + Math.round(clamp01(hard) * 2), c0: 0 }
}

function makeFloor(id: number, rowBase: number, entries: readonly number[], hard: number, rng: Rng): LanternFloor {
  const index = id - 1
  const { width, tall, c0 } = floorSize(index, hard)
  const next = floorSize(index + 1, hard)
  const masks = new Map<string, number>()
  const key = (r: number, c: number) => `${r},${c}`
  for (let r = 0; r < tall; r++) for (let c = c0; c < c0 + width; c++) masks.set(key(r, c), 0)

  // Grow one tree from the sources (randomised Prim): branchy, so plenty of lanterns.
  const inTree = new Set<string>()
  const frontier: [number, number, number][] = []
  const grow = (r: number, c: number) => {
    inTree.add(key(r, c))
    for (let d = 0; d < 4; d++) {
      const nr = r + DR[d]!
      const nc = c + DC[d]!
      if (masks.has(key(nr, nc)) && !inTree.has(key(nr, nc))) frontier.push([r, c, d])
    }
  }
  for (const c of entries) {
    masks.set(key(tall - 1, c), masks.get(key(tall - 1, c))! | S)
    grow(tall - 1, c)
  }
  while (inTree.size < masks.size && frontier.length) {
    const [r, c, d] = frontier.splice(rng.int(0, frontier.length - 1), 1)[0]!
    const nr = r + DR[d]!
    const nc = c + DC[d]!
    if (inTree.has(key(nr, nc))) continue
    masks.set(key(r, c), masks.get(key(r, c))! | (1 << d))
    masks.set(key(nr, nc), masks.get(key(nr, nc))! | (1 << ((d + 2) % 4)))
    grow(nr, nc)
  }

  // Light leaves through the top where the next floor stands; two ways once floors are wide.
  const above = Array.from({ length: width }, (_, i) => c0 + i).filter((c) => c >= next.c0 && c < next.c0 + next.width)
  const exitCount = index >= 3 && width === 5 && hard > 0.45 && rng.next() < 0.5 ? 2 : 1
  const exits = rng.shuffle(above).slice(0, exitCount).sort((a, b) => a - b)
  for (const c of exits) masks.set(key(0, c), masks.get(key(0, c))! | N)

  const pieces: LanternPiece[] = [...masks].map(([k, base]) => {
    const [r, c] = k.split(',').map(Number) as [number, number]
    return { r, c, base, turns: 0 }
  })
  const floor: LanternFloor = { id, rowBase, tall, entries: [...entries], exits, pieces, par: 0 }

  // Turn pieces away. The first floor is one turn from lit; later floors mix most pieces.
  const turnable = pieces.filter((p) => p.base !== 15)
  const scramble = (p: LanternPiece) => {
    p.turns = isStraight(p.base) ? 1 : rng.int(1, 3)
  }
  if (index === 0) rng.pick(turnable.filter((p) => !isStraight(p.base))).turns = 3
  else if (index === 1) for (const p of rng.shuffle(turnable).slice(0, 3)) scramble(p)
  else {
    const share = 0.5 + 0.45 * clamp01(hard)
    for (const p of turnable) if (rng.next() < share) scramble(p)
  }
  if (lightFloor(floor).solved) scramble(turnable[0]!)
  floor.par = pieces.reduce((n, p) => n + turnsHome(p), 0)
  return floor
}

export interface FloorLight {
  /** Steps from the source for each lit piece (by piece index); undefined when dark. */
  dist: (number | undefined)[]
  /** The port light enters each lit piece through. */
  from: (number | undefined)[]
  /** Every piece lit, every pipe end met: the floor is done. */
  solved: boolean
  /** Lit pieces with a single pipe: the lanterns. */
  lanternsLit: number
  lanterns: number
}

/** Follow the light from the floor's sources through every pipe that meets another. */
export function lightFloor(floor: LanternFloor): FloorLight {
  const at = new Map(floor.pieces.map((p, i) => [`${p.r},${p.c}`, i]))
  const mask = (p: LanternPiece) => rotateMask(p.base, p.turns)
  const meets = (p: LanternPiece, d: number) => {
    const j = at.get(`${p.r + DR[d]!},${p.c + DC[d]!}`)
    if (j !== undefined) return (mask(floor.pieces[j]!) & (1 << ((d + 2) % 4))) !== 0
    if (d === 0 && p.r === 0) return floor.exits.includes(p.c)
    if (d === 2 && p.r === floor.tall - 1) return floor.entries.includes(p.c)
    return false
  }
  const dist: (number | undefined)[] = floor.pieces.map(() => undefined)
  const from: (number | undefined)[] = floor.pieces.map(() => undefined)
  const queue: number[] = []
  floor.pieces.forEach((p, i) => {
    if (p.r === floor.tall - 1 && floor.entries.includes(p.c) && mask(p) & S) {
      dist[i] = 0
      from[i] = 2
      queue.push(i)
    }
  })
  while (queue.length) {
    const i = queue.shift()!
    const p = floor.pieces[i]!
    for (const d of portsOf(mask(p))) {
      const j = at.get(`${p.r + DR[d]!},${p.c + DC[d]!}`)
      if (j === undefined || dist[j] !== undefined || !meets(p, d)) continue
      dist[j] = dist[i]! + 1
      from[j] = (d + 2) % 4
      queue.push(j)
    }
  }
  let lanterns = 0
  let lanternsLit = 0
  floor.pieces.forEach((p, i) => {
    if (portsOf(p.base).length !== 1) return
    lanterns++
    if (dist[i] !== undefined) lanternsLit++
  })
  const solved = floor.pieces.every((p, i) => dist[i] !== undefined && portsOf(mask(p)).every((d) => meets(p, d)))
  return { dist, from, solved, lanternsLit, lanterns }
}

function nextFloor(state: LanternsState, id: number, rowBase: number, entries: readonly number[]) {
  const rng = createRng(dealSeed(state.seed, state.rngStep))
  return { floor: makeFloor(id, rowBase, entries, effective(state), rng), rngStep: state.rngStep + 1 }
}

function dealSeed(seed: number, step: number): number {
  let h = (seed ^ Math.imul(step + 1, 0x9e3779b1)) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return (h ^ (h >>> 16)) >>> 0
}

function fill(state: LanternsState): LanternsState {
  let cur = state
  while (cur.floors.length < 2) {
    const below = cur.floors.at(-1) ?? cur.lit.at(-1)
    const id = below ? below.id + 1 : 1
    const rowBase = below ? below.rowBase + below.tall : 0
    const dealt = nextFloor(cur, id, rowBase, below ? below.exits : [2])
    cur = { ...cur, rngStep: dealt.rngStep, floors: [...cur.floors, dealt.floor] }
  }
  return cur
}

/** Where a new tower's challenge starts before it has seen a floor. */
const START_CHALLENGE = 0.35

export function createLanterns(opts: { seed: number; windDown?: number }): LanternsState {
  return fill({
    version: 3,
    seed: opts.seed >>> 0,
    rngStep: 0,
    floors: [],
    lit: [],
    floorsLit: 0,
    challenge: START_CHALLENGE,
    windDown: clamp01(opts.windDown ?? 0),
    turns: 0,
    hints: 0,
  })
}

/** Turn one piece of the floor being lit a quarter turn clockwise. */
export function turnPiece(state: LanternsState, index: number, opts?: { hint?: boolean }): LanternsState {
  const floor = state.floors[0]
  const piece = floor?.pieces[index]
  if (!floor || !piece || lightFloor(floor).solved) return state
  const pieces = floor.pieces.map((p, i) => (i === index ? { ...p, turns: (p.turns + 1) % 4 } : p))
  return {
    ...state,
    floors: [{ ...floor, pieces }, ...state.floors.slice(1)],
    turns: state.turns + 1,
    hints: state.hints + (opts?.hint ? 1 : 0),
  }
}

/**
 * How a lit floor moves the challenge. Clean and quick (few spare turns, no
 * hints, under ~2.5s a needed turn): up a step. Hints, or slow and wandering:
 * down. Anything else: up a little, so a steady player keeps climbing.
 */
export function nextChallenge(challenge: number, floor: { par: number }, play: { turns: number; hints: number; ms: number }): number {
  const par = Math.max(1, floor.par)
  const spare = Math.max(0, play.turns - par)
  const perTurn = play.ms / par
  let delta = 0.03
  if (play.hints > 0) delta = -0.06 * Math.min(3, play.hints)
  else if (spare <= par * 0.5 && perTurn < 2500) delta = 0.08
  else if (perTurn > 7000 || spare > par * 2) delta = -0.05
  return clamp01(challenge + delta)
}

/** How many quarter turns bring a piece back to a way that lights the floor. */
export function turnsHome(piece: LanternPiece): number {
  const target = piece.base
  for (let k = 0; k < 4; k++) if (rotateMask(piece.base, piece.turns + k) === target) return k
  return 0
}

/**
 * One quarter turn toward the light: a piece the light already reaches or
 * borders first, so pressing Hint again and again walks the light upward.
 */
export function hintPiece(state: LanternsState): number | null {
  const floor = state.floors[0]
  if (!floor) return null
  const light = lightFloor(floor)
  if (light.solved) return null
  const at = new Map(floor.pieces.map((p, i) => [`${p.r},${p.c}`, i]))
  let best: number | null = null
  let bestScore = Infinity
  floor.pieces.forEach((p, i) => {
    if (turnsHome(p) === 0) return
    const near = DR.some((dr, d) => {
      const j = at.get(`${p.r + dr},${p.c + DC[d]!}`)
      return j !== undefined && light.dist[j] !== undefined
    })
    const fromBelow = p.r === floor.tall - 1 && floor.entries.includes(p.c)
    const score = (light.dist[i] !== undefined ? 0 : near || fromBelow ? 1 : 2) * 10 + (floor.tall - p.r)
    if (score < bestScore) {
      bestScore = score
      best = i
    }
  })
  return best
}

/**
 * Once a floor is lit, its light rises: it joins the tower below and the next
 * floor is dealt. `ms` is how long the floor took (play time); `windDown` is
 * how far into the wind-down the night is now.
 */
export function climb(state: LanternsState, play: { ms: number; windDown: number } = { ms: 0, windDown: state.windDown }): LanternsState {
  const floor = state.floors[0]
  if (!floor) return state
  if (!lightFloor(floor).solved) return state
  return fill({
    ...state,
    floors: state.floors.slice(1),
    lit: [...state.lit, floor].slice(-8),
    floorsLit: state.floorsLit + 1,
    challenge: nextChallenge(state.challenge, floor, { turns: state.turns, hints: state.hints, ms: play.ms }),
    windDown: clamp01(play.windDown),
    turns: 0,
    hints: 0,
  })
}

const isPiece = (v: unknown): v is LanternPiece =>
  isRecord(v) &&
  isNumber(v.r) &&
  isNumber(v.c) &&
  isNumber(v.base) &&
  isNumber(v.turns) &&
  Number.isInteger(v.r) &&
  Number.isInteger(v.c) &&
  Number.isInteger(v.base) &&
  Number.isInteger(v.turns) &&
  v.c >= 0 &&
  v.c < LANTERN_COLS &&
  v.r >= 0 &&
  v.base > 0 &&
  v.base <= 15 &&
  v.turns >= 0 &&
  v.turns <= 3

const isColumns = (v: unknown): v is number[] =>
  isArrayOf(isNumber)(v) && v.every((c) => Number.isInteger(c) && c >= 0 && c < LANTERN_COLS)

const isFloor = (v: unknown): v is LanternFloor =>
  isRecord(v) &&
  isNumber(v.id) &&
  isNumber(v.rowBase) &&
  isNumber(v.tall) &&
  Number.isInteger(v.tall) &&
  v.tall >= 1 &&
  v.tall <= 12 &&
  isColumns(v.entries) &&
  isColumns(v.exits) &&
  // Light has to come in and go on up; the next floor is dealt from the exits.
  v.entries.length > 0 &&
  v.exits.length > 0 &&
  isArrayOf(isPiece)(v.pieces) &&
  isNumber(v.par) &&
  v.pieces.length > 0 &&
  v.pieces.every((p) => p.r < Number(v.tall)) &&
  new Set(v.pieces.map((p) => p.r * LANTERN_COLS + p.c)).size === v.pieces.length &&
  // A damaged floor that can't be lit even as dealt would leave the player stuck.
  lightFloor({ ...v, pieces: v.pieces.map((p) => ({ ...p, turns: 0 })) } as LanternFloor).solved

export function isLanternsState(v: unknown): v is LanternsState {
  return (
    isRecord(v) &&
    v.version === 3 &&
    isNumber(v.seed) &&
    isNumber(v.rngStep) &&
    isNumber(v.floorsLit) &&
    isNumber(v.challenge) &&
    v.challenge >= 0 &&
    v.challenge <= 1 &&
    isNumber(v.windDown) &&
    v.windDown >= 0 &&
    v.windDown <= 1 &&
    isNumber(v.turns) &&
    isNumber(v.hints) &&
    isArrayOf(isFloor)(v.floors) &&
    v.floors.length === 2 &&
    isArrayOf(isFloor)(v.lit) &&
    // Each floor's light goes on where the one below leaves it.
    sameColumns(v.floors[0]!.exits, v.floors[1]!.entries) &&
    (v.lit.length === 0 || sameColumns(v.lit.at(-1)!.exits, v.floors[0]!.entries))
  )
}

const sameColumns = (a: readonly number[], b: readonly number[]) =>
  a.length === b.length && [...a].sort().every((c, i) => c === [...b].sort()[i])
