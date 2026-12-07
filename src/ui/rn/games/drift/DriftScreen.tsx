import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Animated, Easing, PanResponder, Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native'
import { Text } from '@/ui/rn/Text'
import { Shuffle, Undo2 } from 'lucide-react-native'
import { isNumber, isRecord } from '@/core/decode'
import {
  createDrift,
  inPlaceCount,
  isDriftState,
  isSolvable,
  isSolved,
  moveDirection,
  nextPuzzle,
  restartPuzzle,
  slideTile,
  type Direction,
  type DriftState,
} from '@/core/games/drift/engine'
import { radius } from '@/design/tokens'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { Completion, GameActionButton, NewGameAction, GameControlBar, GameShell, type GameScreenProps } from '@/ui/rn/GameShell'
import { Board } from '@/ui/rn/games/Board'
import { stoneLook, stoneView } from '@/ui/rn/games/material'
import { dirKeys, useCalm, useDelayedFlag, useFeedback, useGameSave, useKeys, useLatest, useReducedMotion } from '@/ui/rn/hooks'

interface DriftUndoEntry {
  tiles: number[]
  moves: number
}

interface DriftSave {
  version: 1
  state: DriftState
  completed: number
  undoStack: DriftUndoEntry[]
}

interface PositionedTile {
  value: number
  row: number
  col: number
  home: boolean
}

const BOARD_INSET = 8
const TILE_RADIUS = radius.lg - BOARD_INSET - 1
const COMPLETION_DELAY_MS = 460
const MAX_UNDO = 24
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1)

function isValidSave(value: unknown): value is DriftSave {
  return (
    isRecord(value) &&
    value.version === 1 &&
    isNumber(value.completed) &&
    isDriftState(value.state) &&
    Array.isArray(value.undoStack)
  )
}

const DriftPlateView = memo(function DriftPlateView({
  tile,
  size,
  cellSize,
  gap,
  reduceMotion,
}: {
  tile: PositionedTile
  size: 3 | 4
  cellSize: number
  gap: number
  reduceMotion: boolean
}) {
  const { color, pieces } = useTokenColors()
  const targetX = tile.col * (cellSize + gap)
  const targetY = tile.row * (cellSize + gap)

  const posX = useRef(new Animated.Value(targetX)).current
  const posY = useRef(new Animated.Value(targetY)).current
  const prevMetricRef = useRef({ cellSize, gap, size })
  const prevCoordRef = useRef({ row: tile.row, col: tile.col })

  useEffect(() => {
    const metricChanged =
      prevMetricRef.current.cellSize !== cellSize ||
      prevMetricRef.current.gap !== gap ||
      prevMetricRef.current.size !== size
    const coordChanged =
      prevCoordRef.current.row !== tile.row || prevCoordRef.current.col !== tile.col

    prevMetricRef.current = { cellSize, gap, size }
    prevCoordRef.current = { row: tile.row, col: tile.col }

    if (metricChanged || reduceMotion || !coordChanged) {
      posX.setValue(targetX)
      posY.setValue(targetY)
      return
    }

    Animated.parallel([
      Animated.timing(posX, {
        toValue: targetX,
        duration: 160,
        easing: EASE_OUT,
        useNativeDriver: true,
      }),
      Animated.timing(posY, {
        toValue: targetY,
        duration: 160,
        easing: EASE_OUT,
        useNativeDriver: true,
      }),
    ]).start()
  }, [targetX, targetY, cellSize, gap, size, tile.row, tile.col, reduceMotion, posX, posY])

  const fontSize =
    size === 3
      ? Math.max(24, Math.min(40, Math.round(cellSize * 0.38)))
      : Math.max(20, Math.min(32, Math.round(cellSize * 0.37)))

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.tileWrap,
        {
          width: cellSize,
          height: cellSize,
          transform: [{ translateX: posX }, { translateY: posY }],
        },
      ]}
    >
      <View
        style={[
          styles.plate,
          // A stone of pewter; once it's home it turns brass, so the board warms as it comes right.
          stoneView(tile.home ? stoneLook(color.accent) : stoneLook(pieces.stone)),
          { borderCurve: 'continuous' },
        ]}
      >
        {tile.home ? (
          <View style={[styles.homeDot, { backgroundColor: color.accent }]} />
        ) : null}
        <Text style={[styles.plateNum, { color: color.ink, fontSize }]}>{tile.value}</Text>
      </View>
    </Animated.View>
  )
})

export function DriftScreen({ onExit }: GameScreenProps) {
  const { color } = useTokenColors()
  const calm = useCalm('drift')
  const { cue, haptic } = useFeedback()
  const reduceMotion = useReducedMotion()

  const [save, setSave, , hadSave] = useGameSave(
    'drift',
    (): DriftSave => ({ version: 1, state: createDrift({ seed: Date.now() >>> 0, calm }), completed: 0, undoStack: [] }),
    isValidSave,
  )
  const state = save.state
  const undoStack = useMemo(
    () =>
      save.undoStack.filter(
        (u) => u && isNumber(u.moves) && Array.isArray(u.tiles) && u.tiles.length === state.size * state.size && isSolvable(u.tiles, state.size),
      ),
    [save.undoStack, state.size],
  )

  const [paused, setPaused] = useState(false)
  const showCompletion = useDelayedFlag(state.solved, COMPLETION_DELAY_MS)
  const [boardSize, setBoardSize] = useState(0)

  const stateRef = useLatest(state)
  const undoStackRef = useLatest(undoStack)
  const pausedRef = useLatest(paused)
  const calmRef = useLatest(calm)

  const applyTransition = useCallback(
    (next: DriftState) => {
      const prev = stateRef.current
      if (next === prev) return

      const prevPlaced = inPlaceCount(prev.tiles)
      const nextPlaced = inPlaceCount(next.tiles)

      const nextUndo: DriftUndoEntry[] = [
        ...undoStackRef.current.slice(-(MAX_UNDO - 1)),
        { tiles: prev.tiles.slice(), moves: prev.moves },
      ]

      stateRef.current = next
      undoStackRef.current = nextUndo
      setSave((cur) => ({
        version: 1,
        state: next,
        completed: next.solved && !prev.solved ? cur.completed + 1 : cur.completed,
        undoStack: nextUndo,
      }))

      if (next.solved) {
        cue('chime', 0.95)
        haptic('complete')
      } else if (nextPlaced > prevPlaced) {
        cue('place', 0.72)
        haptic('settle')
      } else {
        cue('tap', 0.55)
        haptic('tick')
      }
    },
    [cue, haptic, setSave, stateRef, undoStackRef],
  )

  const doSlideIndex = useCallback(
    (index: number) => {
      if (pausedRef.current) return
      applyTransition(slideTile(stateRef.current, index))
    },
    [applyTransition, pausedRef, stateRef],
  )

  const doMoveDir = useCallback(
    (dir: Direction) => {
      if (pausedRef.current) return
      applyTransition(moveDirection(stateRef.current, dir))
    },
    [applyTransition, pausedRef, stateRef],
  )

  const doUndo = useCallback(() => {
    if (pausedRef.current || stateRef.current.solved) return
    const stack = undoStackRef.current
    if (stack.length === 0) return

    const last = stack[stack.length - 1]!
    const remaining = stack.slice(0, -1)
    const prev = stateRef.current
    const restored: DriftState = {
      ...prev,
      tiles: last.tiles.slice(),
      moves: last.moves,
      solved: isSolved(last.tiles),
    }

    stateRef.current = restored
    undoStackRef.current = remaining
    setSave((cur) => ({ version: 1, state: restored, completed: cur.completed, undoStack: remaining }))
    cue('undo', 0.65)
  }, [cue, setSave, pausedRef, stateRef, undoStackRef])

  const doRestartCurrent = useCallback(() => {
    const restarted = restartPuzzle(stateRef.current)
    stateRef.current = restarted
    undoStackRef.current = []
    setSave((cur) => ({ version: 1, state: restarted, completed: cur.completed, undoStack: [] }))
    cue('undo', 0.65)
  }, [cue, setSave, stateRef, undoStackRef])

  const doShuffle = useCallback(() => {
    const fresh = createDrift({
      seed: Date.now() >>> 0,
      calm: calmRef.current,
      puzzleNumber: stateRef.current.puzzleNumber,
    })
    stateRef.current = fresh
    undoStackRef.current = []
    setSave((cur) => ({ version: 1, state: fresh, completed: cur.completed, undoStack: [] }))
    cue('tap', 0.55)
  }, [cue, setSave, calmRef, stateRef, undoStackRef])

  const doNextPuzzle = useCallback(() => {
    const next = nextPuzzle(stateRef.current, calmRef.current)
    stateRef.current = next
    undoStackRef.current = []
    setSave((cur) => ({ version: 1, state: next, completed: cur.completed, undoStack: [] }))
    cue('tap', 0.55)
  }, [cue, setSave, calmRef, stateRef, undoStackRef])

  const handleStageLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout
    setBoardSize(Math.floor(Math.min(width, height)))
  }, [])

  const trackSize = boardSize - 2 * (BOARD_INSET + 1)
  const gap = Math.max(6, Math.min(8, Math.round(trackSize * 0.02)))
  const cellSize = (trackSize - gap * (state.size - 1)) / state.size

  const doMoveDirRef = useLatest(doMoveDir)

  // The slide is decided when the finger lifts, from the whole swipe, so a
  // swipe that starts one way and settles another goes where it ended.
  const [panResponder] = useState(() => {
    // PanResponder zeroes dx/dy when it takes over from the tile press: keep what came before.
    let lead = { dx: 0, dy: 0 }
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => {
        const ax = Math.abs(g.dx)
        const ay = Math.abs(g.dy)
        if (pausedRef.current || stateRef.current.solved || Math.max(ax, ay) <= 14) return false
        lead = { dx: g.dx, dy: g.dy }
        return true
      },
      onPanResponderRelease: (_, g) => {
        if (pausedRef.current || stateRef.current.solved) return
        const dx = lead.dx + g.dx
        const dy = lead.dy + g.dy
        if (Math.max(Math.abs(dx), Math.abs(dy)) <= 14) return
        const direction: Direction = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up'
        doMoveDirRef.current(direction)
      },
    })
  })

  useKeys(
    { ...dirKeys(doMoveDir), z: doUndo, Backspace: doUndo, Escape: () => setPaused(true) },
    !paused && !showCompletion,
    false,
  )

  const totalTiles = state.size * state.size - 1
  const placed = useMemo(() => inPlaceCount(state.tiles), [state.tiles])

  const slots = useMemo(
    () => Array.from({ length: state.size * state.size }, (_, i) => i),
    [state.size],
  )

  const positionedTiles = useMemo<PositionedTile[]>(() => {
    const out: PositionedTile[] = []
    for (let index = 0; index < state.tiles.length; index++) {
      const value = state.tiles[index]!
      if (value === 0) continue
      out.push({
        value,
        row: Math.floor(index / state.size),
        col: index % state.size,
        home: value === index + 1,
      })
    }
    out.sort((a, b) => a.value - b.value)
    return out
  }, [state])


  return (
    <GameShell
      gameId="drift"
      hadSave={hadSave}
      score={state.moves}
      scoreVariant={`${state.size}x${state.size}`}
      commitScore={state.solved}
      stats={[{ label: 'Placed', value: `${placed}/${totalTiles}` }]}
      paused={paused}
      onPauseChange={setPaused}
      onRestart={doRestartCurrent}
      onNewGame={doShuffle}
      onExit={onExit}
      controls={
        <GameControlBar>
          <GameActionButton
            icon={<Undo2 size={16} strokeWidth={1.6} color={color.ink2} />}
            label="Undo"
            disabled={paused || state.solved || undoStack.length === 0}
            onPress={doUndo}
          />
          <NewGameAction icon={<Shuffle size={16} strokeWidth={1.6} color={color.ink2} />} label="Shuffle" disabled={paused || state.solved} />
        </GameControlBar>
      }
    >
      <View style={styles.stage} onLayout={handleStageLayout}>
        {cellSize > 0 && (
          <Board radius={radius.lg} lit={state.solved} style={styles.chassis}>
            <View
              {...panResponder.panHandlers}
              collapsable={false}
              accessibilityLabel={`Drift ${state.size} by ${state.size} sliding puzzle, ${placed} of ${totalTiles} tiles in place, ${state.moves} moves`}
              style={[styles.track, { width: trackSize, height: trackSize }]}
            >
              {slots.map((slot) => {
                const r = Math.floor(slot / state.size)
                const c = slot % state.size
                const value = state.tiles[slot]!
                const isTerminal = slot === slots.length - 1
                return (
                  <Pressable
                    key={slot}
                    accessible={value !== 0}
                    aria-hidden={value === 0}
                    focusable={value !== 0}
                    accessibilityRole="button"
                    accessibilityLabel={`Slide tile ${value}`}
                    disabled={paused || state.solved}
                    onPress={() => doSlideIndex(slot)}
                    style={[
                      styles.slot,
                      {
                        width: cellSize,
                        height: cellSize,
                        left: c * (cellSize + gap),
                        top: r * (cellSize + gap),
                        backgroundColor: color.bg,
                        borderColor: color.line,
                      },
                    ]}
                  >
                    <View
                      pointerEvents="none"
                      style={[
                        styles.slotPin,
                        {
                          backgroundColor: state.solved && isTerminal ? color.accent : color.ink4,
                          opacity: state.solved && isTerminal ? 1 : 0.55,
                        },
                      ]}
                    />
                  </Pressable>
                )
              })}

              {positionedTiles.map((tile) => (
                <DriftPlateView
                  key={`${state.size}-${tile.value}`}
                  tile={tile}
                  size={state.size}
                  cellSize={cellSize}
                  gap={gap}
                  reduceMotion={reduceMotion}
                />
              ))}
            </View>
          </Board>
        )}
      </View>

      <Completion
        open={showCompletion}
        gameId="drift"
        scoreVariant={`${state.size}x${state.size}`}
        title="In place"
        line={`${state.moves} ${state.moves === 1 ? 'move' : 'moves'}`}
        actionLabel="Next"
        onAction={doNextPuzzle}
      />
    </GameShell>
  )
}

const styles = StyleSheet.create({
  stage: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chassis: {
    padding: BOARD_INSET,
  },
  track: {
    position: 'relative',
  },
  slot: {
    position: 'absolute',
    borderRadius: TILE_RADIUS,
    borderCurve: 'continuous',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotPin: {
    width: 3,
    height: 3,
    borderRadius: 2,
  },
  tileWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    zIndex: 2,
  },
  plate: {
    flex: 1,
    borderRadius: TILE_RADIUS,
    borderCurve: 'continuous',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  homeDot: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  plateNum: {
    fontWeight: '500',
    letterSpacing: -0.4,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
})
