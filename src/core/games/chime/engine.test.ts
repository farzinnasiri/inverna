import { describe, expect, it } from 'vitest'
import {
  BALL_RADIUS,
  BASE_BALL_SPEED,
  CALM_SINGLE_HP_THRESHOLD,
  COURT_COLS,
  FORMATIONS,
  MIN_VERTICAL_ANGLE_RAD,
  PADDLE_HEIGHT,
  PADDLE_Y,
  ballSpeedForCalm,
  createChime,
  enforceMinVerticalAngle,
  launchBall,
  nextLevel,
  paddleWidthForCalm,
  restartLevel,
  setPaddleX,
  stripEphemeralForSave,
  tickChime,
  type ChimeBrick,
  type ChimeState,
} from './engine'

const overlaps = (a: ChimeBrick, b: ChimeBrick) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y

describe('Chime engine', () => {
  it('generates non-overlapping bounded formations, mirrors on lap 2, and softens hp:2 bricks at high calm', () => {
    const cells = (st: ChimeState) => st.bricks.map((b) => `${b.col},${b.row}`).sort()
    const mirrored = (st: ChimeState) => st.bricks.map((b) => `${COURT_COLS - 1 - b.col},${b.row}`).sort()

    for (let i = 0; i < FORMATIONS.length; i++) {
      const low = createChime({ seed: 100 + i, calm: 0.1, levelIndex: i })
      expect(low.bricks.some((b) => b.hp === 2)).toBe(true)
      for (let a = 0; a < low.bricks.length; a++) {
        const br = low.bricks[a]!
        expect(br.x).toBeGreaterThanOrEqual(0)
        expect(br.x + br.w).toBeLessThanOrEqual(1)
        expect(br.y + br.h).toBeLessThan(0.6)
        for (let b = a + 1; b < low.bricks.length; b++) expect(overlaps(br, low.bricks[b]!)).toBe(false)
      }
      expect(createChime({ seed: 100 + i, calm: CALM_SINGLE_HP_THRESHOLD, levelIndex: i }).bricks.every((b) => b.hp === 1)).toBe(true)
    }

    const asym = FORMATIONS.findIndex((_, i) => {
      const st = createChime({ seed: 77, calm: 0, levelIndex: i })
      return cells(st).join() !== mirrored(st).join()
    })
    const first = createChime({ seed: 77, calm: 0, levelIndex: asym })
    const second = createChime({ seed: 77, calm: 0, levelIndex: asym + FORMATIONS.length })
    expect(cells(second)).toEqual(mirrored(first))
    expect(cells(createChime({ seed: 77, calm: 0, levelIndex: asym + FORMATIONS.length * 2 }))).toEqual(cells(first))
  })

  it('bounces off walls and paddle, never traps horizontally, and slows/widens mid-flight with calm', () => {
    let s = setPaddleX(createChime({ seed: 123, calm: 0 }), -1)
    expect(s.paddleX).toBeCloseTo(s.paddleWidth / 2, 5)
    s = launchBall(s, 0)
    expect(s.ball.attached).toBe(false)
    expect(launchBall(s, 0)).toBe(s)

    const empty: ChimeState = { ...s, bricks: [], solved: false }
    expect(tickChime({ ...empty, ball: { ...empty.ball, x: 0.03, y: 0.5, vx: -0.5, vy: -0.35 } }, 60, 0).ball.vx).toBeGreaterThan(0)
    expect(tickChime({ ...empty, ball: { ...empty.ball, x: 0.5, y: 0.03, vx: 0.3, vy: -0.55 } }, 60, 0).ball.vy).toBeGreaterThan(0)

    const paddleTop = PADDLE_Y - PADDLE_HEIGHT * 0.5
    const hitEdge = tickChime(
      { ...empty, paddleX: 0.5, ball: { ...empty.ball, x: 0.5 + empty.paddleWidth * 0.49, y: paddleTop - BALL_RADIUS - 0.002, vx: 0, vy: BASE_BALL_SPEED } },
      32,
      0,
    )
    expect(hitEdge.paddleEventId).toBe(1)
    expect(hitEdge.ball.vy).toBeLessThan(0)
    expect(Math.abs(hitEdge.ball.vy) / Math.hypot(hitEdge.ball.vx, hitEdge.ball.vy)).toBeGreaterThanOrEqual(Math.sin(MIN_VERTICAL_ANGLE_RAD) - 1e-4)

    const clamped = enforceMinVerticalAngle(0.62, 0.01, BASE_BALL_SPEED)
    expect(Math.abs(clamped.vy) / BASE_BALL_SPEED).toBeGreaterThanOrEqual(Math.sin(MIN_VERTICAL_ANGLE_RAD) - 1e-4)

    const calmed = tickChime(s, 16, 1)
    expect(calmed.paddleWidth).toBeCloseTo(paddleWidthForCalm(1), 5)
    expect(Math.hypot(calmed.ball.vx, calmed.ball.vy)).toBeCloseTo(ballSpeedForCalm(1), 4)
  })

  it('cracks hp:2 bricks, destroys on second hit, and reflects horizontally off brick sides', () => {
    const base = createChime({ seed: 99, calm: 0 })
    const brick: ChimeBrick = { id: 500, col: 3, row: 2, x: 0.4, y: 0.3, w: 0.14, h: 0.04, color: 'ochre', hp: 2, cracked: false }
    const keep: ChimeBrick = { id: 501, col: 0, row: 0, x: 0.05, y: 0.1, w: 0.1, h: 0.032, color: 'clay', hp: 1, cracked: false }

    let st: ChimeState = { ...base, bricks: [brick, keep], ball: { ...base.ball, attached: false, x: 0.47, y: 0.34 + BALL_RADIUS + 0.005, vx: 0.05, vy: -BASE_BALL_SPEED } }
    st = tickChime(st, 30, 0)
    expect(st.bricks.find((b) => b.id === 500)).toMatchObject({ hp: 1, cracked: true })

    st = tickChime({ ...st, ball: { ...st.ball, x: 0.47, y: 0.34 + BALL_RADIUS + 0.005, vx: 0.05, vy: -BASE_BALL_SPEED } }, 30, 0)
    expect(st.bricks).toHaveLength(1)
    expect(st.breakEventId).toBe(1)

    const sideBrick: ChimeBrick = { id: 600, col: 4, row: 2, x: 0.5, y: 0.3, w: 0.1, h: 0.08, color: 'sage', hp: 1, cracked: false }
    const side = tickChime({ ...base, bricks: [sideBrick, keep], ball: { ...base.ball, attached: false, x: 0.5 - BALL_RADIUS - 0.005, y: 0.34, vx: 0.52, vy: -0.32 } }, 30, 0)
    expect(side.ball.vx).toBeLessThan(0)
    expect(side.ball.vy).toBeLessThan(0)
  })

  it('re-attaches gently on bottom miss, clears levels, keeps earlier walls on restart, and parks ball on save', () => {
    const base = createChime({ seed: 77, calm: 0 })
    const missed = tickChime(
      { ...base, paddleX: 0.25, score: 40, ball: { ...base.ball, attached: false, x: 0.85, y: 0.99, vx: 0.1, vy: BASE_BALL_SPEED } },
      90,
      0,
    )
    expect(missed).toMatchObject({ score: 40, resetEventId: 1 })
    expect(missed.ball).toMatchObject({ attached: true, x: 0.25 })

    const finalBrick: ChimeBrick = { id: 900, col: 3, row: 2, x: 0.42, y: 0.3, w: 0.16, h: 0.04, color: 'straw', hp: 1, cracked: false }
    const cleared = tickChime(
      { ...base, bricks: [finalBrick], score: 120, bricksBroken: 12, ball: { ...base.ball, attached: false, x: 0.5, y: 0.34 + BALL_RADIUS + 0.005, vx: 0.05, vy: -BASE_BALL_SPEED } },
      30,
      0.2,
    )
    expect(cleared).toMatchObject({ solved: true, boardsCleared: 1, score: 130, bricksBroken: 13 })

    const wall2 = nextLevel(cleared, 0.7)
    expect(wall2).toMatchObject({ levelIndex: 1, score: 130, bricksBroken: 13 })
    const played = { ...wall2, score: 180, bricksBroken: 20 }
    expect(restartLevel(played, 0.7)).toMatchObject({ levelIndex: 1, score: 130, bricksBroken: 13 })
    expect(stripEphemeralForSave(launchBall(base, 0)).ball.attached).toBe(true)
  })
})
