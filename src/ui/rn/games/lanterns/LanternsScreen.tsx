/**
 * Lanterns: carry light up a tower of floors.
 *
 * Tap a piece to turn it. Light rises from the lantern below and flows
 * through every pipe it reaches; lanterns at pipe ends light as it arrives.
 * Light every lantern with no loose pipe and the floor's light climbs into
 * the next floor.
 *
 * - No levels: the tower learns how hard to be from how floors go, and eases
 *   off as the night winds down (core/games/lanterns).
 * - Every five floors is a landing: the light turns another colour, the lamp
 *   behind the tower turns to another of the sound's colours, and the
 *   landing is named as you arrive.
 * - Its own dark room (RoomLamp), and the tower runs to the screen's edges.
 */
import { isNumber, isRecord } from '@/core/decode'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import Animated, { Easing, FadeIn, FadeOut, useSharedValue, withTiming } from 'react-native-reanimated'
import { Lightbulb } from 'lucide-react-native'
import { paletteFamily, resolveBackdrop, SCENE_PALETTES } from '@/core/backdrop/scenes'
import {
  climb,
  createLanterns,
  hintPiece,
  isLanternsState,
  landingOf,
  lightFloor,
  LANTERN_COLS,
  turnPiece,
  type LanternFloor,
  type LanternsState,
  rotateMask,
} from '@/core/games/lanterns/engine'
import { hexToRgb, rgbToHex } from '@/design/tokens'
import { lanternsCopy } from '@/ui/copy'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { IconButton } from '@/ui/rn/controls'
import { GameHintTarget, GameShell, useStageBleed, type GameScreenProps } from '@/ui/rn/GameShell'
import { GlassSurface } from '@/ui/rn/Glass'
import { useAppActive, useCalm, useFeedback, useGameSave, useKeys, useReducedMotion } from '@/ui/rn/hooks'
import { markHintUsed } from '@/ui/state/hints'
import { useSceneSound } from '@/ui/state/sound'
import { RoomCaption, RoomLamp } from '../RoomLamp'
import { LanternsTower } from './Lanterns'
import type { ActivePiece, LanternLook, StaticFloor, TowerSocket } from './LanternsCanvas'

interface Save {
  version: 3
  state: LanternsState
  /** Play time already spent on the floor being lit, so leaving doesn't reset it. */
  floorMs: number
}

const isSave = (v: unknown): v is Save =>
  isRecord(v) && v.version === 3 && isLanternsState(v.state) && isNumber(v.floorMs) && v.floorMs >= 0

/** A turn lights up only once the piece has seated. */
const SEAT_MS = 200
const HISTORY_ALPHA = [0.62, 0.42, 0.28, 0.17, 0.09] as const
const EASE_SILK = Easing.bezier(0.22, 1, 0.36, 1)

const floorTop = (f: LanternFloor, cell: number) => -(f.rowBase + f.tall) * cell

function over(top: string, under: string, alpha: number): string {
  const a = hexToRgb(top)
  const b = hexToRgb(under)
  return rgbToHex(a[0] * alpha + b[0] * (1 - alpha), a[1] * alpha + b[1] * (1 - alpha), a[2] * alpha + b[2] * (1 - alpha))
}

export function LanternsScreen({ onExit }: GameScreenProps) {
  const { color, pieces: stones } = useTokenColors()
  // No levels: only how far the night has wound down.
  const windDown = useCalm()
  const reduced = useReducedMotion()
  const appActive = useAppActive()
  const { cue, haptic } = useFeedback()
  const bleed = useStageBleed()

  const [fallback] = useState<Save>(() => ({ version: 3, state: createLanterns({ seed: Date.now() >>> 0, windDown }), floorMs: 0 }))
  const [save, setSave, flushSave, hadSave] = useGameSave('lanterns', fallback, isSave)
  const state = save.state
  const stateRef = useRef(state)
  stateRef.current = state

  const [paused, setPaused] = useState(false)
  const [settled, setSettled] = useState<LanternFloor>(state.floors[0]!)
  const settledRef = useRef(settled)
  settledRef.current = settled
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [focus, setFocus] = useState<number | null>(null)
  const seatTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const climbTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(
    () => () => {
      if (seatTimer.current) clearTimeout(seatTimer.current)
      if (climbTimer.current) clearTimeout(climbTimer.current)
    },
    [],
  )

  const active = state.floors[0]!
  const live = settled.id === active.id ? settled : active
  const light = useMemo(() => lightFloor(live), [live])
  // ms for light to cross one piece: quick, a little slower when sleepy.
  const stepMs = Math.round(70 + windDown * 50)

  // Play time on the floor being lit (not while paused or away), for the tower to learn from.
  const playing = appActive && !paused && !light.solved
  const clock = useRef({ total: save.floorMs, since: null as number | null })
  useEffect(() => {
    if (!playing) return
    clock.current.since = performance.now()
    return () => {
      const c = clock.current
      if (c.since !== null) c.total += performance.now() - c.since
      c.since = null
    }
  }, [playing])
  const floorMs = useCallback(() => clock.current.total + (clock.current.since !== null ? performance.now() - clock.current.since : 0), [])

  const commit = useCallback(
    (next: LanternsState, defer = true) => {
      stateRef.current = next
      setSave({ version: 3, state: next, floorMs: floorMs() }, { defer })
    },
    [setSave, floorMs],
  )

  const handleTurn = useCallback(
    (index: number, hint = false) => {
      if (paused) return
      const cur = stateRef.current
      if (lightFloor(cur.floors[0]!).solved) return
      const next = turnPiece(cur, index, { hint })
      if (next === cur) return
      commit(next)
      if (seatTimer.current) clearTimeout(seatTimer.current)
      seatTimer.current = setTimeout(
        () => {
          const floor = stateRef.current.floors[0]!
          const prev = settledRef.current
          setSettled(floor)
          const was = lightFloor(prev.id === floor.id ? prev : floor)
          const now = lightFloor(floor)
          if (now.solved) {
            cue('clear', hint ? 0.7 : 0.9)
            haptic('reward')
          } else if (now.lanternsLit > was.lanternsLit) {
            cue('place', 0.75)
            haptic('settle')
          } else {
            cue('tap', 0.5)
            if (!hint && windDown < 0.7) haptic('tick')
          }
        },
        reduced ? 0 : SEAT_MS,
      )
    },
    [paused, commit, cue, haptic, windDown, reduced],
  )

  // A lit floor holds while its light finishes flowing, then climbs into the next.
  useEffect(() => {
    if (!light.solved || paused || settled.id !== active.id) return
    const farthest = Math.max(0, ...light.dist.map((d) => d ?? 0))
    climbTimer.current = setTimeout(
      () => {
        const cur = stateRef.current
        const next = climb(cur, { ms: floorMs(), windDown })
        if (next === cur) return
        clock.current = { total: 0, since: null }
        commit(next, false)
        setSettled(next.floors[0]!)
        // A new landing: the light changes, and it's marked.
        if (landingOf(next.floors[0]!.id) > landingOf(cur.floors[0]!.id)) {
          cue('chime', 0.8)
          haptic('complete')
        }
      },
      reduced ? 400 : (farthest + 1) * stepMs + 650,
    )
    return () => {
      if (climbTimer.current) clearTimeout(climbTimer.current)
    }
  }, [light, paused, settled.id, active.id, stepMs, reduced, commit, windDown, cue, haptic, floorMs])

  const handleHint = useCallback(() => {
    const i = hintPiece(stateRef.current)
    if (i === null) return
    markHintUsed('gameHint')
    handleTurn(i, true)
  }, [handleTurn])

  const handleNew = useCallback(() => {
    if (seatTimer.current) clearTimeout(seatTimer.current)
    if (climbTimer.current) clearTimeout(climbTimer.current)
    const fresh = createLanterns({ seed: Date.now() >>> 0, windDown })
    clock.current = { total: 0, since: clock.current.since !== null ? performance.now() : null }
    commit(fresh, false)
    setSettled(fresh.floors[0]!)
  }, [windDown, commit])

  // --- Layout: the tower draws past the stage to the screen's edges; touch stays on the stage.
  const cell = size.w > 0 ? Math.floor(Math.min(68, (size.w - 28) / LANTERN_COLS, (size.h - 24) / 8)) : 0
  const stageGridX = Math.floor((size.w - cell * LANTERN_COLS) / 2)
  const gridX = stageGridX + bleed.side
  const activeTop = floorTop(active, cell)
  const restCamY = size.h * 0.5 - (activeTop + (active.tall * cell) / 2)
  const cameraY = useSharedValue(restCamY)
  const mounted = useRef(false)
  useEffect(() => {
    if (cell <= 0) return
    if (!mounted.current || reduced) {
      mounted.current = true
      cameraY.set(restCamY)
      return
    }
    cameraY.set(withTiming(restCamY, { duration: 900, easing: EASE_SILK }))
  }, [cell, restCamY, reduced, cameraY])

  // --- Light: one colour per landing, so a stream of light reads as one.
  const lookOf = useMemo(() => {
    const tints = [
      color.accent,
      over(stones.clay, color.ink, 0.55),
      over(stones.sage, color.accent, 0.62),
      over(color.ink, color.accent, 0.7),
    ]
    const cache = new Map<number, LanternLook>()
    return (floorId: number): LanternLook => {
      const landing = landingOf(floorId) % tints.length
      let look = cache.get(landing)
      if (!look) {
        const lit = tints[landing]!
        look = { dark: color.ink3, ghost: color.ink4, lit, glow: over(lit, '#000000', 0.2), core: over(color.ink, lit, 0.7) }
        cache.set(landing, look)
      }
      return look
    }
  }, [color, stones])

  const place = useCallback(
    (f: LanternFloor, p: LanternFloor['pieces'][number]) => ({ x: (p.c + 0.5) * cell, y: floorTop(f, cell) + (p.r + 0.5) * cell }),
    [cell],
  )

  // The next floor keeps its identity while the floor below is turned, so
  // the drawn floors are only rebuilt when the tower climbs.
  const up = state.floors[1]
  const floors = useMemo<StaticFloor[]>(() => {
    if (cell <= 0) return []
    const hist = state.lit.slice(-HISTORY_ALPHA.length)
    const out: StaticFloor[] = hist.map((f, i) => ({
      key: `f${f.id}`,
      alpha: HISTORY_ALPHA[hist.length - 1 - i] ?? 0.09,
      lit: true,
      look: lookOf(f.id),
      pieces: f.pieces.map((p) => ({ ...place(f, p), base: p.base, turns: p.turns })),
    }))
    if (up) {
      out.push({
        key: `f${up.id}`,
        alpha: 0.55,
        lit: false,
        look: lookOf(up.id),
        pieces: up.pieces.map((p) => ({ ...place(up, p), base: p.base, turns: p.turns })),
      })
    }
    return out
  }, [cell, state.lit, up, lookOf, place])

  // The floor being lit: light reaches newly lit pieces in order, at one speed, from the nearest.
  const prevDist = useRef<{ id: number; dist: (number | undefined)[] } | null>(null)
  const activePieces = useMemo<ActivePiece[]>(() => {
    if (cell <= 0) return []
    const before = prevDist.current?.id === live.id ? prevDist.current.dist : null
    const fresh = light.dist.flatMap((d, i) => (d !== undefined && before?.[i] === undefined ? [d] : []))
    const minFresh = fresh.length ? Math.min(...fresh) : 0
    return active.pieces.map((p, i) => {
      const d = light.dist[i]
      // Light follows the seated piece; a piece still turning stays dark.
      const seated = live.pieces[i]?.turns === p.turns
      const lit = d !== undefined && seated
      return {
        key: `f${active.id}:${p.r}:${p.c}`,
        ...place(active, p),
        base: p.base,
        turns: p.turns,
        enter: lit ? (light.from[i] ?? null) : null,
        delay: lit && before?.[i] === undefined ? (d - minFresh) * stepMs : null,
      }
    })
  }, [cell, active, live, light, stepMs, place])
  useEffect(() => {
    prevDist.current = { id: live.id, dist: light.dist }
  }, [live.id, light])

  const sockets = useMemo<TowerSocket[]>(() => {
    if (cell <= 0) return []
    const all = [...state.lit.slice(-HISTORY_ALPHA.length), active, ...(state.floors[1] ? [state.floors[1]] : [])]
    return all.flatMap((f) =>
      f.entries.map((c) => ({
        key: `s${f.id}:${c}`,
        x: (c + 0.5) * cell,
        y: floorTop(f, cell) + f.tall * cell,
        // The first lantern always burns; the next floor's lights once this one is lit.
        lit: f.id === 1 || f.id <= active.id || light.solved,
        // A source burns in the light of the floor it feeds: crossing a landing, the new colour starts here.
        look: lookOf(f.id),
      })),
    )
  }, [cell, state.lit, state.floors, active, light.solved, lookOf])

  useKeys(
    {
      ArrowRight: () => setFocus((f) => (f === null ? 0 : (f + 1) % active.pieces.length)),
      ArrowLeft: () => setFocus((f) => (f === null ? 0 : (f - 1 + active.pieces.length) % active.pieces.length)),
      ArrowDown: () => setFocus((f) => (f === null ? 0 : (f + 1) % active.pieces.length)),
      ArrowUp: () => setFocus((f) => (f === null ? 0 : (f - 1 + active.pieces.length) % active.pieces.length)),
      Enter: () => focus !== null && handleTurn(focus),
      ' ': () => focus !== null && handleTurn(focus),
    },
    !paused,
  )

  // --- The room: the lamp turns to another of the sound's colours at every landing.
  const sceneOf = useSceneSound()
  const scene = useMemo(() => SCENE_PALETTES[paletteFamily(resolveBackdrop(sceneOf.presetId, sceneOf.mix))], [sceneOf])
  const landing = landingOf(active.id)
  const lampColor = [scene.mid, scene.horizon, scene.canopy][landing % 3]!
  const immersive = useMemo(
    () => ({
      backdrop: (chrome: { top: number }) => (
        <RoomLamp color={lampColor}>
          {landing > 0 ? (
            // Below the top bar and the stats row, never under them.
            <Animated.View key={landing} entering={FadeIn.duration(600)} exiting={FadeOut.duration(600)} style={[styles.landingName, { top: chrome.top + 20 }]}>
              <RoomCaption name={lanternsCopy.landing(landing + 1)} color={color.ink3} />
            </Animated.View>
          ) : null}
        </RoomLamp>
      ),
    }),
    [lampColor, landing, color.ink3],
  )

  const restTop = size.h * 0.5 - (active.tall * cell) / 2

  return (
    <GameShell
      gameId="lanterns"
      hadSave={hadSave}
      score={state.floorsLit}
      commitScore
      progress={{ puzzle: String(live.id), value: light.dist.filter((d) => d !== undefined).length }}
      paused={paused}
      onPauseChange={(p) => {
        setPaused(p)
        if (p) flushSave()
      }}
      onRestart={handleNew}
      onExit={() => {
        flushSave()
        onExit()
      }}
      readyHint={lanternsCopy.doorHint}
      immersive={immersive}
    >
      <View
        style={styles.stage}
        accessibilityLabel={lanternsCopy.boardLabel(light.lanternsLit, light.lanterns)}
        onLayout={(e) => {
          const { width: w, height: h } = e.nativeEvent.layout
          setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }))
        }}
      >
        {cell > 0 ? (
          <>
            <View pointerEvents="none" style={[styles.bleed, { left: -bleed.side, right: -bleed.side, bottom: -bleed.bottom }]}>
              <LanternsTower
                width={size.w + bleed.side * 2}
                height={size.h + bleed.bottom}
                cell={cell}
                gridX={gridX}
                cameraY={cameraY}
                active={activePieces}
                activeLook={lookOf(active.id)}
                floors={floors}
                sockets={sockets}
                stepMs={stepMs}
                calmness={windDown}
                reduced={reduced}
              />
            </View>
            <View pointerEvents={paused || light.solved ? 'none' : 'box-none'} style={StyleSheet.absoluteFill}>
              {active.pieces.map((p, i) => (
                <Pressable
                  key={`${active.id}:${p.r}:${p.c}`}
                  accessibilityRole="button"
                  accessibilityLabel={lanternsCopy.pieceLabel(p.r + 1, p.c + 1)}
                  accessibilityValue={{
                    text: lanternsCopy.pieceValue(rotateMask(p.base, p.turns), [1, 2, 4, 8].includes(p.base), light.dist[i] !== undefined),
                  }}
                  accessibilityHint={lanternsCopy.pieceHint}
                  onPress={() => handleTurn(i)}
                  onFocus={() => setFocus(i)}
                  onBlur={() => setFocus(null)}
                  style={[
                    styles.target,
                    {
                      left: stageGridX + p.c * cell,
                      top: restTop + p.r * cell,
                      width: cell,
                      height: cell,
                      borderColor: focus === i ? color.accentDim : 'transparent',
                    },
                  ]}
                />
              ))}
            </View>
            {!light.solved ? (
              <View style={styles.hintWrap}>
                <GameHintTarget onPress={handleHint}>
                  <GlassSurface variant="chrome" radius={22} style={styles.hintGlass}>
                    <IconButton label={lanternsCopy.hint} onPress={handleHint} style={styles.hintBtn}>
                      <Lightbulb size={18} strokeWidth={1.65} color={color.ink2} />
                    </IconButton>
                  </GlassSurface>
                </GameHintTarget>
              </View>
            ) : null}
          </>
        ) : null}
      </View>
    </GameShell>
  )
}

const styles = StyleSheet.create({
  stage: {
    flex: 1,
    width: '100%',
  },
  bleed: {
    position: 'absolute',
    top: 0,
  },
  target: {
    position: 'absolute',
    borderWidth: 1,
    borderRadius: 10,
  },
  landingName: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  hintWrap: {
    position: 'absolute',
    right: 6,
    bottom: 10,
    zIndex: 7,
  },
  hintGlass: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hintBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
