import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PanResponder, Platform, StyleSheet, View, type LayoutChangeEvent } from 'react-native'
import { Text } from '@/ui/rn/Text'
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated'
import Svg, { Circle, Line, Rect } from 'react-native-svg'
import {
  AI_Y,
  BALL_RADIUS,
  createRally,
  PADDLE_HALF_HEIGHT,
  PLAYER_Y,
  serveNow,
  setPlayerVelocity,
  setPlayerX,
  tickRally,
  type RallyDifficulty,
  type RallyState,
  AI_PADDLE_WIDTH,
  isRallyState,
} from '@/core/games/rally/engine'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { GameShell, type GameScreenProps } from '@/ui/rn/GameShell'
import { Board } from '@/ui/rn/games/Board'
import { PaddleRail } from '@/ui/rn/games/PaddleRail'
import { sleepSignals } from '@/ui/sleepSignals'
import { LINE, stoneLook, stoneView } from '@/ui/rn/games/material'
import { isNumber, isRecord } from '@/core/decode'
import { useCalm, useDifficulty, useFeedback, useGameLoop, useGameSave, useKeys, useLatest, useResponsiveLayout } from '@/ui/rn/hooks'

interface RallySave {
  state: RallyState | null
  bestRally: number
}

/** The save around the court; the court itself is checked on load (isRallyState). */
function isValidSave(v: unknown): v is RallySave {
  return isRecord(v) && isNumber(v.bestRally)
}

const DEFAULT_SAVE: RallySave = {
  state: null,
  bestRally: 0,
}


const CourtLines = memo(function CourtLines({ w, h, bg, ink4 }: { w: number; h: number; bg: string; ink4: string }) {
  const midX = w * 0.5
  const midY = h * 0.5
  const circleR = Math.max(18, Math.min(w, h) * 0.085)
  return (
    <Svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} pointerEvents="none" style={styles.art}>
      <Rect x={0} y={0} width={w} height={h} fill={bg} />
      <Line x1={14} y1={midY} x2={Math.max(14, midX - circleR - 6)} y2={midY} stroke={ink4} strokeOpacity={0.4} strokeWidth={1} />
      <Line x1={Math.min(w - 14, midX + circleR + 6)} y1={midY} x2={w - 14} y2={midY} stroke={ink4} strokeOpacity={0.4} strokeWidth={1} />
      <Circle cx={midX} cy={midY} r={circleR} fill="none" stroke={ink4} strokeOpacity={0.45} strokeWidth={1} />
      <Circle cx={midX} cy={midY} r={2} fill={ink4} fillOpacity={0.6} />
    </Svg>
  )
})

function motionFrame(state: RallyState) {
  return { x: state.ball.x, y: state.ball.y, player: state.playerX, ai: state.aiX }
}

export function RallyScreen({ onExit }: GameScreenProps) {
  const { isCompact } = useResponsiveLayout()
  const calm = useCalm()
  const difficulty: RallyDifficulty = useDifficulty('rally')
  const { cue, haptic } = useFeedback()
  const tokens = useTokenColors()
  const { color, pieces } = tokens
  const [saved, setSaved, , hadSave] = useGameSave('rally', DEFAULT_SAVE, isValidSave)

  const initialStateRef = useRef<RallyState | null>(null)
  if (initialStateRef.current === null) {
    initialStateRef.current = isRallyState(saved.state)
      ? {
          ...saved.state,
          playerDir: 0,
          playerTargetX: null,
          playerVel: 0,
        }
      : createRally({ seed: Date.now() >>> 0, difficulty, calm })
  }

  const stateRef = useRef<RallyState>(initialStateRef.current)
  const [stats, setStats] = useState(() => ({
    playerScore: initialStateRef.current!.playerScore,
    aiScore: initialStateRef.current!.aiScore,
    rally: initialStateRef.current!.rally,
  }))
  const [paused, setPaused] = useState(false)
  const [started, setStarted] = useState(false)
  const playing = started && !paused
  const [courtSize, setCourtSize] = useState({ w: 0, h: 0 })
  const frame = useSharedValue(motionFrame(initialStateRef.current))
  const playerSV = useSharedValue(initialStateRef.current.playerX)

  const courtWidthRef = useRef(0)
  const railWidthRef = useRef(0)
  const [railWidth, setRailWidth] = useState(0)
  const gestureRef = useRef<{ width: number; startX: number } | null>(null)
  const prevEventIdRef = useRef(stateRef.current.eventId)
  const keysHeldRef = useRef({ left: false, right: false })

  const playingRef = useLatest(playing)
  const calmRef = useLatest(calm)
  const difficultyRef = useLatest(difficulty)

  const updateMotion = useCallback(() => {
    const s = stateRef.current
    frame.value = motionFrame(s)
    playerSV.value = s.playerX
  }, [frame, playerSV])

  const persist = useCallback(
    (next: RallyState) => {
      setSaved((prev) => ({
        state: next,
        bestRally: Math.max(prev.bestRally, next.bestRally),
      }))
    },
    [setSaved],
  )

  const syncStats = useCallback((next: RallyState) => {
    setStats((prev) =>
      prev.playerScore === next.playerScore &&
      prev.aiScore === next.aiScore &&
      prev.rally === next.rally
        ? prev
        : { playerScore: next.playerScore, aiScore: next.aiScore, rally: next.rally },
    )
  }, [])

  /** The player's paddle has touched the ball since the last point. */
  const hitThisPointRef = useRef(false)

  // Simulate on JS and send only the moving pieces to Reanimated.
  useGameLoop(
    useCallback(
      (dtMs: number) => {
        if (!playingRef.current) return
        const next = tickRally(stateRef.current, dtMs, calmRef.current)
        stateRef.current = next

        if (next.eventId > prevEventIdRef.current && next.event) {
          prevEventIdRef.current = next.eventId
          if (next.event !== 'wall') syncStats(next)

          if (next.event === 'wall') {
            cue('tap', 0.42)
          } else if (next.event === 'paddle') {
            cue('place', 0.72)
            // Felt only off your own paddle (the ball heads away, up the table); the far paddle is just heard.
            if (next.ball.vy < 0) {
              haptic('settle')
              hitThisPointRef.current = true
              // Each ball returned or missed, for the sleep engine: a tired player misses more.
              sleepSignals.outcome(false)
            }
          } else if (next.event === 'scorePlayer') {
            cue('clear', 0.85)
            // Felt only if they played the point: a point won with no touch isn't theirs.
            if (hitThisPointRef.current) haptic('reward')
            hitThisPointRef.current = false
            persist(next)
          } else if (next.event === 'scoreAi') {
            sleepSignals.outcome(true)
            hitThisPointRef.current = false
            cue('undo', 0.52)
            persist(next)
          }
        }

        updateMotion()
      },
      [cue, haptic, persist, updateMotion, syncStats, calmRef, playingRef],
    ),
    playing,
  )

  // Clear held keyboard velocity on keyup or window blur (Web only)
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return

    const syncKeyDir = () => {
      const { left, right } = keysHeldRef.current
      const dir = right && !left ? 1 : left && !right ? -1 : 0
      stateRef.current = setPlayerVelocity(stateRef.current, dir)
    }

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        keysHeldRef.current.left = false
        syncKeyDir()
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        keysHeldRef.current.right = false
        syncKeyDir()
      }
    }

    const onBlur = () => {
      keysHeldRef.current.left = false
      keysHeldRef.current.right = false
      stateRef.current = setPlayerVelocity(stateRef.current, 0)
    }

    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  const handlePauseChange = useCallback(
    (nextPaused: boolean) => {
      if (nextPaused) {
        playingRef.current = false
        gestureRef.current = null
        keysHeldRef.current = { left: false, right: false }
        stateRef.current = setPlayerVelocity(stateRef.current, 0)
        persist(stateRef.current)
      }
      setPaused(nextPaused)
    },
    [persist, playingRef],
  )

  const handleRestart = useCallback(() => {
    playingRef.current = false
    setStarted(false)
    const fresh = createRally({
      seed: Date.now() >>> 0,
      difficulty: difficultyRef.current,
      calm: calmRef.current,
    })
    gestureRef.current = null
    stateRef.current = fresh
    prevEventIdRef.current = 0
    syncStats(fresh)
    persist(fresh)
    updateMotion()
  }, [persist, updateMotion, syncStats, calmRef, difficultyRef, playingRef])

  const handleExit = useCallback(() => {
    persist(stateRef.current)
    onExit()
  }, [persist, onExit])

  const handleServeNow = useCallback(() => {
    if (!playingRef.current) return
    if (stateRef.current.serveDelayMs <= 0) return
    stateRef.current = serveNow(stateRef.current, calmRef.current)
    cue('tap', 0.4)
    updateMotion()
  }, [cue, updateMotion, calmRef, playingRef])

  const touchRef = useRef({ handleServeNow })
  touchRef.current = { handleServeNow }

  // Each responder owns an empty hit surface, so its grant coordinates are local to that surface.
  const { courtResponder, railResponder } = useMemo(() => {
    const steerTo = (x: number, width: number) => {
      const target = Math.max(0, Math.min(1, x / width))
      stateRef.current = setPlayerX(stateRef.current, target)
    }
    const makeResponder = (widthRef: { current: number }) =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => playingRef.current && widthRef.current > 0,
        onPanResponderGrant: ({ nativeEvent: { locationX } }) => {
          const width = widthRef.current
          if (!playingRef.current || width <= 0 || !Number.isFinite(locationX)) return
          gestureRef.current = { width, startX: locationX }
          steerTo(locationX, width)
        },
        onPanResponderMove: (_, { dx }) => {
          const gesture = gestureRef.current
          if (!playingRef.current || !gesture) return
          steerTo(gesture.startX + dx, gesture.width)
        },
        onPanResponderRelease: (_, { dx, dy }) => {
          gestureRef.current = null
          // A tap serves a waiting ball; moving the paddle into place doesn't.
          if (Math.hypot(dx, dy) < 10) touchRef.current.handleServeNow()
        },
        onPanResponderTerminate: () => {
          gestureRef.current = null
        },
      })
    return {
      courtResponder: makeResponder(courtWidthRef),
      railResponder: makeResponder(railWidthRef),
    }
  }, [playingRef])

  const holdLeft = useCallback(() => {
    keysHeldRef.current.left = true
    stateRef.current = setPlayerVelocity(stateRef.current, -1)
  }, [])

  const holdRight = useCallback(() => {
    keysHeldRef.current.right = true
    stateRef.current = setPlayerVelocity(stateRef.current, 1)
  }, [])

  useKeys(
    {
      ArrowLeft: holdLeft,
      a: holdLeft,
      ArrowRight: holdRight,
      d: holdRight,
      Space: handleServeNow,
      ' ': handleServeNow,
      Escape: () => handlePauseChange(true),
    },
    playing,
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
  const scoreSize = Math.round(Math.min(w * 0.28, h * 0.165))

  const paddleW = s.paddleWidth * w
  const paddleH = Math.max(9, PADDLE_HALF_HEIGHT * 2 * h)
  const aiTop = AI_Y * h - paddleH * 0.5
  const playerTop = PLAYER_Y * h - paddleH * 0.5
  const notchW = Math.max(10, paddleW * 0.16)
  const notchH = Math.max(2.5, paddleH * 0.28)
  const ballR = Math.max(5.5, BALL_RADIUS * w)

  const ballStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: frame.value.x * w - ballR }, { translateY: frame.value.y * h - ballR }],
  }))
  const aiPaddleW = AI_PADDLE_WIDTH * w
  const aiStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: frame.value.ai * w - aiPaddleW / 2 }],
  }))
  const playerStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: frame.value.player * w - paddleW / 2 }],
  }))
  const paddleShape = { width: paddleW, height: paddleH, borderRadius: paddleH / 2 }
  const aiPaddleShape = { width: aiPaddleW, height: paddleH, borderRadius: paddleH / 2 }

  return (
    <GameShell
      gameId="rally"
      hadSave={hadSave}
      score={stats.rally}
      commitScore={started}
      ready={started}
      readyHint="Drag the bar below to move your paddle."
      onReady={() => setStarted(true)}
      paused={paused}
      onPauseChange={handlePauseChange}
      onRestart={handleRestart}
      onExit={handleExit}
    >
      <View style={[styles.playArea, { gap: isCompact ? 8 : 12 }]}>
        <Board radius={18} style={styles.courtFrame}>
          <View style={styles.court}>
            {w > 0 && h > 0 && (
              <>
                <CourtLines w={w} h={h} bg={color.bg} ink4={color.ink4} />
                <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                  {[stats.aiScore, stats.playerScore].map((score, index) => (
                    <Text key={index} style={[styles.courtScore, {
                      color: color.ink4, top: h * (index === 0 ? 0.285 : 0.715) - scoreSize / 2,
                      fontSize: scoreSize, lineHeight: scoreSize,
                    }]}>{score}</Text>
                  ))}
                  <Animated.View style={[styles.moving, aiPaddleShape, { top: aiTop, borderWidth: LINE.form }, stoneView(stoneLook(pieces.clay)), aiStyle]} />
                  <Animated.View style={[styles.moving, styles.playerPaddle, paddleShape, { top: playerTop, borderWidth: LINE.form }, stoneView(stoneLook(pieces.bone, 'active')), playerStyle]}>
                    <View style={{ width: notchW, height: notchH, borderRadius: notchH / 2, backgroundColor: color.accent }} />
                  </Animated.View>
                  <Animated.View style={[styles.moving, {
                    width: ballR * 2, height: ballR * 2, borderRadius: ballR, backgroundColor: color.accent,
                  }, ballStyle]} />
                </View>
              </>
            )}
            <View
              {...courtResponder.panHandlers}
              collapsable={false}
              onLayout={handleCourtLayout}
              style={styles.hitSurface}
            />
          </View>
        </Board>

        <PaddleRail
          railWidth={railWidth}
          paddleX={playerSV}
          panHandlers={railResponder.panHandlers}
          onLayout={handleRailLayout}
          accessibilityHint="Swipe up or down to move it. Double tap to serve."
          onStep={(step) => {
            stateRef.current = setPlayerX(stateRef.current, stateRef.current.playerX + step)
            updateMotion()
          }}
          onActivate={handleServeNow}
        />
      </View>
    </GameShell>
  )
}

const styles = StyleSheet.create({
  moving: { position: 'absolute', left: 0, top: 0 },
  playerPaddle: { alignItems: 'center', justifyContent: 'center' },
  courtScore: {
    position: 'absolute',
    width: '100%',
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
    fontFamily: Platform.OS === 'android' ? 'sans-serif' : Platform.OS === 'web' ? 'system-ui' : 'System',
    fontWeight: '300',
    opacity: 0.4,
  },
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
})
