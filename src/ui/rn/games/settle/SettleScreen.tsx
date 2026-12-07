import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { PanResponder, Pressable, StyleSheet, View } from 'react-native'
import { Text } from '@/ui/rn/Text'
import Svg, { G, Line, Rect } from 'react-native-svg'
import { ChevronDown, ChevronLeft, ChevronRight, ChevronsDown, RotateCw } from 'lucide-react-native'
import {
  BOARD_COLS,
  BOARD_ROWS,
  CLEAR_DURATION_MS,
  createSettle,
  DISSOLVE_DURATION_MS,
  DISSOLVE_ROWS,
  getGhostY,
  getPieceCells,
  getShapeCells,
  hardDrop,
  hold,
  isSettleState,
  moveLeft,
  moveRight,
  PIECE_COLORS,
  rotateCCW,
  rotateCW,
  softDrop,
  tickSettle,
  type PieceColor,
  type SettleState,
  type TetrominoType,
} from '@/core/games/settle/engine'
import { legacyPieceMap, type ResolvedTokens } from '@/design/tokens'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { GameShell, type GameScreenProps } from '@/ui/rn/GameShell'
import { inUnits, LINE, STRUCTURE_OPACITY, stoneLook, type StoneState } from '@/ui/rn/games/material'
import { isNumber, isRecord } from '@/core/decode'
import { useCalm, useFeedback, useGameLoop, useGameSave, useKeys, useLatest, useReducedMotion, useResponsiveLayout, useStageSize } from '@/ui/rn/hooks'

interface SettleSave {
  state: SettleState | null
  bestLines: number
  plays: number
}

/** The save around the board; the board itself is checked on load (isValidSettleState). */
function isValidSave(v: unknown): v is SettleSave {
  return isRecord(v) && isNumber(v.bestLines) && isNumber(v.plays)
}

const DEFAULT_SAVE: SettleSave = {
  state: null,
  bestLines: 0,
  plays: 1,
}

const CELL_PITCH = 20
const CELL_GAP = 2
const CELL_SIZE = CELL_PITCH - CELL_GAP
const VB_W = BOARD_COLS * CELL_PITCH
const VB_H = BOARD_ROWS * CELL_PITCH
const WELL_INSET = 4
const ARENA_GAP = 12

/** A block in the shared game material (ui/rn/games/material). */
function blockLook(colorKey: PieceColor, tokens: ResolvedTokens, state: StoneState = 'rest') {
  return stoneLook(tokens.pieces[legacyPieceMap[colorKey]], state, tokens.color.ink)
}

const MiniPiece = memo(function MiniPiece({ type, tokens, cellPx = 13 }: { type: TetrominoType; tokens: ResolvedTokens; cellPx?: number }) {
  const cells = getShapeCells(type, 0)
  const xs = cells.map(([x]) => x)
  const ys = cells.map(([, y]) => y)
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minY = Math.min(...ys)
  const maxY = Math.max(...ys)
  const cols = maxX - minX + 1
  const rows = maxY - minY + 1
  const gapPx = 1.5
  const w = cols * cellPx + Math.max(0, cols - 1) * gapPx
  const h = rows * cellPx + Math.max(0, rows - 1) * gapPx
  const look = blockLook(PIECE_COLORS[type], tokens)

  return (
    <Svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
      {cells.map(([cx, cy], idx) => {
        const x = (cx - minX) * (cellPx + gapPx)
        const y = (cy - minY) * (cellPx + gapPx)
        return (
          <Rect
            key={idx}
            x={x + 0.5}
            y={y + 0.5}
            width={cellPx - 1}
            height={cellPx - 1}
            rx={2.5}
            fill={look.fill}
            fillOpacity={look.fillOpacity}
            stroke={look.stroke}
            strokeOpacity={look.strokeOpacity}
            strokeWidth={LINE.form}
          />
        )
      })}
    </Svg>
  )
})

const LockedWell = memo(function LockedWell({
  board,
  clearingRows,
  clearProgress,
  boardScale,
  reduceMotion,
  tokens,
}: {
  board: SettleState['board']
  clearingRows: readonly number[]
  clearProgress: number
  boardScale: number
  reduceMotion: boolean
  tokens: ResolvedTokens
}) {
  const { color } = tokens
  const clearSet = useMemo(() => (clearingRows.length > 0 ? new Set(clearingRows) : null), [clearingRows])
  const edge = inUnits(LINE.form, boardScale)
  const guideStroke = inUnits(LINE.structure, boardScale)
  const litStroke = inUnits(LINE.energy, boardScale)
  return (
    <G>
      {Array.from({ length: BOARD_COLS - 1 }, (_, index) => {
        const x = (index + 1) * CELL_PITCH
        return <Line key={index} x1={x} y1={0} x2={x} y2={VB_H} stroke={color.ink4} strokeOpacity={STRUCTURE_OPACITY} strokeWidth={guideStroke} />
      })}
      {board.map((row, r) => {
        const clearing = clearSet?.has(r) ?? false
        return row.map((cellColor, c) => {
          if (!cellColor) return null
          const x = c * CELL_PITCH + CELL_GAP * 0.5
          const y = r * CELL_PITCH + CELL_GAP * 0.5
          const key = r * BOARD_COLS + c
          if (clearing) {
            const lit = !reduceMotion && clearProgress >= 0.12
            const op = reduceMotion
              ? Math.max(0, 1 - clearProgress)
              : clearProgress < 0.42
                ? 1
                : Math.max(0, 1 - (clearProgress - 0.42) / 0.58)
            const look = lit ? stoneLook(tokens.pieces.bone, 'lit', color.ink) : blockLook(cellColor, tokens)
            return (
              <Rect
                key={`x-${key}`}
                x={x + edge / 2}
                y={y + edge / 2}
                width={CELL_SIZE - edge}
                height={CELL_SIZE - edge}
                rx={3.2}
                fill={look.fill}
                fillOpacity={look.fillOpacity}
                stroke={look.stroke}
                strokeOpacity={look.strokeOpacity}
                strokeWidth={lit ? litStroke : edge}
                opacity={op}
              />
            )
          }
          const look = blockLook(cellColor, tokens, 'rest')
          return (
            <Rect
              key={`c-${key}`}
              x={x + edge / 2}
              y={y + edge / 2}
              width={CELL_SIZE - edge}
              height={CELL_SIZE - edge}
              rx={3.2}
              fill={look.fill}
              fillOpacity={look.fillOpacity}
              stroke={look.stroke}
              strokeOpacity={look.strokeOpacity}
              strokeWidth={edge}
            />
          )
        })
      })}
    </G>
  )
})

/**
 * One round key under the board: a hairline circle on black that fills
 * softly while pressed. It acts on touch down, so play feels immediate;
 * `repeat` keys (move, soft drop) repeat after a short delay while held.
 */
const Key = memo(function Key({
  label,
  disabled,
  repeat = false,
  brass = false,
  onTrigger,
  children,
}: {
  label: string
  disabled: boolean
  repeat?: boolean
  /** The one decisive key (hard drop): a brass edge. */
  brass?: boolean
  onTrigger: () => void
  children: ReactNode
}) {
  const { color } = useTokenColors()
  const [pressed, setPressed] = useState(false)
  const triggerRef = useRef(onTrigger)
  triggerRef.current = onTrigger
  const delayRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const stop = useCallback(() => {
    setPressed(false)
    if (delayRef.current !== null) {
      clearTimeout(delayRef.current)
      delayRef.current = null
    }
    if (intervalRef.current !== null) {
      clearInterval(intervalRef.current)
      intervalRef.current = null
    }
  }, [])

  useEffect(() => {
    if (disabled) stop()
    return stop
  }, [disabled, stop])

  const start = useCallback(() => {
    if (disabled) return
    stop()
    setPressed(true)
    triggerRef.current()
    if (!repeat) return
    delayRef.current = setTimeout(() => {
      triggerRef.current()
      intervalRef.current = setInterval(() => triggerRef.current(), 68)
    }, 170)
  }, [disabled, repeat, stop])

  return (
    <Pressable
      disabled={disabled}
      onPressIn={start}
      onPressOut={stop}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityActions={[{ name: 'activate' }]}
      onAccessibilityAction={() => {
        if (!disabled) triggerRef.current()
      }}
      hitSlop={6}
      style={[
        styles.key,
        {
          borderColor: brass ? color.accent : color.line,
          backgroundColor: pressed ? color.surface2 : 'transparent',
          opacity: disabled ? 0.36 : 1,
          transform: [{ scale: pressed ? 0.94 : 1 }],
        },
      ]}
    >
      {children}
    </Pressable>
  )
})

/** True when a tick only advanced the invisible gravity/lock timers. */
function onlyTimersChanged(a: SettleState, b: SettleState): boolean {
  return (
    a.board === b.board &&
    a.active === b.active &&
    a.hold === b.hold &&
    a.canHold === b.canHold &&
    a.queue === b.queue &&
    a.lines === b.lines &&
    a.pieces === b.pieces &&
    a.clearingRows === b.clearingRows &&
    a.clearTimerMs === b.clearTimerMs &&
    a.clearEventId === b.clearEventId &&
    a.dissolveCount === b.dissolveCount &&
    a.dissolving === b.dissolving
  )
}

export function SettleScreen({ onExit }: GameScreenProps) {
  const { isCompact } = useResponsiveLayout()
  const calm = useCalm('settle')
  const { cue, haptic } = useFeedback()
  const reduceMotion = useReducedMotion()
  const tokens = useTokenColors()
  const { color } = tokens
  const [saved, setSaved, , hadSave] = useGameSave('settle', DEFAULT_SAVE, isValidSave)

  const [state, setState] = useState<SettleState>(() => {
    if (isSettleState(saved.state)) {
      return saved.state
    }
    return createSettle({ seed: Date.now() >>> 0, calm })
  })
  const [paused, setPaused] = useState(false)
  const [started, setStarted] = useState(false)
  const [arenaSize, handleArenaLayout] = useStageSize()
  const playing = started && !paused

  // Every setState also sets this ref; copying `state` into it on each render
  // would rewind the gravity and lock timers the loop keeps here.
  const stateRef = useRef(state)
  const playingRef = useLatest(playing)
  const changePaused = (nextPaused: boolean) => {
    if (nextPaused) {
      playingRef.current = false
      // Checkpoint on every pause (including backgrounding), not only on exit:
      // the falling piece, hold and bag survive the app being killed.
      const snapshot = stateRef.current
      setSaved((prev) => ({ ...prev, state: snapshot, bestLines: Math.max(prev.bestLines, snapshot.lines) }))
    }
    setPaused(nextPaused)
  }

  /** The next lock is the player's own (a hard drop), not gravity's. */
  const playerDropRef = useRef(false)
  const prevPiecesRef = useRef(state.pieces)
  const prevLinesRef = useRef(state.lines)
  const prevClearIdRef = useRef(state.clearEventId)
  const prevDissolveRef = useRef(state.dissolveCount)

  const persistState = useCallback(
    (nextState: SettleState, incrementPlays = false) => {
      setSaved((prev) => ({
        state: nextState,
        bestLines: Math.max(prev.bestLines, nextState.lines),
        plays: incrementPlays ? prev.plays + 1 : prev.plays,
      }))
    },
    [setSaved],
  )

  useEffect(() => {
    const clearChanged = state.clearEventId > prevClearIdRef.current
    const piecesChanged = state.pieces > prevPiecesRef.current
    const linesChanged = state.lines > prevLinesRef.current
    const dissolveChanged = state.dissolveCount > prevDissolveRef.current

    // Felt only when the player caused it: a drop of theirs, or lines it cleared.
    const theirs = playerDropRef.current
    if (piecesChanged || clearChanged) playerDropRef.current = false
    if (clearChanged) {
      cue(state.lastClearCount >= 4 ? 'chime' : 'clear', state.lastClearCount >= 4 ? 0.95 : 0.85)
      if (theirs) haptic('reward')
    } else if (piecesChanged) {
      cue('place', 0.85)
      if (theirs) haptic('settle')
    }

    if (dissolveChanged) {
      cue('undo', 0.55)
    }

    if (piecesChanged || linesChanged || dissolveChanged) {
      persistState(state)
    }

    prevPiecesRef.current = state.pieces
    prevLinesRef.current = state.lines
    prevClearIdRef.current = state.clearEventId
    prevDissolveRef.current = state.dissolveCount
  }, [
    state,
    state.pieces,
    state.lines,
    state.clearEventId,
    state.lastClearCount,
    state.dissolveCount,
    cue,
    haptic,
    persistState,
  ])

  useGameLoop(
    useCallback(
      (dtMs: number) => {
        if (!playingRef.current) return
        const prev = stateRef.current
        const next = tickSettle(prev, dtMs, calm)
        if (next !== prev) {
          stateRef.current = next
          // Gravity and lock timers tick every frame but draw nothing: only
          // re-render when something on screen actually moved.
          if (!onlyTimersChanged(prev, next)) setState(next)
        }
      },
      [calm, playingRef],
    ),
    playing,
  )

  const applyInteractive = useCallback(
    (fn: (s: SettleState) => SettleState, feedback: 'tap' | 'undo' | 'none') => {
      if (!playingRef.current) return
      const prev = stateRef.current
      const next = fn(prev)
      if (next === prev) return
      stateRef.current = next
      setState(next)
      if (feedback === 'tap') {
        cue('tap', 0.55)
        haptic('tick')
      } else if (feedback === 'undo') {
        cue('undo', 0.7)
      }
    },
    [cue, haptic, playingRef],
  )

  const doLeft = useCallback(() => applyInteractive(moveLeft, 'tap'), [applyInteractive])
  const doRight = useCallback(() => applyInteractive(moveRight, 'tap'), [applyInteractive])
  const doSoftDrop = useCallback(() => applyInteractive(softDrop, 'tap'), [applyInteractive])
  const doHardDrop = useCallback(() => {
    const before = stateRef.current
    playerDropRef.current = true
    applyInteractive(hardDrop, 'none')
    if (stateRef.current === before) playerDropRef.current = false
  }, [applyInteractive])
  const doRotateCW = useCallback(() => applyInteractive(rotateCW, 'tap'), [applyInteractive])
  const doRotateCCW = useCallback(() => applyInteractive(rotateCCW, 'tap'), [applyInteractive])
  const doHold = useCallback(() => applyInteractive(hold, 'undo'), [applyInteractive])

  const actionsRef = useRef({ doLeft, doRight, doHardDrop, doRotateCW, doHold })
  actionsRef.current = { doLeft, doRight, doHardDrop, doRotateCW, doHold }

  const resetBoard = useCallback((fresh: SettleState, incrementPlays: boolean) => {
    playingRef.current = false
    setStarted(false)
    setPaused(false)
    prevPiecesRef.current = 0
    prevLinesRef.current = 0
    prevClearIdRef.current = 0
    prevDissolveRef.current = 0
    stateRef.current = fresh
    setState(fresh)
    persistState(fresh, incrementPlays)
  }, [persistState, playingRef])

  const handleRestart = useCallback(() => {
    resetBoard(createSettle({ seed: Date.now() >>> 0 }), true)
  }, [resetBoard])

  const handleExit = useCallback(() => {
    persistState(stateRef.current)
    onExit()
  }, [persistState, onExit])

  // Web keyboard controls: repeating movement + single-shot rotations/drop/hold (P is owned by GameShell)
  useKeys({ ArrowLeft: doLeft, a: doLeft, ArrowRight: doRight, d: doRight, ArrowDown: doSoftDrop, s: doSoftDrop }, playing, true)

  useKeys(
    {
      ArrowUp: doRotateCW,
      w: doRotateCW,
      x: doRotateCW,
      z: doRotateCCW,
      Space: doHardDrop,
      ' ': doHardDrop,
      c: doHold,
      Shift: doHold,
      Escape: () => changePaused(true),
    },
    playing,
    false,
  )

  // Compute responsive well & rail geometry
  const railW = Math.min(96, Math.max(76, Math.round(arenaSize.w * 0.24)))
  const svgW = Math.floor(Math.min(
    arenaSize.w - railW - ARENA_GAP - 2 * WELL_INSET,
    (arenaSize.h - 2 * WELL_INSET) * BOARD_COLS / BOARD_ROWS,
  ))
  const svgH = svgW * BOARD_ROWS / BOARD_COLS
  const wellW = svgW + 2 * WELL_INSET
  /** Points per viewBox unit, so lines match every other game. */
  const boardScale = svgW / VB_W
  const wellH = svgH + 2 * WELL_INSET

  const cellWidthRef = useRef(svgW / BOARD_COLS)
  cellWidthRef.current = svgW / BOARD_COLS

  // Board touch gestures via PanResponder: tap -> rotate CW, drag -> slide, swipe down -> drop, swipe up -> hold
  const dragAxisRef = useRef<'none' | 'h' | 'v'>('none')
  const dragStepsRef = useRef(0)

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => playingRef.current,
      onMoveShouldSetPanResponder: () => playingRef.current,
      onPanResponderGrant: () => {
        dragAxisRef.current = 'none'
        dragStepsRef.current = 0
      },
      onPanResponderMove: (_, g) => {
        if (!playingRef.current) return
        if (dragAxisRef.current === 'none' && Math.hypot(g.dx, g.dy) > 10) {
          dragAxisRef.current = Math.abs(g.dx) >= Math.abs(g.dy) ? 'h' : 'v'
        }
        if (dragAxisRef.current === 'h') {
          const cellPx = Math.max(1, cellWidthRef.current)
          const targetSteps = Math.trunc(g.dx / cellPx)
          while (dragStepsRef.current < targetSteps) {
            actionsRef.current.doRight()
            dragStepsRef.current += 1
          }
          while (dragStepsRef.current > targetSteps) {
            actionsRef.current.doLeft()
            dragStepsRef.current -= 1
          }
        }
      },
      onPanResponderRelease: (_, g) => {
        if (!playingRef.current) return
        const axis = dragAxisRef.current
        const steps = dragStepsRef.current
        dragAxisRef.current = 'none'
        dragStepsRef.current = 0

        if (axis === 'none' && Math.hypot(g.dx, g.dy) < 12) {
          actionsRef.current.doRotateCW()
          return
        }
        // A quick flick can end before any move set the axis: take it from the whole gesture.
        const finalAxis = axis === 'none' ? (Math.abs(g.dx) >= Math.abs(g.dy) ? 'h' : 'v') : axis
        if (finalAxis === 'v') {
          if (g.dy > 32) {
            actionsRef.current.doHardDrop()
          } else if (g.dy < -32) {
            actionsRef.current.doHold()
          }
        } else if (finalAxis === 'h' && steps === 0) {
          if (g.dx > 24) actionsRef.current.doRight()
          else if (g.dx < -24) actionsRef.current.doLeft()
        }
      },
      onPanResponderTerminate: () => {
        dragAxisRef.current = 'none'
        dragStepsRef.current = 0
      },
    }),
  ).current

  // Active & ghost piece cells only (4–8 rects); locked stack lives in memoized LockedWell.
  const activeOverlay = useMemo(() => {
    if (!state.active) return null
    const pieceColor = PIECE_COLORS[state.active.type]
    const ghostY = getGhostY(state)
    const ghostCells =
      ghostY !== null && ghostY !== state.active.y
        ? getPieceCells({ ...state.active, y: ghostY }).filter(([cx, cy]) => cy >= 0 && cy < BOARD_ROWS && cx >= 0 && cx < BOARD_COLS)
        : []
    const activeCells = getPieceCells(state.active).filter(([cx, cy]) => cy >= 0 && cy < BOARD_ROWS && cx >= 0 && cx < BOARD_COLS)
    return { pieceColor, ghostCells, activeCells }
  }, [state])

  const clearProgress =
    state.clearingRows.length > 0
      ? Math.min(1, Math.max(0, 1 - state.clearTimerMs / CLEAR_DURATION_MS))
      : 0

  const dissolveFadeMs = reduceMotion ? 420 : 720
  const dissolveElapsed = state.dissolving
    ? DISSOLVE_DURATION_MS - state.dissolving.remainingMs
    : dissolveFadeMs
  const dissolveOpacity =
    state.dissolving && dissolveElapsed < dissolveFadeMs
      ? Math.max(0, 0.9 * (1 - dissolveElapsed / dissolveFadeMs))
      : 0

  const nextThree = state.queue.slice(0, 3)

  return (
    <GameShell
      gameId="settle"
      hadSave={hadSave}
      score={state.lines}
      commitScore={started}
      ready={started}
      readyHint="Tap to rotate, drag to move, or use the buttons below."
      onReady={() => setStarted(true)}
      paused={paused}
      onPauseChange={changePaused}
      onRestart={handleRestart}
      onExit={handleExit}
      controls={
        <View style={[styles.deck, { paddingBottom: isCompact ? 4 : 12 }]}>
          <View style={styles.thumb}>
            <Key label="Move left" disabled={!playing} repeat onTrigger={doLeft}>
              <ChevronLeft size={24} strokeWidth={1.5} color={color.ink} />
            </Key>
            <Key label="Move right" disabled={!playing} repeat onTrigger={doRight}>
              <ChevronRight size={24} strokeWidth={1.5} color={color.ink} />
            </Key>
          </View>
          <Key label="Soft drop" disabled={!playing} repeat onTrigger={doSoftDrop}>
            <ChevronDown size={24} strokeWidth={1.5} color={color.ink2} />
          </Key>
          <View style={styles.thumb}>
            <Key label="Rotate clockwise" disabled={!playing} onTrigger={doRotateCW}>
              <RotateCw size={22} strokeWidth={1.5} color={color.ink} />
            </Key>
            <Key label="Hard drop" disabled={!playing} brass onTrigger={doHardDrop}>
              <ChevronsDown size={24} strokeWidth={1.5} color={color.accent} />
            </Key>
          </View>
        </View>
      }
    >
      <View style={styles.arena} onLayout={handleArenaLayout}>
        {svgW > 0 && (
          <View style={styles.boardGroup}>
            <View
              {...panResponder.panHandlers}
              style={[
                styles.well,
                { width: wellW, height: wellH, backgroundColor: 'rgba(0, 0, 0, 0.92)', borderColor: color.line },
              ]}
            >
              <Svg width={svgW} height={svgH} viewBox={`0 0 ${VB_W} ${VB_H}`} pointerEvents="none">
                <LockedWell
                  board={state.board}
                  clearingRows={state.clearingRows}
                  clearProgress={clearProgress}
                  boardScale={boardScale}
                  reduceMotion={reduceMotion}
                  tokens={tokens}
                />
                {activeOverlay?.ghostCells.map(([c, r]) => (
                  <Rect
                    key={`g-${r}-${c}`}
                    x={c * CELL_PITCH + CELL_GAP * 0.5 + 0.6}
                    y={r * CELL_PITCH + CELL_GAP * 0.5 + 0.6}
                    width={CELL_SIZE - 1.2}
                    height={CELL_SIZE - 1.2}
                    rx={3.2}
                    fill="none"
                    stroke={color.ink3}
                    strokeOpacity={0.4}
                    strokeWidth={inUnits(LINE.structure, boardScale)}
                  />
                ))}
                {activeOverlay?.activeCells.map(([c, r]) => {
                  const edge = inUnits(LINE.form, boardScale)
                  const look = blockLook(activeOverlay.pieceColor, tokens, 'active')
                  return (
                    <Rect
                      key={`a-${r}-${c}`}
                      x={c * CELL_PITCH + CELL_GAP * 0.5 + edge / 2}
                      y={r * CELL_PITCH + CELL_GAP * 0.5 + edge / 2}
                      width={CELL_SIZE - edge}
                      height={CELL_SIZE - edge}
                      rx={3.2}
                      fill={look.fill}
                      fillOpacity={look.fillOpacity}
                      stroke={look.stroke}
                      strokeOpacity={look.strokeOpacity}
                      strokeWidth={edge}
                    />
                  )
                })}

                {/* Top-out gentle ember dissolve layer over bottom 4 rows */}
                {state.dissolving && dissolveOpacity > 0.01
                  ? state.dissolving.rows.map((row, rIdx) =>
                      row.map((cellColor, cIdx) => {
                        if (!cellColor) return null
                        const boardRow = BOARD_ROWS - DISSOLVE_ROWS + rIdx
                        const x = cIdx * CELL_PITCH + CELL_GAP * 0.5
                        const y = boardRow * CELL_PITCH + CELL_GAP * 0.5
                        const look = blockLook(cellColor, tokens)
                        return (
                          <Rect
                            key={`d-${state.dissolving!.id}-${rIdx}-${cIdx}`}
                            x={x}
                            y={y}
                            width={CELL_SIZE}
                            height={CELL_SIZE}
                            rx={3.2}
                            fill={look.fill}
                            fillOpacity={look.fillOpacity}
                            stroke={look.stroke}
                            strokeOpacity={look.strokeOpacity}
                            strokeWidth={inUnits(LINE.form, boardScale)}
                            opacity={dissolveOpacity}
                          />
                        )
                      }),
                    )
                  : null}
              </Svg>

              {state.dissolving ? (
                <View
                  pointerEvents="none"
                  style={[
                    styles.notice,
                    { backgroundColor: color.surface2, borderColor: color.line },
                  ]}
                >
                  <Text style={[styles.labelText, { color: color.ink2 }]}>Making room</Text>
                </View>
              ) : null}
            </View>

            <View style={[styles.rail, { width: railW, borderColor: color.line }]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={state.hold ? `Hold piece, holding ${state.hold}` : 'Hold piece'}
                accessibilityHint="Or swipe up on the board."
                disabled={!playing || !state.canHold}
                onPress={doHold}
                style={({ pressed }) => [styles.railSection, pressed ? { backgroundColor: color.surface2 } : null]}
              >
                <Text style={[styles.labelText, { color: color.ink3 }]}>Hold</Text>
                <View style={[styles.slot, { opacity: state.canHold ? 1 : 0.4 }]}>
                  {state.hold ? (
                    <MiniPiece type={state.hold} tokens={tokens} />
                  ) : (
                    <View style={[styles.emptySlot, { borderColor: color.ink4 }]} />
                  )}
                </View>
              </Pressable>
              <View style={[styles.railRule, { backgroundColor: color.line }]} />
              <View style={styles.railSection}>
                <Text style={[styles.labelText, { color: color.ink3 }]}>Next</Text>
                {nextThree.map((type, idx) => (
                  <View
                    key={`${idx}-${type}`}
                    style={[styles.slot, { opacity: idx === 0 ? 1 : idx === 1 ? 0.6 : 0.36 }]}
                  >
                    <MiniPiece type={type} tokens={tokens} cellPx={idx === 0 ? 13 : 11} />
                  </View>
                ))}
              </View>
            </View>
          </View>
        )}
      </View>
    </GameShell>
  )
}

const styles = StyleSheet.create({
  arena: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  boardGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ARENA_GAP,
  },
  well: {
    padding: WELL_INSET - 1,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  notice: {
    position: 'absolute',
    top: 10,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  rail: {
    borderRadius: 10,
    borderWidth: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.92)',
    overflow: 'hidden',
  },
  railSection: {
    alignItems: 'center',
    paddingVertical: 10,
    gap: 10,
  },
  railRule: {
    height: StyleSheet.hairlineWidth,
  },
  slot: {
    minHeight: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptySlot: {
    width: 28,
    height: 28,
    borderRadius: 4,
    borderWidth: 1,
  },
  labelText: {
    fontSize: 12,
    fontWeight: '500',
  },
  deck: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    paddingTop: 8,
  },
  thumb: {
    flexDirection: 'row',
    gap: 10,
  },
  key: {
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
