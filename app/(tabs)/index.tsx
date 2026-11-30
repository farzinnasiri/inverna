import { useEffect, useRef, useState, type ComponentRef } from 'react'
import { Platform, StyleSheet, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native'
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { ScrollView as GestureScrollView } from 'react-native-gesture-handler'
import { useIsFocused, useRouter } from 'expo-router'
import { canPlayGame } from '@/core/access'
import { PIN_LIMIT, type PageSlot } from '@/core/games/arrange'
import { gameMeta, type GameId } from '@/core/games/catalog'
import { latestBest, formatBestCompact } from '@/core/highscores'
import { eveningState } from '@/core/evening'
import { nightKey, overrideActive } from '@/core/night'
import { sessionEnd, sessionProgress } from '@/core/session'
import { feel } from '@/ui/feel'
import { play as copy } from '@/ui/copy'
import { FRAME_MAX_WIDTH, Sheet } from '@/ui/rn/controls'
import { IslandBreath, useBreathInvite, useIslandBreath, WaveLift } from '@/ui/rn/IslandBreath'
import { tabBarClearance, useReducedMotion, useResponsiveLayout } from '@/ui/rn/hooks'
import { EASE_OUT, Rise } from '@/ui/rn/motion'
import { GamePeek } from '@/ui/rn/play/GamePeek'
import { GameTile, TileFace, type Rect } from '@/ui/rn/play/GameTile'
import { clock12, heroFor } from '@/ui/rn/play/hero'
import { DOTS_H, PageDots } from '@/ui/rn/play/PageDots'
import { HERO_MIN, PlayHero, SOUND_ROW_H } from '@/ui/rn/play/PlayHero'
import { useGameOrder } from '@/ui/rn/play/useGameOrder'
import { usePlayOffers } from '@/ui/rn/play/usePlayOffers'
import { WIND_H, WindDownBar } from '@/ui/rn/play/WindDownBar'
import { TimerSheet } from '@/ui/rn/TimerSheet'
import { TonightSheet } from '@/ui/rn/TonightSheet'
import { useHighScores } from '@/ui/state/highscores'
import { useNav } from '@/ui/state/nav'
import { useSession } from '@/ui/state/session'
import { useCurrentSchedule, useSettings } from '@/ui/state/settings'
import { resolveTimer, UNTIL_LIGHTS_OUT, useAmbientToggle, useSound } from '@/ui/state/sound'
import { useIsUnlocked } from '@/ui/state/unlock'
import { endWindDown, nextWindDownLength, startWindDown } from '@/ui/windDown'

/** The wind-down's default once it's already bedtime or later, in minutes. */
const LATE_WIND_DOWN = 15

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const ARRIVE_DOCK = { distance: 14, scaleFrom: 0.98, duration: 420 } as const
const PAGE_ROWS = 3

export default function HomeScreen() {
  const router = useRouter()
  const { height, width, insets, isCompact, isLarge, sideMargin } = useResponsiveLayout()
  const reduced = useReducedMotion()

  const onboarded = useSettings((s) => s.onboarded)
  const name = useSettings((s) => s.userName)
  const lastGame = useSettings((s) => s.lastGame)
  const lastLightsOutNight = useSettings((s) => s.lastLightsOutNight)
  const tonightBedtime = useSettings((s) => s.tonightBedtime)
  const bedtimeDefault = useSettings((s) => s.bedtimeDefault)
  const windDownMinutes = useSettings((s) => s.sessionMinutes)
  const playNudged = useSettings((s) => s.playNudged)
  const setSettings = useSettings((s) => s.set)

  const session = useSession((s) => s.session)
  const highScores = useHighScores((s) => s.table)

  const [now, setNow] = useState(() => new Date())
  const [gridW, setGridW] = useState(0)
  /** The pager's top in the frame, so its tiles know where they are for the breath's wave. */
  const [gridY, setGridY] = useState(0)
  const [viewportH, setViewportH] = useState(0)
  const [tonightOpen, setTonightOpen] = useState(false)
  /** The game being peeked at (press and hold a tile). */
  const [peek, setPeek] = useState<GameId | null>(null)
  const peekMeta = peek ? gameMeta(peek) : null
  /** A pinned game being moved on the first page: the pages hold still meanwhile. */
  const [dragging, setDragging] = useState<GameId | null>(null)
  const [pageIdx, setPageIdx] = useState(0)
  const schedule = useCurrentSchedule(now)
  const ambient = useAmbientToggle()
  const unlocked = useIsUnlocked()

  // Re-read the clock the moment a wind down starts or ends, not at the next tick.
  // Only while Play is the tab on screen; coming back reads it at once.
  const clockFocused = useIsFocused()
  useEffect(() => {
    if (!clockFocused) return
    setNow(new Date())
    const id = setInterval(() => setNow(new Date()), session ? 10_000 : 30_000)
    return () => clearInterval(id)
  }, [session, clockFocused])

  // Bedtime is the pivot: what Play says depends on where tonight stands.
  const evening = eveningState(schedule, now, session?.startedAt ?? null)
  const sleptTonight = lastLightsOutNight === nightKey(now)
  const askingPastBedtime = evening.kind === 'past' && !sleptTonight
  // Already at or past bedtime: a shorter wind-down by default, so it never
  // stretches a late night. A length they pick now holds for tonight only.
  const lateNight = evening.kind === 'past' || evening.kind === 'asleepRange'
  const [lengthTonight, setLengthTonight] = useState<{ night: string; minutes: number } | null>(null)
  const pickedTonight = lengthTonight?.night === nightKey(now) ? lengthTonight.minutes : null
  const windLength = pickedTonight ?? (lateNight ? Math.min(LATE_WIND_DOWN, windDownMinutes) : windDownMinutes)
  const changeWindLength = () => {
    feel('tick')
    const next = nextWindDownLength(windLength)
    if (lateNight) setLengthTonight({ night: nightKey(now), minutes: next })
    else setSettings({ sessionMinutes: next })
  }
  const hero = heroFor({
    evening,
    now,
    name,
    sleptTonight,
    movedTonight: overrideActive(tonightBedtime, now) && !session,
    bedtimeDefault,
  })

  // The sound timer, opened from the button beside the sound.
  const [timerOpen, setTimerOpen] = useState(false)
  usePlayOffers(now, timerOpen)

  const { placed, pageCount, picks, livePins } = useGameOrder(now, unlocked)

  const launchGame = (id: GameId) => {
    if (!canPlayGame(id, unlocked)) {
      feel('tick')
      useNav.getState().openPaywall('game', gameMeta(id).name)
      return
    }
    const st = useSettings.getState()
    setSettings({
      lastGame: id,
      plays: { ...st.plays, [id]: (st.plays[id] ?? 0) + 1 },
    })
    router.push(`/game/${id}`)
  }

  // Pinning: the game flies to the first page (its tile springs there, past
  // the edge if you're on another page) and the first dot swells as it lands.
  const dotPulse = useSharedValue(0)
  const pin = (id: GameId) => {
    if (livePins.includes(id) || livePins.length >= PIN_LIMIT) return
    setSettings({ pinnedGames: [...livePins, id] })
    setTimeout(
      () => {
        feel('settle')
        if (!reduced)
          dotPulse.set(withSequence(withTiming(1, { duration: 160, easing: EASE_OUT }), withTiming(0, { duration: 420, easing: EASE_OUT })))
      },
      reduced ? 0 : 260,
    )
  }
  const unpin = (id: GameId) => setSettings({ pinnedGames: livePins.filter((p) => p !== id) })
  /** While dragging: the held pin takes slot `to` among the pins. */
  const movePin = (id: GameId, to: number) => {
    const from = livePins.indexOf(id)
    if (from < 0 || from === to) return
    const next = livePins.filter((p) => p !== id)
    next.splice(clamp(to, 0, next.length), 0, id)
    feel('tick')
    setSettings({ pinnedGames: next })
  }

  const stopAt = useSound((s) => s.stopAt)
  const soundTimerChoice = useSound((s) => s.timer)
  const sleepTimer = useSettings((s) => s.sleepTimer)

  // Sized to fit one screen: Wind down sits above the tab bar, the pages of
  // games take the height they want (up to a comfortable size), and the hero
  // takes whatever is left, its content centred so changing text never moves
  // the games. It still scrolls with a little give, like the other tabs.
  const sectionGap = isCompact ? 10 : 14
  const tileGap = isCompact ? 8 : 10
  const bottomReserve = tabBarClearance(insets.bottom)
  const preferredRow = isCompact ? 84 : isLarge ? 128 : 118
  // From the scroll view's real height once it's measured (see Sounds).
  const frameAvail = (viewportH > 0 ? viewportH : height) - insets.top - bottomReserve
  const fitRow = Math.floor(
    (frameAvail - HERO_MIN - SOUND_ROW_H - 14 - DOTS_H - WIND_H - sectionGap * 3 - tileGap * (PAGE_ROWS - 1)) / PAGE_ROWS,
  )
  const rowH = clamp(fitRow, 68, preferredRow)
  const gridH = rowH * PAGE_ROWS + tileGap * (PAGE_ROWS - 1)
  const colW = gridW > 0 ? Math.floor((gridW - tileGap) / 2) : 160
  // Pages bleed to the screen's edges, like Sounds, so a page slides in from the edge.
  const pagerBleed = gridW > 0 ? Math.max(0, (width - gridW) / 2) : sideMargin
  const pageStride = gridW + pagerBleed * 2
  const gridX = gridW > 0 ? (width - gridW) / 2 : sideMargin
  const rectOf = (s: PageSlot): Rect => ({
    x: s.page * pageStride + pagerBleed + (s.wide ? 0 : s.col * (colW + tileGap)),
    y: s.row * (rowH + tileGap),
    w: s.wide ? gridW : colW,
    h: rowH,
  })
  const pinCenters = livePins.map((id) => {
    const r = rectOf(placed.find((p) => p.id === id)!)
    return { x: r.x + r.w / 2, y: r.y + r.h / 2 }
  })

  // Pull past the top to breathe in, hold, let go (IslandBreath).
  const breath = useIslandBreath(insets.top)
  useBreathInvite(breath, clockFocused)

  // The pages scroll like Sounds: a page at a time, with dots under them.
  const pagerRef = useRef<ComponentRef<typeof GestureScrollView>>(null)
  const onPagerScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (pageStride <= 0) return
    const idx = clamp(Math.round(e.nativeEvent.contentOffset.x / pageStride), 0, pageCount - 1)
    if (idx !== pageIdx) setPageIdx(idx)
  }
  const goToPage = (idx: number) => {
    setPageIdx(idx)
    if (pageStride > 0) pagerRef.current?.scrollTo({ x: idx * pageStride, animated: true })
  }

  // The first time Play appears, the pages lean a little to show there's more
  // to the side, and settle back. Never felt, never said.
  const nudge = useSharedValue(0)
  useEffect(() => {
    if (playNudged || !onboarded || !clockFocused || gridW === 0) return
    const t = setTimeout(() => {
      setSettings({ playNudged: true })
      if (reduced) return
      nudge.set(
        withSequence(
          withTiming(-Math.round(colW * 0.32), {
            duration: 460,
            easing: Easing.bezier(0.33, 0, 0.2, 1),
          }),
          withSpring(0, {
            damping: 16,
            stiffness: 120,
            mass: 1,
            reduceMotion: ReduceMotion.System,
          }),
        ),
      )
    }, 1500)
    return () => clearTimeout(t)
  }, [playNudged, onboarded, clockFocused, gridW, colW, reduced, nudge, setSettings])
  const nudgeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: nudge.get() }],
  }))

  // The wind-down's own line while it runs: when lights out is, and how far along.
  const lightsOut = session ? new Date(sessionEnd(session)) : null
  const windProgress = session ? sessionProgress(session, now.getTime()) : 0

  return (
    <View style={styles.root}>
      <Animated.ScrollView
        onScroll={breath.onScroll}
        scrollEventThrottle={16}
        style={styles.scroll}
        scrollEnabled={dragging === null}
        onLayout={(e: LayoutChangeEvent) => {
          const h = Math.round(e.nativeEvent.layout.height)
          if (h > 0 && Math.abs(h - viewportH) > 1) setViewportH(h)
        }}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustsScrollIndicatorInsets={false}
        alwaysBounceVertical
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.content,
          {
            paddingHorizontal: sideMargin,
            paddingTop: insets.top,
            paddingBottom: bottomReserve,
          },
        ]}
      >
        <View style={[styles.frame, { gap: sectionGap }]}>
          <PlayHero
            hero={hero}
            evening={evening}
            now={now}
            running={Boolean(session)}
            askingPastBedtime={askingPastBedtime}
            insetTop={insets.top}
            sideMargin={sideMargin}
            width={width}
            isCompact={isCompact}
            reduced={reduced}
            onBedtime={() => setTonightOpen(true)}
            onUnplug={() => startWindDown(windLength)}
            onTimer={() => setTimerOpen(true)}
          />

          {/* The games, a page at a time. */}
          <View
            onLayout={(e: LayoutChangeEvent) => {
              const w = Math.floor(e.nativeEvent.layout.width)
              if (w > 0 && w !== gridW) setGridW(w)
              const y = Math.round(e.nativeEvent.layout.y)
              if (y !== gridY) setGridY(y)
            }}
            style={{ height: gridH + DOTS_H }}
          >
            <GestureScrollView
              ref={pagerRef}
              horizontal
              pagingEnabled
              scrollEnabled={dragging === null}
              showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={onPagerScrollEnd}
              scrollEventThrottle={32}
              style={{
                marginHorizontal: -pagerBleed,
                height: gridH,
              }}
              contentContainerStyle={{
                width: pageStride * pageCount,
                height: gridH,
                flexDirection: 'row',
              }}
            >
              {/* An empty view per page, for paging to stop at: the web snaps to children. */}
              {Array.from({ length: pageCount }, (_, i) => (
                <View key={i} style={{ width: pageStride, height: gridH }} />
              ))}
              {/* All the games, on one layer over the pages (last, so it's on top): they move between pages by themselves. */}
              <Animated.View
                style={[
                  styles.layer,
                  // On the web each child sits in a wrapper after the pages, so the layer reaches back to the start.
                  { width: pageStride * pageCount, height: gridH, left: Platform.OS === 'web' ? -pageStride * pageCount : 0 },
                  nudgeStyle,
                ]}
              >
                {gridW > 0
                  ? placed.map((p) => {
                      const game = gameMeta(p.id)
                      const rect = rectOf(p)
                      const locked = !canPlayGame(p.id, unlocked)
                      const pinIndex = livePins.indexOf(p.id)
                      const draggable = pinIndex >= 0 && livePins.length > 1
                      const best =
                        !locked && p.id !== 'pond' && p.id !== 'kumiko' ? formatBestCompact(p.id, latestBest(highScores, p.id)) : null
                      const isPick = picks.has(p.id)
                      return (
                        <GameTile
                          key={p.id}
                          rect={rect}
                          page={p.page}
                          screenX={gridX + (p.wide ? 0 : p.col * (colW + tileGap))}
                          screenY={insets.top + gridY + rect.y}
                          draggable={draggable}
                          pinCenters={pinCenters}
                          pinIndex={pinIndex}
                          reduced={reduced}
                          arriveDelay={85 + p.row * 46 + p.col * 18}
                          onPress={() => launchGame(p.id)}
                          onPeek={() => {
                            feel('settle')
                            setPeek(p.id)
                          }}
                          onLift={() => {
                            feel('settle')
                            setDragging(p.id)
                          }}
                          onMoveTo={(to) => movePin(p.id, to)}
                          onDrop={(still) => {
                            setDragging(null)
                            if (still) setPeek(p.id)
                            else feel('settle')
                          }}
                          accessibilityLabel={`${game.name}${locked ? ', locked' : ''}${best ? `, best ${best}` : ''}${isPick ? `, ${copy.pickLabel}` : ''}${pinIndex >= 0 ? `, ${copy.pinnedLabel}` : ''}`}
                        >
                          <TileFace
                            id={p.id}
                            wide={p.wide}
                            rowH={rowH}
                            locked={locked}
                            pick={isPick}
                            best={best}
                            lead={p.page === 0 && p.row === 0}
                            lastPlayed={!locked && lastGame === p.id}
                          />
                        </GameTile>
                      )
                    })
                  : null}
              </Animated.View>
            </GestureScrollView>
            <PageDots count={pageCount} active={pageIdx} pulse={dotPulse} onPick={goToPage} />
          </View>

          {/* Wind down, in thumb reach: one tap starts it at the length shown. */}
          <WaveLift baseX={0} baseY={insets.top} amount={0.8}>
            <Rise {...ARRIVE_DOCK} delay={310} reduced={reduced}>
              <WindDownBar
                running={Boolean(session)}
                minutes={windLength}
                lightsOut={lightsOut ? clock12(lightsOut) : ''}
                progress={windProgress}
                reduced={reduced}
                onStart={() => startWindDown(windLength)}
                onEnd={endWindDown}
                onLength={changeWindLength}
              />
            </Rise>
          </WaveLift>
        </View>
      </Animated.ScrollView>
      <IslandBreath breath={breath} />
      <TonightSheet open={tonightOpen} onClose={() => setTonightOpen(false)} />
      <TimerSheet
        open={timerOpen}
        onClose={() => setTimerOpen(false)}
        value={ambient.playing ? soundTimerChoice : sleepTimer}
        endClock={clock12(new Date(Date.now() + resolveTimer(UNTIL_LIGHTS_OUT) * 60_000))}
        fadingAt={ambient.playing && stopAt ? clock12(new Date(stopAt)) : null}
        onSelect={(m) => {
          setSettings({ sleepTimer: m })
          useSound.getState().setTimer(m)
        }}
      />

      {/* Press and hold a tile: what the game is, how you've done, a way in, and pinning. */}
      <Sheet open={peek !== null} onClose={() => setPeek(null)} label={peekMeta?.name ?? ''}>
        {peekMeta ? (
          <GamePeek
            id={peekMeta.id}
            pick={picks.has(peekMeta.id)}
            locked={!canPlayGame(peekMeta.id, unlocked)}
            pinned={livePins.includes(peekMeta.id)}
            pinsFull={livePins.length >= PIN_LIMIT}
            onPlay={() => {
              const id = peekMeta.id
              setPeek(null)
              launchGame(id)
            }}
            onPin={() => {
              const id = peekMeta.id
              setPeek(null)
              if (livePins.includes(id)) unpin(id)
              else pin(id)
            }}
          />
        ) : null}
      </Sheet>
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    // The backdrop is drawn once behind all tabs (app/(tabs)/_layout.tsx).
    backgroundColor: 'transparent',
  },
  scroll: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    alignItems: 'center',
  },
  frame: {
    flex: 1,
    width: '100%',
    maxWidth: FRAME_MAX_WIDTH,
  },
  fill: {
    flex: 1,
  },
  layer: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
})
