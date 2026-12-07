/**
 * Thread — classic Connect the Dots / Flow Free engine for Inverna.
 *
 * Pure TypeScript: zero DOM, zero React, zero Math.random. Plain serialisable
 * JSON state in, plain state out. Ports to React Native / Expo unchanged.
 *
 * Calm progression:
 * - calm < 0.15: engaging 7×7 and 6×6 boards (5–7 pairs)
 * - 0.15 <= calm < 0.65: moderate 6×6 boards (5–6 pairs)
 * - calm >= 0.65: gentle 5×5 boards (4–5 pairs)
 */
import { hasNumbers, isArrayOf, isBoolean, isIntIn, isNullable, isOneOf, isRecord, isString } from '../../decode'
import { clamp01 } from '../../math'
import { createRng } from '../../rng'

/** Matches Inverna's 7 Ember piece colour tokens (`src/design/tokens.ts`). */
export type PieceColor = 'ember' | 'saffron' | 'honey' | 'moss' | 'clay' | 'rose' | 'sand'

export const PIECE_COLORS: readonly PieceColor[] = [
  'ember',
  'saffron',
  'honey',
  'moss',
  'clay',
  'rose',
  'sand',
] as const

export interface Cell {
  row: number
  col: number
}

export interface ThreadPair {
  color: PieceColor
  a: Cell
  b: Cell
}

export interface ThreadPuzzlePair extends ThreadPair {
  /** Verified orthogonal path from `a` to `b` (inclusive). */
  solution: readonly Cell[]
}

export type BoardSize = 5 | 6 | 7

export interface ThreadPuzzle {
  id: string
  size: BoardSize
  pairs: readonly ThreadPuzzlePair[]
}

export type PathMap = Partial<Record<PieceColor, Cell[]>>

export interface ThreadState {
  /** 1-based puzzle counter. */
  puzzleNumber: number
  /** Canonical puzzle id from PUZZLES. */
  puzzleId: string
  /** Grid dimension (size × size). */
  size: BoardSize
  /** Endpoint pairs on this board (after any symmetry transform). */
  pairs: ThreadPair[]
  /** Drawn orthogonal paths per colour. */
  paths: PathMap
  /** Colour currently being dragged, or null when idle. */
  activeColor: PieceColor | null
  /** Pre-stroke paths snapshot used to push onto history when a stroke finishes. */
  strokeSnapshot: PathMap | null
  /** Undo stack of previous path maps (capped at MAX_HISTORY). */
  history: PathMap[]
  /** Count of completed strokes that changed the board. */
  moves: number
  /** True when every pair is connected AND 100% of grid cells are filled. */
  solved: boolean
  /** Calm snapshot (0..1) used when building this puzzle. */
  calm: number
  /** Recently played puzzle IDs to avoid immediate repeats. */
  playedIds: string[]
  /** Mulberry32 internal state for deterministic subsequent puzzles. */
  rngState: number
}

export interface CreateThreadOptions {
  seed?: number
  calm?: number
  puzzleNumber?: number
  puzzleId?: string
}

const MAX_HISTORY = 60

/* -------------------------------------------------------------------------- */
/*  Curated 100%-grid-filling puzzle library (21 puzzles: 7 each of 5/6/7)    */
/* -------------------------------------------------------------------------- */

const COLOR_CHAR: Record<string, PieceColor> = {
  e: 'ember',
  s: 'saffron',
  h: 'honey',
  m: 'moss',
  c: 'clay',
  r: 'rose',
  n: 'sand',
}

/** Parse compact puzzle strings: `'e:000102 s:0414...'` (each pair of digits is `row,col`). */
function definePuzzle(id: string, size: BoardSize, encoded: string): ThreadPuzzle {
  const pairs: ThreadPuzzlePair[] = encoded.split(' ').map((token) => {
    const [ch, digits] = token.split(':') as [string, string]
    const solution: Cell[] = []
    for (let i = 0; i < digits.length; i += 2) {
      solution.push({ row: +digits[i]!, col: +digits[i + 1]! })
    }
    return { color: COLOR_CHAR[ch]!, a: solution[0]!, b: solution[solution.length - 1]!, solution }
  })
  return { id, size, pairs }
}

export const PUZZLES: readonly ThreadPuzzle[] = [
  // 5×5 (7 gentle puzzles, 25 cells)
  definePuzzle('5x5-1', 5, 'e:000102031323 s:041424344443 h:102030404142 m:12112131 r:223233'),
  definePuzzle('5x5-2', 5, 'e:001020304041 s:1101020313 h:041424344443 m:12222131 c:23333242'),
  definePuzzle('5x5-3', 5, 'e:000102031323 h:041424343332 m:1110203040 n:1222213141424344'),
  definePuzzle('5x5-4', 5, 's:00011121 e:12020304142434 r:102030404142 m:1323334344 n:223231'),
  definePuzzle('5x5-5', 5, 'c:0010111222 s:010203041424344443 h:1323333231 e:212030404142'),
  definePuzzle('5x5-6', 5, 'm:000102121323 e:030414243433 h:2232424344 r:1020304041 n:112131'),
  definePuzzle('5x5-7', 5, 'e:0010112131 h:01021222 c:03041424344443 m:13233332 s:2030404142'),
  // 6×6 (7 moderate puzzles, 36 cells)
  definePuzzle('6x6-1', 6, 'e:00010203132322 s:05041424344443 h:102030405051 m:1211213141 r:3332425253545545352515'),
  definePuzzle('6x6-2', 6, 'e:000102121323 s:0304051525354544 h:10203040505152 m:11213141 c:14243433 n:22324243535455'),
  definePuzzle('6x6-3', 6, 'r:0010112131 s:0102031323 e:04051525354544 m:1222324241 h:1424343343535455 c:203040505152'),
  definePuzzle('6x6-4', 6, 'e:000102122232 s:23130304051525354544 h:11102030405051 m:1424343343535455 r:2131414252'),
  definePuzzle('6x6-5', 6, 'e:20100001 h:0203132322 m:05041424343332 c:1211213141424344 n:304050515253 r:152535455554'),
  definePuzzle('6x6-6', 6, 's:0001020313142434 e:040515253545 r:102030405051 m:1211213141 h:232232425253 n:3343445455'),
  definePuzzle('6x6-7', 6, 'h:00010203132333 c:050414243444 e:1110203040505152 m:1222213141 s:32424353545545352515'),
  // 7×7 (7 engaging puzzles, 49 cells)
  definePuzzle('7x7-1', 7, 'e:00010203132333 s:443424140405061626364656 h:1020304050606162 m:12112131415152 c:152535455554 r:223242435363646566'),
  definePuzzle('7x7-2', 7, 'e:0001021222 s:0403132324344454646566 h:050616263646 m:10203040505152 c:1121314142 r:14152535455556 n:3233435363626160'),
  definePuzzle('7x7-3', 7, 'e:0010112131 h:0102031323243444546463 m:0405061626364656 s:1222324241 r:1415253545556566 c:2030405051 n:33435352626160'),
  definePuzzle('7x7-4', 7, 'e:0001020304141525354544 s:0506162636465655 h:121110203040506061 m:1323223242 r:21314151526263 n:243433435354646566'),
  definePuzzle('7x7-5', 7, 'e:0001020313233343 s:5444342414040506162636465666 h:111020304050606162 m:122221314151 r:324252536364655545352515'),
  definePuzzle('7x7-6', 7, 'e:0001111222 s:0203041424344443 h:05061626364656666564 m:102030405051 c:13233332 r:1525354555545363 n:2131414252626160'),
  definePuzzle('7x7-7', 7, 'e:00011112222333 s:02030405152535455554 h:061626364656666564 m:1020304041 r:13142434444353636261 n:2131324252515060'),
] as const

/* -------------------------------------------------------------------------- */
/*  Cell, path & puzzle helpers                                               */
/* -------------------------------------------------------------------------- */

export function sameCell(a: Cell, b: Cell): boolean {
  return a.row === b.row && a.col === b.col
}

export function isInBounds(size: number, cell: Cell): boolean {
  return (
    Number.isInteger(cell.row) &&
    Number.isInteger(cell.col) &&
    cell.row >= 0 &&
    cell.row < size &&
    cell.col >= 0 &&
    cell.col < size
  )
}

export function isOrthogonallyAdjacent(a: Cell, b: Cell): boolean {
  return Math.abs(a.row - b.row) + Math.abs(a.col - b.col) === 1
}

function clonePaths(paths: PathMap): PathMap {
  const copy: PathMap = {}
  for (const color of PIECE_COLORS) {
    const path = paths[color]
    if (path && path.length > 0) {
      copy[color] = path.map((c) => ({ row: c.row, col: c.col }))
    }
  }
  return copy
}

function pathsEqual(a: PathMap, b: PathMap): boolean {
  for (const color of PIECE_COLORS) {
    const pa = a[color] ?? []
    const pb = b[color] ?? []
    if (pa.length !== pb.length) return false
    for (let i = 0; i < pa.length; i++) {
      if (!sameCell(pa[i]!, pb[i]!)) return false
    }
  }
  return true
}

function transformCell(cell: Cell, size: number, symmetry: number): Cell {
  const max = size - 1
  const s = ((symmetry % 8) + 8) % 8
  let { row, col } = cell
  if (s >= 4) {
    col = max - col
  }
  const rot = s % 4
  for (let i = 0; i < rot; i++) {
    const nextRow = col
    const nextCol = max - row
    row = nextRow
    col = nextCol
  }
  return { row, col }
}

function findPair(pairs: readonly ThreadPair[], color: PieceColor): ThreadPair | undefined {
  return pairs.find((p) => p.color === color)
}

export function getEndpointAt(state: Pick<ThreadState, 'pairs'>, cell: Cell): ThreadPair | null {
  for (const pair of state.pairs) {
    if (sameCell(pair.a, cell) || sameCell(pair.b, cell)) return pair
  }
  return null
}

export function getPathOwnerAt(
  state: Pick<ThreadState, 'paths'>,
  cell: Cell,
): { color: PieceColor; index: number } | null {
  for (const color of PIECE_COLORS) {
    const path = state.paths[color]
    if (!path || path.length === 0) continue
    const index = path.findIndex((c) => sameCell(c, cell))
    if (index !== -1) return { color, index }
  }
  return null
}

export function isPairConnected(pair: ThreadPair, path: readonly Cell[] | undefined): boolean {
  if (!path || path.length < 2) return false
  const first = path[0]!
  const last = path[path.length - 1]!
  return (
    (sameCell(first, pair.a) && sameCell(last, pair.b)) ||
    (sameCell(first, pair.b) && sameCell(last, pair.a))
  )
}

export function countConnectedPairs(state: Pick<ThreadState, 'pairs' | 'paths'>): number {
  let count = 0
  for (const pair of state.pairs) {
    if (isPairConnected(pair, state.paths[pair.color])) count++
  }
  return count
}

export function isAllPairsConnected(state: Pick<ThreadState, 'pairs' | 'paths'>): boolean {
  return state.pairs.length > 0 && countConnectedPairs(state) === state.pairs.length
}

/**
 * Count grid cells covered by drawn paths (paths of length >= 2).
 * Returns 0 on a fresh empty board and `size * size` when 100% filled.
 */
export function countFilledCells(state: Pick<ThreadState, 'size' | 'paths'>): number {
  const occupied = new Set<number>()
  for (const color of PIECE_COLORS) {
    const path = state.paths[color]
    if (!path || path.length < 2) continue
    for (const cell of path) {
      occupied.add(cell.row * state.size + cell.col)
    }
  }
  return occupied.size
}

export function boardFillPercent(state: Pick<ThreadState, 'size' | 'paths'>): number {
  const total = state.size * state.size
  if (total <= 0) return 0
  return Math.round((countFilledCells(state) / total) * 100)
}

export function isBoardSolved(
  size: number,
  pairs: readonly ThreadPair[],
  paths: PathMap,
): boolean {
  if (pairs.length === 0) return false
  const occupied = new Set<number>()
  for (const pair of pairs) {
    const path = paths[pair.color]
    if (!isPairConnected(pair, path)) return false
    for (let i = 0; i < path!.length; i++) {
      const cell = path![i]!
      if (!isInBounds(size, cell)) return false
      if (i > 0 && !isOrthogonallyAdjacent(path![i - 1]!, cell)) return false
      const key = cell.row * size + cell.col
      if (occupied.has(key)) return false
      occupied.add(key)
    }
  }
  return occupied.size === size * size
}

/* -------------------------------------------------------------------------- */
/*  Calm progression & puzzle selection                                       */
/* -------------------------------------------------------------------------- */

/**
 * Select board size for a given `calm` level (0..1) and 1-based puzzle number:
 * - calm >= 0.65: gentle 5×5 boards (Easy, or late in a wind-down)
 * - 0.15 <= calm < 0.65: moderate 6×6 boards (Medium is 0.3)
 * - calm < 0.15: engaging 7×7 and 6×6 boards (Hard is 0)
 */
export function sizeForCalm(calm: number, puzzleNumber = 1): BoardSize {
  const c = clamp01(calm)
  if (c >= 0.65) return 5
  if (c >= 0.15) return 6
  return puzzleNumber % 3 === 2 ? 6 : 7
}

function pickPuzzle(
  calm: number,
  puzzleNumber: number,
  playedIds: readonly string[],
  rng: ReturnType<typeof createRng>,
  explicitPuzzleId?: string,
): { puzzle: ThreadPuzzle; symmetry: number; nextPlayedIds: string[] } {
  if (explicitPuzzleId) {
    const found = PUZZLES.find((p) => p.id === explicitPuzzleId)
    if (found) {
      const nextPlayed = playedIds.includes(found.id) ? [...playedIds] : [...playedIds, found.id]
      return { puzzle: found, symmetry: 0, nextPlayedIds: nextPlayed }
    }
  }

  const targetSize = sizeForCalm(calm, puzzleNumber)
  const pool = PUZZLES.filter((p) => p.size === targetSize)
  const playedSet = new Set(playedIds)
  const fresh = pool.filter((p) => !playedSet.has(p.id))

  let puzzle: ThreadPuzzle
  let symmetry = 0
  let nextPlayedIds: string[]

  if (fresh.length > 0) {
    puzzle = rng.pick(fresh)
    nextPlayedIds = [...playedIds, puzzle.id]
  } else {
    // All puzzles in this size tier have been played — avoid immediate repeat and rotate/mirror for freshness.
    const lastId = playedIds[playedIds.length - 1]
    const candidates = pool.filter((p) => p.id !== lastId)
    puzzle = rng.pick(candidates.length > 0 ? candidates : pool)
    symmetry = rng.int(1, 7)
    // Keep IDs from other size tiers, reset this tier to just the newly chosen puzzle.
    const otherTierIds = playedIds.filter((id) => !pool.some((p) => p.id === id))
    nextPlayedIds = [...otherTierIds, puzzle.id]
  }

  return { puzzle, symmetry, nextPlayedIds }
}

function buildStateFromPuzzle(
  puzzle: ThreadPuzzle,
  symmetry: number,
  puzzleNumber: number,
  calm: number,
  playedIds: string[],
  rngState: number,
): ThreadState {
  const pairs: ThreadPair[] = puzzle.pairs.map((pair) => ({
    color: pair.color,
    a: transformCell(pair.a, puzzle.size, symmetry),
    b: transformCell(pair.b, puzzle.size, symmetry),
  }))

  return {
    puzzleNumber,
    puzzleId: puzzle.id,
    size: puzzle.size,
    pairs,
    paths: {},
    activeColor: null,
    strokeSnapshot: null,
    history: [],
    moves: 0,
    solved: false,
    calm: clamp01(calm),
    playedIds,
    rngState,
  }
}

export function createThread(opts: CreateThreadOptions = {}): ThreadState {
  const seed = opts.seed ?? 1
  const calm = clamp01(opts.calm ?? 0)
  const puzzleNumber = opts.puzzleNumber ?? 1
  const rng = createRng(seed)

  const { puzzle, symmetry, nextPlayedIds } = pickPuzzle(
    calm,
    puzzleNumber,
    [],
    rng,
    opts.puzzleId,
  )
  return buildStateFromPuzzle(puzzle, symmetry, puzzleNumber, calm, nextPlayedIds, rng.state())
}

/* -------------------------------------------------------------------------- */
/*  Path editing state machine                                                */
/* -------------------------------------------------------------------------- */

/**
 * Begin drawing from `cell`.
 * - Starting on an endpoint clears that colour's previous path and begins `[cell]`.
 * - Starting on an existing path trims it back to `cell` and resumes drawing from there.
 */
export function startPath(state: ThreadState, cell: Cell): ThreadState {
  if (state.solved) return state
  if (!isInBounds(state.size, cell)) return state

  const endpointPair = getEndpointAt(state, cell)
  if (endpointPair) {
    const snapshot = state.strokeSnapshot ? clonePaths(state.strokeSnapshot) : clonePaths(state.paths)
    const nextPaths = clonePaths(state.paths)
    nextPaths[endpointPair.color] = [{ row: cell.row, col: cell.col }]
    return {
      ...state,
      paths: nextPaths,
      activeColor: endpointPair.color,
      strokeSnapshot: snapshot,
    }
  }

  const owner = getPathOwnerAt(state, cell)
  if (owner) {
    const snapshot = state.strokeSnapshot ? clonePaths(state.strokeSnapshot) : clonePaths(state.paths)
    const nextPaths = clonePaths(state.paths)
    const existing = nextPaths[owner.color]!
    nextPaths[owner.color] = existing.slice(0, owner.index + 1)
    return {
      ...state,
      paths: nextPaths,
      activeColor: owner.color,
      strokeSnapshot: snapshot,
    }
  }

  return state
}

function stepSingleCell(state: ThreadState, stepCell: Cell): ThreadState {
  const color = state.activeColor
  if (!color) return state
  const activePath = state.paths[color]
  if (!activePath || activePath.length === 0) return state

  const tip = activePath[activePath.length - 1]!
  if (!isOrthogonallyAdjacent(tip, stepCell)) return state

  const pair = findPair(state.pairs, color)
  if (!pair) return state

  // 1. Backtracking onto an earlier cell of the active path truncates cleanly.
  const selfIdx = activePath.findIndex((c) => sameCell(c, stepCell))
  if (selfIdx !== -1) {
    const nextPaths = clonePaths(state.paths)
    nextPaths[color] = activePath.slice(0, selfIdx + 1)
    return {
      ...state,
      paths: nextPaths,
    }
  }

  // 2. If the active path has already reached its target endpoint, don't extend past it.
  if (isPairConnected(pair, activePath)) {
    return state
  }

  // 3. Cannot enter another colour's endpoint dot.
  const endpointAtStep = getEndpointAt(state, stepCell)
  if (endpointAtStep && endpointAtStep.color !== color) {
    return state
  }

  // 4. Crossing another colour's existing path cleanly cuts the other path right before the intersection.
  const nextPaths = clonePaths(state.paths)
  for (const otherColor of PIECE_COLORS) {
    if (otherColor === color) continue
    const otherPath = nextPaths[otherColor]
    if (!otherPath || otherPath.length === 0) continue
    const cutIdx = otherPath.findIndex((c) => sameCell(c, stepCell))
    if (cutIdx !== -1) {
      if (cutIdx <= 1) {
        delete nextPaths[otherColor]
      } else {
        nextPaths[otherColor] = otherPath.slice(0, cutIdx)
      }
    }
  }

  // 5. Append stepCell to active path.
  const updatedPath = [...activePath.map((c) => ({ row: c.row, col: c.col })), { row: stepCell.row, col: stepCell.col }]
  nextPaths[color] = updatedPath

  // 6. Immediately recognise full completion when all pairs connect & 100% of grid is filled.
  if (isBoardSolved(state.size, state.pairs, nextPaths)) {
    const history = state.strokeSnapshot
      ? [...state.history, state.strokeSnapshot].slice(-MAX_HISTORY)
      : state.history
    return {
      ...state,
      paths: nextPaths,
      activeColor: null,
      strokeSnapshot: null,
      history,
      moves: state.moves + 1,
      solved: true,
    }
  }

  return {
    ...state,
    paths: nextPaths,
  }
}

/**
 * Extend the active path toward `cell`.
 * Supports orthogonal steps as well as straight-line step interpolation when
 * fast pointer movement jumps 2+ cells along the same row or column.
 */
export function extendPath(state: ThreadState, cell: Cell): ThreadState {
  if (state.solved || !state.activeColor) return state
  if (!isInBounds(state.size, cell)) return state

  const activePath = state.paths[state.activeColor]
  if (!activePath || activePath.length === 0) return state

  const tip = activePath[activePath.length - 1]!
  if (sameCell(tip, cell)) return state

  const dr = cell.row - tip.row
  const dc = cell.col - tip.col

  // Must be on the same row or same column (orthogonal move or straight-line jump).
  if (dr !== 0 && dc !== 0) return state

  const steps = Math.abs(dr) + Math.abs(dc)
  const stepR = dr === 0 ? 0 : dr > 0 ? 1 : -1
  const stepC = dc === 0 ? 0 : dc > 0 ? 1 : -1

  let current = state
  for (let i = 1; i <= steps; i++) {
    const nextCell: Cell = { row: tip.row + stepR * i, col: tip.col + stepC * i }
    const stepped = stepSingleCell(current, nextCell)
    if (stepped === current) break
    current = stepped
    if (current.solved || !current.activeColor) break
  }

  return current
}

/**
 * Finish the active stroke cleanly, committing to undo history if the board changed.
 */
export function endPath(state: ThreadState): ThreadState {
  if (!state.activeColor) return state

  const nextPaths = clonePaths(state.paths)
  const active = nextPaths[state.activeColor]
  // A 1-cell stub (tapped an endpoint without dragging) clears that colour cleanly.
  if (active && active.length <= 1) {
    delete nextPaths[state.activeColor]
  }

  const changed = state.strokeSnapshot ? !pathsEqual(state.strokeSnapshot, nextPaths) : false
  const history =
    changed && state.strokeSnapshot
      ? [...state.history, state.strokeSnapshot].slice(-MAX_HISTORY)
      : state.history

  const solved = isBoardSolved(state.size, state.pairs, nextPaths)

  return {
    ...state,
    paths: nextPaths,
    activeColor: null,
    strokeSnapshot: null,
    history,
    moves: changed ? state.moves + 1 : state.moves,
    solved,
  }
}

/**
 * Cancel an active in-progress stroke, restoring the pre-stroke board.
 */
export function cancelActivePath(state: ThreadState): ThreadState {
  if (!state.activeColor) return state
  return {
    ...state,
    paths: state.strokeSnapshot ? clonePaths(state.strokeSnapshot) : state.paths,
    activeColor: null,
    strokeSnapshot: null,
  }
}

/**
 * Undo the last completed stroke or board clear.
 */
export function undo(state: ThreadState): ThreadState {
  if (state.solved || state.history.length === 0) return state
  const previous = state.history[state.history.length - 1]!
  return {
    ...state,
    paths: clonePaths(previous),
    activeColor: null,
    strokeSnapshot: null,
    history: state.history.slice(0, -1),
    solved: false,
  }
}

/**
 * Clear all paths on the current board (undoable).
 */
export function clearBoard(state: ThreadState): ThreadState {
  const hasAny = PIECE_COLORS.some((c) => (state.paths[c]?.length ?? 0) > 0)
  if (!hasAny && !state.activeColor) return state

  const snapshot = state.strokeSnapshot ? clonePaths(state.strokeSnapshot) : clonePaths(state.paths)
  const snapshotHasAny = PIECE_COLORS.some((c) => (snapshot[c]?.length ?? 0) > 0)
  const history = snapshotHasAny
    ? [...state.history, snapshot].slice(-MAX_HISTORY)
    : state.history

  return {
    ...state,
    paths: {},
    activeColor: null,
    strokeSnapshot: null,
    history,
    solved: false,
  }
}

/**
 * Advance to the next puzzle, adapting board size to the current `calm` value.
 */
export function nextPuzzle(state: ThreadState, calm: number): ThreadState {
  const normalizedCalm = clamp01(calm)
  const rng = createRng(state.rngState)
  const nextNumber = state.puzzleNumber + 1
  const { puzzle, symmetry, nextPlayedIds } = pickPuzzle(
    normalizedCalm,
    nextNumber,
    state.playedIds,
    rng,
  )
  return buildStateFromPuzzle(
    puzzle,
    symmetry,
    nextNumber,
    normalizedCalm,
    nextPlayedIds,
    rng.state(),
  )
}

/** A saved puzzle: pairs, drawn paths and undo steps all on the board. */
export function isThreadState(v: unknown): v is ThreadState {
  if (!isRecord(v) || !isOneOf([5, 6, 7] as const)(v.size)) return false
  const isColor = isOneOf(PIECE_COLORS)
  const onBoard = isIntIn(0, v.size - 1)
  const isCell = (c: unknown): c is Cell => isRecord(c) && onBoard(c.row) && onBoard(c.col)
  const isPair = (p: unknown): p is ThreadPair => isRecord(p) && isColor(p.color) && isCell(p.a) && isCell(p.b)
  const isPaths = (m: unknown): m is PathMap =>
    isRecord(m) && Object.entries(m).every(([k, path]) => isColor(k) && isArrayOf(isCell)(path))
  return (
    hasNumbers(v, ['puzzleNumber', 'moves', 'calm', 'rngState']) &&
    isString(v.puzzleId) &&
    isArrayOf(isPair)(v.pairs) &&
    v.pairs.length >= 1 &&
    isPaths(v.paths) &&
    isNullable(isColor)(v.activeColor) &&
    isNullable(isPaths)(v.strokeSnapshot) &&
    isArrayOf(isPaths)(v.history) &&
    isBoolean(v.solved) &&
    isArrayOf(isString)(v.playedIds)
  )
}
