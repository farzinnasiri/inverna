import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react'
import { TabPane } from '@/ui/rn/TabPane'
import { AppState, Platform, Pressable, StyleSheet, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native'
import { Text } from '@/ui/rn/Text'
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { ScrollView as GestureScrollView } from 'react-native-gesture-handler'
import { useIsFocused } from 'expo-router'
import { allowedTimer, canPlayGame, canUseManualLight } from '@/core/access'
import { PAGE_COLUMNS, PAGE_ROWS, PIN_LIMIT, type PageSlot } from '@/core/games/arrange'
import { gameMeta, type GameId } from '@/core/games/catalog'
import { eveningState } from '@/core/evening'
import { nightKey, overrideActive } from '@/core/night'
import { sessionEnd } from '@/core/session'
import { countdownOf, isUp } from '@/core/sessionState'
import { clamp } from '@/core/math'
import { feel } from '@/ui/feel'
import { alarm as alarmCopy, play as copy } from '@/ui/copy'
import { FRAME_MAX_WIDTH, Sheet } from '@/ui/rn/controls'
import { IslandBreath, useBreathInvite, useIslandBreath, WaveLift } from '@/ui/rn/IslandBreath'
import { HANDOFF_EXHALE_DELAY_MS, useOnboardingOverlay, type OverlayPhase } from '@/ui/rn/arrival'
import { feelMoment } from '@/ui/onboardingFeel'
import { tabBarClearance, useDeferredSheet, useReducedMotion, useResponsiveLayout } from '@/ui/rn/hooks'
import { EASE_OUT, Rise } from '@/ui/rn/motion'
import { GamePeek } from '@/ui/rn/play/GamePeek'
import { GameTile, TileFace, type Rect } from '@/ui/rn/play/GameTile'
import { bedtimeCounts, clock12, heroFor, timeToBed } from '@/ui/rn/play/hero'
import { PageDots } from '@/ui/rn/play/PageDots'
import { HERO_MIN, PlayHero } from '@/ui/rn/play/PlayHero'
import { PlaySoundRow, SOUND_ROW_H } from '@/ui/rn/play/PlaySoundRow'
import { useGameOrder } from '@/ui/rn/play/useGameOrder'
import { usePlayOffers } from '@/ui/rn/play/usePlayOffers'
import { FreeDoor } from '@/ui/rn/play/FreeDoor'
import { holdPrompts } from '@/ui/rn/promptGate'
import { StopSheet, type StopAsk } from '@/ui/rn/play/StopSheet'
import { WindDownBar, useWindH } from '@/ui/rn/play/WindDownBar'
import { TimerSheet } from '@/ui/rn/TimerSheet'
import { TonightSheet } from '@/ui/rn/TonightSheet'
import { GLASS_TINT, GlassGroup, GlassSurface } from '@/ui/rn/Glass'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { launchGame } from '@/ui/launchGame'
import { useNav } from '@/ui/state/nav'
import { useSession } from '@/ui/state/session'
import { useCurrentSchedule, useSettings } from '@/ui/state/settings'
import { resolveTimer, UNTIL_LIGHTS_OUT, useSound } from '@/ui/state/sound'
import { useIsUnlocked } from '@/ui/state/unlock'
import { backToSleep, endWindDown, goToSleep, isSleepTime, turnOffNapAlarm } from '@/ui/windDown'

/** The wind-down's default once it's already bedtime or later, in minutes. */

const ARRIVE_DOCK = { distance: 16, scaleFrom: 0.98, duration: 680 } as const
/** Under the pages: the dots. */
const PAGER_FOOTER_H = 28
/**
 * Arriving from onboarding, the wave down from the island takes its time:
 * slower than a breath let out on Play (WAVE_SECONDS, 2.8 s), so the app
 * opens gently rather than all at once.
 */
const ARRIVAL_WAVE_SECONDS = 3.6

function HomeScreen() {
  const { height, width, insets, isCompact, isLarge, sideMargin } = useResponsiveLayout()
  const reduced = useReducedMotion()

  const onboarded = useSettings((s) => s.onboarded)
  const name = useSettings((s) => s.userName)
  const lastGame = useSettings((s) => s.lastGame)
  const lastLightsOutNight = useSettings((s) => s.lastLightsOutNight)
  const tonightBedtime = useSettings((s) => s.tonightBedtime)
  const bedtimeDefault = useSettings((s) => s.bedtimeDefault)
  const playNudged = useSettings((s) => s.playNudged)
  const setSettings = useSettings((s) => s.set)

  const phase = useSession((s) => s.phase)
  /** Getting ready for bed, or playing before a nap: what the bar counts down to. */
  const ready = countdownOf(phase)
  const soundStopAt = useSound((s) => s.stopAt)
  const adaptiveLight = useSettings((s) => s.adaptiveLight)
  const soundPlaying = useSound((s) => s.playing)
  const { color } = useTokenColors()

  const [now, setNow] = useState(() => new Date())
  const [gridW, setGridW] = useState(0)
  /** The pager's top in the frame, so its tiles know where they are for the breath's wave. */
  const [gridY, setGridY] = useState(0)
  const [viewportH, setViewportH] = useState(0)
  const [tonightOpen, setTonightOpen] = useState(false)
  const gamePeek = useDeferredSheet<{ id: GameId }>()
  /** Reordering the pins: they wiggle and drag, everything else waits (see GameTile). */
  const [reordering, setReordering] = useState(false)
  const gameSheet = gamePeek.item
  const gameSheetMeta = gameSheet ? gameMeta(gameSheet.id) : null
  const [pageIdx, setPageIdx] = useState(0)
  const pagerOffset = useRef(0)
  const schedule = useCurrentSchedule(now)
  const unlocked = useIsUnlocked()
  const paywallOpen = useNav((s) => s.paywall !== null)
  /** A nap's alarm that's set: the bar shows it, so it can be turned off. */
  const napAlarmAt = useSettings((s) => s.napAlarmAt)

  // Re-read the clock the moment a wind down starts or ends, not at the next tick.
  // Only while Play is the tab on screen; coming back reads it at once.
  const clockFocused = useIsFocused()
  useEffect(() => {
    if (!clockFocused) return
    setNow(new Date())
    const id = setInterval(() => setNow(new Date()), ready ? 10_000 : 30_000)
    return () => clearInterval(id)
  }, [ready, clockFocused])

  // Bedtime is the pivot: what Play says depends on where tonight stands.
  const evening = eveningState(schedule, now, ready?.kind === 'windDown' ? ready.startedAt : null)
  const sleptTonight = lastLightsOutNight === nightKey(now)
  const hero = heroFor({
    evening,
    now,
    name,
    sleptTonight,
    movedTonight: overrideActive(tonightBedtime, now) && !ready,
    bedtimeDefault,
    ready: ready
      ? {
          endsAt: sessionEnd(ready),
          dimming: adaptiveLight || !canUseManualLight(unlocked),
          slowing: soundPlaying,
          nap: ready.kind !== 'windDown',
        }
      : null,
  })

  // The sound timer, opened from the button beside the sound.
  const [timerOpen, setTimerOpen] = useState(false)
  // Tapping the bar to stop getting ready, or to turn off a nap's alarm, asks first.
  const [stopAsk, setStopAsk] = useState<StopAsk | null>(null)
  const alarmAt = napAlarmAt !== null && napAlarmAt > now.getTime() ? new Date(napAlarmAt) : null
  // Gone on its own (the dark came, the alarm's time passed): the question goes with it, never left to pop up next time.
  const stopGone = (stopAsk === 'ready' && !ready) || (stopAsk === 'alarm' && !alarmAt)
  useEffect(() => {
    if (stopGone) setStopAsk(null)
  }, [stopGone])
  const overlayPhase = useOnboardingOverlay((s) => s.phase)
  const holdHeroPhrase = useOnboardingOverlay((s) => s.holdHeroPhrase)
  const handoffId = useOnboardingOverlay((s) => s.handoffId)
  const offersBusy = timerOpen || stopAsk !== null || tonightOpen || gameSheet !== null || overlayPhase !== 'idle' || holdHeroPhrase || reordering

  const { placed, pageCount, livePins } = useGameOrder(now, unlocked)
  const [pinReturn, setPinReturn] = useState<{ tiles: typeof placed; pins: typeof livePins } | null>(null)
  const visibleTiles = pinReturn?.tiles ?? placed
  const visiblePins = pinReturn?.pins ?? livePins
  const sheetPinIndex = gameSheet ? livePins.indexOf(gameSheet.id) : -1
  const pagerFooterH = PAGER_FOOTER_H
  const openGameSheet = (id: GameId) => {
    if (gameSheet !== null || pinReturn || reordering) return
    holdPrompts(1000)
    gamePeek.open({ id })
  }

  const togglePin = (id: GameId) => {
    if (!canPlayGame(id, unlocked)) return
    if (livePins.includes(id)) {
      // Taking a pin off is always theirs to do; putting one on is Premium.
      setSettings({ pinnedGames: useSettings.getState().pinnedGames.filter((pin) => pin !== id) })
    } else if (!unlocked) {
      useNav.getState().openPaywall('pin', gameMeta(id).name)
      return
    } else if (livePins.length < PIN_LIMIT) {
      if (Math.abs(pagerOffset.current) > 1 || placed.some((tile) => tile.id === id && tile.page !== 0)) {
        // Persist now, but keep the old layout visible until the pager lands.
        setPinReturn({ tiles: placed, pins: livePins })
      }
      setSettings({ pinnedGames: [...livePins, id] })
    } else {
      return
    }
    // A pin on or off is a toggle.
    feel('tick')
  }
  /** While reordering: the pin takes spot `to` among the pins, and the others make room. */
  const movePinTo = (id: GameId, to: number) => {
    const from = livePins.indexOf(id)
    if (from < 0 || from === to || to < 0 || to >= livePins.length) return
    const next = livePins.filter((p) => p !== id)
    next.splice(to, 0, id)
    feel('tick')
    setSettings({ pinnedGames: next })
  }
  const startReorder = () => {
    if (livePins.length < 2) return
    feel('settle')
    goToPage(0)
    setReordering(true)
  }
  const endReorder = () => {
    setReordering(false)
  }

  // Sized to fit one screen: the sound row sits above the tab bar, the bedtime
  // bar above the games, the pages of games take the height they want (up to a
  // comfortable size), and the hero takes whatever is left, its content
  // centred so changing text never moves the games. It still scrolls with a little give, like the other tabs.
  const windH = useWindH()
  // The Free capsule's band, kept clear above Play's big line (0 once Premium).
  const [freeBottom, setFreeBottom] = useState(0)
  const heroReserve = freeBottom > 0 ? freeBottom + 6 : 0
  const sectionGap = isCompact ? 10 : 14
  const tileGap = isCompact ? 8 : 10
  const bottomReserve = tabBarClearance(insets.bottom)
  const preferredRow = isCompact ? 84 : isLarge ? 128 : 118
  // From the scroll view's real height once it's measured (see Sounds).
  const frameAvail = (viewportH > 0 ? viewportH : height) - insets.top - bottomReserve
  const fitRow = Math.floor(
    (frameAvail - HERO_MIN - heroReserve - SOUND_ROW_H - 14 - pagerFooterH - windH - sectionGap * 3 - tileGap * (PAGE_ROWS - 1)) / PAGE_ROWS,
  )
  const rowH = clamp(fitRow, 68, preferredRow)
  const gridH = rowH * PAGE_ROWS + tileGap * (PAGE_ROWS - 1)
  const colW = gridW > 0 ? (gridW - (PAGE_COLUMNS - 1) * tileGap) / PAGE_COLUMNS : 0
  // Pages bleed to the screen's edges, like Sounds, so a page slides in from the edge.
  const pagerBleed = gridW > 0 ? Math.max(0, (width - gridW) / 2) : sideMargin
  const pageStride = gridW + pagerBleed * 2
  const gridX = gridW > 0 ? (width - gridW) / 2 : sideMargin
  const rectOf = (s: PageSlot): Rect => ({
    x: s.page * pageStride + pagerBleed + s.col * (colW + tileGap),
    y: s.row * (rowH + tileGap),
    w: colW,
    h: rowH,
  })

  /** Where each pin sits on the first page, for dragging one to another's spot. */
  const pinSlots = livePins.map((id) => {
    const r = rectOf(placed.find((p) => p.id === id)!)
    return { x: r.x + r.w / 2, y: r.y + r.h / 2 }
  })

  // Pull past the top to breathe in, hold, let go (IslandBreath).
  const breath = useIslandBreath(insets.top)
  useBreathInvite(breath, clockFocused && overlayPhase === 'idle')

  // Arriving from onboarding, the app opens on an exhale as the scene emerges
  // around "See you tonight": the wave out across the scene and the tiles, its
  // chord, and a breath let out in the hand.
  const { release } = breath
  useEffect(() => {
    if (overlayPhase !== 'handoff' || handoffId === 0) return
    let stopFeel = () => {}
    const t = setTimeout(() => {
      release(0.85, ARRIVAL_WAVE_SECONDS)
      stopFeel = feelMoment('exhale')
    }, HANDOFF_EXHALE_DELAY_MS)
    return () => {
      clearTimeout(t)
      stopFeel()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handoffId])

  // The pages scroll like Sounds: a page at a time, with dots under them.
  const pagerRef = useRef<ComponentRef<typeof GestureScrollView>>(null)
  const onPagerScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = e.nativeEvent.contentOffset.x
    pagerOffset.current = x
    if (pinReturn && Math.abs(x) <= 1) {
      setPageIdx(0)
      setPinReturn(null)
    }
  }
  const onPagerScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    onPagerScroll(e)
    if (pageStride <= 0) return
    setPageIdx(clamp(Math.round(e.nativeEvent.contentOffset.x / pageStride), 0, pageCount - 1))
  }
  const goToPage = (idx: number) => {
    setPinReturn(null)
    setPageIdx(idx)
    if (idx > 0 && !playNudged) setSettings({ playNudged: true })
    if (pageStride > 0) pagerRef.current?.scrollTo({ x: idx * pageStride, animated: !reduced })
  }

  useEffect(() => {
    if (!pinReturn) return
    // Wait for the sheet to unmount before moving the pager.
    const frame = requestAnimationFrame(() => {
      pagerRef.current?.scrollTo({ x: 0, animated: !reduced })
      if (reduced) {
        setPageIdx(0)
        setPinReturn(null)
      }
    })
    // Some scroll views omit the final event on interruption or when already at zero.
    const fallback = setTimeout(() => {
      pagerRef.current?.scrollTo({ x: 0, animated: false })
      setPageIdx(0)
      setPinReturn(null)
    }, 750)
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(fallback)
    }
  }, [pinReturn, reduced])

  // Reordering ends when Play is left, or when there's nothing left to order.
  useEffect(() => {
    if (reordering && (!clockFocused || livePins.length < 2)) setReordering(false)
  }, [reordering, clockFocused, livePins.length])

  // Until the user actually scrolls/pages the games, give 2 gentle, clearly visible
  // sideways leans per app open so they notice the extra pages of games.
  const nudge = useSharedValue(0)
  const [openCycle, setOpenCycle] = useState(0)
  const nudgesShownRef = useRef(0)

  // Reset the 2-nudge budget whenever the app returns to foreground (a new app open).
  useEffect(() => {
    let wasBackground = false
    const sub = AppState.addEventListener('change', (state) => {
      // Only a real trip to the background; 'inactive' is Control Centre or a notification.
      if (state === 'background') {
        wasBackground = true
      } else if (state === 'active' && wasBackground) {
        wasBackground = false
        nudgesShownRef.current = 0
        setOpenCycle((c) => c + 1)
      }
    })
    return () => sub.remove()
  }, [])

  useEffect(() => {
    if (
      playNudged ||
      reduced ||
      !onboarded ||
      overlayPhase !== 'idle' ||
      !clockFocused ||
      gridW === 0 ||
      colW <= 0 ||
      pageCount < 2 ||
      paywallOpen ||
      timerOpen ||
      tonightOpen ||
      gameSheet !== null ||
      nudgesShownRef.current >= 2
    ) {
      return
    }

    const runNudge = () => {
      nudgesShownRef.current += 1
      nudge.set(
        withSequence(
          withTiming(-Math.round(colW * 0.42), {
            duration: 720,
            easing: Easing.bezier(0.33, 0, 0.2, 1),
          }),
          withDelay(
            160,
            withSpring(0, {
              damping: 16,
              stiffness: 95,
              mass: 1,
              reduceMotion: ReduceMotion.System,
            }),
          ),
        ),
      )
    }

    const remaining = 2 - nudgesShownRef.current
    const t1 = setTimeout(runNudge, nudgesShownRef.current === 0 ? 2500 : 4800)
    const t2 = remaining > 1 ? setTimeout(runNudge, 7900) : null

    return () => {
      clearTimeout(t1)
      if (t2) clearTimeout(t2)
    }
  }, [playNudged, reduced, onboarded, overlayPhase, clockFocused, gridW, colW, pageCount, paywallOpen, timerOpen, tonightOpen, gameSheet, openCycle, nudge])
  const nudgeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: nudge.get() }],
  }))

  // When the screen goes dark (or their nap starts), said on the bar while getting ready.
  const lightsOut = ready ? new Date(sessionEnd(ready)) : null
  // Up for a moment after lights out: the bar's way back, and how long the sound plays on (a nap's alarm, if it has one).
  const rest = isUp(phase)
    ? {
        label: phase.kind === 'napUp' ? copy.backToNap : copy.backToSleep,
        line:
          phase.kind === 'napUp' && alarmAt
            ? alarmCopy.napPill(clock12(alarmAt))
            : soundStopAt !== null
              ? copy.soundUntil(clock12(new Date(soundStopAt)))
              : copy.soundAllNight,
      }
    : null

  return (
    <View style={styles.root}>
      <Animated.ScrollView
        onScroll={breath.onScroll}
        scrollEventThrottle={16}
        style={styles.scroll}
        scrollEnabled={!reordering}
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
          <FreeDoor hidden={overlayPhase !== 'idle' || holdHeroPhrase} onBottom={setFreeBottom} />
          <PlayHero
            hero={hero}
            running={ready !== null}
            insetTop={insets.top}
            sideMargin={sideMargin}
            width={width}
            isCompact={isCompact}
            reduced={reduced}
            revealPhase={overlayPhase}
            holdHeroPhrase={holdHeroPhrase}
            topReserve={heroReserve}
            onBedtime={() => setTonightOpen(true)}
          />

          {/* The ways to bed: getting ready, a nap, or the moon. Rests while the pins are being reordered. */}
          <HandoffStage phase={overlayPhase} delay={800} reduced={reduced}>
            <WaveLift baseX={0} baseY={insets.top + gridY - windH - sectionGap} amount={0.8}>
              <Rise {...ARRIVE_DOCK} delay={200} reduced={reduced}>
                <View
                  pointerEvents={reordering ? 'none' : 'auto'}
                  accessibilityElementsHidden={reordering}
                  importantForAccessibility={reordering ? 'no-hide-descendants' : 'auto'}
                  style={reordering ? styles.resting : undefined}
                >
                  <WindDownBar
                    running={ready !== null}
                    toNap={ready !== null && ready.kind !== 'windDown'}
                    nap={!isSleepTime(now)}
                    lightsOut={lightsOut ? clock12(lightsOut) : ''}
                    reduced={reduced}
                    onStart={() => useNav.getState().setBedtime('bed')}
                    onNap={() => useNav.getState().setBedtime('nap')}
                    onSleep={() => goToSleep()}
                    onEnd={() => {
                      setStopAsk('ready')
                    }}
                    alarm={alarmAt ? clock12(alarmAt) : ''}
                    onAlarmOff={() => {
                      setStopAsk('alarm')
                    }}
                    rest={rest}
                    onBackToSleep={backToSleep}
                    lit={bedtimeCounts(evening, now)}
                    toBed={timeToBed(evening, now)}
                  />
                </View>
              </Rise>
            </WaveLift>
          </HandoffStage>

          {/* The games, a page at a time. */}
          <View
            onLayout={(e: LayoutChangeEvent) => {
              const w = Math.floor(e.nativeEvent.layout.width)
              if (w > 0 && w !== gridW) setGridW(w)
              const y = Math.round(e.nativeEvent.layout.y)
              if (y !== gridY) setGridY(y)
            }}
            style={{ height: gridH + pagerFooterH }}
          >
            <GestureScrollView
              ref={pagerRef}
              horizontal
              pagingEnabled
              scrollEnabled={!reordering}
              showsHorizontalScrollIndicator={false}
              onScroll={onPagerScroll}
              onScrollBeginDrag={() => {
                // No offer lands mid-swipe.
                holdPrompts(3000)
                setPinReturn(null)
                if (!playNudged) setSettings({ playNudged: true })
              }}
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
                <GlassGroup spacing={0} style={StyleSheet.absoluteFill}>
                {gridW > 0
                  ? visibleTiles.map((p) => {
                      const game = gameMeta(p.id)
                      const rect = rectOf(p)
                      const locked = !canPlayGame(p.id, unlocked)
                      const pinned = visiblePins.includes(p.id)
                      const pinIndex = livePins.indexOf(p.id)
                      return (
                        <GameTile
                          key={p.id}
                          rect={rect}
                          page={p.page}
                          screenX={gridX + p.col * (colW + tileGap)}
                          screenY={insets.top + gridY + rect.y}
                          reduced={reduced}
                          arriveDelay={220 + p.row * 95 + p.col * 45}
                          onPress={() => (reordering ? endReorder() : launchGame(p.id))}
                          onPeek={() => {
                            feel('settle')
                            openGameSheet(p.id)
                          }}
                          mode={!reordering ? 'normal' : pinIndex >= 0 ? 'drag' : 'dim'}
                          pinSlots={pinSlots}
                          pinIndex={pinIndex}
                          onLift={() => feel('settle')}
                          onMoveTo={(to) => movePinTo(p.id, to)}
                          onDrop={() => feel('settle')}
                          accessibilityLabel={`${game.name}${locked ? ', locked' : ''}${pinned ? `, ${copy.pinnedLabel}` : ''}`}
                        >
                          <HandoffStage phase={overlayPhase} delay={950 + (p.row * PAGE_COLUMNS + p.col) * 145} reduced={reduced} fill>
                            <TileFace
                              id={p.id}
                              rowH={rowH}
                              locked={locked}
                              pinned={pinned}
                              lastPlayed={!locked && lastGame === p.id}
                            />
                          </HandoffStage>
                        </GameTile>
                      )
                    })
                  : null}
                </GlassGroup>
              </Animated.View>
            </GestureScrollView>
            <HandoffStage phase={overlayPhase} delay={2100} reduced={reduced}>
              <View style={[styles.pagerFooter, { height: pagerFooterH }]}>
                <PageDots count={pageCount} active={pageIdx} onPick={goToPage} />
              </View>
            </HandoffStage>
          </View>

          {/* The sound, in thumb reach: what plays, play or pause, and its timer. */}
          <HandoffStage phase={overlayPhase} delay={2300} reduced={reduced}>
            <WaveLift baseX={0} baseY={insets.top + gridY + gridH + pagerFooterH} amount={0.8}>
              <Rise {...ARRIVE_DOCK} delay={560} reduced={reduced}>
                {reordering ? (
                  // While reordering, the one way out takes the sound row's place, under the thumb.
                  <Pressable
                    onPress={endReorder}
                    accessibilityRole="button"
                    accessibilityLabel={copy.reorderDone}
                    accessibilityHint={copy.reorderDoneHint}
                    style={({ pressed }) => [{ transform: [{ scale: pressed ? 0.98 : 1 }] }]}
                  >
                    <GlassSurface variant="pill" radius={SOUND_ROW_H / 2} tint={GLASS_TINT.primary} style={[styles.doneBar, { height: SOUND_ROW_H }]}>
                      <Text style={[styles.doneText, { color: color.ink }]}>{copy.reorderDone}</Text>
                    </GlassSurface>
                  </Pressable>
                ) : (
                  <PlaySoundRow arrived={overlayPhase === 'idle'} onTimer={() => setTimerOpen(true)} />
                )}
              </Rise>
            </WaveLift>
          </HandoffStage>
        </View>
      </Animated.ScrollView>
      <PlayOffersHost now={now} busy={offersBusy} />
      <IslandBreath breath={breath} />
      <TonightSheet open={tonightOpen} onClose={() => setTonightOpen(false)} />
      <PlayTimerSheet open={timerOpen} onClose={() => setTimerOpen(false)} unlocked={unlocked} />
      <StopSheet
        ask={stopAsk}
        session={ready}
        alarmAt={alarmAt}
        now={now}
        onClose={() => setStopAsk(null)}
        onStop={(ask) => {
          setStopAsk(null)
          if (ask === 'ready') {
            endWindDown()
          } else {
            feel('commit')
            turnOffNapAlarm()
          }
        }}
      />

      <Sheet
        open={gamePeek.isOpen}
        onClose={() => gamePeek.close()}
        onDismiss={gamePeek.finish}
        label={gameSheetMeta?.name ?? ''}
      >
        {gameSheet && gameSheetMeta && (
          <GamePeek
            id={gameSheet.id}
            locked={!canPlayGame(gameSheet.id, unlocked)}
            pinned={sheetPinIndex >= 0}
            pinLocked={!unlocked}
            canReorder={livePins.length > 1}
            onReorder={() => gamePeek.close(startReorder)}
            pinsFull={livePins.length >= PIN_LIMIT}
            onPlay={() => {
              gamePeek.close()
              launchGame(gameSheet.id)
            }}
            onPin={() => gamePeek.close(() => togglePin(gameSheet.id))}
          />
        )}
      </Sheet>
    </View>
  )
}

/** Isolated leaf so `usePathname()` inside `usePlayOffers` never re-renders `HomeScreen`. */
function PlayOffersHost({ now, busy }: { now: Date; busy: boolean }) {
  usePlayOffers(now, busy)
  return null
}

/** Subscribes to playback timer state only when Play's timer sheet is actually open. */
function PlayTimerSheet({ open, onClose, unlocked }: { open: boolean; onClose: () => void; unlocked: boolean }) {
  if (!open) return <TimerSheet open={false} onClose={onClose} value={UNTIL_LIGHTS_OUT} endClock="" fadingAt={null} onSelect={() => {}} />
  return <PlayTimerSheetOpen onClose={onClose} unlocked={unlocked} />
}

function PlayTimerSheetOpen({ onClose, unlocked }: { onClose: () => void; unlocked: boolean }) {
  const playing = useSound((s) => s.playing)
  const stopAt = useSound((s) => s.stopAt)
  const soundTimerChoice = useSound((s) => s.timer)
  const sleepTimer = useSettings((s) => s.sleepTimer)
  return (
    <TimerSheet
      open
      onClose={onClose}
      value={allowedTimer(playing ? soundTimerChoice : sleepTimer, unlocked)}
      endClock={clock12(new Date(Date.now() + resolveTimer(UNTIL_LIGHTS_OUT) * 60_000))}
      fadingAt={playing && stopAt ? clock12(new Date(stopAt)) : null}
      onSelect={(m) => useSound.getState().setTimer(m)}
    />
  )
}

/**
 * Holds Play's tiles and bars silent underneath onboarding (`active`),
 * then builds them in one by one around "See you tonight" during `handoff`.
 * On normal app launches (`idle`), renders straight at full opacity.
 */
function HandoffStage({
  phase,
  delay,
  reduced,
  fill = false,
  children,
}: {
  phase: OverlayPhase
  delay: number
  reduced: boolean
  fill?: boolean
  children: ReactNode
}) {
  const p = useSharedValue(phase === 'active' ? 0 : 1)
  const prevPhase = useRef(phase)
  useEffect(() => {
    const was = prevPhase.current
    prevPhase.current = phase
    if (phase === 'active') {
      p.set(0)
      return
    }
    if (phase === 'handoff') {
      p.set(0)
      p.set(
        reduced
          ? 1
          : withDelay(delay, withTiming(1, { duration: 760, easing: EASE_OUT, reduceMotion: ReduceMotion.System })),
      )
      return
    }
    // Coming off the handoff, whatever is still building in finishes on its own.
    if (was !== 'handoff') p.set(1)
  }, [phase, delay, reduced, p])
  // No scale: these hold glass, which resamples (and flickers) under a scale.
  const style = useAnimatedStyle(() => ({
    opacity: p.get(),
    transform: [{ translateY: (1 - p.get()) * 12 }],
  }))
  return <Animated.View style={[fill ? styles.handoffFill : undefined, style]}>{children}</Animated.View>
}

const styles = StyleSheet.create({
  handoffFill: { flex: 1 },
  resting: { opacity: 0.35 },
  doneBar: { alignItems: 'center', justifyContent: 'center' },
  doneText: { fontSize: 16, fontWeight: '600', letterSpacing: -0.1 },
  pagerFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },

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
  layer: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
})

export default function HomeScreenTab() {
  return (
    <TabPane>
      <HomeScreen />
    </TabPane>
  )
}
