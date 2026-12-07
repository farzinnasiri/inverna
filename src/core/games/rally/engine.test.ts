import { describe, expect, it } from 'vitest'
import {
  AI_Y,
  BALL_RADIUS,
  INITIAL_SERVE_DELAY_MS,
  PADDLE_HALF_HEIGHT,
  PLAYER_Y,
  SERVE_DELAY_MS,
  calmSpeedScale,
  createRally,
  paddleWidthFor,
  predictInterceptX,
  serveNow,
  setPlayerVelocity,
  setPlayerX,
  targetBallSpeed,
  tickRally,
  type RallyState,
} from './engine'

function stepFor(state: RallyState, totalMs: number, calm = 0, stepMs = 16): RallyState {
  let s = state
  for (let elapsed = 0; elapsed < totalMs; elapsed += stepMs) s = tickRally(s, Math.min(stepMs, totalMs - elapsed), calm)
  return s
}

describe('Rally engine', () => {
  it('serves after delay or via serveNow, bounces off walls and paddles with off-center angle deflection', () => {
    const start = createRally({ seed: 42, difficulty: 'medium', calm: 0 })
    expect(stepFor(start, 400).ball.vy).toBe(0)
    expect(stepFor(start, INITIAL_SERVE_DELAY_MS + 60).ball.vy).toBeGreaterThan(0)

    const speed = targetBallSpeed('medium', 0, 0)
    const wallHit = tickRally({ ...start, serveDelayMs: 0, ball: { x: BALL_RADIUS + 0.008, y: 0.5, vx: -speed * 0.7, vy: speed * 0.714 } }, 40, 0)
    expect(wallHit.ball.vx).toBeGreaterThan(0)
    expect(wallHit.event).toBe('wall')

    const playerY = PLAYER_Y - PADDLE_HALF_HEIGHT - BALL_RADIUS
    const rightHit = tickRally(
      { ...start, serveDelayMs: 0, playerX: 0.5, ball: { x: 0.5 + start.paddleWidth * 0.4, y: playerY - 0.005, vx: 0, vy: speed } },
      32,
      0,
    )
    expect(rightHit).toMatchObject({ rally: 1, bestRally: 1, event: 'paddle' })
    expect(rightHit.ball.vy).toBeLessThan(0)
    expect(rightHit.ball.vx).toBeGreaterThan(0.25)

    const aiY = AI_Y + PADDLE_HALF_HEIGHT + BALL_RADIUS
    const aiHit = tickRally(
      { ...start, serveDelayMs: 0, aiX: 0.5, ball: { x: 0.5 + start.paddleWidth * 0.35, y: aiY + 0.005, vx: 0, vy: -speed } },
      32,
      0,
    )
    expect(aiHit.ball.vy).toBeGreaterThan(0)
    expect(aiHit.ball.vx).toBeGreaterThan(0.2)
  })

  it('scores for player and AI, resets serve pause, and preserves bestRally', () => {
    const base = createRally({ seed: 99, difficulty: 'medium', calm: 0 })
    const speed = targetBallSpeed('medium', 4, 0)

    const pScore = tickRally({ ...base, serveDelayMs: 0, aiX: 0.15, rally: 4, bestRally: 4, ball: { x: 0.85, y: 0.01, vx: 0, vy: -speed } }, 80, 0)
    expect(pScore).toMatchObject({ playerScore: 1, aiScore: 0, rally: 0, bestRally: 4, event: 'scorePlayer' })
    expect(pScore.serveDelayMs).toBeGreaterThan(SERVE_DELAY_MS - 100)

    const aiScore = tickRally({ ...base, serveDelayMs: 0, playerX: 0.15, rally: 2, bestRally: 4, ball: { x: 0.85, y: 0.99, vx: 0, vy: speed } }, 80, 0)
    expect(aiScore).toMatchObject({ aiScore: 1, rally: 0, bestRally: 4, event: 'scoreAi' })
  })

  it('scales AI speed & bank-shot prediction across Easy / Medium / Hard', () => {
    const aiY = AI_Y + PADDLE_HALF_HEIGHT + BALL_RADIUS
    const trueIntercept = predictInterceptX(0.72, 0.7, 0.44, -0.42, aiY)
    const run = (difficulty: 'easy' | 'medium' | 'hard', ball: { x: number; y: number; vx: number; vy: number }) =>
      stepFor({ ...createRally({ seed: 202, difficulty, calm: 0 }), serveDelayMs: 0, aiX: 0.25, aiAimOffset: 0, ball }, 500)

    expect(Math.abs(run('hard', { x: 0.72, y: 0.7, vx: 0.44, vy: -0.42 }).aiX - trueIntercept)).toBeLessThan(0.06)
    const easy = run('easy', { x: 0.88, y: 0.65, vx: 0, vy: -0.5 }).aiX
    const med = run('medium', { x: 0.88, y: 0.65, vx: 0, vy: -0.5 }).aiX
    const hard = run('hard', { x: 0.88, y: 0.65, vx: 0, vy: -0.5 }).aiX
    expect(med).toBeGreaterThan(easy)
    expect(hard).toBeGreaterThan(med)
  })

  it('slows ball and widens paddle with calm and tracks drag/keyboard input', () => {
    const active = serveNow(createRally({ seed: 303, difficulty: 'medium', calm: 0 }), 0)
    const activeSpeed = Math.hypot(active.ball.vx, active.ball.vy)
    const slowed = tickRally(active, 32, 1)
    expect(Math.hypot(slowed.ball.vx, slowed.ball.vy) / activeSpeed).toBeCloseTo(calmSpeedScale(1), 3)
    expect(slowed.paddleWidth).toBeCloseTo(paddleWidthFor(1), 5)

    let s = stepFor(setPlayerX(active, 0.82), 260)
    expect(s.playerX).toBeGreaterThan(0.78)
    s = stepFor(setPlayerVelocity(s, -1), 260)
    expect(s.playerX).toBeLessThan(0.68)
  })
})
