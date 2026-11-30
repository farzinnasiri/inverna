/**
 * Kumiko: endless Japanese hairline joinery weave.
 *
 * - Sound-aware atmosphere: its own dark room with one soft lamp of the playing sound's colour
 *   behind the active panel (not the shared ring backdrop, whose circles read as part of the
 *   weave), and closed woodwork lit from inside via **Shoji Light**
 * - Quiet bottom-right Liquid Glass **Hint** button (1 real quarter-turn per tap, rate-limited)
 * - Crests are stamped with a vermilion seal on the cloth (KumikoSeals), and each names the room it
 *   opens: its kanji written faintly in the room's light, behind the weave
 * - **Tonight's weave** pullback finale on Sleep timer / Put phone down before fading to `#000000`
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from 'react-native'
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import { Lightbulb, Lock } from 'lucide-react-native'
import { fallbackFreePreset } from '@/core/access'
import { paletteFamily, resolveBackdrop, SCENE_PALETTES } from '@/core/backdrop/scenes'
import { isArrayOf, isRecord, isString } from '@/core/decode'
import { eveningState, windowProgress } from '@/core/evening'
import {
  advancePattern,
  createKumiko,
  crestById,
  extendNight,
  finishesNight,
  nightProgress,
  DEFAULT_NIGHT_CONTEXT,
  hintTile,
  kumikoKinetics,
  respondToHandoff,
  restoreKumiko,
  takeEvents,
  tapTile,
  wakeKumiko,
  type KumikoBand,
  type KumikoEvent,
  type KumikoNightContext,
  type KumikoState,
} from '@/core/games/kumiko/engine'
import { nightKey } from '@/core/night'
import { profileWindDownMinutes } from '@/core/profile'
import { kumikoCopy } from '@/ui/copy'
import { feel } from '@/ui/feel'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { useCovered } from '@/ui/rn/ambientClock'
import { IconButton } from '@/ui/rn/controls'
import { GameShell, type GameScreenProps } from '@/ui/rn/GameShell'
import { GLASS_TINT, GlassSurface } from '@/ui/rn/Glass'
import { useAppActive, useCalm, useFeedback, useGameSave, useReducedMotion } from '@/ui/rn/hooks'
import { useSession } from '@/ui/state/session'
import { currentSchedule, useSettings } from '@/ui/state/settings'
import { useSound } from '@/ui/state/sound'
import { isAppUnlocked } from '@/ui/state/unlock'
import { RoomCaption, RoomLamp } from '../RoomLamp'
import { KumikoBoard } from './KumikoBoard'

interface Save {
  state: unknown
  discoveredCrests: string[]
  offeredNight?: string
}

const EMPTY_SAVE: Save = { state: null, discoveredCrests: [] }

const isSave = (v: unknown): v is Save =>
  isRecord(v) &&
  isArrayOf(isString)(v.discoveredCrests) &&
  (v.offeredNight === undefined || isString(v.offeredNight))

const CHROME_PLAYING = 0.28
const CHROME_RETURN_MS = 3500
const TICK_CALM_LIMIT = 0.7
const KNOT_HOLD_MS = 760
const CREST_HOLD_MS = 960
const CLOTH_PREVIEW_MS = 2300
/** How long a finished room is shown, pulled back, before the next room begins. */
const ROOM_REVIEW_MS = 2600
const REST_NOTE_MS = 5200

function pickTimerChoices(defaultMinutes: number): { primary: number; others: readonly [number, number] } {
  if (defaultMinutes <= 20) return { primary: 15, others: [30, 45] }
  if (defaultMinutes >= 40) return { primary: 45, others: [15, 30] }
  return { primary: 30, others: [15, 45] }
}

export function KumikoScreen({ onExit }: GameScreenProps) {
  const { color } = useTokenColors()
  const calm = useCalm()
  const reduced = useReducedMotion()
  const appActive = useAppActive()
  const covered = useCovered()
  const { cue, haptic } = useFeedback()
  const [saved, setSaved, flushSave, hadSave] = useGameSave('kumiko', EMPTY_SAVE, isSave)

  const offeredNight = useRef(saved.offeredNight)
  const [paused, setPaused] = useState(true)
  const [handoffOpen, setHandoffOpen] = useState(false)
  const [showingCloth, setShowingCloth] = useState(false)
  // A room just finished: the camera pulls back to show it, then the next room begins.
  const [reviewRoom, setReviewRoom] = useState<number | null>(null)
  // Tonight's weave is finished: the whole cloth shows, and the weave waits for a choice.
  const [nightDone, setNightDone] = useState(false)
  const [lastTurnTile, setLastTurnTile] = useState<number | null>(null)
  const [sweepKey, setSweepKey] = useState(0)
  const [sweepingStrands, setSweepingStrands] = useState<ReadonlySet<number>>(() => new Set())
  const [hintedTileIndex, setHintedTileIndex] = useState<number | null>(null)

  const chromeOpacity = useSharedValue(1)
  const restVeil = useSharedValue(0)
  const restNoteOpacity = useSharedValue(0)

  const chromeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const seatTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const hintLockUntilRef = useRef(0)
  const hintFlashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const clothTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const restNoteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const readNightContext = useCallback((): KumikoNightContext => {
    const now = new Date()
    const st = useSettings.getState()
    const soundSt = useSound.getState()
    const today = nightKey(now)
    const ev = eveningState(currentSchedule(now), now)
    const checkedInTonight = st.checkInAnsweredNight === today
    const stopAt = soundSt.stopAt
    const minsLeft =
      stopAt !== null && stopAt > now.getTime()
        ? Math.max(1, Math.round((stopAt - now.getTime()) / 60_000))
        : null

    return {
      ...DEFAULT_NIGHT_CONTEXT,
      calm,
      eveningKind: ev.kind,
      windowProgress: windowProgress(ev, now),
      minutesToBedtime: ev.minutesToBedtime,
      minutesSinceBedtime: ev.minutesSinceBedtime,
      tonightDay: checkedInTonight ? st.tonightDay : null,
      tonightNow: checkedInTonight ? st.tonightNow : null,
      tonightIntent: checkedInTonight ? st.tonightIntent : null,
      profileMind: st.profile?.mind ?? null,
      profileHabits: st.profile?.habits ?? [],
      profileFactors: st.profile?.factors ?? [],
      hasActiveTimer: minsLeft !== null,
      timerMinutesLeft: minsLeft,
      bedtimeNudgeAlreadyShown: st.bedtimeNudgeNight === today || offeredNight.current === today,
    }
  }, [calm])

  const [state, setState] = useState<KumikoState>(() => {
    const restored = restoreKumiko(saved.state)
    if (restored) {
      return {
        ...restored,
        resting: false,
        pacing: { ...restored.pacing, handoffOffered: offeredNight.current === nightKey(new Date()) },
      }
    }
    return createKumiko({
      seed: Date.now() >>> 0,
      context: readNightContext(),
      discoveredCrests: saved.discoveredCrests,
    })
  })

  const liveRef = useRef(state)
  liveRef.current = state
  const handoffPendingRef = useRef(false)

  const activeBand = state.bands[0]!
  const upcomingBand = state.bands[1] ?? null
  const recentBands = state.recentBands
  // `settledBand` waits briefly for a turning tile to seat before lighting warmth & brass.
  const [settledBand, setSettledBand] = useState<KumikoBand>(activeBand)
  const kinetics = useMemo(() => kumikoKinetics(state.pacing, calm), [state.pacing, calm])

  // Sound-aware Shoji Light caustic colour from the playing sound or saved night preset.
  const presetId = useSound((s) => s.presetId)
  const mix = useSound((s) => s.mix)
  const sessionPreset = useSettings((s) => s.sessionPreset)
  const palette = useMemo(
    () => SCENE_PALETTES[paletteFamily(resolveBackdrop(presetId ?? sessionPreset, mix))],
    [presetId, sessionPreset, mix],
  )
  const shojiColor = palette.caustic

  const visible = appActive && !covered && !paused && !state.resting && !showingCloth
  const enabled = visible && !handoffOpen && reviewRoom === null && !nightDone

  // Track active play-clock elapsed time (pauses cleanly when covered/paused).
  const activeClock = useRef({ total: state.elapsedMs, since: null as number | null })
  useEffect(() => {
    if (!enabled || activeBand.solved) return
    const clock = activeClock.current
    clock.since = performance.now()
    return () => {
      if (clock.since !== null) clock.total += performance.now() - clock.since
      clock.since = null
    }
  }, [enabled, activeBand.solved])

  const touchChrome = useCallback(() => {
    if (chromeTimerRef.current) clearTimeout(chromeTimerRef.current)
    chromeOpacity.set(withTiming(CHROME_PLAYING, { duration: 420, easing: Easing.out(Easing.quad) }))
    chromeTimerRef.current = setTimeout(() => {
      chromeOpacity.set(withTiming(1, { duration: 600, easing: Easing.out(Easing.quad) }))
    }, CHROME_RETURN_MS)
  }, [chromeOpacity])

  useEffect(() => {
    return () => {
      if (chromeTimerRef.current) clearTimeout(chromeTimerRef.current)
      if (seatTimerRef.current) clearTimeout(seatTimerRef.current)
      if (hintFlashTimerRef.current) clearTimeout(hintFlashTimerRef.current)
      if (clothTimerRef.current) clearTimeout(clothTimerRef.current)
      if (restNoteTimerRef.current) clearTimeout(restNoteTimerRef.current)
    }
  }, [])

  // Fade the `#000000` OLED rest veil after Tonight's weave finishes its quiet pullback.
  useEffect(() => {
    restVeil.set(withTiming(state.resting ? 1 : 0, { duration: reduced ? 160 : 950, easing: Easing.out(Easing.quad) }))
    if (state.resting) {
      restNoteOpacity.set(withTiming(1, { duration: 500 }))
      if (restNoteTimerRef.current) clearTimeout(restNoteTimerRef.current)
      restNoteTimerRef.current = setTimeout(() => {
        restNoteOpacity.set(withTiming(0, { duration: 1400 }))
      }, REST_NOTE_MS)
    } else {
      restNoteOpacity.set(withTiming(0, { duration: 180 }))
    }
  }, [state.resting, reduced, restVeil, restNoteOpacity])

  const playFeedback = useCallback(
    (events: readonly KumikoEvent[], nextPacing: KumikoState['pacing']) => {
      const kin = kumikoKinetics(nextPacing, calm)
      for (const ev of events) {
        const vol = ev.hinted ? 0.72 : 1
        if (ev.type === 'crest') {
          cue('chime', vol)
          haptic('complete')
          if (ev.kanji && ev.name) AccessibilityInfo.announceForAccessibility(kumikoCopy.crestClosed(ev.name, ev.kanji))
        } else if (ev.type === 'knot') {
          cue('clear', vol)
          haptic('reward')
          // A crest's panel closed another way is still stamped with its seal.
          if (ev.kanji && ev.name) AccessibilityInfo.announceForAccessibility(kumikoCopy.crestClosed(ev.name, ev.kanji))
        } else if (ev.type === 'align') {
          cue('place', 0.9 * vol)
          haptic('settle')
        } else if (ev.type === 'turn') {
          cue('tap', 0.85 * vol)
          if (!ev.hinted && kin.effectiveCalm < TICK_CALM_LIMIT) haptic('tick')
        }
      }
    },
    [calm, cue, haptic],
  )

  const commit = useCallback(
    (rawNext: KumikoState, defer = true, seatDelayMs = 0) => {
      const { state: clean, events } = takeEvents(rawNext)
      liveRef.current = clean
      setState(clean)
      // The night's one offer is recorded the moment it's made, and saved with
      // this turn; only its appearance waits for the piece to seat. A quicker
      // next turn shows it at once rather than losing it.
      if (handoffPendingRef.current && seatTimerRef.current) {
        handoffPendingRef.current = false
        setHandoffOpen(true)
        chromeOpacity.set(withTiming(1, { duration: 360 }))
      }
      if (events.some((e) => e.type === 'handoff')) {
        offeredNight.current = nightKey(new Date())
        handoffPendingRef.current = true
      }

      const primary = events.find((e) => e.type !== 'handoff')
      if (primary?.tileIndex !== undefined) setLastTurnTile(primary.tileIndex)

      const nextActive = clean.bands[0]!
      const finishSeat = () => {
        setSettledBand(nextActive)
        if (primary?.closedStrands && primary.closedStrands.length > 0) {
          setSweepingStrands(new Set(primary.closedStrands))
          setSweepKey((k) => k + 1)
        } else if (primary?.type === 'turn' || primary?.type === 'align') {
          setSweepingStrands(new Set())
        }
        playFeedback(events, clean.pacing)
        if (handoffPendingRef.current) {
          handoffPendingRef.current = false
          setHandoffOpen(true)
          chromeOpacity.set(withTiming(1, { duration: 360 }))
        }
      }

      if (seatTimerRef.current) clearTimeout(seatTimerRef.current)
      if (seatDelayMs > 0 && !reduced) {
        seatTimerRef.current = setTimeout(finishSeat, seatDelayMs)
      } else {
        finishSeat()
      }

      setSaved(
        { state: clean, discoveredCrests: clean.discoveredCrests, offeredNight: offeredNight.current },
        { defer },
      )
    },
    [chromeOpacity, playFeedback, reduced, setSaved],
  )

  const handleTurn = useCallback(
    (index: number) => {
      const cur = liveRef.current
      const band = cur.bands[0]!
      if (!enabled) return
      const tile = band.tiles[index]
      if (!tile) return
      const now = performance.now()
      const clock = activeClock.current
      const activeMs = clock.total + (clock.since === null ? 0 : now - clock.since)
      const next = tapTile(cur, band.id, tile.r, tile.c, readNightContext(), activeMs)
      if (next === cur) return
      const seatMs = Math.min(210, Math.round(kumikoKinetics(next.pacing, calm).rotateMs * 0.72))
      touchChrome()
      commit(next, true, seatMs)
    },
    [calm, commit, enabled, readNightContext, touchChrome],
  )

  const handleHint = useCallback(() => {
    if (!enabled) return
    const now = performance.now()
    if (now < hintLockUntilRef.current) return

    const cur = liveRef.current
    // A solved panel is holding before what comes next (a room's review, the
    // night's end): Hint waits for it rather than skipping past.
    if (cur.bands[0]?.solved) return
    const ctx = readNightContext()
    const clock = activeClock.current
    const activeMs = clock.total + (clock.since === null ? 0 : now - clock.since)
    const next = hintTile(cur, ctx, activeMs)
    if (next === cur) return

    const hintEvent = next.events.find((e) => e.hinted)
    const rotMs = kumikoKinetics(next.pacing, calm).rotateMs
    hintLockUntilRef.current = now + Math.max(240, rotMs + 60)

    if (hintEvent?.tileIndex !== undefined) {
      setHintedTileIndex(hintEvent.tileIndex)
      if (hintFlashTimerRef.current) clearTimeout(hintFlashTimerRef.current)
      hintFlashTimerRef.current = setTimeout(() => setHintedTileIndex(null), rotMs + 140)
    }

    touchChrome()
    commit(next, true, Math.min(210, Math.round(rotMs * 0.72)))
  }, [calm, commit, enabled, readNightContext, touchChrome])

  const advance = useCallback(() => {
    const cur = liveRef.current
    const band = cur.bands[0]
    if (!band?.solved) return
    const next = advancePattern(cur, band.id, readNightContext())
    if (next !== cur) {
      setSweepingStrands(new Set())
      commit(next, false, 0)
    }
  }, [commit, readNightContext])

  // Brief celebratory brass sweep & hold once solved, then glide smoothly as one loom.
  // A crest finishes its room: the camera pulls back to show the room first. The night's
  // last crest finishes tonight's weave instead. Reopening any tile during the hold cancels this.
  useEffect(() => {
    if (!enabled || !settledBand.solved || settledBand.id !== activeBand.id) return
    const delay = activeBand.crestDiscovered ? CREST_HOLD_MS : KNOT_HOLD_MS
    const id = setTimeout(() => {
      const cur = liveRef.current
      const band = cur.bands[0]
      if (band?.id !== activeBand.id || !band.solved) return
      if (finishesNight(cur)) {
        setNightDone(true)
        setShowingCloth(true)
        chromeOpacity.set(withTiming(1, { duration: 480 }))
        AccessibilityInfo.announceForAccessibility(kumikoCopy.nightDone)
        return
      }
      if (band.crestId && !reduced) {
        setReviewRoom(band.room)
        return
      }
      advance()
    }, delay)
    return () => clearTimeout(id)
  }, [activeBand.id, activeBand.crestDiscovered, settledBand.id, settledBand.solved, enabled, reduced, advance, chromeOpacity])

  // The review waits while Pause or a sheet covers the board, and runs again when it's seen.
  useEffect(() => {
    if (reviewRoom === null || !visible) return
    const id = setTimeout(() => {
      setReviewRoom(null)
      advance()
    }, ROOM_REVIEW_MS)
    return () => clearTimeout(id)
  }, [reviewRoom, advance, visible])

  const keepWeaving = useCallback(() => {
    setNightDone(false)
    setShowingCloth(false)
    liveRef.current = extendNight(liveRef.current)
    advance()
  }, [advance])

  const handleNewGame = useCallback(() => {
    activeClock.current.total = 0
    if (activeClock.current.since !== null) activeClock.current.since = performance.now()
    setHandoffOpen(false)
    setShowingCloth(false)
    setReviewRoom(null)
    setNightDone(false)
    setSweepingStrands(new Set())
    setHintedTileIndex(null)
    const fresh = createKumiko({
      seed: (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0,
      context: readNightContext(),
      discoveredCrests: liveRef.current.discoveredCrests,
    })
    commit(fresh, false, 0)
  }, [commit, readNightContext])

  /**
   * Sleep timer / Put phone down: arm sound timer, reveal Tonight's weave pullback
   * if panels were woven tonight, then settle softly into pure `#000000` OLED rest.
   */
  const acceptRest = useCallback(
    (timerMinutes?: number) => {
      feel('commit')
      const now = new Date()
      const st = useSettings.getState()
      const soundSt = useSound.getState()
      st.set({ bedtimeNudgeNight: nightKey(now), lastLightsOutNight: nightKey(now) })
      st.recordSleep('lightsOut', now)

      // Resting ends the wind-down, so the screen can sleep (its wake lock
      // goes with it); what's playing keeps the moment it fades.
      useSession.getState().dismiss()
      if (typeof timerMinutes === 'number' && timerMinutes > 0) {
        if (soundSt.playing) {
          soundSt.setTimer(timerMinutes)
        } else {
          soundSt.playPreset(
            fallbackFreePreset(st.sessionPreset ?? 'theta-rain', isAppUnlocked()),
            timerMinutes,
          )
        }
      }

      setHandoffOpen(false)
      // A turn's pending "bring the controls back" must not undo this.
      if (chromeTimerRef.current) clearTimeout(chromeTimerRef.current)
      chromeTimerRef.current = null
      chromeOpacity.set(withTiming(0, { duration: 480 }))

      const hasCloth = liveRef.current.recentBands.length >= 2 && !reduced
      if (hasCloth) {
        setShowingCloth(true)
        if (clothTimerRef.current) clearTimeout(clothTimerRef.current)
        clothTimerRef.current = setTimeout(() => {
          commit(respondToHandoff(liveRef.current, 'rest', readNightContext()), false, 0)
        }, CLOTH_PREVIEW_MS)
      } else {
        commit(respondToHandoff(liveRef.current, 'rest', readNightContext()), false, 0)
      }
    },
    [chromeOpacity, commit, readNightContext, reduced],
  )

  const chooseSlower = useCallback(() => {
    setHandoffOpen(false)
    commit(respondToHandoff(liveRef.current, 'slower', readNightContext()), false, 0)
  }, [commit, readNightContext])

  const wakeFromRest = useCallback(() => {
    if (clothTimerRef.current) clearTimeout(clothTimerRef.current)
    setShowingCloth(false)
    chromeOpacity.set(withTiming(1, { duration: 400 }))
    commit(wakeKumiko(liveRef.current), false, 0)
  }, [chromeOpacity, commit])

  const stopAt = useSound((s) => s.stopAt)
  const profile = useSettings((s) => s.profile)
  const sessionMinutes = useSettings((s) => s.sessionMinutes)
  const choices = useMemo(
    () => pickTimerChoices(profile ? profileWindDownMinutes(profile) : sessionMinutes || 30),
    [profile, sessionMinutes],
  )
  const remainingMins =
    stopAt !== null && stopAt > Date.now() ? Math.max(1, Math.ceil((stopAt - Date.now()) / 60_000)) : null

  // Kumiko's own room over GameShell's shared backdrop: black, with one still lamp
  // of the playing sound's colour behind the panel you're weaving. Each crest
  // opens a new room named for it, and the lamp turns to another of the sound's colours.
  const room = activeBand.room
  const progress = nightProgress(state)
  const lampColor = [palette.mid, palette.horizon, palette.canopy][room % 3]!
  const roomCrest = crestById(activeBand.roomCrest ?? null)
  const immersive = useMemo(
    () => ({
      chromeOpacity,
      backdrop: () => (
        <KumikoRoom color={lampColor} crest={roomCrest ? { kanji: roomCrest.kanji, name: roomCrest.name } : null} />
      ),
    }),
    [chromeOpacity, lampColor, roomCrest],
  )

  const restVeilStyle = useAnimatedStyle(() => ({ opacity: restVeil.get() }))
  const restNoteStyle = useAnimatedStyle(() => ({ opacity: restNoteOpacity.get() }))
  const hintChromeStyle = useAnimatedStyle(() => ({ opacity: chromeOpacity.get() }))

  return (
    <GameShell
      gameId="kumiko"
      hadSave={hadSave}
      hideBest
      paused={paused}
      onPauseChange={(p) => {
        setPaused(p)
        if (p) flushSave()
      }}
      onNewGame={handleNewGame}
      onExit={() => {
        flushSave()
        onExit()
      }}
      readyHint={kumikoCopy.doorHint}
      immersive={immersive}
    >
      <View style={styles.stage}>
        <KumikoBoard
          activeBand={activeBand}
          settledBand={settledBand.id === activeBand.id ? settledBand : activeBand}
          upcomingBand={upcomingBand}
          recentBands={recentBands}
          lastTurnTile={lastTurnTile}
          sweepKey={sweepKey}
          sweepingStrands={sweepingStrands}
          hintedTileIndex={hintedTileIndex}
          shojiColor={shojiColor}
          calmness={kinetics.effectiveCalm}
          glideMs={kinetics.glideMs}
          reduced={reduced}
          enabled={enabled}
          showingCloth={showingCloth}
          reviewRoom={reviewRoom}
          onTurn={handleTurn}
        />

        {/* How far through the room: a mark a panel, the crest last. */}
        {!state.resting && !showingCloth ? (
          <RoomMarks
            step={reviewRoom !== null ? progress.length + 1 : progress.step}
            length={progress.length}
            done={color.ink3}
            todo={color.ink4}
            current={color.ink2}
          />
        ) : null}

        {/* Tonight's weave is finished: the whole cloth shows, and it waits for a choice. */}
        {nightDone && !state.resting ? (
          <View style={styles.handoffWrap}>
            <GlassSurface variant="card" radius={18} style={styles.handoffCard}>
              <Text style={[styles.handoffTitle, { color: color.ink }]}>{kumikoCopy.nightDone}</Text>
              <View style={styles.handoffActions}>
                <Pressable
                  onPress={() => {
                    setNightDone(false)
                    acceptRest()
                  }}
                  style={styles.pillPress}
                >
                  <GlassSurface variant="pill" radius={12} tint={GLASS_TINT.suggested} style={styles.pill}>
                    <Text style={[styles.pillText, { color: color.ink }]}>{kumikoCopy.putPhoneDown}</Text>
                  </GlassSurface>
                </Pressable>
                <Pressable onPress={keepWeaving} style={styles.pillPress}>
                  <GlassSurface variant="pill" radius={12} style={styles.pill}>
                    <Text style={[styles.pillText, { color: color.ink2 }]}>{kumikoCopy.keepWeaving}</Text>
                  </GlassSurface>
                </Pressable>
              </View>
            </GlassSurface>
          </View>
        ) : null}

        {/* Quiet once-per-night Liquid Glass sleep-timer handoff strip */}
        {handoffOpen && !state.resting ? (
          <View style={styles.handoffWrap}>
            <GlassSurface variant="card" radius={18} style={styles.handoffCard}>
              <Text style={[styles.handoffTitle, { color: color.ink }]}>
                {remainingMins !== null ? kumikoCopy.handoffWithTimer(remainingMins) : kumikoCopy.handoffTitle}
              </Text>
              <View style={styles.handoffActions}>
                {remainingMins !== null ? (
                  <>
                    <Pressable onPress={() => acceptRest()} style={styles.pillPress}>
                      <GlassSurface variant="pill" radius={12} tint={GLASS_TINT.suggested} style={styles.pill}>
                        <Text style={[styles.pillText, { color: color.ink }]}>{kumikoCopy.putPhoneDown}</Text>
                      </GlassSurface>
                    </Pressable>
                    <Pressable onPress={chooseSlower} style={styles.pillPress}>
                      <GlassSurface variant="pill" radius={12} style={styles.pill}>
                        <Text style={[styles.pillText, { color: color.ink2 }]}>{kumikoCopy.slowerPace}</Text>
                      </GlassSurface>
                    </Pressable>
                  </>
                ) : (
                  <>
                    <Pressable onPress={() => acceptRest(choices.primary)} style={styles.pillPress}>
                      <GlassSurface variant="pill" radius={12} tint={GLASS_TINT.suggested} style={styles.pill}>
                        <Text style={[styles.pillText, { color: color.ink }]}>
                          {kumikoCopy.sleepTimerPill(choices.primary)}
                        </Text>
                      </GlassSurface>
                    </Pressable>
                    {choices.others.map((m) => (
                      <Pressable key={m} onPress={() => acceptRest(m)} style={styles.pillPress}>
                        <GlassSurface variant="pill" radius={12} style={styles.pillCompact}>
                          <Text style={[styles.pillText, { color: color.ink2 }]}>{kumikoCopy.shortMin(m)}</Text>
                        </GlassSurface>
                      </Pressable>
                    ))}
                    <Pressable onPress={chooseSlower} style={styles.pillPress}>
                      <GlassSurface variant="pill" radius={12} style={styles.pillCompact}>
                        <Text style={[styles.pillText, { color: color.ink3 }]}>{kumikoCopy.slowerPace}</Text>
                      </GlassSurface>
                    </Pressable>
                  </>
                )}
              </View>
            </GlassSurface>
          </View>
        ) : null}

        {/* Quiet 44pt Liquid Glass Hint button at bottom right (1 quarter-turn per tap) */}
        {!handoffOpen && !state.resting && !showingCloth ? (
          <Animated.View style={[styles.hintWrap, hintChromeStyle]}>
            <GlassSurface variant="chrome" radius={22} style={styles.hintGlass}>
              <IconButton label={kumikoCopy.hint} onPress={handleHint} style={styles.hintBtn}>
                <Lightbulb size={18} strokeWidth={1.65} color={color.ink2} />
              </IconButton>
            </GlassSurface>
          </Animated.View>
        ) : null}

        {/* Pure `#000000` OLED fade-to-black rest veil while audio keeps playing */}
        <Animated.View
          pointerEvents={state.resting ? 'auto' : 'none'}
          style={[StyleSheet.absoluteFill, styles.restVeil, restVeilStyle]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Wake Kumiko"
            style={styles.restTouch}
            onPress={wakeFromRest}
          >
            <Animated.View style={[styles.restNote, restNoteStyle]}>
              <Lock size={14} color={color.ink3} />
              <Text style={[styles.restText, { color: color.ink3 }]}>{kumikoCopy.restNote}</Text>
            </Animated.View>
          </Pressable>
        </Animated.View>
      </View>
    </GameShell>
  )
}

/**
 * The room's marks, low in the middle: one a panel, filled as they're woven,
 * the crest's a small diamond at the end. Seeing the end is what makes a
 * room something you finish.
 */
function RoomMarks({ step, length, done, todo, current }: { step: number; length: number; done: string; todo: string; current: string }) {
  return (
    <View
      pointerEvents="none"
      accessible
      accessibilityLabel={kumikoCopy.roomMarks(Math.min(step, length), length)}
      style={styles.marks}
    >
      {Array.from({ length }, (_, i) => {
        const n = i + 1
        const tint = n < step ? done : n === step ? current : todo
        const crest = n === length
        return (
          <View
            key={i}
            style={[
              crest ? styles.markCrest : styles.mark,
              n < step ? { backgroundColor: tint } : { borderColor: tint, borderWidth: 1 },
            ]}
          />
        )
      })}
    </View>
  )
}

/**
 * A dark room lit by one soft lamp behind the loom, in the playing sound's
 * colour. Still; when the colour changes (a new room) the lamps crossfade.
 * A room opened by a crest carries its name: the kanji, written large and
 * faint in the lamp's light above the weave for as long as you're in the
 * room, and its English name underneath for a moment as you arrive.
 */
function KumikoRoom({ color, crest }: { color: string; crest: { kanji: string; name: string } | null }) {
  const { color: tokens } = useTokenColors()
  const chars = crest ? [...crest.kanji] : []
  const size = chars.length > 2 ? 58 : 68
  return (
    <RoomLamp color={color}>
      {crest ? (
        <Animated.View
          key={`${crest.kanji}${color}`}
          entering={FadeIn.delay(500).duration(2400)}
          exiting={FadeOut.duration(1600)}
          style={styles.roomName}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
        >
          <View style={styles.roomKanji}>
            {chars.map((ch, i) => (
              <Text key={i} allowFontScaling={false} style={{ color, fontSize: size, lineHeight: size * 1.08, fontWeight: '300' }}>
                {ch}
              </Text>
            ))}
          </View>
          <RoomCaption name={crest.name} color={tokens.ink3} />
        </Animated.View>
      ) : null}
    </RoomLamp>
  )
}

const styles = StyleSheet.create({
  marks: {
    position: 'absolute',
    bottom: 26,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  mark: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  markCrest: {
    width: 7,
    height: 7,
    transform: [{ rotate: '45deg' }],
  },
  roomName: {
    position: 'absolute',
    top: '11%',
    left: 0,
    right: 0,
    alignItems: 'center',
    gap: 12,
  },
  roomKanji: {
    alignItems: 'center',
    opacity: 0.16,
  },
  stage: {
    flex: 1,
    width: '100%',
  },
  handoffWrap: {
    position: 'absolute',
    top: 8,
    left: 4,
    right: 4,
    alignItems: 'center',
    zIndex: 8,
  },
  handoffCard: {
    width: '100%',
    maxWidth: 380,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  },
  handoffTitle: {
    fontSize: 14,
    fontWeight: '500',
    lineHeight: 19,
  },
  handoffActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  pillPress: {
    alignSelf: 'flex-start',
  },
  pill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  pillCompact: {
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  pillText: {
    fontSize: 13,
    fontWeight: '500',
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
  restVeil: {
    backgroundColor: '#000000',
    zIndex: 12,
  },
  restTouch: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  restNote: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  restText: {
    flexShrink: 1,
    fontSize: 14,
    fontWeight: '400',
    textAlign: 'center',
  },
})
