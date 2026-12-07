import { describe, expect, it } from 'vitest'
import {
  BASE_GRAVITY_MS,
  BOARD_COLS,
  BOARD_ROWS,
  CLEAR_DURATION_MS,
  DISSOLVE_DURATION_MS,
  DISSOLVE_ROWS,
  LOCK_DELAY_MS,
  MAX_CALM_GRAVITY_MS,
  MAX_LOCK_RESETS,
  TETROMINO_TYPES,
  createEmptyBoard,
  createSettle,
  getGhostY,
  getPieceCells,
  hardDrop,
  hold,
  moveLeft,
  moveRight,
  rotateCCW,
  rotateCW,
  tickSettle,
  type SettleState,
  type TetrominoType,
} from './engine'

function stateWithActive(type: TetrominoType, overrides: Partial<SettleState> = {}, pos?: { x: number; y: number; rotation?: 0 | 1 | 2 | 3 }): SettleState {
  const base = createSettle({ seed: 42 })
  const active = { type, x: pos?.x ?? (type === 'O' ? 4 : 3), y: pos?.y ?? (type === 'I' ? -1 : 0), rotation: pos?.rotation ?? 0 }
  return { ...base, active, lowestY: active.y, ...overrides }
}

describe('Settle (Tetris) engine', () => {
  it('deals fair 7-bags and supports SRS wall kicks, ghost Y, and once-per-drop hold', () => {
    let s = createSettle({ seed: 1337 })
    const drawn: TetrominoType[] = []
    for (let i = 0; i < 21; i++) {
      drawn.push(s.active!.type)
      s = hardDrop(s)
      if (s.clearingRows.length > 0) s = tickSettle(s, CLEAR_DURATION_MS + 10, 0)
    }
    for (let b = 0; b < 3; b++) expect(new Set(drawn.slice(b * 7, b * 7 + 7))).toEqual(new Set(TETROMINO_TYPES))

    // SRS wall kicks for T (right wall) and I (left wall) + CCW/CW round-trip.
    const tKick = rotateCW(stateWithActive('T', {}, { x: 8, y: 5, rotation: 3 }))
    expect(tKick.active).toMatchObject({ rotation: 0, x: 7 })
    for (const [cx] of getPieceCells(tKick.active!)) expect(cx).toBeLessThan(BOARD_COLS)
    expect(rotateCW(stateWithActive('I', {}, { x: -1, y: 6, rotation: 3 })).active).toMatchObject({ rotation: 0, x: 0 })
    expect(rotateCW(rotateCCW(stateWithActive('J', {}, { x: 4, y: 6, rotation: 0 }))).active?.rotation).toBe(0)

    const board = createEmptyBoard()
    board[15]![4] = 'ember'
    expect(getGhostY(stateWithActive('O', { board }, { x: 4, y: 0 }))).toBe(13)

    let held = createSettle({ seed: 99 })
    const first = held.active!.type
    held = hold(held)
    expect(held).toMatchObject({ hold: first, canHold: false })
    expect(hold(held)).toBe(held)
    expect(hold(hardDrop(held)).active?.type).toBe(first)
  })

  it('keeps lock delay while airborne once resets are spent, resets on a new lowest row, and caps grounded resets', () => {
    const lifted = stateWithActive('T', { lockResets: MAX_LOCK_RESETS, lockTimerMs: 400 }, { x: 3, y: 5 })
    expect(tickSettle({ ...lifted, lowestY: 5 }, 1, 0).lockTimerMs).toBe(400)
    const dropped = tickSettle({ ...lifted, lowestY: 5, gravityTimerMs: BASE_GRAVITY_MS * 4 }, 1, 0)
    expect(dropped.active!.y).toBeGreaterThan(5)
    expect(dropped.lockTimerMs).toBe(0)

    let grounded = stateWithActive('O', {}, { x: 4, y: BOARD_ROWS - 2, rotation: 0 })
    for (let i = 0; i < MAX_LOCK_RESETS; i++) {
      grounded = tickSettle(grounded, LOCK_DELAY_MS - 50, 0)
      grounded = i % 2 === 0 ? moveLeft(grounded) : moveRight(grounded)
      expect(grounded.lockTimerMs).toBe(0)
    }
    grounded = moveLeft(tickSettle(grounded, LOCK_DELAY_MS - 50, 0))
    expect(grounded.lockTimerMs).toBe(LOCK_DELAY_MS - 50)
    expect(tickSettle(grounded, 60, 0).pieces).toBe(1)
  })

  it('blooms and collapses 1-line and 4-line clears cleanly', () => {
    const board = createEmptyBoard()
    const bottom = BOARD_ROWS - 1
    for (let c = 0; c < BOARD_COLS; c++) if (c < 3 || c > 6) board[bottom]![c] = 'clay'
    board[bottom - 1]![0] = 'rose'
    let s = hardDrop(stateWithActive('I', { board }, { x: 3, y: 0, rotation: 0 }))
    expect(s).toMatchObject({ clearingRows: [bottom], active: null, lastClearCount: 1 })
    s = tickSettle(s, CLEAR_DURATION_MS, 0)
    expect(s).toMatchObject({ clearingRows: [], lines: 1 })
    expect(s.board[bottom]![0]).toBe('rose')

    const quad = createEmptyBoard()
    for (let r = BOARD_ROWS - 4; r < BOARD_ROWS; r++) for (let c = 0; c < BOARD_COLS - 1; c++) quad[r]![c] = 'saffron'
    const s4 = tickSettle(hardDrop(stateWithActive('I', { board: quad }, { x: 7, y: 0, rotation: 1 })), CLEAR_DURATION_MS + 5, 0)
    expect(s4.lines).toBe(4)
    expect(s4.board.every((row) => row.every((c) => c === null))).toBe(true)
  })

  it('never speeds up with lines cleared, slows with calm, and dissolves bottom rows on top-out', () => {
    const highLines = stateWithActive('T', { lines: 100 }, { x: 3, y: 0 })
    expect(tickSettle(highLines, BASE_GRAVITY_MS - 10, 0).active?.y).toBe(0)
    expect(tickSettle(highLines, BASE_GRAVITY_MS, 0).active?.y).toBe(1)
    expect(tickSettle(highLines, BASE_GRAVITY_MS, 1).active?.y).toBe(0)
    expect(tickSettle(highLines, MAX_CALM_GRAVITY_MS, 1).active?.y).toBe(1)

    const board = createEmptyBoard()
    for (let r = 1; r < BOARD_ROWS; r++) for (let c = 2; c < BOARD_COLS - 1; c++) board[r]![c] = 'sand'
    board[BOARD_ROWS - DISSOLVE_ROWS - 1]![0] = 'honey'
    for (const c of [3, 4, 5, 6]) board[0]![c] = 'clay'
    board[2]![8] = 'moss'
    board[2]![9] = 'moss'
    let topped = hardDrop(stateWithActive('O', { board }, { x: 8, y: 0 }))
    expect(topped).toMatchObject({ dissolveCount: 1 })
    expect(topped.active).not.toBeNull()
    expect(topped.board[BOARD_ROWS - 1]![0]).toBe('honey')
    expect(tickSettle(topped, DISSOLVE_DURATION_MS + 10, 0).dissolving).toBeNull()
  })
})
