import { memo, useEffect, useCallback, useMemo, useRef, useState } from 'react'
import { PanResponder, Platform, StyleSheet, View, type LayoutChangeEvent } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated'
import Svg, { G, Rect } from 'react-native-svg'
import {
  createChime,
  launchBall,
  nextLevel,
  nudgePaddle,
  restartLevel,
  setPaddleX,
  stripEphemeralForSave,
  tickChime,
  type ChimeState,
  isChimeState,
} from '@/core/games/chime/engine'
import type { ResolvedTokens } from '@/design/tokens'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { LINE, stoneLook } from '@/ui/rn/games/material'
import { GameShell, type GameScreenProps } from '@/ui/rn/GameShell'
import { GlassSurface } from '@/ui/rn/Glass'
import { Board } from '@/ui/rn/games/Board'
import { isNumber, isRecord } from '@/core/decode'
import { useCalm, useFeedback, useGameLoop, useGameSave, useKeys, useResponsiveLayout } from '@/ui/rn/hooks'

interface ChimeSave {
  version: 1
  state: ChimeState | null
  bestScore: number
  boardsCleared: number
  plays: number
}

/** What the screen shows outside the court; kept small so a brick breaking doesn't re-render it. */
interface UiMeta {
  score: number
  solved: boolean
}

/** The save around the wall; the wall itself is checked on load (isChimeState). */
function isValidSave(v: unknown): v is ChimeSave {
  return (
    isRecord(v) &&
    v.version === 1 &&
    isNumber(v.bestScore) &&
    isNumber(v.boardsCleared) &&
    isNumber(v.plays)
  )
}

const DEFAULT_SAVE: ChimeSave = {
  version: 1,
  state: null,
  bestScore: 0,
  boardsCleared: 0,
  plays: 1,
}


const KEY_NUDGE_STEP = 0.055
const TAP_DRAG_THRESHOLD_PX = 6


function extractMeta(state: ChimeState): UiMeta {
  return { score: state.score, solved: state.solved }
}


/**
 * The wall, in the shared game material (ui/rn/games/material): each brick a
 * stone of its colour. A strong brick has a second line inside; a cracked one
 * shows its edge broken.
 */
const BrickWall = memo(function BrickWall({ bricks, w, h, pieces }: {
  bricks: ChimeState['bricks']
  version: number
  w: number
  h: number
  pieces: ResolvedTokens['pieces']
}) {
  const brickRadius = Math.max(2, Math.min(4, Math.min(w, h) * 0.008))
  const edge = LINE.form
  return (
    <Svg width={w} height={h} style={styles.art}>
      {bricks.map((brick) => {
        const bx = brick.x * w
        const by = brick.y * h
        const bw = brick.w * w
        const bh = brick.h * h
        const look = stoneLook(pieces[brick.color])
        return (
          <G key={`b-${brick.id}`}>
            <Rect
              x={bx + edge / 2}
              y={by + edge / 2}
              width={Math.max(1, bw - edge)}
              height={Math.max(1, bh - edge)}
              rx={brickRadius}
              fill={look.fill}
              fillOpacity={look.fillOpacity}
              stroke={look.stroke}
              // A cracked brick's edge fades: one more hit takes it.
              strokeOpacity={brick.cracked ? look.strokeOpacity * 0.4 : look.strokeOpacity}
              strokeWidth={edge}
            />
            {brick.hp === 2 ? (
              <Rect
                x={bx + 3}
                y={by + 3}
                width={Math.max(1, bw - 6)}
                height={Math.max(1, bh - 6)}
                rx={Math.max(1, brickRadius - 1.5)}
                fill="none"
                stroke={look.stroke}
                strokeOpacity={0.6}
                strokeWidth={LINE.structure}
              />
            ) : null}
          </G>
        )
      })}
    </Svg>
  )
}, (prev, next) => (
  prev.version === next.version && prev.w === next.w && prev.h === next.h && prev.pieces === next.pieces
))

function motionFrame(state: ChimeState) {
  return {
    x: state.ball.x, y: state.ball.y, paddle: state.paddleX,
    angle: state.ball.aimAngle, attached: state.ball.attached, solved: state.solved,
  }
}

/** VoiceOver's paddle: move it a tenth of the court each way, and launch. */
const PADDLE_ACTIONS = [{ name: 'increment' }, { name: 'decrement' }, { name: 'activate' }] as const

export function ChimeScreen({ onExit }: GameScreenProps) {
  const { isCompact } = useResponsiveLayout()
  const calm = useCalm('chime')
  const { cue, haptic } = useFeedback()
  const tokens = useTokenColors()
  const { color, pieces } = tokens
  const [saved, setSaved, , hadSave] = useGameSave('chime', DEFAULT_SAVE, isValidSave)

  const initialStateRef = useRef<ChimeState | null>(null)
  if (initialStateRef.current === null) {
    initialStateRef.current = isChimeState(saved.state)
      ? stripEphemeralForSave(saved.state)
      : createChime({
          seed: Date.now() >>> 0,
          calm,
          boardsCleared: saved.boardsCleared,
        })
  }

  const stateRef = useRef<ChimeState>(initialStateRef.current)
  const [uiMeta, setUiMeta] = useState<UiMeta>(() => extractMeta(initialStateRef.current!))
  const [paused, setPaused] = useState(false)
  const [started, setStarted] = useState(false)
  const playing = started && !paused
  // After a wall clears and its debris has fallen, stop the frame loop and the
  // save timer until the next wall starts.
  // A save of a cleared wall loads settled, or the loop would wait for debris that's gone.
  const [settled, setSettled] = useState(() => initialStateRef.current!.solved)
  // The ball resting on the paddle with nothing else moving: the frame loop
  // sleeps (the paddle is redrawn by its own touch handlers) until launch.
  const [resting, setResting] = useState(false)
  const running = playing && !settled && !resting
  const [courtSize, setCourtSize] = useState({ w: 0, h: 0 })
  const [wallVersion, setWallVersion] = useState(0)
  const frame = useSharedValue(motionFrame(initialStateRef.current))
  const saveDirty = useRef(false)

  const courtWidthRef = useRef(0)
  const railWidthRef = useRef(0)
  const [railWidth, setRailWidth] = useState(0)
  const gestureRef = useRef<{
    width: number
    startX: number
    moved: boolean
    wasAttached: boolean
  } | null>(null)

  const playingRef = useRef(playing)
  playingRef.current = playing
  const calmRef = useRef(calm)
  calmRef.current = calm
  // A calmer night widens the paddle: wake the loop to show it.
  useEffect(() => setResting(false), [calm])

  const updateMotion = useCallback(() => {
    frame.value = motionFrame(stateRef.current)
  }, [frame])

  const syncUiMeta = useCallback((next: ChimeState) => {
    const m = extractMeta(next)
    setUiMeta((prev) =>
      prev.score === m.score &&
      prev.solved === m.solved
        ? prev
        : m,
    )
  }, [])

  const persist = useCallback(
    (nextState: ChimeState, incrementPlays = false) => {
      saveDirty.current = false
      const stripped = stripEphemeralForSave(nextState)
      setSaved((prev) => ({
        ...prev,
        version: 1,
        state: stripped,
        bestScore: Math.max(prev.bestScore, stripped.score),
        boardsCleared: Math.max(prev.boardsCleared, stripped.boardsCleared),
        plays: incrementPlays ? prev.plays + 1 : prev.plays,
      }))
    },
    [setSaved],
  )

  useEffect(() => {
    if (uiMeta.solved && saveDirty.current) persist(stateRef.current)
  }, [uiMeta.solved, persist])

  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => {
      if (saveDirty.current) persist(stateRef.current)
    }, 2000)
    return () => clearInterval(timer)
  }, [running, persist])

  // Simulate on JS and send only the moving pieces to Reanimated.
  useGameLoop(
    useCallback(
      (dtMs: number) => {
        if (!playingRef.current) return
        const prev = stateRef.current
        const next = tickChime(prev, dtMs, calmRef.current)
        if (next === prev) {
          if (prev.ball.attached && !prev.solved) setResting(true)
          return
        }
        stateRef.current = next
        if (next.bricks !== prev.bricks) {
          saveDirty.current = true
          setWallVersion((version) => version + 1)
        }

        if (next.clearEventId > prev.clearEventId) {
          cue('chime', 0.85)
          haptic('complete')
          syncUiMeta(next)
        } else if (next.breakEventId > prev.breakEventId) {
          // Bricks break on their own: heard, not felt (only your paddle and a cleared wall are).
          cue('clear', 0.65)
          syncUiMeta(next)
        } else if (next.crackEventId > prev.crackEventId) {
          cue('tap', 0.55)
          syncUiMeta(next)
        } else if (next.paddleEventId > prev.paddleEventId) {
          cue('place', 0.6)
          haptic('settle')
        } else if (next.wallEventId > prev.wallEventId) {
          cue('tap', 0.35)
        }

        updateMotion()
        if (next.solved && next.shards.length === 0 && next.rings.length === 0) {
          if (saveDirty.current) persist(next)
          setSettled(true)
        }
      },
      [cue, haptic, updateMotion, syncUiMeta, persist],
    ),
    running,
  )

  const handleLaunch = useCallback(() => {
    if (!playingRef.current) return
    const prev = stateRef.current
    if (!prev.ball.attached || prev.solved) return
    const next = launchBall(prev, calmRef.current)
    if (next !== prev) {
      setResting(false)
      stateRef.current = next
      cue('place', 0.45)
      haptic('settle')
      updateMotion()
    }
  }, [cue, haptic, updateMotion])

  const handleNextLevel = useCallback(() => {
    const next = nextLevel(stateRef.current, calmRef.current)
    stateRef.current = next
    setSettled(false)
    gestureRef.current = null
    setWallVersion((version) => version + 1)
    syncUiMeta(next)
    updateMotion()
    cue('tap', 0.5)
    persist(next, true)
  }, [cue, persist, updateMotion, syncUiMeta])

  // A cleared wall gives way to the next one after a breath; Chime never stops.
  useEffect(() => {
    if (!started || paused || !settled || !uiMeta.solved) return
    const t = setTimeout(handleNextLevel, 900)
    return () => clearTimeout(t)
  }, [started, paused, settled, uiMeta.solved, handleNextLevel])

  const handleRestart = useCallback(() => {
    playingRef.current = false
    setStarted(false)
    const next = restartLevel(stateRef.current, calmRef.current)
    setSettled(false)
    stateRef.current = next
    gestureRef.current = null
    setWallVersion((version) => version + 1)
    syncUiMeta(next)
    updateMotion()
    cue('undo', 0.5)
    persist(next, true)
  }, [cue, persist, updateMotion, syncUiMeta])

  /** New game: the first wall, from no score (Restart replays the wall you're on). */
  const handleNewGame = useCallback(() => {
    playingRef.current = false
    setStarted(false)
    const next = createChime({ seed: Date.now() >>> 0, calm: calmRef.current, boardsCleared: stateRef.current.boardsCleared })
    setSettled(false)
    stateRef.current = next
    gestureRef.current = null
    setWallVersion((version) => version + 1)
    syncUiMeta(next)
    updateMotion()
    cue('undo', 0.5)
    persist(next, true)
  }, [cue, persist, updateMotion, syncUiMeta])

  const handlePauseChange = useCallback(
    (nextPaused: boolean) => {
      if (nextPaused) {
        playingRef.current = false
        gestureRef.current = null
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

  const touchRef = useRef({ handleLaunch, updateMotion })
  touchRef.current = { handleLaunch, updateMotion }

  // Each responder owns an empty hit surface, so its grant coordinates are local to that surface.
  const { courtResponder, railResponder } = useMemo(() => {
    const canSteer = () => playingRef.current && !stateRef.current.solved
    const steerTo = (x: number, width: number) => {
      const target = Math.max(0, Math.min(1, x / width))
      const next = setPaddleX(stateRef.current, target)
      if (next !== stateRef.current) {
        stateRef.current = next
        touchRef.current.updateMotion()
      }
    }
    const makeResponder = (widthRef: { current: number }, isRail: boolean) =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => canSteer() && widthRef.current > 0,
        onPanResponderGrant: ({ nativeEvent: { locationX } }) => {
          const width = widthRef.current
          if (!canSteer() || width <= 0 || !Number.isFinite(locationX)) return
          const wasAttached = stateRef.current.ball.attached
          gestureRef.current = { width, startX: locationX, moved: false, wasAttached }
          // Preserve tap-to-launch on the court. The rail also sets aim on touch-down.
          if (isRail || !wasAttached) steerTo(locationX, width)
        },
        onPanResponderMove: (_, { dx, dy }) => {
          const gesture = gestureRef.current
          if (!canSteer() || !gesture) return
          gesture.moved ||= Math.hypot(dx, dy) >= TAP_DRAG_THRESHOLD_PX
          if (isRail || gesture.moved || !gesture.wasAttached) {
            steerTo(gesture.startX + dx, gesture.width)
          }
        },
        onPanResponderRelease: () => {
          const gesture = gestureRef.current
          gestureRef.current = null
          if (canSteer() && gesture?.wasAttached) touchRef.current.handleLaunch()
        },
        onPanResponderTerminate: () => {
          gestureRef.current = null
        },
      })
    return {
      courtResponder: makeResponder(courtWidthRef, false),
      railResponder: makeResponder(railWidthRef, true),
    }
  }, [])

  const steerBy = useCallback(
    (dx: number) => {
      if (!playingRef.current || stateRef.current.solved) return
      const next = nudgePaddle(stateRef.current, dx)
      if (next !== stateRef.current) {
        stateRef.current = next
        updateMotion()
      }
    },
    [updateMotion],
  )

  // Web keyboard steering
  useKeys(
    {
      ArrowLeft: () => steerBy(-KEY_NUDGE_STEP),
      a: () => steerBy(-KEY_NUDGE_STEP),
      A: () => steerBy(-KEY_NUDGE_STEP),
      ArrowRight: () => steerBy(KEY_NUDGE_STEP),
      d: () => steerBy(KEY_NUDGE_STEP),
      D: () => steerBy(KEY_NUDGE_STEP),
    },
    playing,
    true,
  )

  // Launch & pause keys
  useKeys(
    {
      Space: handleLaunch,
      ' ': handleLaunch,
      Enter: handleLaunch,
      p: () => handlePauseChange(true),
      P: () => handlePauseChange(true),
      Escape: () => handlePauseChange(true),
    },
    playing,
    false,
  )

  useKeys(
    {
      p: () => handlePauseChange(false),
      P: () => handlePauseChange(false),
    },
    paused,
    false,
  )

  const handleCourtLayout = useCallback(({ nativeEvent: { layout: { width, height } } }: LayoutChangeEvent) => {
    if (courtWidthRef.current !== width) gestureRef.current = null
    courtWidthRef.current = width
    setCourtSize((prev) => prev.w === width && prev.h === height ? prev : { w: width, h: height })
  }, [])

  const handleRailLayout = useCallback(({ nativeEvent: { layout: { width } } }: LayoutChangeEvent) => {
    if (railWidthRef.current !== width) gestureRef.current = null
    railWidthRef.current = width
    setRailWidth(width)
  }, [])

  const s = stateRef.current
  const { w, h } = courtSize
  const unit = Math.min(w, h)
  const ballR = Math.max(4, s.ball.radius * unit)
  const aimLen = unit * 0.22
  const pw = s.paddleWidth * w
  const ph = Math.max(8, s.paddleHeight * h)
  const py = s.paddleY * h - ph * 0.5
  const centerNotchW = Math.max(10, Math.min(22, pw * 0.18))
  const centerNotchH = Math.max(2, ph * 0.32)

  const ballStyle = useAnimatedStyle(() => ({
    opacity: frame.value.solved ? 0 : 1,
    transform: [{ translateX: frame.value.x * w - ballR }, { translateY: frame.value.y * h - ballR }],
  }))
  const aimStyle = useAnimatedStyle(() => ({
    opacity: frame.value.attached && !frame.value.solved ? 0.45 : 0,
    transform: [
      { translateX: frame.value.x * w },
      { translateY: frame.value.y * h },
      { rotate: `${frame.value.angle - Math.PI / 2}rad` },
    ],
  }))
  const paddleStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: frame.value.paddle * w - pw / 2 }],
  }))
  const railStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: Math.max(0, Math.min(railWidth - 24, frame.value.paddle * railWidth - 12)) }],
  }))

  return (
    <GameShell
      gameId="chime"
      hadSave={hadSave}
      score={uiMeta.score}
      commitScore={started}
      ready={started}
      onReady={() => setStarted(true)}
      paused={paused}
      onPauseChange={handlePauseChange}
      onRestart={handleRestart}
      onNewGame={handleNewGame}
      onExit={handleExit}
    >
      <View style={[styles.playArea, { gap: isCompact ? 8 : 12 }]}>
        <Board radius={18} style={styles.courtFrame}>
          <View style={styles.court}>
            {w > 0 && h > 0 && (
              <Svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} pointerEvents="none" style={styles.art}>
                {/* 1. True #000000 obsidian ground */}
                <Rect x={0} y={0} width={w} height={h} fill={color.bg} />

                {/* Architectural calibration tick marks along side walls */}
                {[1, 2, 3, 4, 5].map((i) => {
                  const ty = (i / 6) * h
                  return (
                    <G key={`tk-${i}`}>
                      <Rect x={4} y={ty} width={3} height={1} fill={color.ink4} fillOpacity={0.35} />
                      <Rect x={w - 7} y={ty} width={3} height={1} fill={color.ink4} fillOpacity={0.35} />
                    </G>
                  )
                })}
              </Svg>
            )}
            {w > 0 && h > 0 && (
              <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                <BrickWall version={wallVersion} bricks={s.bricks} w={w} h={h} pieces={pieces} />
                <Animated.View style={[styles.moving, {
                  width: aimLen, height: 1, transformOrigin: 'left center',
                  borderTopWidth: 1, borderColor: color.ink4,
                }, aimStyle]} />
                <Animated.View style={[styles.moving, {
                  width: pw, height: ph, borderRadius: ph / 2, top: py,
                  backgroundColor: pieces.bone, alignItems: 'center', justifyContent: 'center',
                }, paddleStyle]}>
                  <View style={{ width: centerNotchW, height: centerNotchH, borderRadius: centerNotchH / 2, backgroundColor: color.accent }} />
                </Animated.View>
                <Animated.View style={[styles.moving, {
                  width: ballR * 2, height: ballR * 2, borderRadius: ballR, backgroundColor: color.accent,
                }, ballStyle]} />
              </View>
            )}
            <View
              {...courtResponder.panHandlers}
              collapsable={false}
              onLayout={handleCourtLayout}
              style={styles.hitSurface}
            />
          </View>
        </Board>

        <GlassSurface variant="chrome" radius={20} style={styles.rail}>
          <View
            pointerEvents="none"
            style={[styles.railTrack, { backgroundColor: color.lineStrong }]}
          />
          {railWidth > 0 && (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.railMarker,
                { backgroundColor: color.accent },
                railStyle,
              ]}
            />
          )}
          <View
            {...railResponder.panHandlers}
            collapsable={false}
            onLayout={handleRailLayout}
            style={styles.hitSurface}
            // VoiceOver: swipe up or down to move the paddle, double tap to launch the ball.
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel="Paddle"
            accessibilityHint="Swipe up or down to move it. Double tap to launch the ball."
            accessibilityActions={PADDLE_ACTIONS}
            onAccessibilityAction={(e) => {
              const step = e.nativeEvent.actionName === 'increment' ? 0.1 : e.nativeEvent.actionName === 'decrement' ? -0.1 : 0
              if (step !== 0) {
                stateRef.current = setPaddleX(stateRef.current, stateRef.current.paddleX + step)
                updateMotion()
              } else if (e.nativeEvent.actionName === 'activate') handleLaunch()
            }}
          />
        </GlassSurface>
      </View>

    </GameShell>
  )
}

const styles = StyleSheet.create({
  moving: { position: 'absolute', left: 0, top: 0 },
  playArea: {
    flex: 1,
    width: '100%',
    maxWidth: 404,
  },
  courtFrame: {
    flex: 1,
    padding: 3,
  },
  court: {
    flex: 1,
    borderRadius: 14,
    overflow: 'hidden',
  },
  art: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  hitSurface: {
    ...StyleSheet.absoluteFill,
    ...Platform.select({ web: { touchAction: 'none' } }),
  },
  rail: {
    height: 56,
    justifyContent: 'center',
  },
  railTrack: {
    position: 'absolute',
    left: 12,
    right: 12,
    height: 1,
  },
  railMarker: {
    position: 'absolute',
    left: 0,
    width: 24,
    height: 4,
    borderRadius: 2,
    opacity: 0.7,
  },
})
