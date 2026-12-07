/**
 * Chime — classic Breakout / Brick Breaker in Watchmaker Ink & Brass.
 *
 * Pure TypeScript, zero DOM/React, deterministic via createRng.
 * Normalised court coordinates (0..1 width, 0..1 height) so physics are
 * resolution-independent and Expo/Skia-ready.
 */
import { hasNumbers, isArrayOf, isBoolean, isNumber, isOneOf, isRecord, isString } from '../../decode'
import { clamp, clamp01 } from '../../math'
import { createRng } from '../../rng'

export type PieceStone = 'clay' | 'ochre' | 'straw' | 'sage' | 'rosewood' | 'stone' | 'bone'

export const COURT_COLS = 8
export const COURT_PAD_X = 0.05
export const BRICK_TOP = 0.085
export const BRICK_GAP_X = 0.012
export const BRICK_GAP_Y = 0.012
export const BRICK_W = (1 - COURT_PAD_X * 2 - (COURT_COLS - 1) * BRICK_GAP_X) / COURT_COLS
export const BRICK_H = 0.032

export const PADDLE_Y = 0.9
export const PADDLE_HEIGHT = 0.018
export const PADDLE_WIDTH_MIN = 0.22
export const PADDLE_WIDTH_MAX = 0.28

export const BALL_RADIUS = 0.016
export const BASE_BALL_SPEED = 0.54
export const CALM_SPEED_FACTOR = 0.72

/** Minimum angle from horizontal (radians) so the ball can never loop horizontally. */
export const MIN_VERTICAL_ANGLE_RAD = 0.34
/** Maximum paddle deflection angle from straight up (radians). */
export const MAX_DEFLECTION_ANGLE_RAD = 1.06

export const CALM_SINGLE_HP_THRESHOLD = 0.6

const COLLISION_SUBSTEP_DIST = 0.004
const BALL_PERCH_GAP = 0.002

export interface ChimeBrick {
  id: number
  col: number
  row: number
  x: number
  y: number
  w: number
  h: number
  color: PieceStone
  hp: 1 | 2
  cracked: boolean
}

export interface ChimeBall {
  x: number
  y: number
  vx: number
  vy: number
  radius: number
  attached: boolean
  /** Launch angle in radians from straight up (- left, + right) while attached. */
  aimAngle: number
}

export interface ChimeState {
  levelIndex: number
  levelNumber: number
  patternName: string
  bricks: ChimeBrick[]
  paddleX: number
  paddleWidth: number
  paddleY: number
  paddleHeight: number
  ball: ChimeBall
  score: number
  bricksBroken: number
  /** Score and bricks carried into this wall, so restarting it keeps earlier walls' totals. */
  wallStartScore?: number
  wallStartBricks?: number
  boardsCleared: number
  solved: boolean
  rngState: number
  nextId: number
  wallEventId: number
  paddleEventId: number
  crackEventId: number
  breakEventId: number
  clearEventId: number
  resetEventId: number
}

interface FormationCell {
  row: number
  col: number
  color: PieceStone
  reinforced?: boolean
}

export interface FormationSpec {
  id: string
  name: string
  cells: readonly FormationCell[]
}

const ROTATING_STONES: readonly PieceStone[] = ['sage', 'clay', 'straw', 'rosewood', 'stone']
const STONE_CHAR: Record<string, PieceStone> = {
  c: 'clay',
  o: 'ochre',
  s: 'straw',
  g: 'sage',
  r: 'rosewood',
  t: 'stone',
  b: 'bone',
}

/** Smoothly eases ball speed from 1.0x at calm=0 to 0.72x at calm=1. */
export function ballSpeedForCalm(calm: number): number {
  const c = clamp01(calm)
  const mult = 1 - (1 - CALM_SPEED_FACTOR) * c
  return BASE_BALL_SPEED * mult
}

/** Widens the paddle subtly from 0.22 at calm=0 to 0.28 at calm=1. */
export function paddleWidthForCalm(calm: number): number {
  const c = clamp01(calm)
  return PADDLE_WIDTH_MIN + (PADDLE_WIDTH_MAX - PADDLE_WIDTH_MIN) * c
}

/** Decode an ASCII formation grid (lowercase = 1 HP, uppercase = 2 HP reinforced, '.' = empty). */
function parseFormation(id: string, name: string, rows: string): FormationSpec {
  const cells: FormationCell[] = []
  rows.split('/').forEach((line, row) => {
    for (let col = 0; col < line.length; col++) {
      const ch = line[col]!
      if (ch === '.') continue
      const lower = ch.toLowerCase()
      const color = STONE_CHAR[lower]!
      cells.push({ row, col, color, reinforced: ch !== lower })
    }
  })
  return { id, name, cells }
}

export const FORMATIONS: readonly FormationSpec[] = [
  parseFormation('wall', 'Wall', 'ooOOOOoo/gggggggg/cccccccc/ssssssss/rrrrrrrr/tttttttt'),
  parseFormation('arch', 'Arch', '.oOOOOo./gggggggg/ccc..ccc/ss....ss/rr....rr/tt....tt/o......o'),
  parseFormation('diamond', 'Diamond', '...OO.../..cssc../.csOOsc./cttggttc/.rtootr./..rttr../...rr...'),
  parseFormation('pillars', 'Pillars', 'O.O..O.O/c.c..c.c/c.cggc.c/s.s..s.s/s.s..s.s/r.r..r.r/t.t..t.t'),
  parseFormation('chevron', 'Chevron', 'O......O/gg....gg/.cc..cc./o.oOOo.o/ss.ss.ss/.rr..rr./..tttt..'),
  parseFormation('sanctuary', 'Sanctuary', 'cccOOccc/r......r/s..OO..s/r..OO..r/s......s/ttt..ttt'),
  parseFormation('steps', 'Steps', '...OO.../..gggg../..oooo../.cccccc./.ssssss./rrrrrrrr/tttttttt'),
  parseFormation('constellation', 'Constellation', 'c.O.O.g./.s.r.g.t/r.o.o.c./.g.t.c.s/t.c.o.r./.c.s.r.g/s.r.g.t.'),
]

function shiftTone(color: PieceStone, shift: number): PieceStone {
  if (shift === 0 || color === 'ochre' || color === 'bone') return color
  const idx = ROTATING_STONES.indexOf(color)
  if (idx === -1) return color
  return ROTATING_STONES[(idx + shift) % ROTATING_STONES.length]!
}

function buildBricksForLevel(
  levelIndex: number,
  calm: number,
  startId: number,
): { patternName: string; bricks: ChimeBrick[]; nextId: number } {
  const count = FORMATIONS.length
  const normalizedIndex = Math.max(0, Math.floor(levelIndex))
  const spec = FORMATIONS[normalizedIndex % count]!
  const cycle = Math.floor(normalizedIndex / count)
  const mirrorX = cycle % 2 === 1
  const toneShift = cycle % ROTATING_STONES.length
  const singleHpOnly = clamp01(calm) >= CALM_SINGLE_HP_THRESHOLD

  let id = startId
  const bricks: ChimeBrick[] = spec.cells.map((cell) => {
    const col = mirrorX ? COURT_COLS - 1 - cell.col : cell.col
    const row = cell.row
    const x = COURT_PAD_X + col * (BRICK_W + BRICK_GAP_X)
    const y = BRICK_TOP + row * (BRICK_H + BRICK_GAP_Y)
    const hp: 1 | 2 = !singleHpOnly && cell.reinforced ? 2 : 1
    return {
      id: id++,
      col,
      row,
      x,
      y,
      w: BRICK_W,
      h: BRICK_H,
      color: shiftTone(cell.color, toneShift),
      hp,
      cracked: false,
    }
  })

  return { patternName: spec.name, bricks, nextId: id }
}

function aimAngleForPaddle(paddleX: number): number {
  const offset = (0.5 - paddleX) * 0.55
  const clamped = clamp(offset, -0.42, 0.42)
  if (Math.abs(clamped) < 0.16) {
    return clamped < 0 ? -0.18 : 0.18
  }
  return clamped
}

function perchedBallY(paddleY: number, paddleHeight: number, radius: number): number {
  return paddleY - paddleHeight * 0.5 - radius - BALL_PERCH_GAP
}

/**
 * Enforce exact speed and a minimum vertical component so the ball never
 * gets stuck bouncing nearly horizontally forever.
 */
export function enforceMinVerticalAngle(vx: number, vy: number, speed: number): { vx: number; vy: number } {
  if (speed <= 0) return { vx: 0, vy: 0 }
  const mag = Math.hypot(vx, vy)
  let nx = mag > 1e-8 ? vx / mag : Math.sin(0.2)
  let ny = mag > 1e-8 ? vy / mag : -Math.cos(0.2)

  const minSin = Math.sin(MIN_VERTICAL_ANGLE_RAD)
  if (Math.abs(ny) < minSin) {
    const signY = ny < 0 ? -1 : ny > 0 ? 1 : -1
    const signX = nx < 0 ? -1 : 1
    ny = signY * minSin
    nx = signX * Math.sqrt(Math.max(0, 1 - ny * ny))
  }

  return { vx: nx * speed, vy: ny * speed }
}

export function createChime(opts: {
  seed: number
  calm: number
  levelIndex?: number
  score?: number
  bricksBroken?: number
  boardsCleared?: number
}): ChimeState {
  const rng = createRng(opts.seed)
  const levelIndex = Math.max(0, Math.floor(opts.levelIndex ?? 0))
  const paddleWidth = paddleWidthForCalm(opts.calm)
  const paddleX = 0.5
  const { patternName, bricks, nextId } = buildBricksForLevel(levelIndex, opts.calm, 1)

  const initialAim = rng.next() < 0.5 ? -0.22 : 0.22

  return {
    levelIndex,
    levelNumber: levelIndex + 1,
    patternName,
    bricks,
    paddleX,
    paddleWidth,
    paddleY: PADDLE_Y,
    paddleHeight: PADDLE_HEIGHT,
    ball: {
      x: paddleX,
      y: perchedBallY(PADDLE_Y, PADDLE_HEIGHT, BALL_RADIUS),
      vx: 0,
      vy: 0,
      radius: BALL_RADIUS,
      attached: true,
      aimAngle: initialAim,
    },
    score: opts.score ?? 0,
    bricksBroken: opts.bricksBroken ?? 0,
    wallStartScore: opts.score ?? 0,
    wallStartBricks: opts.bricksBroken ?? 0,
    boardsCleared: opts.boardsCleared ?? 0,
    solved: false,
    rngState: rng.state(),
    nextId,
    wallEventId: 0,
    paddleEventId: 0,
    crackEventId: 0,
    breakEventId: 0,
    clearEventId: 0,
    resetEventId: 0,
  }
}

/** Position paddle directly in normalised 0..1 horizontal court space. */
export function setPaddleX(state: ChimeState, targetX: number): ChimeState {
  const halfW = state.paddleWidth * 0.5
  const nextX = clamp(targetX, halfW, 1 - halfW)
  if (Math.abs(nextX - state.paddleX) < 1e-6) return state

  if (state.ball.attached) {
    return {
      ...state,
      paddleX: nextX,
      ball: {
        ...state.ball,
        x: nextX,
        y: perchedBallY(state.paddleY, state.paddleHeight, state.ball.radius),
        aimAngle: aimAngleForPaddle(nextX),
      },
    }
  }

  return {
    ...state,
    paddleX: nextX,
  }
}

/** Nudge paddle horizontally by a normalised delta (ideal for keyboard input). */
export function nudgePaddle(state: ChimeState, dx: number): ChimeState {
  return setPaddleX(state, state.paddleX + dx)
}

/** Gently launch the ball upward from the paddle when attached. */
export function launchBall(state: ChimeState, calm = 0): ChimeState {
  if (!state.ball.attached || state.solved) return state
  const speed = ballSpeedForCalm(calm)
  const angle = clamp(state.ball.aimAngle, -MAX_DEFLECTION_ANGLE_RAD, MAX_DEFLECTION_ANGLE_RAD)
  const rawVx = Math.sin(angle) * speed
  const rawVy = -Math.cos(angle) * speed
  const vel = enforceMinVerticalAngle(rawVx, rawVy, speed)

  return {
    ...state,
    ball: {
      ...state.ball,
      vx: vel.vx,
      vy: vel.vy,
      attached: false,
    },
  }
}

/** Advance to the next curated brick formation while preserving score and totals. */
export function nextLevel(state: ChimeState, calm: number): ChimeState {
  const rng = createRng(state.rngState ^ 0x9e3779b9)
  const nextSeed = (rng.state() + Math.floor(rng.next() * 0xffffffff)) >>> 0
  return createChime({
    seed: nextSeed,
    calm,
    levelIndex: state.levelIndex + 1,
    score: state.score,
    bricksBroken: state.bricksBroken,
    boardsCleared: state.boardsCleared,
  })
}

/** Restart the current level cleanly with the ball resting on the paddle. */
export function restartLevel(state: ChimeState, calm: number): ChimeState {
  const rng = createRng(state.rngState ^ 0x85ebca6b)
  const nextSeed = (rng.state() + Math.floor(rng.next() * 0xffffffff)) >>> 0
  return createChime({
    seed: nextSeed,
    calm,
    levelIndex: state.levelIndex,
    score: state.wallStartScore ?? 0,
    bricksBroken: state.wallStartBricks ?? 0,
    boardsCleared: state.boardsCleared,
  })
}

/** Pause ball gently on paddle before persisting to storage. */
export function stripEphemeralForSave(state: ChimeState): ChimeState {
  return {
    ...state,
    ball: {
      ...state.ball,
      x: state.paddleX,
      y: perchedBallY(state.paddleY, state.paddleHeight, state.ball.radius),
      vx: 0,
      vy: 0,
      attached: true,
      aimAngle: aimAngleForPaddle(state.paddleX),
    },
  }
}

interface BrickHit {
  index: number
  closestX: number
  closestY: number
  dx: number
  dy: number
  distSq: number
}

function findClosestBrickHit(bricks: readonly ChimeBrick[], bx: number, by: number, radius: number): BrickHit | null {
  const rSq = radius * radius
  let best: BrickHit | null = null

  for (let i = 0; i < bricks.length; i++) {
    const b = bricks[i]!
    const closestX = clamp(bx, b.x, b.x + b.w)
    const closestY = clamp(by, b.y, b.y + b.h)
    const dx = bx - closestX
    const dy = by - closestY
    const distSq = dx * dx + dy * dy
    if (distSq <= rSq) {
      if (!best || distSq < best.distSq) {
        best = { index: i, closestX, closestY, dx, dy, distSq }
      }
    }
  }

  return best
}

/**
 * Advance Chime simulation by `dtMs` milliseconds at the current `calm` (0..1).
 * Uses substepped circle-vs-AABB collision so the ball never tunnels or hits
 * multiple bricks in a single substep.
 */
export function tickChime(state: ChimeState, dtMs: number, calm: number): ChimeState {
  if (dtMs <= 0) return state
  const clampedMs = Math.min(100, dtMs)
  const dt = clampedMs / 1000
  const targetPaddleWidth = paddleWidthForCalm(calm)
  const halfW = targetPaddleWidth * 0.5
  const paddleX = clamp(state.paddleX, halfW, 1 - halfW)
  const paddleChanged = Math.abs(targetPaddleWidth - state.paddleWidth) > 1e-6 || Math.abs(paddleX - state.paddleX) > 1e-6

  if (state.solved) {
    if (!paddleChanged) return state
    return { ...state, paddleX, paddleWidth: targetPaddleWidth }
  }

  if (state.ball.attached) {
    if (!paddleChanged) return state
    return {
      ...state,
      paddleX,
      paddleWidth: targetPaddleWidth,
      ball: {
        ...state.ball,
        x: paddleX,
        y: perchedBallY(state.paddleY, state.paddleHeight, state.ball.radius),
        aimAngle: aimAngleForPaddle(paddleX),
      },
    }
  }

  const speed = ballSpeedForCalm(calm)
  const initialVel = enforceMinVerticalAngle(state.ball.vx, state.ball.vy, speed)
  let bx = state.ball.x
  let by = state.ball.y
  let vx = initialVel.vx
  let vy = initialVel.vy
  const r = state.ball.radius

  let bricks = state.bricks
  let bricksCloned = false
  let score = state.score
  let bricksBroken = state.bricksBroken
  let boardsCleared = state.boardsCleared
  let solved = false
  let attached = false
  let aimAngle = state.ball.aimAngle
  let wallEventId = state.wallEventId
  let paddleEventId = state.paddleEventId
  let crackEventId = state.crackEventId
  let breakEventId = state.breakEventId
  let clearEventId = state.clearEventId
  let resetEventId = state.resetEventId

  const totalDist = speed * dt
  const steps = Math.max(1, Math.ceil(totalDist / COLLISION_SUBSTEP_DIST))
  const subDt = dt / steps

  const paddleLeft = paddleX - halfW
  const paddleRight = paddleX + halfW
  const paddleTop = state.paddleY - state.paddleHeight * 0.5
  const paddleBottom = state.paddleY + state.paddleHeight * 0.5

  for (let step = 0; step < steps; step++) {
    bx += vx * subDt
    by += vy * subDt

    // 1. Court walls (left, right, top)
    let hitWall = false
    if (bx - r < 0) {
      bx = r
      vx = Math.abs(vx)
      hitWall = true
    } else if (bx + r > 1) {
      bx = 1 - r
      vx = -Math.abs(vx)
      hitWall = true
    }

    if (by - r < 0) {
      by = r
      vy = Math.abs(vy)
      hitWall = true
    }

    if (hitWall) {
      const clampedVel = enforceMinVerticalAngle(vx, vy, speed)
      vx = clampedVel.vx
      vy = clampedVel.vy
      wallEventId++
    }

    // 2. Bottom miss — zero-stress gentle re-attach to paddle, zero penalty
    if (by - r > 1.02) {
      attached = true
      bx = paddleX
      by = perchedBallY(state.paddleY, state.paddleHeight, r)
      vx = 0
      vy = 0
      aimAngle = aimAngleForPaddle(paddleX)
      resetEventId++
      break
    }

    // 3. Paddle collision (only when travelling downward)
    if (vy > 0 && by + r >= paddleTop && by - r <= paddleBottom) {
      const closestX = clamp(bx, paddleLeft, paddleRight)
      const closestY = clamp(by, paddleTop, paddleBottom)
      const pdx = bx - closestX
      const pdy = by - closestY
      if (pdx * pdx + pdy * pdy <= r * r) {
        const hitOffset = clamp((bx - paddleX) / halfW, -1, 1)
        const angle = hitOffset * MAX_DEFLECTION_ANGLE_RAD
        const bounced = enforceMinVerticalAngle(Math.sin(angle) * speed, -Math.cos(angle) * speed, speed)
        vx = bounced.vx
        vy = bounced.vy
        by = paddleTop - r - 0.0005
        paddleEventId++
      }
    }

    // 4. Brick collision — destroy/damage at most ONE brick per substep
    const hit = findClosestBrickHit(bricks, bx, by, r)
    if (hit) {
      const brick = bricks[hit.index]!

      if (hit.distSq > 1e-10) {
        const ax = Math.abs(hit.dx)
        const ay = Math.abs(hit.dy)
        if (ax > ay + 1e-6) {
          vx = hit.dx >= 0 ? Math.abs(vx) : -Math.abs(vx)
          bx = hit.closestX + (hit.dx >= 0 ? r + 0.0002 : -(r + 0.0002))
        } else if (ay > ax + 1e-6) {
          vy = hit.dy >= 0 ? Math.abs(vy) : -Math.abs(vy)
          by = hit.closestY + (hit.dy >= 0 ? r + 0.0002 : -(r + 0.0002))
        } else {
          // Exact corner contact: reflect the opposing velocity component(s).
          if ((hit.dx > 0 && vx < 0) || (hit.dx < 0 && vx > 0)) vx = -vx
          if ((hit.dy > 0 && vy < 0) || (hit.dy < 0 && vy > 0)) vy = -vy
          const invLen = 1 / Math.sqrt(hit.distSq)
          bx = hit.closestX + hit.dx * invLen * (r + 0.0002)
          by = hit.closestY + hit.dy * invLen * (r + 0.0002)
        }
      } else {
        // Fallback when ball centre is inside brick bounds: push along shallowest axis.
        const overlapLeft = bx - brick.x
        const overlapRight = brick.x + brick.w - bx
        const overlapTop = by - brick.y
        const overlapBottom = brick.y + brick.h - by
        const minOverlap = Math.min(overlapLeft, overlapRight, overlapTop, overlapBottom)
        if (minOverlap === overlapLeft) {
          bx = brick.x - r - 0.0002
          vx = -Math.abs(vx)
        } else if (minOverlap === overlapRight) {
          bx = brick.x + brick.w + r + 0.0002
          vx = Math.abs(vx)
        } else if (minOverlap === overlapTop) {
          by = brick.y - r - 0.0002
          vy = -Math.abs(vy)
        } else {
          by = brick.y + brick.h + r + 0.0002
          vy = Math.abs(vy)
        }
      }

      const deflected = enforceMinVerticalAngle(vx, vy, speed)
      vx = deflected.vx
      vy = deflected.vy

      if (!bricksCloned) {
        bricks = bricks.slice()
        bricksCloned = true
      }

      if (brick.hp > 1) {
        bricks[hit.index] = { ...brick, hp: 1, cracked: true }
        score += 5
        crackEventId++
      } else {
        bricks.splice(hit.index, 1)
        bricksBroken++
        score += brick.cracked ? 15 : 10
        breakEventId++

        if (bricks.length === 0) {
          solved = true
          boardsCleared++
          clearEventId++
          vx = 0
          vy = 0
          break
        }
      }
    }
  }

  return {
    ...state,
    bricks,
    paddleX,
    paddleWidth: targetPaddleWidth,
    ball: { ...state.ball, x: bx, y: by, vx, vy, attached, aimAngle },
    score,
    bricksBroken,
    boardsCleared,
    solved,
    wallEventId,
    paddleEventId,
    crackEventId,
    breakEventId,
    clearEventId,
    resetEventId,
  }
}

const isStone = isOneOf(['clay', 'ochre', 'straw', 'sage', 'rosewood', 'stone', 'bone'] as const)
const isBrick = (v: unknown): v is ChimeBrick =>
  isRecord(v) && isStone(v.color) && hasNumbers(v, ['id', 'col', 'row', 'x', 'y', 'w', 'h']) && isOneOf([1, 2] as const)(v.hp) && isBoolean(v.cracked)
const isBall = (v: unknown): v is ChimeBall =>
  isRecord(v) && hasNumbers(v, ['x', 'y', 'vx', 'vy', 'radius', 'aimAngle']) && isBoolean(v.attached)

/** A saved wall: bricks, ball and paddle whole, with numbers where the physics needs them. */
export function isChimeState(v: unknown): v is ChimeState {
  return (
    isRecord(v) &&
    hasNumbers(v, ['levelIndex', 'levelNumber', 'paddleX', 'paddleWidth', 'paddleY', 'paddleHeight', 'score', 'bricksBroken', 'boardsCleared', 'rngState', 'nextId', 'wallEventId', 'paddleEventId', 'crackEventId', 'breakEventId', 'clearEventId', 'resetEventId']) &&
    (v.wallStartScore === undefined || isNumber(v.wallStartScore)) &&
    (v.wallStartBricks === undefined || isNumber(v.wallStartBricks)) &&
    isString(v.patternName) &&
    isArrayOf(isBrick)(v.bricks) &&
    isBall(v.ball) &&
    isBoolean(v.solved)
  )
}
