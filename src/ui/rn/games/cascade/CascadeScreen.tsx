import { memo, useCallback, useMemo, useRef, useState } from 'react'
import { PanResponder, Platform, StyleSheet, View, type LayoutChangeEvent } from 'react-native'
import { ScreenReaderGrid } from '@/ui/rn/games/ScreenReaderGrid'
import Svg, { Circle, ClipPath, Defs, G, Path, Rect } from 'react-native-svg'
import { RefreshCw, Undo2 } from 'lucide-react-native'
import {
  WOBBLE_DURATION_MS,
  boardSettling,
  createCascade,
  findCluster,
  nextBoard,
  remainingTiles,
  restartBoard,
  stripEphemeralForSave,
  tapCell,
  tickCascade,
  undoCascade,
  type CascadeState,
  type CellCoord,
  isCascadeState,
} from '@/core/games/cascade/engine'
import type { ResolvedTokens } from '@/design/tokens'
import { LINE, STRUCTURE_OPACITY, stoneLook } from '@/ui/rn/games/material'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { Completion, GameActionButton, GameControlBar, GameShell, type GameScreenProps } from '@/ui/rn/GameShell'
import { Board } from '@/ui/rn/games/Board'
import { isNumber, isRecord } from '@/core/decode'
import { useCalm, useFeedback, useGameLoop, useGameSave, useKeys, useLatest, useReducedMotion, useResponsiveLayout, useStageSize } from '@/ui/rn/hooks'

interface CascadeSave {
  version: 1
  state: CascadeState | null
  bestScore: number
  boardsCleared: number
  plays: number
}

interface BoardLayout {
  boardX: number
  boardY: number
  boardW: number
  boardH: number
  cellW: number
  cellH: number
}

interface UiMeta {
  score: number
  tiles: number
  undoCount: number
  boardComplete: boolean
  fallingEmpty: boolean
}

/** The save around the board; the board itself is checked on load (isCascadeState). */
function isValidSave(v: unknown): v is CascadeSave {
  return isRecord(v) && v.version === 1 && isNumber(v.bestScore) && isNumber(v.boardsCleared) && isNumber(v.plays)
}

const DEFAULT_SAVE: CascadeSave = {
  version: 1,
  state: null,
  bestScore: 0,
  boardsCleared: 0,
  plays: 1,
}


const CANVAS_BOTTOM_OVERFLOW = 96
const BEZEL_RADIUS = 18
const TILE_GAP = 3
const TILE_RADIUS = 7



function extractMeta(state: CascadeState): UiMeta {
  return {
    score: state.score,
    tiles: remainingTiles(state),
    undoCount: state.undo.length,
    boardComplete: state.boardComplete,
    fallingEmpty: state.falling.length === 0,
  }
}

function computeBoardLayout(stageW: number, stageH: number, rows: number, cols: number, bezelPad: number): BoardLayout {
  const innerW = stageW - bezelPad * 2
  const innerH = stageH - bezelPad * 2
  // Square stones so tiles never look stretched.
  const cell = Math.max(0, Math.floor(Math.min(innerW / cols, innerH / rows)))
  const boardW = cell * cols
  const boardH = cell * rows
  const boardX = Math.round((stageW - boardW) * 0.5)
  const boardY = Math.round((stageH - boardH) * 0.5)
  return { boardX, boardY, boardW, boardH, cellW: cell, cellH: cell }
}

function buildPerimeterPath(
  state: CascadeState,
  layout: BoardLayout,
  previewKeys: ReadonlySet<number>,
): string {
  if (previewKeys.size < 2) return ''
  const { boardX, boardY, cellW, cellH } = layout
  const inset = TILE_GAP * 0.5
  const tileW = Math.max(4, cellW - TILE_GAP)
  const tileH = Math.max(4, cellH - TILE_GAP)
  const segs: string[] = []

  for (const key of previewKeys) {
    const r = Math.floor(key / state.cols)
    const c = key % state.cols
    const tile = state.board[r]?.[c]
    if (!tile) continue

    const left = boardX + tile.x * cellW + inset + 0.75
    const top = boardY + tile.y * cellH + inset + 0.75
    const right = left + tileW - 1.5
    const bottom = top + tileH - 1.5

    if (r === 0 || !previewKeys.has((r - 1) * state.cols + c)) {
      segs.push(`M${left.toFixed(1)} ${top.toFixed(1)}L${right.toFixed(1)} ${top.toFixed(1)}`)
    }
    if (r === state.rows - 1 || !previewKeys.has((r + 1) * state.cols + c)) {
      segs.push(`M${left.toFixed(1)} ${bottom.toFixed(1)}L${right.toFixed(1)} ${bottom.toFixed(1)}`)
    }
    if (c === 0 || !previewKeys.has(r * state.cols + (c - 1))) {
      segs.push(`M${left.toFixed(1)} ${top.toFixed(1)}L${left.toFixed(1)} ${bottom.toFixed(1)}`)
    }
    if (c === state.cols - 1 || !previewKeys.has(r * state.cols + (c + 1))) {
      segs.push(`M${right.toFixed(1)} ${top.toFixed(1)}L${right.toFixed(1)} ${bottom.toFixed(1)}`)
    }
  }
  return segs.join('')
}

/** Memoized static stone grid + cluster highlight; skips re-renders while only cleared stones tumble. */
const StaticBoardLayer = memo(function StaticBoardLayer({
  board,
  rows,
  cols,
  wobble,
  previewKeys,
  layout,
  bezelPad,
  stageW,
  stageH,
  reduceMotion,
  tokens,
}: {
  board: CascadeState['board']
  rows: number
  cols: number
  wobble: CascadeState['wobble']
  previewKeys: ReadonlySet<number>
  layout: BoardLayout
  bezelPad: number
  stageW: number
  stageH: number
  reduceMotion: boolean
  tokens: ResolvedTokens
}) {
  const { color } = tokens
  const { boardX, boardY, boardW, boardH, cellW, cellH } = layout
  const inset = TILE_GAP * 0.5
  const tileW = Math.max(4, cellW - TILE_GAP)
  const tileH = Math.max(4, cellH - TILE_GAP)
  const perimeterPath = buildPerimeterPath({ board, rows, cols } as CascadeState, layout, previewKeys)

  return (
    <Svg width={stageW} height={stageH} viewBox={`0 0 ${stageW} ${stageH}`}>
      <Defs>
        <ClipPath id="cascade-board-clip">
          <Rect x={boardX - 1} y={boardY - 1} width={boardW + 2} height={boardH + 2} rx={Math.max(6, BEZEL_RADIUS - bezelPad)} />
        </ClipPath>
      </Defs>
      <G clipPath="url(#cascade-board-clip)">
        {board.map((row, r) =>
          row.map((cell, c) =>
            cell !== null ? null : (
              <Circle
                key={`dot-${r}-${c}`}
                cx={boardX + (c + 0.5) * cellW}
                cy={boardY + (r + 0.5) * cellH}
                r={1}
                fill={color.ink4}
                fillOpacity={STRUCTURE_OPACITY}
              />
            ),
          ),
        )}
        {board.map((row, r) =>
          row.map((tile, c) => {
            if (!tile) return null
            let wobbleOffsetX = 0
            if (wobble && wobble.id === tile.id) {
              const progress = Math.min(1, wobble.ageMs / WOBBLE_DURATION_MS)
              const amp = reduceMotion ? 1.4 : 3.2
              wobbleOffsetX = Math.sin(progress * Math.PI * 5) * (1 - progress) * amp
            }
            const tx = boardX + tile.x * cellW + inset + wobbleOffsetX
            const ty = boardY + tile.y * cellH + inset
            const look = stoneLook(tokens.pieces[tile.color], previewKeys.has(r * cols + c) ? 'active' : 'rest')
            const edge = LINE.form
            return (
              <Rect
                key={tile.id}
                x={tx + edge / 2}
                y={ty + edge / 2}
                width={tileW - edge}
                height={tileH - edge}
                rx={TILE_RADIUS}
                fill={look.fill}
                fillOpacity={look.fillOpacity}
                stroke={look.stroke}
                strokeOpacity={look.strokeOpacity}
                strokeWidth={edge}
              />
            )
          }),
        )}
        {perimeterPath.length > 0 ? (
          <Path d={perimeterPath} fill="none" stroke={color.accent} strokeOpacity={0.9} strokeWidth={LINE.energy} strokeLinecap="round" />
        ) : null}
      </G>
    </Svg>
  )
})

export function CascadeScreen({ onExit }: GameScreenProps) {
  const { isCompact } = useResponsiveLayout()
  const bezelPad = isCompact ? 4 : 5
  const calm = useCalm('cascade')
  const { cue, haptic } = useFeedback()
  const reduceMotion = useReducedMotion()
  const tokens = useTokenColors()
  const { color } = tokens
  const [saved, setSaved, , hadSave] = useGameSave('cascade', DEFAULT_SAVE, isValidSave)

  const initialStateRef = useRef<CascadeState | null>(null)
  if (initialStateRef.current === null) {
    initialStateRef.current = isCascadeState(saved.state)
      ? stripEphemeralForSave(saved.state)
      : createCascade({ seed: Date.now() >>> 0, calm, boardsCleared: saved.boardsCleared })
  }

  const stateRef = useRef<CascadeState>(initialStateRef.current)
  const [uiMeta, setUiMeta] = useState<UiMeta>(() => extractMeta(initialStateRef.current!))
  const [paused, setPaused] = useState(false)
  const [stageSize, handleStageLayout] = useStageSize()
  const [, setTick] = useState(0)

  const boardSizeRef = useRef({ w: 0, h: 0 })
  const previewKeysRef = useRef<Set<number>>(new Set())
  const pressedRef = useRef<{
    origin: CellCoord
    keys: Set<number>
    startLocalX: number
    startLocalY: number
  } | null>(null)

  const pausedRef = useLatest(paused)
  const calmRef = useLatest(calm)
  const reducedMotionRef = useLatest(reduceMotion)

  const cur = stateRef.current
  const layout = useMemo(
    () => computeBoardLayout(stageSize.w, stageSize.h, cur.rows, cur.cols, bezelPad),
    [stageSize.w, stageSize.h, cur.rows, cur.cols, bezelPad],
  )

  const redraw = useCallback(() => {
    setTick((n) => (n + 1) % 1_000_000)
  }, [])

  const syncUiMeta = useCallback((next: CascadeState) => {
    const m = extractMeta(next)
    setUiMeta((prev) =>
      prev.score === m.score &&
      prev.tiles === m.tiles &&
      prev.undoCount === m.undoCount &&
      prev.boardComplete === m.boardComplete &&
      prev.fallingEmpty === m.fallingEmpty
        ? prev
        : m,
    )
  }, [])

  const persist = useCallback(
    (nextState: CascadeState, incrementPlays = false) => {
      const stripped = stripEphemeralForSave(nextState)
      setSaved((prev) => ({
        version: 1,
        state: stripped,
        bestScore: Math.max(prev.bestScore, stripped.score),
        boardsCleared: Math.max(prev.boardsCleared, stripped.boardsCleared),
        plays: incrementPlays ? prev.plays + 1 : prev.plays,
      }))
    },
    [setSaved],
  )

  // The tumbling loop runs only while tiles or effects are moving; a still
  // board costs nothing. Anything that changes the board wakes it.
  const [animating, setAnimating] = useState(true)
  const wake = useCallback(() => setAnimating(true), [])

  // 60fps rigid-body tumbling & settling loop
  useGameLoop(
    useCallback(
      (dtMs: number) => {
        const prev = stateRef.current
        const effectiveDt = reducedMotionRef.current ? dtMs * 1.35 : dtMs
        const next = tickCascade(prev, effectiveDt, calmRef.current)
        if (next === prev) {
          setAnimating(false)
          return
        }
        {
          stateRef.current = next
          if (prev.falling.length > 0 && next.falling.length === 0) {
            syncUiMeta(next)
          }
          redraw()
        }
      },
      [redraw, syncUiMeta, calmRef, reducedMotionRef],
    ),
    !paused && animating,
  )

  const cellFromLocalPoint = useCallback((x: number, y: number): CellCoord | null => {
    const { w, h } = boardSizeRef.current
    if (!(x >= 0 && x < w && y >= 0 && y < h)) return null
    const { cols, rows } = stateRef.current
    return { row: Math.floor(y / h * rows), col: Math.floor(x / w * cols) }
  }, [])

  const clusterKeySet = useCallback((cell: CellCoord | null): Set<number> => {
    const out = new Set<number>()
    if (!cell) return out
    const st = stateRef.current
    if (st.boardComplete) return out
    const cluster = findCluster(st, cell.row, cell.col)
    if (cluster.length < 2) return out
    for (const pt of cluster) {
      out.add(pt.row * st.cols + pt.col)
    }
    return out
  }, [])

  const applyTap = useCallback(
    (row: number, col: number) => {
      if (pausedRef.current) return
      const prev = stateRef.current
      // Wait only while the board's tiles slide into place (a fraction of a
      // second); cleared tiles tumbling away don't block the next tap.
      if (boardSettling(prev)) return
      const next = tapCell(prev, row, col)
      if (next === prev) return

      stateRef.current = next
      wake()
      previewKeysRef.current = new Set()
      syncUiMeta(next)
      redraw()

      if (next.lastCompleteEventId > prev.lastCompleteEventId) {
        cue('chime', 0.85)
        haptic('complete')
        persist(next)
        return
      }

      if (next.lastTapEventId > prev.lastTapEventId) {
        const count = next.lastTapCount
        if (count >= 10) {
          cue('clear', 0.9)
          haptic('reward')
        } else if (count >= 5) {
          cue('place', 0.8)
          haptic('settle')
        } else {
          cue('tap', 0.65)
          haptic('tick')
        }
        persist(next)
        return
      }

      // Single-tile non-punitive wobble
      if (next.wobble && next.wobble !== prev.wobble) {
        cue('tap', 0.22)
      }
    },
    [cue, haptic, persist, redraw, syncUiMeta, wake, pausedRef],
  )

  const interactionRef = useRef({ cellFromLocalPoint, clusterKeySet, applyTap, redraw })
  interactionRef.current = { cellFromLocalPoint, clusterKeySet, applyTap, redraw }

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !pausedRef.current && !stateRef.current.boardComplete,
      onPanResponderGrant: (e) => {
        if (pausedRef.current || stateRef.current.boardComplete) return
        const { locationX: lx, locationY: ly } = e.nativeEvent
        const cell = interactionRef.current.cellFromLocalPoint(lx, ly)
        if (!cell) return
        if (!stateRef.current.board[cell.row]?.[cell.col]) return

        const keys = interactionRef.current.clusterKeySet(cell)
        pressedRef.current = { origin: cell, keys, startLocalX: lx, startLocalY: ly }
        previewKeysRef.current = keys
        interactionRef.current.redraw()
      },
      onPanResponderMove: (_, g) => {
        const pressed = pressedRef.current
        if (!pressed || pausedRef.current || stateRef.current.boardComplete) return
        const cell = interactionRef.current.cellFromLocalPoint(
          pressed.startLocalX + g.dx,
          pressed.startLocalY + g.dy,
        )
        const cols = stateRef.current.cols
        const insidePressed =
          cell !== null &&
          (pressed.keys.size >= 2
            ? pressed.keys.has(cell.row * cols + cell.col)
            : cell.row === pressed.origin.row && cell.col === pressed.origin.col)
        const nextPreview = insidePressed ? pressed.keys : new Set<number>()
        if (nextPreview.size !== previewKeysRef.current.size) {
          previewKeysRef.current = nextPreview
          interactionRef.current.redraw()
        }
      },
      onPanResponderRelease: (_, g) => {
        const pressed = pressedRef.current
        if (!pressed) return
        pressedRef.current = null

        const cell = interactionRef.current.cellFromLocalPoint(
          pressed.startLocalX + g.dx,
          pressed.startLocalY + g.dy,
        )
        const cols = stateRef.current.cols
        if (cell) {
          if (pressed.keys.size >= 2 && pressed.keys.has(cell.row * cols + cell.col)) {
            interactionRef.current.applyTap(cell.row, cell.col)
            return
          }
          if (pressed.keys.size === 0 && cell.row === pressed.origin.row && cell.col === pressed.origin.col) {
            interactionRef.current.applyTap(cell.row, cell.col)
            return
          }
        }

        previewKeysRef.current = new Set()
        interactionRef.current.redraw()
      },
      onPanResponderTerminate: () => {
        pressedRef.current = null
        if (previewKeysRef.current.size > 0) {
          previewKeysRef.current = new Set()
          interactionRef.current.redraw()
        }
      },
    }),
  ).current

  const handleUndo = useCallback(() => {
    if (pausedRef.current) return
    const prev = stateRef.current
    const next = undoCascade(prev)
    if (next === prev) return

    stateRef.current = next
    wake()
    previewKeysRef.current = new Set()
    pressedRef.current = null
    syncUiMeta(next)
    redraw()
    cue('undo', 0.65)
    persist(next)
  }, [cue, persist, redraw, syncUiMeta, wake, pausedRef])

  const handleRestart = useCallback(() => {
    const next = restartBoard(stateRef.current)
    stateRef.current = next
    wake()
    previewKeysRef.current = new Set()
    pressedRef.current = null
    syncUiMeta(next)
    redraw()
    cue('undo', 0.55)
    persist(next, true)
  }, [cue, persist, redraw, syncUiMeta, wake])

  const handleNextBoard = useCallback(() => {
    const next = nextBoard(stateRef.current, calmRef.current)
    stateRef.current = next
    wake()
    previewKeysRef.current = new Set()
    pressedRef.current = null
    syncUiMeta(next)
    redraw()
    cue('tap', 0.55)
    persist(next, true)
  }, [cue, persist, redraw, syncUiMeta, wake, calmRef])

  const handlePauseChange = useCallback(
    (nextPaused: boolean) => {
      if (nextPaused) {
        previewKeysRef.current = new Set()
        pressedRef.current = null
        persist(stateRef.current)
      }
      setPaused(nextPaused)
    },
    [persist],
  )

  const handleExit = useCallback(() => {
    persist(stateRef.current)
    onExit()
  }, [persist, onExit])

  // Web keyboard shortcuts: Z / Backspace undo, R restart, Escape pause (P is owned by GameShell)
  useKeys({ z: handleUndo, Backspace: handleUndo, r: handleRestart, Escape: () => handlePauseChange(true) }, !paused, false)

  const handleBoardLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout
    boardSizeRef.current = { w: width, h: height }
    if (pressedRef.current) {
      pressedRef.current = null
      previewKeysRef.current = new Set()
      redraw()
    }
  }, [redraw])

  const { boardX, boardY, boardW, boardH, cellW, cellH } = layout
  const bezelX = boardX - bezelPad
  const bezelY = boardY - bezelPad
  const bezelW = boardW + bezelPad * 2
  const bezelH = boardH + bezelPad * 2
  const tileW = Math.max(4, cellW - TILE_GAP)
  const tileH = Math.max(4, cellH - TILE_GAP)
  const halfW = tileW * 0.5
  const halfH = tileH * 0.5
  const svgH = stageSize.h + CANVAS_BOTTOM_OVERFLOW
  const previewKeys = previewKeysRef.current
  const showCompletion = uiMeta.boardComplete && uiMeta.fallingEmpty

  return (
    <GameShell
      gameId="cascade"
      hadSave={hadSave}
      score={uiMeta.score}
      paused={paused}
      onPauseChange={handlePauseChange}
      onRestart={handleRestart}
      onNewGame={handleNextBoard}
      onExit={handleExit}
      controls={
        <GameControlBar>
          <GameActionButton
            label="Undo"
            icon={<Undo2 size={18} strokeWidth={1.5} color={color.ink2} />}
            onPress={handleUndo}
            disabled={paused || uiMeta.undoCount === 0}
          />
          <GameActionButton
            label="New board"
            icon={<RefreshCw size={18} strokeWidth={1.5} color={color.ink2} />}
            onPress={handleNextBoard}
            disabled={paused}
          />
        </GameControlBar>
      }
    >
      <View style={styles.stage} onLayout={handleStageLayout}>
        {cellW > 0 && (
          <>
            <View pointerEvents="none" style={[styles.bezel, { left: bezelX, top: bezelY, width: bezelW, height: bezelH }]}>
              <Board radius={BEZEL_RADIUS} style={styles.bezelSurface}>
                <View style={[styles.boardGround, { backgroundColor: color.bg }]} />
              </Board>
            </View>

            <View pointerEvents="none" style={styles.svg}>
              <StaticBoardLayer
                board={cur.board}
                rows={cur.rows}
                cols={cur.cols}
                wobble={cur.wobble}
                previewKeys={previewKeys}
                layout={layout}
                bezelPad={bezelPad}
                stageW={stageSize.w}
                stageH={stageSize.h}
                reduceMotion={reduceMotion}
                tokens={tokens}
              />
            </View>
            {cur.falling.length > 0 ? (
              <View pointerEvents="none" style={styles.svg}>
                <Svg width={stageSize.w} height={svgH} viewBox={`0 0 ${stageSize.w} ${svgH}`}>
                  {cur.falling.map((f) => {
                    if (f.alpha <= 0.005) return null
                    const cx = boardX + (f.x + 0.5) * cellW
                    const cy = boardY + (f.y + 0.5) * cellH
                    const drawAngleRad = reduceMotion ? f.angle * 0.2 : f.angle
                    const drawDeg = drawAngleRad * (180 / Math.PI)
                    const drawScale = reduceMotion ? 1 : f.scale
                    const drawAlpha = reduceMotion
                      ? Math.max(0, f.alpha - Math.max(0, (f.y - cur.rows * 0.2) * 0.06))
                      : f.alpha
                    if (drawAlpha <= 0.005) return null
                    const look = stoneLook(tokens.pieces[f.color], 'lit', color.ink)
                    return (
                      <G
                        key={`fall-${f.id}`}
                        transform={`translate(${cx.toFixed(2)}, ${cy.toFixed(2)}) rotate(${drawDeg.toFixed(2)}) scale(${drawScale.toFixed(3)})`}
                        opacity={drawAlpha}
                      >
                        <Rect
                          x={-halfW + LINE.form / 2}
                          y={-halfH + LINE.form / 2}
                          width={tileW - LINE.form}
                          height={tileH - LINE.form}
                          rx={TILE_RADIUS}
                          fill={look.fill}
                          fillOpacity={look.fillOpacity}
                          stroke={look.stroke}
                          strokeOpacity={look.strokeOpacity}
                          strokeWidth={LINE.form}
                        />
                      </G>
                    )
                  })}
                </Svg>
              </View>
            ) : null}

            <View
              {...panResponder.panHandlers}
              collapsable={false}
              onLayout={handleBoardLayout}
              style={[styles.hitSurface, { left: boardX, top: boardY, width: boardW, height: boardH }]}
            />
            {/* VoiceOver: each stone a button, with how many it would clear. */}
            <View pointerEvents="box-none" style={[styles.hitSurface, { left: boardX, top: boardY, width: boardW, height: boardH }]}>
              <ScreenReaderGrid
                rows={cur.rows}
                cols={cur.cols}
                cellSize={layout.cellW}
                cell={(r, c) => {
                  const tile = cur.board[r]?.[c]
                  if (!tile) return { label: `Row ${r + 1}, column ${c + 1}, empty`, disabled: true }
                  const group = findCluster(cur, r, c).length
                  return {
                    label: `Row ${r + 1}, column ${c + 1}, ${tile.color} stone, ${group === 1 ? 'on its own' : `group of ${group}`}`,
                    hint: group > 1 ? 'Double tap to clear the group.' : undefined,
                  }
                }}
                onActivate={applyTap}
              />
            </View>
          </>
        )}
      </View>

      <Completion
        open={showCompletion}
        gameId="cascade"
        title="Cleared"
        line={`Score ${uiMeta.score}`}
        actionLabel="Next board"
        onAction={handleNextBoard}
      />
    </GameShell>
  )
}

const styles = StyleSheet.create({
  stage: {
    flex: 1,
    width: '100%',
    overflow: 'visible',
  },
  svg: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  bezel: {
    position: 'absolute',
  },
  bezelSurface: {
    flex: 1,
  },
  boardGround: {
    ...StyleSheet.absoluteFill,
    margin: 3,
    borderRadius: BEZEL_RADIUS - 4,
  },
  hitSurface: {
    position: 'absolute',
    ...Platform.select({ web: { touchAction: 'none' } }),
  },
})
