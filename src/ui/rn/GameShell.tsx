import { createContext, Fragment, useContext, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react'
import { PanResponder, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { AnimatedText, Text } from '@/ui/rn/Text'
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  ReduceMotion,
  SlideInDown,
  SlideOutDown,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { AudioLines, AudioLinesOff, Award, ChevronLeft, ChevronRight, CircleHelp, Ellipsis, Play, RotateCcw, SlidersHorizontal, Volume2 } from 'lucide-react-native'
import { gameMeta, type GameId } from '@/core/games/catalog'
import { SHELL_START, shellPause, shellReducer, type ShellEvent } from '@/core/games/shell'
import { describeBest, HIGH_SCORE_SPECS } from '@/core/highscores'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { useHighScores } from '@/ui/state/highscores'
import { useSettings, type Difficulty } from '@/ui/state/settings'
import { gameDoor as doorCopy, play as playCopy, walkthroughCopy } from '@/ui/copy'
import { gameOpened, isSleepTime, sleepOrNap } from '@/ui/windDown'
import { hintDue } from '@/core/hints'
import { isStuck, notePause, noteProgress, noteTouch, STUCK_PACE, STUCK_START, type StuckPace } from '@/core/stuck'
import { nightKey } from '@/core/night'
import { markHintUsed, useHints, useHintTarget } from '@/ui/state/hints'
import { napOf, takesScreen } from '@/core/sessionState'
import { useSession } from '@/ui/state/session'
import { SleepMoon, useSleepPrompt } from './SleepMoon'
import { BedtimeSheet } from './BedtimeSheet'
import { useAmbientToggle } from '@/ui/state/sound'
import { GameControlsSheet } from './GameControlsSheet'
import { AmbientBackdrop } from './AmbientBackdrop'
import { Button, FRAME_MAX_WIDTH, Segmented, Sheet, SHEET_BG, Toggle } from './controls'
import { GlassSurface } from './Glass'
import { SoundSwitchMenu } from './SoundSwitchMenu'
import { useAppActive, useBackgroundPause, useDifficulty, useHighScore, useKeys, useLatest, useReducedMotion, useResponsiveLayout } from './hooks'
import { EASE_OUT, EdgeSwipeBack } from './motion'
import { maybeAskForReview } from './reviewPrompt'
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg'

export interface GameScreenProps {
  onExit: () => void
}

export interface Stat {
  label: string
  value: string | number
}

/**
 * Opt-in full-bleed play (Pond): the game draws its own water under the whole
 * screen, the top bar floats over it, and there's no telemetry row. Other games leave this out and are unchanged.
 */
export interface Immersive {
  /**
   * Drawn behind the top bar, edge to edge. `chrome` is where the top bar (and the stats row, if shown) ends and the
   * home indicator begins, in px from the top and bottom: anything written on the backdrop starts below `chrome.top`.
   */
  backdrop: (chrome: { top: number; bottom: number }) => ReactNode
  /** Top bar opacity, 0..1: the game can clear it for a rest or a finished piece, never while they play. */
  chromeOpacity?: SharedValue<number>
  /** Keep the stats row (with the sound and best pills) under the top bar. */
  telemetry?: boolean
}

/** The shell's padding around the stage: the home indicator below, the side margins. */
function shellPads(insets: { top: number; bottom: number }, isCompact: boolean) {
  return { top: insets.top + (isCompact ? 2 : 6), bottom: Math.max(insets.bottom, isCompact ? 6 : 10) }
}

/**
 * How far past the stage an immersive game (one with no control bar) can draw
 * to reach the screen's edges: its side margins and the space under it.
 */
export function useStageBleed(): { side: number; bottom: number } {
  const { insets, isCompact, sideMargin } = useResponsiveLayout()
  return { side: sideMargin, bottom: shellPads(insets, isCompact).bottom }
}

/** Height of the floating top bar (styles.top). */
const TOP_BAR_HEIGHT = 46
/** The stats row under the top bar (its `minHeight`). */
const TELEMETRY_HEIGHT = 24
/** Once the moon has opened to ask, the beat before its hint lights it. */
const MOON_HINT_AFTER_MS = 1600
/** Stuck: the beat after their touch before the Hint button is lit, so it doesn't land mid-move. */
const STUCK_HINT_AFTER_MS = 1200

const DIFFICULTIES: readonly { value: Difficulty; label: string }[] = [
  { value: 'easy', label: doorCopy.easy },
  { value: 'medium', label: doorCopy.medium },
  { value: 'hard', label: doorCopy.hard },
]
/** What a game can ask of the shell around it. */
interface GameShellApi {
  /** Open the New game sheet (as the top bar's button does). */
  openNewGame: () => void
  /** This round just beat their own record (Completion celebrates it). */
  newBest: boolean
}
const GameShellContext = createContext<GameShellApi>({ openNewGame: () => {}, newBest: false })
/** For a game's own "New puzzle" button: the shell's New game sheet. */
export const useGameShell = () => useContext(GameShellContext)

/**
 * Shared slimmed Liquid Glass Watchmaker frame for every game.
 * - Clean OLED #000000 stage (zero background rain noise behind boards)
 * - Compact floating Liquid Glass top bar with live audio indicator
 * - Inline minimal telemetry bar that hides "Best" until a record exists (or when hideBest is set)
 * - Forgiving Ready Gate with optional mode/difficulty picker (`readyExtra`)
 */
export function GameShell({
  gameId,
  hadSave,
  stats,
  score,
  commitScore = true,
  hideBest = false,
  scoreVariant,
  ready = true,
  readyHint,
  readyExtra,
  onReady,
  paused,
  onPauseChange,
  onRestart,
  onNewGame,
  onExit,
  controls,
  immersive,
  progress,
  children,
}: {
  gameId: GameId
  hadSave: boolean
  stats?: Stat[]
  score?: number | null
  commitScore?: boolean
  /** Hide personal-best pill/records (e.g. calm non-competitive Pond). */
  hideBest?: boolean
  /** Board size, for games whose sizes keep separate records (Drift). */
  scoreVariant?: string
  /** Set false on games that show a forgiving pre-game start/difficulty card. */
  ready?: boolean
  readyHint?: string
  /** Optional selector rendered inside the Ready card (e.g. difficulty or Classic/Endless). */
  readyExtra?: ReactNode
  onReady?: () => void
  paused: boolean
  onPauseChange: (paused: boolean) => void
  /** Start this same game again from the beginning (same puzzle, same board). */
  onRestart?: () => void
  /**
   * A fresh game at the difficulty or mode just chosen. Leave it out when
   * `onRestart` already deals a new one.
   */
  onNewGame?: () => void
  onExit: () => void
  controls?: ReactNode
  immersive?: Immersive
  /**
   * How solved the board is, for games with a Hint button: the board's id and
   * a count that grows as it's solved (cells right, pieces lit). When they've
   * tried a good while without a new best (core/stuck, at the game's own pace
   * in STUCK_PACE and theirs on this board), the game's Hint
   * button, registered as the 'gameHint' hint target, is lit once.
   */
  progress?: { puzzle: string; value: number }
  children: ReactNode
}) {
  const { color } = useTokenColors()
  const { insets, isCompact, sideMargin } = useResponsiveLayout()
  const reducedMotion = useReducedMotion()
  const meta = gameMeta(gameId)
  const spec = HIGH_SCORE_SPECS[gameId]
  // One sheet at a time on top of the game, and where closing it goes back
  // to: the door, play, or Pause (core/games/shell). Play never resumes unseen.
  const [shell, setShell] = useState(SHELL_START)
  const shellRef = useRef(shell)
  shellRef.current = shell
  const go = (event: ShellEvent) => {
    const prev = shellRef.current
    const next = shellReducer(prev, event)
    if (next === prev) return
    shellRef.current = next
    setShell(next)
    const pause = shellPause(prev, next)
    // Nothing plays on under Goodnight: the sleep sheet closes after lights out, and must not unpause the game.
    if (pause === false && takesScreen(useSession.getState().phase)) return
    if (pause !== null && readyRef.current) onPauseChange(pause)
  }
  const sheet = shell.sheet
  const doorOpen = sheet === 'door'
  const helpOpen = sheet === 'help'
  const audioOpen = sheet === 'audio'
  const newOpen = sheet === 'new'
  const sleepSheetOpen = sheet === 'sleep'
  const openSheet = (kind: 'help' | 'audio' | 'new' | 'sleep') => go({ type: 'open', sheet: kind, paused: pausedRef.current || !ready })
  const closeSheet = () => go({ type: 'close' })

  // Hold play while the door is up (games with their own start gate aren't running yet).
  useEffect(() => {
    if (ready) onPauseChange(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Difficulty chosen under More options in New game is only a choice
  // until a new game starts; Continue keeps the saved game as it was.
  const difficulty = useDifficulty(gameId)
  const [staged, setStaged] = useState<Difficulty | null>(null)
  const shownDifficulty = staged ?? difficulty
  // A new game is dealt on the render after the difficulty is saved, so the
  // game's own handlers see it.
  const [deal, setDeal] = useState<{ same: boolean } | null>(null)
  useEffect(() => {
    if (!deal) return
    setDeal(null)
    if (deal.same) onRestart?.()
    else newGame?.()
    onReady?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deal])
  const commitDifficulty = () => {
    const changed = staged !== null && staged !== difficulty
    if (changed) {
      const st = useSettings.getState()
      st.set({ difficulty: { ...st.difficulty, [gameId]: staged } })
    }
    setStaged(null)
    return changed
  }

  const newGame = onNewGame ?? onRestart

  // Difficulty and modes are there for someone who goes looking, never in the way.
  const hasOptions = meta.difficulty === 'shared' || Boolean(readyExtra)
  const [optionsOpen, setOptionsOpen] = useState(false)
  useEffect(() => {
    if (!newOpen) setOptionsOpen(false)
  }, [newOpen])

  // The walkthrough: asked once per game on its door, and on hand from How to play.
  // Its steps sit over the board while you play, one at a time.
  const offered = useSettings((s) => s.walkthroughsOffered.includes(gameId))
  const offerWalkthrough = !offered
  const markOffered = () => {
    const st = useSettings.getState()
    if (!st.walkthroughsOffered.includes(gameId)) st.set({ walkthroughsOffered: [...st.walkthroughsOffered, gameId] })
  }
  const [walkStep, setWalkStep] = useState<number | null>(null)
  const startWalkthrough = () => {
    if (shellRef.current.sheet === 'door' || shellRef.current.returnTo === 'door') enter(false)
    else go({ type: 'enter' })
    setWalkStep(0)
  }
  /** From the door: carry on, or a fresh game (also when this is the first one and the difficulty moved). */
  const enter = (fresh: boolean) => {
    markOffered()
    const changed = fresh || !hadSave ? commitDifficulty() : (setStaged(null), false)
    go({ type: 'enter' })
    if (fresh || changed) setDeal({ same: false })
    else onReady?.()
  }
  /** From the New game sheet: deal a new one (or replay this one), then play. */
  const startOver = (same: boolean) => {
    if (!same) commitDifficulty()
    else setStaged(null)
    go({ type: 'startOver' })
    setDeal({ same })
  }

  const pausedRef = useRef(paused)
  pausedRef.current = paused
  const readyRef = useRef(ready)
  readyRef.current = ready

  /**
   * The moon by Back, asking or not, opens the bedtime sheet: at night only the
   * one breath, and as it's let out, lights out in place; in the daytime the
   * nap's steps (how long, the sound, the breath), the same as Play's. Goodnight
   * fades in over the game, which pauses and saves underneath
   * (useBackgroundPause); a tap back in finds it where it was.
   */
  const [napping, setNapping] = useState(false)
  const openSleep = () => {
    markHintUsed('moon')
    // Already on the way to a nap, there's nothing to choose: only the breath.
    setNapping(!isSleepTime() && napOf(useSession.getState().phase) === null)
    openSheet('sleep')
  }

  const ambient = useAmbientToggle()
  const ambientPlaying = ambient.playing
  const gameSounds = useSettings((s) => s.sfx)
  const setSettings = useSettings((s) => s.set)

  const { best, formattedBest, isNewBest } = useHighScore(
    gameId,
    hideBest ? null : score,
    !hideBest && commitScore,
    scoreVariant,
  )
  const clearGameBest = useHighScores((s) => s.clearGame)

  // Stepping in: the game comes toward you out of the night (scale 1.06 -> 1)
  // as the backdrop's colour carries over; stepping out reverses it.
  const entryOpacity = useSharedValue(reducedMotion ? 1 : 0)
  const entryScale = useSharedValue(reducedMotion ? 1 : 1.06)

  useEffect(() => {
    if (reducedMotion) {
      entryOpacity.set(1)
      entryScale.set(1)
      return
    }
    entryOpacity.set(withTiming(1, { duration: 320, easing: EASE_OUT, reduceMotion: ReduceMotion.System }))
    entryScale.set(withTiming(1, { duration: 420, easing: EASE_OUT, reduceMotion: ReduceMotion.System }))
  }, [entryOpacity, entryScale, reducedMotion])

  const leaving = useRef(false)
  const exitTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(
    () => () => {
      if (exitTimer.current !== null) clearTimeout(exitTimer.current)
    },
    [],
  )
  const stepOut = () => {
    if (leaving.current) return
    leaving.current = true
    if (reducedMotion) {
      onExit()
      return
    }
    entryOpacity.set(withTiming(0, { duration: 200, easing: EASE_OUT, reduceMotion: ReduceMotion.System }))
    entryScale.set(withTiming(1.05, { duration: 220, easing: EASE_OUT, reduceMotion: ReduceMotion.System }))
    exitTimer.current = setTimeout(onExit, 190)
  }

  const frameAnimStyle = useAnimatedStyle(() => ({
    opacity: entryOpacity.get(),
    transform: [{ scale: entryScale.get() }],
  }))

  useBackgroundPause(() => onPauseChange(true))
  /** The night has the screen (Goodnight, or time for their nap): no menu, no prompts. */
  const goodnight = useSession((s) => takesScreen(s.phase))

  // "Time for your nap" comes up over a game they're playing: five more minutes goes straight back to it.
  const carryOn = useRef(false)
  const onPauseRef = useLatest(onPauseChange)
  useEffect(
    () =>
      useSession.subscribe(({ phase }, { phase: before }) => {
        if (phase.kind === before.kind) return
        if (phase.kind === 'napDue') carryOn.current = readyRef.current && !pausedRef.current
        else if (before.kind === 'napDue') {
          if (phase.kind === 'beforeNap' && carryOn.current) onPauseRef.current(false)
          carryOn.current = false
        }
      }),
    [onPauseRef],
  )

  // The sleep prompt: the engine watches while they're actually playing, and the moon asks.
  const appActive = useAppActive()
  const sleep = useSleepPrompt({
    playing: appActive && ready && !paused && sheet === null && walkStep === null && !goodnight,
    // Asked, and no touch for two minutes: they're asleep, as of their last touch. Goodnight covers the game, which saves.
    onDozed: (at) => sleepOrNap(new Date(at)),
  })
  // Opening a game: getting ready goes on around it as its play timer, or tonight's timer starts by itself.
  useEffect(() => {
    gameOpened()
  }, [])
  const sleepOpen = useSharedValue(0)

  // The first times the moon asks, it's also lit (core/hints): the rest dims and two lines say what it does.
  const moonRef = useRef<ComponentRef<typeof View>>(null)
  useHintTarget('moon', moonRef, openSleep)
  const askingQuietly = sleep.showing && appActive && ready && !paused && sheet === null && walkStep === null && !goodnight
  useEffect(() => {
    if (!askingQuietly || !hintDue(useSettings.getState().hints.moon, nightKey(new Date()))) return
    const t = setTimeout(() => useHints.getState().show('moon'), MOON_HINT_AFTER_MS)
    return () => clearTimeout(t)
  }, [askingQuietly])

  // Stuck on a puzzle (core/stuck): its Hint button is lit, once a visit, on
  // the nights core/hints allows, and never while the moon is asking.
  const playingNow = appActive && ready && !paused && sheet === null && walkStep === null && !goodnight
  const stuck = useRef(STUCK_START)
  const stuckOffered = useRef(false)
  const stuckTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const progressPuzzle = progress?.puzzle
  const progressValue = progress?.value
  useEffect(() => {
    if (progressPuzzle === undefined || progressValue === undefined) return
    stuck.current = noteProgress(stuck.current, progressPuzzle, progressValue)
  }, [progressPuzzle, progressValue])
  useEffect(() => {
    if (!playingNow) stuck.current = notePause(stuck.current)
  }, [playingNow])
  useEffect(
    () => () => {
      if (stuckTimer.current) clearTimeout(stuckTimer.current)
    },
    [],
  )
  const stuckPace: StuckPace | undefined = (STUCK_PACE as Partial<Record<GameId, StuckPace>>)[gameId]
  const onTouch = () => {
    sleep.onTouch()
    if (!progress || !stuckPace || !playingNow) return
    stuck.current = noteTouch(stuck.current, Date.now())
    if (stuckOffered.current || sleep.showing || !isStuck(stuck.current, stuckPace)) return
    if (!useHints.getState().targets.gameHint || !hintDue(useSettings.getState().hints.gameHint, nightKey(new Date()))) return
    stuckOffered.current = true
    stuckTimer.current = setTimeout(() => {
      // Still stuck: no new best in the beat since.
      if (isStuck(stuck.current, stuckPace)) useHints.getState().show('gameHint')
    }, STUCK_HINT_AFTER_MS)
  }

  const [barWidth, setBarWidth] = useState(0)
  // From the moon's left edge to just before the sound button: Back (44) and the gap, the two buttons on the right and theirs.
  const sleepWidth = barWidth - sideMargin * 2 - 44 - 8 - 96 - 8
  const titleStyle = useAnimatedStyle(() => ({ opacity: 1 - sleepOpen.get() }))

  const showBestPill = !hideBest && Boolean(formattedBest)
  // A game with a score of its own (a record to beat, not a running total of
  // puzzles) shows it in the row, with the best beside it: the best means
  // little without the score it's set against.
  const scoreStats: Stat[] =
    !hideBest && spec.kind === 'record' && score != null
      ? [
          { label: spec.unit === 'points' ? 'score' : spec.unit, value: score },
          ...(best !== null ? [{ label: 'best', value: best }] : []),
        ]
      : []
  const rowStats = [...(stats ?? []), ...scoreStats]
  const hasStats = rowStats.length > 0
  const showTelemetryRow = (!immersive || immersive.telemetry) && hasStats
  const fullOpacity = useSharedValue(1)
  const chromeOpacity = immersive?.chromeOpacity ?? fullOpacity
  // A game that cleared its top bar brings it back while the moon asks.
  const chromeStyle = useAnimatedStyle(() => ({ opacity: Math.max(chromeOpacity.get(), sleepOpen.get()) }))
  const { top: padTop, bottom: padBottom } = shellPads(insets, isCompact)
  const titleInset = sideMargin + 104

  const openSheetRef = useLatest(openSheet)
  const shellContext = useMemo(
    () => ({ openNewGame: () => openSheetRef.current('new'), newBest: isNewBest }),
    [isNewBest, openSheetRef],
  )
  useKeys({ p: () => onPauseChange(!paused) }, ready && !sheet && !goodnight)

  return (
    <GameShellContext.Provider value={shellContext}>
    <View
      style={[
        styles.root,
        {
          paddingTop: padTop,
          paddingBottom: padBottom,
        },
      ]}
    >
      {/* The night you came from, carried in: colour only, dimmed, no motion. */}
      <AmbientBackdrop still dim={0.8} />
      {/* Swipe in from the left edge to step out, the same as the back button (it saves first). */}
      <EdgeSwipeBack onBack={stepOut} style={styles.swipe}>
      {immersive ? (
        <View onTouchStart={onTouch} onTouchMove={sleep.onDrag} style={[styles.immersive, { top: -padTop, bottom: -padBottom }]}>
          {immersive.backdrop({ top: padTop + TOP_BAR_HEIGHT + (showTelemetryRow ? TELEMETRY_HEIGHT : 0), bottom: padBottom })}
        </View>
      ) : null}
      <Animated.View pointerEvents={immersive ? 'box-none' : 'auto'} style={[styles.frame, frameAnimStyle]}>
        {/* Liquid Glass Top Bar: standalone round Back, mathematically centered title, Sound + Menu */}
        <Animated.View
          pointerEvents={immersive ? 'box-none' : 'auto'}
          onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}
          style={[styles.top, { paddingHorizontal: sideMargin }, chromeStyle]}
        >
          {/* The two ways out: back to the games, or to sleep. */}
          <View style={styles.rightActions}>
            <TopGlassButton label="Back" onPress={stepOut}>
              <ChevronLeft size={21} strokeWidth={1.75} color={color.ink} style={styles.backChevron} />
            </TopGlassButton>
            <View ref={moonRef} collapsable={false}>
              <SleepMoon open={sleepOpen} showing={sleep.showing} width={sleepWidth} reduced={reducedMotion} onPress={openSleep} />
            </View>
          </View>

          <Animated.View pointerEvents="none" style={[styles.titleWrap, { paddingHorizontal: titleInset }, titleStyle]}>
            <Text style={[styles.title, { color: color.ink }]} numberOfLines={1}>
              {meta.name}
            </Text>
          </Animated.View>

          <View style={styles.rightActions}>
            {/* A tap turns the sound off or on; a hold lists the sounds, to switch without leaving the game. */}
            <SoundSwitchMenu
              onPress={ambient.toggle}
              accessibilityLabel={ambientPlaying ? `Pause ${ambient.name}` : `Play ${ambient.name}`}
              accessibilityHint={playCopy.soundHoldHint}
              shape="capsule"
            >
              <GlassSurface variant="chrome" radius={22} accent={ambientPlaying} style={styles.topCircleBtn}>
                {ambientPlaying ? (
                  <AudioLines size={19} strokeWidth={1.75} color={color.accent} />
                ) : (
                  <AudioLinesOff size={19} strokeWidth={1.75} color={color.ink2} />
                )}
              </GlassSurface>
            </SoundSwitchMenu>

            <TopGlassButton label="Game menu" onPress={() => onPauseChange(true)}>
              <Ellipsis size={20} strokeWidth={1.75} color={color.ink} />
            </TopGlassButton>
          </View>
        </Animated.View>

        {/* Ultra-slim inline telemetry strip (only when the game passes stats) */}
        {showTelemetryRow && (
          <View
            style={[
              styles.telemetry,
              {
                paddingHorizontal: sideMargin + 4,
                marginTop: isCompact ? 4 : 6,
              },
            ]}
          >
            <View style={styles.statsGroup}>
              {rowStats.map((s, i) => (
                <Fragment key={s.label}>
                  {i > 0 && <View style={[styles.statDot, { backgroundColor: color.ink4 }]} />}
                  <View style={styles.statPair}>
                    <Text style={[styles.statLabel, { color: color.ink3 }]}>{s.label.toLowerCase()}</Text>
                    <Text style={[styles.statValue, { color: color.ink }]}>{s.value}</Text>
                  </View>
                </Fragment>
              ))}
            </View>
          </View>
        )}

        <View
          pointerEvents={immersive ? 'box-none' : 'auto'}
          onTouchStart={onTouch}
          onTouchMove={sleep.onDrag}
          style={[styles.stage, { paddingHorizontal: sideMargin }]}
        >
          {children}

        </View>

        {controls ? (
          // Its buttons are play too (Settle's moves, Undo): the sleep engine hears them.
          <View
            onTouchStart={sleep.onTouch}
            onTouchMove={sleep.onDrag}
            style={[
              styles.controls,
              {
                paddingHorizontal: sideMargin,
                paddingTop: isCompact ? 4 : 6,
                paddingBottom: isCompact ? 4 : 10,
              },
            ]}
          >
            {controls}
          </View>
        ) : null}
      </Animated.View>
      </EdgeSwipeBack>

      {/* The walkthrough: a sheet like every other, one step at a time, docked
          at the bottom with no backdrop, so the board above stays live and
          each step can be tried as it's read. Drag it down to skip the rest. */}
      {walkStep !== null && sheet === null && !paused ? (
        <WalkthroughSheet
          kicker={meta.name}
          steps={meta.walkthrough}
          step={walkStep}
          bottomInset={insets.bottom}
          reduced={reducedMotion}
          onStep={setWalkStep}
        />
      ) : null}

      <GameControlsSheet open={audioOpen} onClose={closeSheet} />

      <BedtimeSheet open={sleepSheetOpen} mode={napping ? 'nap' : 'sleep'} onClose={closeSheet} />

      {/* Rules: the same three lines for every game. */}
      <Sheet open={helpOpen} onClose={closeSheet} label={`How to play ${meta.name}`}>
        {helpOpen ? (
          <>
            <Text style={[styles.kicker, { color: color.ink3 }]}>{meta.classic}</Text>
            <Text style={[styles.sheetTitle, { color: color.ink }]}>{meta.name}</Text>

            <View style={styles.rules}>
              {meta.howTo.map((text, i) => (
                <Text key={i} style={[styles.ruleText, { color: i === 0 ? color.ink : color.ink2 }]}>
                  {text}
                </Text>
              ))}
            </View>

            {showBestPill ? (
              <Text style={[styles.bestLine, { color: color.ink3 }]}>
                {spec.kind === 'record' ? 'Best · ' : ''}<Text style={{ color: color.accent }}>{formattedBest}</Text>
              </Text>
            ) : null}

            <View style={styles.sheetActions}>
              <Button variant="primary" block onPress={closeSheet}>
                Got it
              </Button>
              <Button variant="quiet" block onPress={startWalkthrough}>
                {walkthroughCopy.again}
              </Button>
              {showBestPill && (
                <Button variant="quiet" size="sm" block onPress={() => clearGameBest(gameId)}>
                  Reset best
                </Button>
              )}
            </View>
          </>
        ) : null}
      </Sheet>

      {/* The door: carry on or start fresh, nothing to choose. Difficulty comes
          from the profile and modes keep their defaults; both wait, folded
          away, in New game. The first time, only the one question (walk me
          through it, or just play). */}
      <Sheet open={doorOpen} onClose={() => enter(false)} label={meta.name}>
        {doorOpen ? (
          <>
            <Text style={[styles.kicker, { color: color.ink3 }]}>{meta.classic}</Text>
            <Text style={[styles.sheetTitle, { color: color.ink }]}>{meta.name}</Text>
            <Text style={[styles.doorGoal, { color: color.ink2 }]}>{offerWalkthrough ? walkthroughCopy.ask : (readyHint ?? meta.line)}</Text>
            <View style={styles.sheetActions}>
              {offerWalkthrough ? (
                <>
                  <Button variant="primary" block onPress={startWalkthrough}>
                    <Play size={15} strokeWidth={2} color={color.ink} fill={color.ink} />
                    <Text style={[styles.readyBtnText, { color: color.ink }]}>{walkthroughCopy.yes}</Text>
                  </Button>
                  <Button variant="quiet" block onPress={() => enter(false)}>
                    {walkthroughCopy.no}
                  </Button>
                </>
              ) : hadSave ? (
                <>
                  <Button variant="primary" block onPress={() => enter(false)}>
                    <Play size={15} strokeWidth={2} color={color.ink} fill={color.ink} />
                    <Text style={[styles.readyBtnText, { color: color.ink }]}>{doorCopy.continue}</Text>
                  </Button>
                  <Button variant="quiet" block onPress={() => enter(true)}>
                    {doorCopy.newGame}
                  </Button>
                </>
              ) : (
                <Button variant="primary" block onPress={() => enter(false)}>
                  <Play size={15} strokeWidth={2} color={color.ink} fill={color.ink} />
                  <Text style={[styles.readyBtnText, { color: color.ink }]}>{doorCopy.newGame}</Text>
                </Button>
              )}
              {!offerWalkthrough ? (
                <Button variant="quiet" size="sm" block onPress={() => openSheet('help')}>
                  How to play
                </Button>
              ) : null}
            </View>
          </>
        ) : null}
      </Sheet>

      {/* New game, from the top bar or Pause: a fresh one (or this one again).
          Difficulty and modes sit folded under More options. */}
      <Sheet open={newOpen} onClose={closeSheet} label={`${doorCopy.newGame}, ${meta.name}`}>
        {newOpen ? (
          <>
            <Text style={[styles.kicker, { color: color.ink3 }]}>{doorCopy.newGame}</Text>
            <Text style={[styles.sheetTitle, { color: color.ink }]}>{meta.name}</Text>
            {hasOptions && optionsOpen ? (
              <>
                {meta.difficulty === 'shared' ? (
                  <View style={styles.doorPicker}>
                    <Segmented label={doorCopy.difficulty} options={DIFFICULTIES} value={shownDifficulty} onChange={setStaged} />
                  </View>
                ) : null}
                {readyExtra ? <View style={styles.doorPicker}>{readyExtra}</View> : null}
              </>
            ) : null}
            <View style={styles.sheetActions}>
              <Button variant="primary" block onPress={() => startOver(false)}>
                <Play size={15} strokeWidth={2} color={color.ink} fill={color.ink} />
                <Text style={[styles.readyBtnText, { color: color.ink }]}>{doorCopy.start}</Text>
              </Button>
              {onNewGame && onRestart ? (
                <Button variant="quiet" block onPress={() => startOver(true)}>
                  {doorCopy.replay}
                </Button>
              ) : null}
              <Button variant="quiet" size="sm" block onPress={closeSheet}>
                {doorCopy.keepPlaying}
              </Button>
              {hasOptions && !optionsOpen ? (
                <Button variant="quiet" size="sm" block onPress={() => setOptionsOpen(true)}>
                  {readyExtra ? doorCopy.moreOptions : doorCopy.difficulty}
                </Button>
              ) : null}
            </View>
          </>
        ) : null}
      </Sheet>

      {/* Game menu: pauses play while open, with Resume, New game, How to play, the game's sounds, Sound & light and Back to games. The sound's own off and on is in the top bar. */}
      {/* Not over Goodnight (sheets sit above it on iOS): the menu opens once they're back. */}
      <Sheet open={paused && !sheet && !goodnight} onClose={() => onPauseChange(false)} label={`${meta.name} menu`}>
        {paused && !sheet && !goodnight ? (
          <>
            <Text style={[styles.kicker, { color: color.ink3 }]}>{meta.classic}</Text>
            <Text style={[styles.sheetTitle, { color: color.ink }]}>{meta.name}</Text>
            {showBestPill ? (
              <Text style={[styles.bestLine, { color: color.ink3, marginTop: 4 }]}>
                {spec.kind === 'record' ? 'Best · ' : ''}<Text style={{ color: color.accent }}>{formattedBest}</Text>
              </Text>
            ) : null}

            <View style={styles.sheetActions}>
              <Button variant="primary" block onPress={() => onPauseChange(false)}>
                <Play size={15} strokeWidth={2} color={color.ink} fill={color.ink} />
                <Text style={[styles.readyBtnText, { color: color.ink }]}>Resume</Text>
              </Button>

              <GlassSurface variant="card" radius={20} style={styles.menuCard}>
                {newGame ? (
                  <MenuRow
                    label={doorCopy.newGame}
                    icon={<RotateCcw size={17} strokeWidth={1.7} color={color.ink2} />}
                    onPress={() => openSheet('new')}
                  />
                ) : null}
                <MenuRow
                  label="How to play"
                  icon={<CircleHelp size={17} strokeWidth={1.7} color={color.ink2} />}
                  divider={Boolean(newGame)}
                  onPress={() => openSheet('help')}
                />
                <MenuRow
                  label="Sound & light"
                  icon={<SlidersHorizontal size={17} strokeWidth={1.7} color={color.ink2} />}
                  divider
                  onPress={() => openSheet('audio')}
                />
                <View style={[styles.menuRow, styles.menuRowDiv, { borderTopColor: color.line }]}>
                  <Volume2 size={17} strokeWidth={1.7} color={color.ink2} />
                  <Text style={[styles.menuRowLabel, { color: color.ink }]}>Game sounds</Text>
                  <Toggle label="Game sounds" checked={gameSounds} onChange={(on) => setSettings({ sfx: on })} />
                </View>
              </GlassSurface>

              {/* A real button, in glass with its chevron: as plain text it read as a caption. */}
              <Button variant="quiet" block onPress={stepOut}>
                <ChevronLeft size={17} strokeWidth={1.9} color={color.ink} style={{ marginLeft: -4 }} />
                <Text style={[styles.backBtnText, { color: color.ink }]}>Back to games</Text>
              </Button>
            </View>
          </>
        ) : null}
      </Sheet>
    </View>
    </GameShellContext.Provider>
  )
}

function TopGlassButton({
  label,
  accent,
  onPress,
  children,
}: {
  label: string
  accent?: boolean
  onPress: () => void
  children: ReactNode
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      style={({ pressed }) => ({
        // No scale: scaling iOS glass makes it resample and flicker (SleepMoon).
        opacity: pressed ? 0.78 : 1,
      })}
    >
      <GlassSurface variant="chrome" radius={22} accent={accent} interactive style={styles.topCircleBtn}>
        {children}
      </GlassSurface>
    </Pressable>
  )
}

function MenuRow({
  label,
  icon,
  divider,
  onPress,
}: {
  label: string
  icon: ReactNode
  divider?: boolean
  onPress: () => void
}) {
  const { color } = useTokenColors()
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.menuRow,
        divider ? [styles.menuRowDiv, { borderTopColor: color.line }] : null,
        { opacity: pressed ? 0.72 : 1 },
      ]}
    >
      {icon}
      <Text style={[styles.menuRowLabel, { color: color.ink }]}>{label}</Text>
      <ChevronRight size={16} strokeWidth={1.65} color={color.ink3} />
    </Pressable>
  )
}

/**
 * Uniform Liquid Glass bottom action dock for puzzle/tabletop games.
 */
export function GameControlBar({ children }: { children: ReactNode }) {
  return <View style={styles.controlBar}>{children}</View>
}

/**
 * The control bar's "New": opens the New game sheet (Start, or Keep playing)
 * instead of dealing at once, so a puzzle in progress is never lost to one tap.
 */
export function NewGameAction({ icon, label, disabled }: { icon?: ReactNode; label: string; disabled?: boolean }) {
  const { openNewGame } = useGameShell()
  return <GameActionButton icon={icon} label={label} disabled={disabled} onPress={openNewGame} />
}

export function GameActionButton({
  icon,
  label,
  active,
  disabled,
  hintTarget,
  onPress,
}: {
  icon?: ReactNode
  label: string
  active?: boolean
  disabled?: boolean
  /** The game's Hint button: the one lit when they seem stuck (GameShell's `progress`). */
  hintTarget?: boolean
  onPress: () => void
}) {
  const { color } = useTokenColors()
  const button = (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(disabled), selected: Boolean(active) }}
      style={({ pressed }) => [
        {
          opacity: disabled ? 0.35 : pressed ? 0.78 : 1,
        },
      ]}
    >
      <GlassSurface variant="pill" radius={16} accent={active} interactive style={styles.actionBtn}>
        {icon}
        <Text style={[styles.actionBtnText, { color: active ? color.accent : color.ink }]}>{label}</Text>
      </GlassSurface>
    </Pressable>
  )
  return hintTarget ? (
    <GameHintTarget onPress={onPress} enabled={!disabled}>
      {button}
    </GameHintTarget>
  ) : (
    button
  )
}

/**
 * Wraps a game's Hint button so it can be lit when they seem stuck (the
 * 'gameHint' hint, core/stuck). Tapping it while lit does what it always does.
 */
export function GameHintTarget({ onPress, enabled = true, style, children }: { onPress: () => void; enabled?: boolean; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const ref = useRef<ComponentRef<typeof View>>(null)
  useHintTarget('gameHint', ref, onPress, enabled)
  return (
    <View ref={ref} collapsable={false} style={style}>
      {children}
    </View>
  )
}

export function Completion({
  open,
  gameId,
  title = 'Solved',
  line,
  actionLabel = 'Next',
  onAction,
  scoreVariant,
}: {
  open: boolean
  gameId?: GameId
  /** The best kept per board size (as the shell's `scoreVariant`). */
  scoreVariant?: string
  title?: string
  line?: string
  actionLabel?: string
  onAction: () => void
}) {
  const { color } = useTokenColors()
  const shell = useGameShell()
  // A running total (puzzles solved) rises every round; only a real record is celebrated.
  const isNewBest = shell.newBest && gameId !== undefined && HIGH_SCORE_SPECS[gameId].kind === 'record'
  const best = useHighScores((s) => (gameId ? s.bestOf(gameId, scoreVariant) : null))
  // A solved round is a good moment to ask, now and then, for a rating.
  useEffect(() => {
    if (open) maybeAskForReview()
  }, [open])
  if (!open) return null
  const bestText = gameId && best !== null ? describeBest(gameId, best, isNewBest) : null

  return (
    <Animated.View entering={FadeIn.duration(260)} style={styles.completion}>
      {/* The board dims around the card and fades back in toward the stage's
          edges: a flat dark sheet stopped hard at the top bar and the buttons. */}
      <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          <RadialGradient id="completionDim" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor="#000000" stopOpacity={0.82} />
            <Stop offset="0.55" stopColor="#000000" stopOpacity={0.7} />
            <Stop offset="1" stopColor="#000000" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#completionDim)" />
      </Svg>
      <GlassSurface variant="elevated" radius={28} accent={isNewBest} style={styles.completionCard}>
        <Text style={[styles.completionTitle, { color: color.ink }]}>{title}</Text>
        {line ? <Text style={[styles.completionLine, { color: color.ink2 }]}>{line}</Text> : null}

        {bestText && (
          <View
            style={[
              styles.completionBest,
              {
                backgroundColor: isNewBest ? color.accentWash : 'rgba(255,255,255,0.06)',
                borderColor: isNewBest ? color.accent : 'rgba(255,255,255,0.1)',
              },
            ]}
          >
            <Award size={15} strokeWidth={1.7} color={color.accent} />
            <Text style={[styles.completionBestText, { color: isNewBest ? color.accent : color.ink2 }]}>
              {bestText}
            </Text>
          </View>
        )}

        <Button variant="primary" block onPress={onAction} style={{ marginTop: 8 }}>
          {actionLabel}
        </Button>
      </GlassSurface>
    </Animated.View>
  )
}

const WALK_EASE = Easing.bezier(0.32, 0.72, 0, 1)

/**
 * The first-time walkthrough, shaped like the app's sheets (same card, grab
 * bar, type sizes) but without the dimmed backdrop: the game stays playable
 * above it. Next steps through and Back steps back to read one again; Skip
 * or a drag down on the grab bar ends it.
 */
function WalkthroughSheet({
  kicker,
  steps,
  step,
  bottomInset,
  reduced,
  onStep,
}: {
  kicker: string
  steps: readonly string[]
  step: number
  bottomInset: number
  reduced: boolean
  onStep: (next: number | null) => void
}) {
  const { color } = useTokenColors()
  const last = step >= steps.length - 1
  const dragY = useSharedValue(0)
  const dragStyle = useAnimatedStyle(() => ({ transform: [{ translateY: dragY.get() }] }))
  const onStepRef = useRef(onStep)
  onStepRef.current = onStep
  // Once it's been swiped away, it can't be caught again: a second grab stopped
  // its slide, and it stayed where the finger left it.
  const leaving = useRef(false)
  const grab = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !leaving.current,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => dragY.set(Math.max(0, g.dy)),
      onPanResponderRelease: (_, g) => {
        if (g.dy > 60 || g.vy > 0.6) {
          leaving.current = true
          dragY.set(withTiming(320, { duration: 200, easing: WALK_EASE }, () => {
            scheduleOnRN(onStepRef.current, null)
          }))
        } else dragY.set(withTiming(0, { duration: 220, easing: WALK_EASE }))
      },
      onPanResponderTerminate: () => dragY.set(withTiming(0, { duration: 220, easing: WALK_EASE })),
    }),
  ).current

  return (
    <Animated.View
      entering={reduced ? FadeIn.duration(160) : SlideInDown.duration(300).easing(WALK_EASE)}
      exiting={reduced ? FadeOut.duration(140) : SlideOutDown.duration(220).easing(WALK_EASE)}
      style={[styles.walkDock, dragStyle]}
    >
      <View style={[styles.walkSheet, { paddingBottom: Math.max(bottomInset, 12) + 10 }]}>
        <View {...grab.panHandlers} style={styles.walkGrabArea}>
          <View style={styles.walkGrab} />
        </View>
        <Text style={[styles.kicker, { color: color.ink3 }]}>
          {kicker} · {walkthroughCopy.step(step + 1, steps.length)}
        </Text>
        <AnimatedText
          key={step}
          entering={reduced ? undefined : FadeIn.duration(220)}
          style={[styles.walkText, { color: color.ink }]}
          accessibilityLiveRegion="polite"
        >
          {steps[step]}
        </AnimatedText>
        <View style={styles.walkActions}>
          {step > 0 ? (
            <Button variant="quiet" onPress={() => onStep(step - 1)} accessibilityLabel={walkthroughCopy.back} style={styles.walkBack}>
              <ChevronLeft size={20} strokeWidth={1.8} color={color.ink} />
            </Button>
          ) : null}
          <View style={styles.walkDots}>
            {steps.map((_, i) => (
              <View key={i} style={[styles.walkDot, { backgroundColor: i === step ? color.accent : 'rgba(255,255,255,0.18)' }]} />
            ))}
          </View>
          {!last ? (
            <Button variant="quiet" onPress={() => onStep(null)}>
              {walkthroughCopy.skip}
            </Button>
          ) : null}
          <Button variant="primary" onPress={() => onStep(last ? null : step + 1)} style={styles.walkNext}>
            {last ? walkthroughCopy.done : walkthroughCopy.next}
          </Button>
        </View>
      </View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: '#000000',
  },
  swipe: {
    width: '100%',
    alignItems: 'center',
  },
  immersive: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  frame: {
    flex: 1,
    width: '100%',
    maxWidth: FRAME_MAX_WIDTH,
  },
  top: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: TOP_BAR_HEIGHT,
  },
  topCircleBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backChevron: {
    marginLeft: -1.5,
  },
  rightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  titleWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    textAlign: 'center',
    fontSize: 17,
    fontWeight: '600',
    letterSpacing: -0.3,
  },
  telemetry: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: TELEMETRY_HEIGHT,
  },
  statsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    overflow: 'hidden',
  },
  statPair: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 5,
  },
  statLabel: {
    fontSize: 12,
    fontWeight: '400',
  },
  statValue: {
    fontSize: 13.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  statDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
  },
  stage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
  },
  doorGoal: {
    fontSize: 15,
    lineHeight: 21,
    marginTop: 6,
  },
  doorPicker: {
    marginTop: 18,
  },
  readyBtnText: {
    fontSize: 16,
    fontWeight: '600',
  },
  // A quiet button's weight, under Resume's.
  backBtnText: {
    fontSize: 16,
    fontWeight: '500',
  },
  controls: {
    width: '100%',
  },
  controlBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    paddingHorizontal: 16,
  },
  actionBtnText: {
    fontSize: 14,
    fontWeight: '500',
  },
  kicker: {
    fontSize: 11.5,
    fontWeight: '600',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  sheetTitle: {
    fontSize: 28,
    fontWeight: '600',
    letterSpacing: -0.6,
    marginTop: 2,
  },
  rules: {
    marginTop: 14,
    gap: 12,
  },
  walkDock: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    zIndex: 20,
  },
  walkSheet: {
    width: '100%',
    maxWidth: FRAME_MAX_WIDTH + 40,
    // The same surface as every other sheet.
    backgroundColor: SHEET_BG,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    borderCurve: 'continuous',
    borderTopWidth: 1,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    paddingTop: 2,
    paddingHorizontal: 20,
  },
  walkGrabArea: {
    width: '100%',
    paddingTop: 12,
    paddingBottom: 14,
    alignItems: 'center',
  },
  walkGrab: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
  },
  walkText: {
    fontSize: 19,
    lineHeight: 26,
    fontWeight: '500',
    letterSpacing: -0.2,
    marginTop: 8,
    minHeight: 52,
  },
  walkActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 18,
  },
  walkDots: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
  },
  walkDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  walkNext: {
    minWidth: 112,
  },
  /** Round: the icon alone, so Back, Skip and Next fit on one line with large text. */
  walkBack: {
    width: 52,
    paddingHorizontal: 0,
  },
  ruleText: {
    fontSize: 16,
    lineHeight: 23,
  },
  bestLine: {
    fontSize: 13,
    marginTop: 6,
    fontVariant: ['tabular-nums'],
  },
  menuCard: {
    overflow: 'hidden',
    marginTop: 4,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    height: 52,
    paddingHorizontal: 16,
  },
  menuRowDiv: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  menuRowLabel: {
    flex: 1,
    fontSize: 15,
    fontWeight: '500',
  },
  sheetActions: {
    gap: 8,
    marginTop: 18,
  },
  completion: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 30,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  completionCard: {
    width: '100%',
    maxWidth: 320,
    padding: 22,
    alignItems: 'center',
    gap: 10,
  },
  completionTitle: {
    fontSize: 24,
    fontWeight: '600',
    letterSpacing: -0.4,
  },
  completionLine: {
    fontSize: 15,
    textAlign: 'center',
  },
  completionBest: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 2,
  },
  completionBestText: {
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
})
