import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from 'react'
import { AccessibilityInfo, PanResponder, StyleSheet, View, type LayoutChangeEvent } from 'react-native'
import { Text } from '@/ui/rn/Text'
import Svg, { Circle, G, Path, Polygon, Rect } from 'react-native-svg'
import { RotateCcw as _RotateCcw, Undo2 as _Undo2 } from 'lucide-react-native'

type LucideSvgIcon = ComponentType<{ size?: number; strokeWidth?: number; color?: string }>
const RotateCcw = _RotateCcw as unknown as LucideSvgIcon
const Undo2 = _Undo2 as unknown as LucideSvgIcon
import {
  PIECE_COLORS,
  boardFillPercent,
  cancelActivePath,
  clearBoard,
  countConnectedPairs,
  countFilledCells,
  createThread,
  endPath,
  extendPath,
  getEndpointAt,
  getPathOwnerAt,
  isAllPairsConnected,
  isOrthogonallyAdjacent,
  isPairConnected,
  nextPuzzle,
  sameCell,
  startPath,
  undo,
  type Cell,
  type PieceColor,
  type ThreadState,
  isThreadState,
} from '@/core/games/thread/engine'
import { legacyPieceMap, radius, type ResolvedTokens } from '@/design/tokens'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { Completion, GameActionButton, GameControlBar, GameShell, type GameScreenProps } from '@/ui/rn/GameShell'
import { Board } from '@/ui/rn/games/Board'
import { ScreenReaderGrid } from '@/ui/rn/games/ScreenReaderGrid'
import { inUnits, LINE, stoneLook } from '@/ui/rn/games/material'
import { useCalm, useFeedback, useGameSave, useKeys, useReducedMotion } from '@/ui/rn/hooks'

interface ThreadSave {
  version: 1
  state: ThreadState
  completed: number
}

interface Point {
  x: number
  y: number
}

interface Stroke {
  origin: Point
  previous: Point
  previousCell: Cell | null
  pending: ThreadState | null
}

const COMPLETION_DELAY_MS = 680
const BEZEL_PADDING = 4
const BEZEL_BORDER = 1
const BEZEL_INSET = BEZEL_PADDING + BEZEL_BORDER


function isValidSave(value: unknown): value is ThreadSave {
  if (!value || typeof value !== 'object') return false
  const v = value as Partial<ThreadSave>
  return v.version === 1 && isThreadState(v.state)
}

function sanitizeLoadedState(s: ThreadState): ThreadState {
  if (s.activeColor === null && s.strokeSnapshot === null) return s
  return endPath(s)
}

function buildSvgPathD(path: readonly Cell[]): string {
  if (path.length < 2) return ''
  let d = `M ${path[0]!.col * 100 + 50} ${path[0]!.row * 100 + 50}`
  for (let i = 1; i < path.length; i++) {
    d += ` L ${path[i]!.col * 100 + 50} ${path[i]!.row * 100 + 50}`
  }
  return d
}

/**
 * 7 distinct flat geometric endpoint shapes (~60% of a 100×100 cell)
 * mapped to Watchmaker piece tones for colour-blind accessibility.
 */
function EndpointShape({
  piece,
  cx,
  cy,
  connected,
  tokens,
  edge,
}: {
  piece: PieceColor
  cx: number
  cy: number
  connected: boolean
  tokens: ResolvedTokens
  /** The edge width in viewBox units. */
  edge: number
}) {
  // A stone of the pair's colour; it lights up once the pair is joined.
  const look = stoneLook(tokens.pieces[legacyPieceMap[piece]], connected ? 'lit' : 'rest', tokens.color.ink)
  const solid = {
    fill: look.fill,
    fillOpacity: look.fillOpacity,
    stroke: look.stroke,
    strokeOpacity: look.strokeOpacity,
    strokeWidth: edge,
    strokeLinejoin: 'round' as const,
  }
  // Ring and hollow square stay open so every pair keeps its own shape.
  const open = { ...solid, fillOpacity: look.fillOpacity * 0.5, strokeWidth: edge * 2.4 }

  switch (piece) {
    case 'ember':
      return <Circle cx={cx} cy={cy} r={28} {...solid} />
    case 'saffron':
      return <Circle cx={cx} cy={cy} r={24} {...open} />
    case 'honey':
      return <Rect x={cx - 25} y={cy - 25} width={50} height={50} rx={9} {...solid} />
    case 'moss':
      return <Polygon points={`${cx},${cy - 31} ${cx + 31},${cy} ${cx},${cy + 31} ${cx - 31},${cy}`} {...solid} />
    case 'clay':
      return <Polygon points={`${cx},${cy - 29} ${cx + 29},${cy + 22} ${cx - 29},${cy + 22}`} {...solid} />
    case 'rose':
      return <Rect x={cx - 22} y={cy - 22} width={44} height={44} rx={5} {...open} />
    case 'sand':
      return (
        <Path
          d={`M${cx - 9} ${cy - 28} h18 v19 h19 v18 h-19 v19 h-18 v-19 h-19 v-18 h19 z`}
          {...solid}
        />
      )
  }
}

function cellFromPoint({ x, y }: Point, side: number, size: number): Cell | null {
  if (side <= 0 || x < 0 || x >= side || y < 0 || y >= side) return null
  return { col: Math.floor((x / side) * size), row: Math.floor((y / side) * size) }
}

function extendAtCell(state: ThreadState, from: Cell | null, target: Cell): ThreadState {
  const active = state.activeColor
  if (!active) return state
  const path = state.paths[active]
  const tip = path?.[path.length - 1]
  if (!tip) return state
  if (isOrthogonallyAdjacent(tip, target)) return extendPath(state, target)

  // At an exact grid corner, bridge diagonally with an orthogonal step.
  // Never trim another thread in a cell the finger did not enter.
  if (!from || !sameCell(from, tip)) return state
  if (Math.abs(tip.row - target.row) !== 1 || Math.abs(tip.col - target.col) !== 1) return state
  const bridges: Cell[] = [
    { row: tip.row, col: target.col },
    { row: target.row, col: tip.col },
  ]
  for (const bridge of bridges) {
    const owner = getPathOwnerAt(state, bridge)
    if (owner ? owner.color !== active : getEndpointAt(state, bridge)) continue
    const stepped = extendPath(state, bridge)
    if (stepped === state) continue
    const reached = extendPath(stepped, target)
    if (reached !== stepped) return reached
  }
  return state
}

/** Visit every cell crossed between samples, with no clamping to the board edges. */
function extendAlongSegment(state: ThreadState, stroke: Stroke, to: Point, side: number): ThreadState {
  const from = stroke.previous
  stroke.previous = to
  const dx = to.x - from.x
  const dy = to.y - from.y
  if (dx === 0 && dy === 0) return state

  const crossings = [0, 1]
  for (let i = 0; i <= state.size; i++) {
    const edge = (i / state.size) * side
    const tx = (edge - from.x) / dx
    const ty = (edge - from.y) / dy
    if (tx > 0 && tx < 1) crossings.push(tx)
    if (ty > 0 && ty < 1) crossings.push(ty)
  }
  crossings.sort((a, b) => a - b)

  let next = state
  for (let i = 1; i < crossings.length && !next.solved; i++) {
    const start = crossings[i - 1]!
    const end = crossings[i]!
    // Coincident row and column crossings have no intervening cell.
    if (end - start < 1e-8) continue
    const t = (start + end) / 2
    const cell = cellFromPoint({ x: from.x + t * dx, y: from.y + t * dy }, side, state.size)
    const previousCell = stroke.previousCell
    if (cell && (!previousCell || !sameCell(previousCell, cell))) {
      next = extendAtCell(next, previousCell, cell)
    }
    stroke.previousCell = cell
  }
  return next
}

export function ThreadScreen({ onExit }: GameScreenProps) {
  const tokens = useTokenColors()
  const { color } = tokens
  const calm = useCalm('thread')
  const reducedMotion = useReducedMotion()
  const { cue, haptic } = useFeedback()

  const [fallback] = useState<ThreadSave>(() => ({
    version: 1,
    state: createThread({ seed: Date.now() >>> 0, calm }),
    completed: 0,
  }))
  const [initialSave, setSave, , hadSave] = useGameSave('thread', fallback, isValidSave)

  const [state, setState] = useState<ThreadState>(() => sanitizeLoadedState(initialSave.state))
  const [paused, setPaused] = useState(false)
  const [showCompletion, setShowCompletion] = useState(() => initialSave.state.solved)
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 })
  const stageSizeRef = useRef(stageSize)

  const stateRef = useRef<ThreadState>(state)
  const pausedRef = useRef(paused)
  const strokeRef = useRef<Stroke | null>(null)
  const completionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const gridSize = Math.max(0, Math.min(stageSize.width, stageSize.height) - BEZEL_INSET * 2)
  const gridSizeRef = useRef(gridSize)
  gridSizeRef.current = gridSize

  useEffect(() => {
    return () => {
      if (completionTimerRef.current) clearTimeout(completionTimerRef.current)
    }
  }, [])

  const persistState = useCallback(
    (next: ThreadState, justSolved = false) => {
      setSave((prev) => ({
        version: 1,
        state: next,
        completed: (isValidSave(prev) ? prev.completed : 0) + (justSolved ? 1 : 0),
      }))
    },
    [setSave],
  )

  const scheduleCompletion = useCallback(() => {
    if (completionTimerRef.current) clearTimeout(completionTimerRef.current)
    completionTimerRef.current = setTimeout(() => {
      setShowCompletion(true)
      completionTimerRef.current = null
    }, reducedMotion ? 200 : COMPLETION_DELAY_MS)
  }, [reducedMotion])

  const persistRef = useRef(persistState)
  persistRef.current = persistState
  const scheduleCompletionRef = useRef(scheduleCompletion)
  scheduleCompletionRef.current = scheduleCompletion
  const cueRef = useRef(cue)
  cueRef.current = cue
  const hapticRef = useRef(haptic)
  hapticRef.current = haptic

  /* --- Cell hit-testing & PanResponder drawing ---------------------------- */

  const cancelStroke = useCallback(() => {
    strokeRef.current = null
    const prev = stateRef.current
    if (!prev.activeColor) return
    const next = cancelActivePath(prev)
    stateRef.current = next
    setState(next)
  }, [])

  const handlePauseChange = useCallback((nextPaused: boolean) => {
    pausedRef.current = nextPaused
    if (nextPaused) cancelStroke()
    setPaused(nextPaused)
  }, [cancelStroke])

  const [panResponder] = useState(() => {
    // Extends the active thread to the finger. Used on every move and once more
    // on release, so a fast stroke that ends in a cell is never committed one short.
    const extendTo = (g: { dx: number; dy: number }) => {
        const stroke = strokeRef.current
        if (!stroke || pausedRef.current) return
        const prev = stroke.pending ?? stateRef.current
        const active = prev.activeColor
        if (!active || prev.solved) return

        const point = { x: stroke.origin.x + g.dx, y: stroke.origin.y + g.dy }
        const next = extendAlongSegment(prev, stroke, point, gridSizeRef.current)
        if (next === prev) return

        stroke.pending = null
        stateRef.current = next
        setState(next)

        const pair = prev.pairs.find((p) => p.color === active)
        if (next.solved) {
          strokeRef.current = null
          persistRef.current(next, true)
          cueRef.current('chime', 0.9)
          hapticRef.current('complete')
          scheduleCompletionRef.current()
        } else if (pair && !isPairConnected(pair, prev.paths[active]) && isPairConnected(pair, next.paths[active])) {
          // A pair joined is a small clear, like the other games.
          cueRef.current('clear', 0.85)
          hapticRef.current('reward')
        } else {
          cueRef.current('tap', 0.42)
          hapticRef.current('tick')
        }
      }

    return PanResponder.create({
      onStartShouldSetPanResponder: () => !pausedRef.current && !stateRef.current.solved,
      onPanResponderGrant: (event) => {
        const prev = stateRef.current
        if (pausedRef.current || prev.solved) return
        const origin = { x: event.nativeEvent.locationX, y: event.nativeEvent.locationY }
        const cell = cellFromPoint(origin, gridSizeRef.current, prev.size)
        if (!cell) return

        const pending = startPath(prev, cell)
        if (!pending.activeColor) return

        // Touching an existing thread alone should never trim it.
        strokeRef.current = { origin, previous: origin, previousCell: cell, pending }
      },
      onPanResponderStart: (_, g) => {
        if (g.numberActiveTouches > 1) cancelStroke()
      },
      onPanResponderMove: (_, g) => extendTo(g),
      onPanResponderRelease: (_, g) => {
        if (!strokeRef.current) return
        extendTo(g)
        // Solved by that final segment: extendTo already completed the board.
        if (!strokeRef.current) return
        strokeRef.current = null

        const prev = stateRef.current
        if (!prev.activeColor) return

        const next = endPath(prev)
        stateRef.current = next
        setState(next)

        const justSolved = !prev.solved && next.solved
        persistRef.current(next, justSolved)
        if (justSolved) {
          cueRef.current('chime', 0.9)
          hapticRef.current('complete')
          scheduleCompletionRef.current()
        }
      },
      onPanResponderTerminate: cancelStroke,
    })
  })

  /* --- Board actions ------------------------------------------------------ */

  /**
   * VoiceOver, a square at a time: double tap a shape (or a thread) to start
   * drawing from it, then the squares next to its end one by one; reaching
   * its twin joins them. Double tapping the end again puts the thread down.
   */
  const handleReaderCell = (row: number, col: number) => {
    const prev = stateRef.current
    if (pausedRef.current || prev.solved) return
    const cell = { row, col }
    const say = (words: string) => AccessibilityInfo.announceForAccessibility(words)
    const settle = (next: ThreadState) => {
      const done = endPath(next)
      stateRef.current = done
      setState(done)
      const justSolved = !prev.solved && done.solved
      persistState(done, justSolved)
      if (justSolved) {
        cue('chime', 0.9)
        haptic('complete')
        scheduleCompletion()
      }
      return done
    }
    if (!prev.activeColor) {
      const next = startPath(prev, cell)
      if (!next.activeColor) return say('Start on a shape, or on a thread you drew.')
      stateRef.current = next
      setState(next)
      cue('tap', 0.42)
      return say(`Drawing ${next.activeColor}. Double tap a square next to its end.`)
    }
    const active = prev.activeColor
    const path = prev.paths[active]
    const tip = path?.[path.length - 1]
    if (tip && sameCell(tip, cell)) {
      settle(prev)
      return say(`${active} thread put down.`)
    }
    const next = extendAtCell(prev, null, cell)
    if (next === prev) return say('Only a free square next to the end of the thread.')
    const pair = prev.pairs.find((p) => p.color === active)
    if (next.solved || (pair && isPairConnected(pair, next.paths[active]))) {
      const done = settle(next)
      if (!done.solved) {
        cue('clear', 0.85)
        haptic('reward')
        say(`${active} joined.`)
      }
      return
    }
    stateRef.current = next
    setState(next)
    cue('tap', 0.42)
    haptic('tick')
  }

  const handleUndo = useCallback(() => {
    if (paused || stateRef.current.solved) return
    const prev = stateRef.current
    if (prev.history.length === 0) return
    strokeRef.current = null
    const next = undo(prev)
    stateRef.current = next
    setState(next)
    persistState(next)
    cue('undo', 0.7)
  }, [paused, persistState, cue])

  const handleClear = useCallback(() => {
    const prev = stateRef.current
    const next = clearBoard(prev)
    if (next === prev) return
    if (completionTimerRef.current) {
      clearTimeout(completionTimerRef.current)
      completionTimerRef.current = null
    }
    strokeRef.current = null
    setShowCompletion(false)
    stateRef.current = next
    setState(next)
    persistState(next)
    cue('undo', 0.7)
  }, [persistState, cue])

  /** Replay: the same puzzle from an empty board, with nothing to undo back into. */
  const handleReplay = useCallback(() => {
    const next = { ...clearBoard(stateRef.current), history: [] }
    if (completionTimerRef.current) {
      clearTimeout(completionTimerRef.current)
      completionTimerRef.current = null
    }
    strokeRef.current = null
    setShowCompletion(false)
    stateRef.current = next
    setState(next)
    persistState(next)
  }, [persistState])

  const handleCancelActive = useCallback(() => {
    if (!strokeRef.current) return
    cancelStroke()
    cue('tap', 0.4)
  }, [cancelStroke, cue])

  const handleNextPuzzle = useCallback(() => {
    if (completionTimerRef.current) {
      clearTimeout(completionTimerRef.current)
      completionTimerRef.current = null
    }
    strokeRef.current = null
    setShowCompletion(false)
    const next = nextPuzzle(stateRef.current, calm)
    stateRef.current = next
    setState(next)
    persistState(next)
    cue('tap', 0.6)
    haptic('tick')
  }, [calm, persistState, cue, haptic])

  useKeys(
    {
      Escape: handleCancelActive,
      z: handleUndo,
      Z: handleUndo,
      u: handleUndo,
      U: handleUndo,
    },
    !paused && !state.solved,
    false,
  )

  /* --- Derived visual state ----------------------------------------------- */

  const connectedCount = useMemo(() => countConnectedPairs(state), [state])
  const filledCells = useMemo(() => countFilledCells(state), [state])
  const totalCells = state.size * state.size
  const fillPercent = useMemo(() => boardFillPercent(state), [state])
  const allPairsConnected = useMemo(() => isAllPairsConnected(state), [state])
  const remainingCells = totalCells - filledCells

  const connectedColors = useMemo(() => {
    const set = new Set<PieceColor>()
    for (const pair of state.pairs) {
      if (isPairConnected(pair, state.paths[pair.color])) {
        set.add(pair.color)
      }
    }
    return set
  }, [state.pairs, state.paths])

  const cellOccupied = useMemo(() => {
    const occupied = new Array<boolean>(totalCells).fill(false)
    for (const pieceColor of PIECE_COLORS) {
      const path = state.paths[pieceColor]
      if (!path) continue
      const isActive = state.activeColor === pieceColor
      if (path.length < 2 && !isActive) continue
      for (const cell of path) {
        occupied[cell.row * state.size + cell.col] = true
      }
    }
    return occupied
  }, [state.paths, state.activeColor, state.size, totalCells])

  const endpointCells = useMemo(() => {
    const set = new Set<number>()
    for (const pair of state.pairs) {
      set.add(pair.a.row * state.size + pair.a.col)
      set.add(pair.b.row * state.size + pair.b.col)
    }
    return set
  }, [state.pairs, state.size])

  const activeTip = useMemo(() => {
    if (!state.activeColor) return null
    const path = state.paths[state.activeColor]
    if (!path || path.length === 0) return null
    return path[path.length - 1]!
  }, [state.activeColor, state.paths])

  const viewBoxSize = state.size * 100
  /** Points per viewBox unit, so lines match every other game. */
  const boardScale = gridSize / viewBoxSize
  const hasDrawnPaths = filledCells > 0 || state.activeColor !== null
  const innerRadius = radius.lg - BEZEL_INSET

  const handleStageLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout
    const prev = stageSizeRef.current
    if (width === prev.width && height === prev.height) return
    stageSizeRef.current = { width, height }
    cancelStroke()
    setStageSize(stageSizeRef.current)
  }, [cancelStroke])

  return (
    <GameShell
      gameId="thread"
      hadSave={hadSave}
      score={initialSave.completed}
      stats={[{ label: 'Board', value: `${fillPercent}%` }]}
      paused={paused}
      onPauseChange={handlePauseChange}
      onRestart={handleReplay}
      onNewGame={handleNextPuzzle}
      onExit={onExit}
      controls={
        <GameControlBar>
          <GameActionButton
            label="Undo"
            icon={<Undo2 size={16} strokeWidth={1.5} color={color.ink2} />}
            onPress={handleUndo}
            disabled={state.history.length === 0 || state.solved}
          />
          <GameActionButton
            label="Reset"
            icon={<RotateCcw size={16} strokeWidth={1.5} color={color.ink2} />}
            onPress={handleClear}
            disabled={!hasDrawnPaths || state.solved}
          />
        </GameControlBar>
      }
    >
      <View style={styles.stage}>
        <View style={styles.boardSpace} onLayout={handleStageLayout}>
          {gridSize > 0 && (
            <Board radius={radius.lg} lit={state.solved} style={styles.board}>
              <View
                style={[
                  styles.grid,
                  {
                    width: gridSize,
                    height: gridSize,
                    borderRadius: innerRadius,
                  },
                ]}
              >
                <Svg
                  pointerEvents="none"
                  width={gridSize}
                  height={gridSize}
                  viewBox={`0 0 ${viewBoxSize} ${viewBoxSize}`}
                >
                  {/* Layer 1: Subtle empty cell dots & missed-cell hints */}
                  <G>
                    {cellOccupied.map((occupied, idx) => {
                      const row = Math.floor(idx / state.size)
                      const col = idx % state.size
                      const cx = col * 100 + 50
                      const cy = row * 100 + 50
                      const hasDot = !occupied && !endpointCells.has(idx)
                      const isMissed = allPairsConnected && !state.solved && !occupied

                      if (!hasDot && !isMissed) return null
                      return (
                        <G key={idx}>
                          {hasDot && <Circle cx={cx} cy={cy} r={3.5} fill={color.ink4} />}
                          {isMissed && (
                            <Rect
                              x={col * 100 + 14}
                              y={row * 100 + 14}
                              width={72}
                              height={72}
                              rx={12}
                              fill="none"
                              stroke={color.ink3}
                              strokeWidth={2.5}
                              strokeOpacity={0.7}
                            />
                          )}
                        </G>
                      )
                    })}
                  </G>

                  {/* Layer 2: Smooth round-cap conduits */}
                  <G>
                    {state.pairs.map((pair) => {
                      const path = state.paths[pair.color]
                      if (!path || path.length < 2) return null
                      const d = buildSvgPathD(path)
                      const connected = connectedColors.has(pair.color)
                      const active = state.activeColor === pair.color
                      // A thread is a tint of its colour, a little stronger in your hand or once joined.
                      const strokeOpacity = connected ? 0.58 : active ? 0.5 : 0.42
                      const stroke = tokens.pieces[legacyPieceMap[pair.color]]
                      return (
                        <Path
                          key={pair.color}
                          d={d}
                          fill="none"
                          stroke={stroke}
                          strokeWidth={26}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeOpacity={strokeOpacity}
                        />
                      )
                    })}
                  </G>

                  {/* Subtle active drag tip ring */}
                  {activeTip && state.activeColor && (
                    <Circle
                      cx={activeTip.col * 100 + 50}
                      cy={activeTip.row * 100 + 50}
                      r={24}
                      fill="none"
                      stroke={tokens.pieces[legacyPieceMap[state.activeColor]]}
                      strokeWidth={3}
                      strokeOpacity={0.55}
                    />
                  )}

                  {/* Layer 3: 7 distinct geometric endpoint shapes */}
                  <G>
                    {state.pairs.map((pair) => {
                      const connected = connectedColors.has(pair.color)
                      const active = state.activeColor === pair.color
                      const scale = active && !reducedMotion ? 1.06 : 1
                      return [pair.a, pair.b].map((cell, endIdx) => {
                        const cx = cell.col * 100 + 50
                        const cy = cell.row * 100 + 50
                        return (
                          <G
                            key={`${pair.color}-${endIdx}`}
                            transform={
                              scale === 1
                                ? undefined
                                : `translate(${cx}, ${cy}) scale(${scale}) translate(${-cx}, ${-cy})`
                            }
                          >
                            <EndpointShape
                              piece={pair.color}
                              cx={cx}
                              cy={cy}
                              connected={connected}
                              tokens={tokens}
                              edge={inUnits(LINE.form, boardScale)}
                            />
                          </G>
                        )
                      })
                    })}
                  </G>
                </Svg>
                <View
                  {...panResponder.panHandlers}
                  collapsable={false}
                  accessibilityLabel={`Thread ${state.size} by ${state.size} board, ${connectedCount} of ${state.pairs.length} pairs connected, ${fillPercent} percent filled`}
                  style={StyleSheet.absoluteFill}
                />
                <ScreenReaderGrid
                  rows={state.size}
                  cols={state.size}
                  cellSize={gridSize / state.size}
                  cell={(r, c) => {
                    const cell = { row: r, col: c }
                    const end = getEndpointAt(state, cell)
                    const owner = getPathOwnerAt(state, cell)
                    const path = state.activeColor ? state.paths[state.activeColor] : undefined
                    const tip = path?.[path.length - 1]
                    const what = end ? `${end.color} shape` : owner ? `${owner.color} thread` : 'empty'
                    return {
                      label: `Row ${r + 1}, column ${c + 1}, ${what}${tip && sameCell(tip, cell) ? ', end of the thread you are drawing' : ''}`,
                      disabled: state.solved,
                    }
                  }}
                  onActivate={handleReaderCell}
                />
              </View>
            </Board>
          )}
        </View>

        <Text style={[styles.note, { color: color.ink2 }]}>
          {allPairsConnected && !state.solved
            ? `${remainingCells} empty ${remainingCells === 1 ? 'square' : 'squares'} left to cover`
            : ' '}
        </Text>
      </View>

      <Completion
        open={showCompletion}
        gameId="thread"
        title="Connected"
        line={`Puzzle ${state.puzzleNumber}`}
        actionLabel="Next puzzle"
        onAction={handleNextPuzzle}
      />
    </GameShell>
  )
}

export default ThreadScreen

const styles = StyleSheet.create({
  stage: {
    flex: 1,
    width: '100%',
    gap: 8,
  },
  boardSpace: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  board: {
    padding: BEZEL_PADDING,
  },
  grid: {
    overflow: 'hidden',
  },
  note: {
    fontSize: 13,
    fontWeight: '500',
    textAlign: 'center',
  },
})
