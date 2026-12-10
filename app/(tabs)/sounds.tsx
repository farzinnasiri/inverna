import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react'
import { TabPane } from '@/ui/rn/TabPane'
import { Pressable, ScrollView, StyleSheet, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native'
import { Text } from '@/ui/rn/Text'
import Animated from 'react-native-reanimated'
import { useIsFocused } from 'expo-router'
import { sceneFocus } from '@/ui/rn/backdrop/breath'
import { Compass, Lock, PenLine, Pin, Plus, Timer, Volume2 } from 'lucide-react-native'
import { FREE_CUSTOM_SOUND_LIMIT, allowedTimer, canUseSavedSound, canCreateCustomSound, canPlayPreset, fallbackFreePreset, tonightsSound } from '@/core/access'
import { play as playCopy, soundPeek, soundsHelp, soundTimer, studioCopy } from '@/ui/copy'
import { feel } from '@/ui/feel'
import { soundOrder } from '@/core/profile'
import {
  DEFAULT_PRESET_ID,
  PRESET_PAGES,
  PRESETS,
  presetById,
  SILENT_MIX,
  type CustomSound,
  type Mix,
  type SoundIconId,
} from '@/core/sound/catalog'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { FRAME_MAX_WIDTH, Slider } from '@/ui/rn/controls'
import { TimerSheet, timerMenu } from '@/ui/rn/TimerSheet'
import { IslandBreath, useIslandBreath } from '@/ui/rn/IslandBreath'
import { GlassSurface } from '@/ui/rn/Glass'
import { scrollEndClearance, tabBarClearance, useResponsiveLayout } from '@/ui/rn/hooks'
import { clock12 } from '@/ui/rn/play/hero'
import { describeMix, MixSheet, type SoundMeta, type StudioTarget } from '@/ui/rn/MixSheet'
import { SoundField } from '@/ui/rn/SoundField'
import { SoundGlyph } from '@/ui/rn/SoundGlyph'
import { confirmDestructive } from '@/ui/rn/confirm'
import { HoldMenu, type HoldMenuSection } from '@/ui/rn/HoldMenu'
import { PageDots } from '@/ui/rn/play/PageDots'
import { UPGRADE_INK } from '@/ui/rn/Paywall'
import { useEraseEpoch } from '@/ui/state/eraseAll'
import { useNav } from '@/ui/state/nav'
import { deleteCustomSound, saveCustomSound, useSettings } from '@/ui/state/settings'
import { mixMetaOf, resolveTimer, UNTIL_LIGHTS_OUT, useSound } from '@/ui/state/sound'
import { isAppUnlocked, useIsUnlocked } from '@/ui/state/unlock'
import { livePins, SOUND_PAGE_SIZE, SOUND_PIN_LIMIT, soundPages } from '@/core/sound/soundPages'

/** One tile in the sound grid: a preset, or a sound they made. */
interface SoundItem {
  id: string
  name: string
  hint: string
  icon: SoundIconId
  custom: CustomSound | null
}

/** Room kept at a preset card's right for each mark (lock, pen): 12pt and a gap. */
const MARK_W = 18

const clockIn = (minutes: number) => clock12(new Date(Date.now() + minutes * 60_000))

/** Isolated volume slider so dragging volume never re-renders the Sounds screen, LensLightCanvas, or preset cards. */
function VolumeBar() {
  const { color } = useTokenColors()
  const volume = useSound((s) => s.volume)
  const setVolume = useSound((s) => s.setVolume)
  return (
    <GlassSurface variant="card" radius={20} style={styles.volumeBar}>
      <Volume2 size={16} strokeWidth={1.65} color={color.ink2} />
      <View style={{ flex: 1 }}>
        <Slider value={volume} onChange={setVolume} label="Soundscape volume" />
      </View>
      <Text style={[styles.volPct, { color: color.accent }]}>{Math.round(volume * 100)}%</Text>
    </GlassSurface>
  )
}

/**
 * Balanced Sound Sanctuary:
 * - Top bar holds Timer chip, centered Soundscape Title, and Mix button (zero dead top void, spacious bottom!).
 * - Enlarged Hero Watchmaker Dial with the playing soundscape's exact icon in the center.
 * - Quiet rhythm pill (`θ Theta · 5.0 Hz`) sits directly beneath the dial.
 * - Swipeable 2-page x 6-card soundscape browser with clean minimal page dots only.
 * - Spacious Volume slider above the native Liquid Glass tab bar.
 */
function SoundsScreen() {
  const { insets, isCompact, sideMargin, height, width } = useResponsiveLayout()
  const { color } = useTokenColors()

  const playing = useSound((s) => s.playing)
  const activePresetId = useSound((s) => s.presetId)
  const activeMix = useSound((s) => s.mix)
  const activeMeta = useSound((s) => s.mixMeta)
  const descent = useSound((s) => s.descent)
  const playPreset = useSound((s) => s.playPreset)
  const playMix = useSound((s) => s.playMix)
  const updateMix = useSound((s) => s.updateMix)
  const stopSound = useSound((s) => s.stop)
  const setSoundTimer = useSound((s) => s.setTimer)

  const customMix = useSettings((s) => s.mix)
  const savedLibrary = useSettings((s) => s.customSounds)
  const savedPreset = useSettings((s) => s.sessionPreset)
  const sleepTimer = useSettings((s) => s.sleepTimer)
  const setSettings = useSettings((s) => s.set)

  const mixOpen = useNav((s) => s.mixOpen)
  const setMixOpen = useNav((s) => s.setMixOpen)
  const unlocked = useIsUnlocked()

  const customSounds = useMemo(
    () => unlocked ? savedLibrary : savedLibrary.slice(0, FREE_CUSTOM_SOUND_LIMIT),
    [savedLibrary, unlocked],
  )
  // What's loaded, else tonight's sound (theirs, or a preset).
  const [selectedId, setSelectedId] = useState<string>(() => {
    if (activePresetId) return fallbackFreePreset(activePresetId, unlocked)
    const tonight = tonightsSound(savedPreset, savedLibrary, unlocked)
    return tonight.saved ? tonight.saved.id : tonight.presetId
  })
  const [studio, setStudio] = useState<StudioTarget>({ kind: 'current' })
  // What the studio is changing; it becomes "Your mix" until it's saved.
  const [draft, setDraft] = useState<Mix | null>(null)
  useEffect(() => {
    if (studio.kind === 'saved' && !canUseSavedSound(studio.sound.id, savedLibrary, unlocked)) {
      setMixOpen(false)
      setStudio({ kind: 'current' })
      setDraft(null)
    }
  }, [studio, savedLibrary, unlocked, setMixOpen])
  const [timerOpen, setTimerOpen] = useState(false)
  const [viewportH, setViewportH] = useState(0)
  const [pageIdx, setPageIdx] = useState<number>(() => presetById(activePresetId ?? savedPreset)?.page ?? 0)
  const [pagerWidth, setPagerWidth] = useState(0)
  const pagerRef = useRef<ComponentRef<typeof ScrollView>>(null)
  // The pager runs out to the screen edges, so a card slides off the screen
  // whole. Stopped at the grid's edge, the glass was cut flat there while the
  // words carried on past it. Each page keeps the grid's width inside.
  const pagerBleed = pagerWidth > 0 ? Math.max(0, (width - pagerWidth) / 2) : 0
  const pageStride = pagerWidth + pagerBleed * 2

  // What's on screen: what's playing, or while stopped what they picked last
  // (so Play after swiping plays the one they swiped to).
  const playingId = activePresetId ?? activeMeta?.id ?? 'custom'
  useEffect(() => {
    if (playing) setSelectedId(playingId)
  }, [playing, playingId])
  // If access drops back to free tier while a locked preset was selected, fall back cleanly.
  useEffect(() => {
    if (unlocked) return
    const isCustom = selectedId === 'custom' || customSounds.some((c) => c.id === selectedId)
    if (!isCustom && !canPlayPreset(selectedId, false)) {
      setSelectedId(DEFAULT_PRESET_ID)
    }
  }, [unlocked, selectedId, customSounds])
  const currentId = playing ? playingId : selectedId
  // What they liked in onboarding comes first on each page; on the free tier,
  // playable free presets always sit first at the top of Page 1.
  const profile = useSettings((s) => s.profile)
  const orderedPresets = useMemo(() => {
    const base = profile ? soundOrder(profile).map((id) => presetById(id)!).filter(Boolean) : PRESETS
    if (unlocked) return base
    return [...base.filter((p) => canPlayPreset(p.id, false)), ...base.filter((p) => !canPlayPreset(p.id, false))]
  }, [profile, unlocked])
  // The presets' pages, then pages of their own sounds, six to a page; pins
  // first (core/sound/soundPages), so their onboarding sound sits beside
  // Inverna's on the first page instead of alone on the last.
  const pinnedSounds = useSettings((s) => s.pinnedSounds)
  const pages = useMemo(() => {
    const presetPages = unlocked ? PRESET_PAGES.map((pg) => orderedPresets.filter((p) => p.page === pg.id)) : [orderedPresets]
    const items: SoundItem[] = [
      ...presetPages.flat().map((p) => ({ id: p.id, name: p.name, hint: p.hint, icon: p.icon, custom: null })),
      ...customSounds.map((c) => ({ id: c.id, name: c.name, hint: c.hint || describeMix(c.mix), icon: c.icon, custom: c })),
    ]
    // A pinned sound they can't play now (Premium ended) waits in its usual place.
    const playable = pinnedSounds.filter((id) => customSounds.some((c) => c.id === id) || canPlayPreset(id, unlocked))
    return soundPages(items, playable)
  }, [orderedPresets, customSounds, unlocked, pinnedSounds])
  const pagesRef = useRef(pages)
  pagesRef.current = pages
  const pageOf = (id: string) => Math.max(0, pages.findIndex((pg) => pg.some((it) => it.id === id)))

  const currentCustom = customSounds.find((c) => c.id === currentId) ?? null
  const currentPreset = currentId === 'custom' || currentCustom ? null : (presetById(currentId) ?? PRESETS[0]!)
  const currentName = currentCustom?.name ?? currentPreset?.name ?? studioCopy.yourMix
  const displayMix = playing && activeMix ? activeMix : (currentCustom?.mix ?? currentPreset?.mix ?? customMix)
  const currentIcon: SoundIconId = currentCustom?.icon ?? currentPreset?.icon ?? 'mix'

  const goToPage = (idx: number) => {
    setPageIdx(idx)
    if (pageStride > 0) pagerRef.current?.scrollTo({ x: idx * pageStride, animated: true })
  }

  const openStudio = (target: StudioTarget) => {
    setStudio(target)
    setDraft(target.kind === 'saved' ? target.sound.mix : displayMix)
    // Opening one of their sounds (touch and hold) makes it the one on screen.
    if (target.kind === 'saved' && currentId !== target.sound.id) {
      setSelectedId(target.sound.id)
      if (playing) playMix(target.sound.mix, sleepTimer, mixMetaOf(target.sound))
    }
    setMixOpen(true)
  }

  const selectSound = (id: string, autoPlay = true) => {
    const mine = customSounds.find((c) => c.id === id)
    if (!mine && !canPlayPreset(id, unlocked)) {
      useNav.getState().openPaywall('sound', presetById(id)?.name)
      return
    }
    feel('tick')
    if (playing && id === currentId) {
      stopSound(0.9)
      return
    }
    setSelectedId(id)
    // Picking a sound, theirs or a preset, makes it tonight's sound.
    setSettings({ sessionPreset: id })
    if (mine) {
      if (autoPlay) playMix(mine.mix, sleepTimer, mixMetaOf(mine))
      return
    }
    if (autoPlay) playPreset(id, sleepTimer)
  }

  const togglePlayback = () => {
    if (playing) {
      stopSound(1.0)
    } else if (currentCustom) {
      playMix(currentCustom.mix, sleepTimer, mixMetaOf(currentCustom))
    } else if (currentId === 'custom') {
      playMix(customMix, sleepTimer)
    } else {
      const targetId = currentPreset?.id ?? DEFAULT_PRESET_ID
      if (!canPlayPreset(targetId, unlocked)) {
        useNav.getState().openPaywall('sound', presetById(targetId)?.name)
        return
      }
      playPreset(targetId, sleepTimer)
    }
  }

  const swipePreset = (dir: -1 | 1) => {
    const all = pages.flat().filter((it) => it.custom !== null || canPlayPreset(it.id, unlocked))
    if (all.length === 0) return
    const idx = Math.max(0, all.findIndex((it) => it.id === currentId))
    const next = all[(idx + dir + all.length) % all.length]!
    const page = pageOf(next.id)
    if (page !== pageIdx) goToPage(page)
    selectSound(next.id, playing)
  }

  // The pages open where the sound on screen is, and follow it when it
  // changes from anywhere (NAT-04: they opened on page 1 with the dot elsewhere).
  // ("Your mix" isn't on a page: the pages stay where they are.)
  const shownPage = pages.findIndex((pg) => pg.some((it) => it.id === currentId))
  useEffect(() => {
    if (shownPage < 0) return
    setPageIdx(shownPage)
    if (pageStride > 0) pagerRef.current?.scrollTo({ x: shownPage * pageStride, animated: false })
    // Only when the sound on screen moves to another page, or the pager first gets its width.
  }, [shownPage, pageStride])

  const onPagerScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (pageStride <= 0) return
    const idx = Math.min(pages.length - 1, Math.max(0, Math.round(e.nativeEvent.contentOffset.x / pageStride)))
    if (idx !== pageIdx) setPageIdx(idx)
  }

  // The studio's mix: heard as it changes, kept as "Your mix" until saved.
  const studioMeta = studio.kind === 'saved' ? mixMetaOf(studio.sound) : null
  // "Your mix" is saved to disk once a drag pauses, not on every fader step
  // (each save rewrites all the settings).
  const mixSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingMix = useRef<Mix | null>(null)
  const saveMixNow = () => {
    if (mixSaveTimer.current) clearTimeout(mixSaveTimer.current)
    mixSaveTimer.current = null
    const mix = pendingMix.current
    pendingMix.current = null
    if (mix) useSettings.getState().set({ mix })
  }
  const saveMixRef = useRef(saveMixNow)
  saveMixRef.current = saveMixNow
  // Leaving Sounds saves whatever is still waiting.
  useEffect(() => () => saveMixRef.current(), [])
  // Erase all data cancels any pending debounced mix save and resets local selection.
  const eraseEpoch = useEraseEpoch((s) => s.epoch)
  useEffect(() => {
    if (eraseEpoch === 0) return
    if (mixSaveTimer.current) clearTimeout(mixSaveTimer.current)
    mixSaveTimer.current = null
    pendingMix.current = null
    setDraft(null)
    setSelectedId(DEFAULT_PRESET_ID)
  }, [eraseEpoch])
  const changeDraft = (next: Mix) => {
    setDraft(next)
    pendingMix.current = next
    if (mixSaveTimer.current) clearTimeout(mixSaveTimer.current)
    mixSaveTimer.current = setTimeout(saveMixNow, 400)
    // A saved sound keeps its name on screen while it's being changed.
    if (studio.kind !== 'saved') setSelectedId('custom')
    if (playing) updateMix(next, studioMeta)
    else playMix(next, sleepTimer, studioMeta)
  }

  const closeStudio = () => {
    saveMixNow()
    setMixOpen(false)
    // Changed and not saved: it carries on as "Your mix".
    if (studio.kind === 'saved' && draft && draft !== studio.sound.mix && currentId === studio.sound.id) {
      setSelectedId('custom')
      if (playing) updateMix(draft, null)
    }
  }

  const saveSound = (meta: SoundMeta, asNew: boolean) => {
    const mix = draft ?? displayMix
    const editingId = studio.kind === 'saved' && !asNew ? studio.sound.id : null
    const saved = saveCustomSound({ ...meta, mix }, editingId, isAppUnlocked())
    if (!saved) {
      setMixOpen(false)
      useNav.getState().openPaywall('custom-sound')
      return
    }
    setSelectedId(saved.id)
    // An edit of what's loaded: it takes the saved name, and the sleep timer runs on as it was.
    if (playing || useSound.getState().mixMeta?.id === saved.id) updateMix(mix, mixMetaOf(saved))
    setMixOpen(false)
    // Show its tile (on the pages as they are once it's in them).
    setTimeout(() => goToPage(Math.max(0, pagesRef.current.findIndex((pg) => pg.some((it) => it.id === saved.id)))), 320)
  }

  const deleteSound = (id: string) => {
    const gone = deleteCustomSound(id, { keepMix: currentId === id })
    if (currentId === id) {
      setSelectedId('custom')
      if (playing) updateMix(useSound.getState().mix ?? gone?.mix ?? customMix, null)
    }
    setMixOpen(false)
    const lastPage = Math.ceil((pages.flat().length - 1) / SOUND_PAGE_SIZE) - 1
    if (pageIdx > lastPage) goToPage(lastPage)
  }

  // Holding a sound opens iOS's own menu out of its card: Fine-tune and Pin
  // (Premium, if it isn't theirs yet). Holding the orb fine-tunes what's on it.
  // What the Composer opens on is read a moment later, once the pick has drawn.
  const latest = useRef({ openStudio, customSounds })
  latest.current = { openStudio, customSounds }

  const allItems = useMemo(() => pages.flat(), [pages])
  const pins = livePins(
    allItems.map((it) => it.id),
    pinnedSounds.filter((id) => customSounds.some((c) => c.id === id) || canPlayPreset(id, unlocked)),
  )

  const fineTune = (id: string) => {
    // Not the one on screen: make it so first (playing on, if something was playing).
    if (id !== 'custom' && id !== currentId) selectSound(id, playing)
    setTimeout(() => {
      const own = latest.current.customSounds.find((c) => c.id === id)
      latest.current.openStudio(own ? { kind: 'saved', sound: own } : { kind: 'current' })
    }, 220)
  }
  const togglePin = (id: string, name: string) => {
    const all = useSettings.getState().pinnedSounds
    if (pins.includes(id)) {
      // Taking a pin off is always theirs to do; putting one on is Premium.
      setSettings({ pinnedSounds: all.filter((pin) => pin !== id) })
    } else if (!unlocked) {
      useNav.getState().openPaywall('pin', name)
      return
    } else if (pins.length < SOUND_PIN_LIMIT) {
      setSettings({ pinnedSounds: [...pins, id] })
    } else {
      return
    }
    // A pin on or off is a toggle.
    feel('tick')
  }
  /** What holding a sound's card offers. */
  const holdItems = (item: SoundItem, locked: boolean): HoldMenuSection[] => {
    if (locked) {
      return [{ key: 'premium', items: [{ key: 'premium', title: soundPeek.premium, symbol: 'lock', onSelect: () => useNav.getState().openPaywall('sound', item.name) }] }]
    }
    const pinned = pins.includes(item.id)
    const pinsFull = !pinned && unlocked && pins.length >= SOUND_PIN_LIMIT
    return [
      { key: 'tune', items: [{ key: 'tune', title: soundPeek.fineTune, symbol: 'slider.horizontal.3', onSelect: () => fineTune(item.id) }] },
      {
        key: 'pin',
        items: pinsFull
          ? []
          : [
              {
                key: 'pin',
                title: pinned ? playCopy.unpin : soundPeek.pin,
                symbol: pinned ? 'pin.slash' : unlocked ? 'pin' : 'lock',
                onSelect: () => togglePin(item.id, item.name),
              },
            ],
      },
      // Their own sound can go, after iOS asks.
      {
        key: 'delete',
        items: item.custom
          ? [
              {
                key: 'delete',
                title: studioCopy.delete,
                symbol: 'trash',
                destructive: true,
                onSelect: () =>
                  confirmDestructive({
                    title: studioCopy.deleteTitle(item.name),
                    message: studioCopy.deleteBody,
                    action: studioCopy.delete,
                    cancel: studioCopy.deleteCancel,
                    onConfirm: () => deleteSound(item.id),
                  }),
              },
            ]
          : [],
      },
    ].filter((sec) => sec.items.length > 0)
  }

  // The chip says what the timer does: the clock time it stops, a length, or all night.
  const endClock = clockIn(resolveTimer(UNTIL_LIGHTS_OUT))
  const stopAt = useSound((s) => s.stopAt)
  const fadingAt = playing && stopAt ? clockIn(Math.max(0, Math.round((stopAt - Date.now()) / 60_000))) : null
  const shownTimer = allowedTimer(sleepTimer, unlocked)
  const timerSummary =
    shownTimer === UNTIL_LIGHTS_OUT ? soundTimer.untilEnd(endClock) : shownTimer > 0 ? soundTimer.after(shownTimer) : soundTimer.allNight

  // Everything fits one screen on any phone: the orb takes whatever height
  // the rest of the page leaves. The page should end a fixed gap above the
  // floating tab bar. Worked out from heights only (the scroll view's, and the
  // page's without its orb), all in the page's own coordinates.
  //
  // Not from where the page sits on screen: that was measured once, and the
  // first time the tab is built (right after onboarding, before it's shown)
  // the position is wrong, the orb shrank to its smallest, and nothing
  // measured again once the tab appeared. Heights don't depend on whether
  // the tab is visible or mid-transition, and any change re-runs this.
  // Very short phones scroll a little rather than go below 160.
  const [restH, setRestH] = useState(0)
  const padTop = insets.top + (isCompact ? 6 : 10)
  const pageEnd = (viewportH > 0 ? viewportH : height) - tabBarClearance(insets.bottom) - 8
  const orbSize =
    restH > 0 ? Math.round(Math.max(160, Math.min(300, pageEnd - padTop - restH))) : isCompact ? 176 : 210
  // A new sound's scene grows out of the orb: tell the backdrop where it is
  // while Sounds is on screen (Play has no orb; it goes back up the screen).
  const orbRef = useRef<ComponentRef<typeof View>>(null)
  const soundsFocused = useIsFocused()
  const placeFocus = () => {
    orbRef.current?.measureInWindow((_x, y, _w, h) => {
      if (soundsFocused && h > 0) sceneFocus.set(y + h / 2)
    })
  }
  useEffect(() => {
    if (!soundsFocused) return
    placeFocus()
    return () => sceneFocus.set(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [soundsFocused, orbSize])

  const orbRendered = useRef(orbSize)
  orbRendered.current = orbSize
  const measureRest = (e: LayoutChangeEvent) => {
    // The frame is the orb plus everything else; everything else doesn't depend on the orb.
    const rest = Math.round(e.nativeEvent.layout.height - orbRendered.current)
    if (rest > 0 && Math.abs(rest - restH) > 1) setRestH(rest)
  }
  // Below the page: what's left of the scroll view, so it doesn't scroll for nothing.
  const padBottom = viewportH > 0 ? Math.max(12, viewportH - pageEnd) : scrollEndClearance(insets.bottom)
  const sectionGap = isCompact ? 10 : 12
  const rowH = isCompact ? 62 : 66
  // Pull past the top to breathe in, hold, let go (IslandBreath).
  const breath = useIslandBreath(padTop)

  return (
    <View style={styles.root}>
      <Animated.ScrollView
        onScroll={breath.onScroll}
        scrollEventThrottle={16}
        onLayout={(e: LayoutChangeEvent) => {
          const h = Math.round(e.nativeEvent.layout.height)
          if (h > 0 && Math.abs(h - viewportH) > 1) setViewportH(h)
        }}
        style={styles.scroll}
        // Insets are counted once, here, so the last row clears the floating tab bar.
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustsScrollIndicatorInsets={false}
        contentContainerStyle={[
          styles.content,
          {
            paddingHorizontal: sideMargin,
            paddingTop: padTop,
            paddingBottom: padBottom,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.frame, { gap: sectionGap }]} onLayout={measureRest}>
          {/* The orb, then what's playing: its name, what it is, and its rhythm. */}
          <View style={styles.heroCenter}>
            <View ref={orbRef} onLayout={placeFocus} collapsable={false}>
            <SoundField
              size={orbSize}
              mix={displayMix}
              presetId={currentPreset?.id ?? null}
              playing={playing}
              label={currentName}
              icon={currentIcon}
              breathHz={descent.breathHz}
              onToggle={togglePlayback}
              onSwipe={swipePreset}
              onHold={() => {
                // A long press caught: the Composer, on what's on the orb.
                feel('settle')
                fineTune(currentId)
              }}
            />
            </View>

            <View style={styles.nowPlaying}>
              <Text
                style={[styles.heading, { color: color.ink, fontSize: isCompact ? 24 : 27 }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
                accessibilityRole="header"
              >
                {currentName}
              </Text>
            </View>
          </View>

          {/* Swipeable 2-page x 6-card soundscape browser + minimal page dots */}
          <View style={styles.browserBlock}>
            <View
              style={styles.pagerWrap}
              onLayout={(e: LayoutChangeEvent) => {
                const w = Math.floor(e.nativeEvent.layout.width)
                if (w > 0 && w !== pagerWidth) setPagerWidth(w)
              }}
            >
              <ScrollView
                ref={pagerRef}
                horizontal
                style={{ marginHorizontal: -pagerBleed }}
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                onMomentumScrollEnd={onPagerScrollEnd}
                scrollEventThrottle={32}
              >
                {pages.map((pageItems, pi) => {
                  return (
                    // A plain View, not a GlassGroup: a glass container draws its children's
                    // glass itself, so when a hold lifted a card into its menu, the card's
                    // glass stayed drawn behind it, a second outline peeking out.
                    <View
                      key={pi}
                      style={[
                        styles.gridPage,
                        { width: pageStride || '100%', paddingHorizontal: pagerBleed, gap: isCompact ? 9 : 10 },
                      ]}
                    >
                      {pageItems.map((item) => {
                        const locked = !item.custom && !canPlayPreset(item.id, unlocked)
                        const selected = !locked && item.id === currentId
                        const live = !locked && playing && selected
                        const pinned = pins.includes(item.id)
                        return (
                          <HoldMenu
                            key={item.id}
                            onPress={() => selectSound(item.id, true)}
                            sections={holdItems(item, locked)}
                            accessibilityLabel={`${item.name}${locked ? ', locked' : ''}${pins.includes(item.id) ? `, ${soundPeek.pinnedLabel}` : ''}`}
                            accessibilityHint={studioCopy.editHint}
                            fill
                            shape={18}
                            style={[
                              styles.cardWrap,
                              // Exactly half a row, alone or not: six to a page, always.
                              pagerWidth > 0 ? { width: (pagerWidth - (isCompact ? 9 : 10)) / 2 } : null,
                              { height: rowH },
                            ]}
                          >
                            <GlassSurface
                              variant="card"
                              radius={18}
                              accent={live || selected}
                              style={[styles.presetCard, { height: rowH }]}
                            >
                              {/* The marks (lock, pen) keep a fixed corner of their own, and the
                                  name fits the room left beside them: in the same row, a long name at a
                                  large text size pushed the lock off the card instead of shrinking. */}
                              <View
                                style={[
                                  styles.presetTop,
                                  { paddingRight: ((locked ? 1 : 0) + (item.custom ? 1 : 0)) * MARK_W },
                                ]}
                              >
                                <View style={[styles.presetTitleRow, locked ? { opacity: 0.72 } : null]}>
                                  <SoundGlyph
                                    icon={item.icon}
                                    size={15}
                                    color={live || selected ? color.accent : color.ink2}
                                  />
                                  {/* The grid is sized to the screen: with large text the name shrinks to fit rather than cut off. */}
                                  <Text
                                    numberOfLines={1}
                                    adjustsFontSizeToFit
                                    minimumFontScale={0.5}
                                    style={[styles.presetName, { color: live || selected ? color.ink : color.ink2 }]}
                                  >
                                    {item.name}
                                  </Text>
                                </View>
                                <View style={styles.presetMarks} pointerEvents="none">
                                  {/* What's playing needs no mark here: the card is lit gold and its name is at the top. */}
                                  {locked ? <Lock size={12} strokeWidth={1.9} color={UPGRADE_INK} /> : null}
                                  {/* Made by them: a small pen, quiet but there. */}
                                  {item.custom ? (
                                    <PenLine size={12} strokeWidth={1.7} color={live || selected ? color.accent : color.ink3} />
                                  ) : null}
                                </View>
                              </View>
                              {/* A long line (often their own sound's list of parts) is cut in the middle with "…",
                                  never shrunk: every card keeps the same type and the same rows. */}
                              {/* Pinned to Play: a small filled pin in the card's corner, as on a pinned
                                  game, clear of the name. */}
                              {pinned ? (
                                <Pin size={10} strokeWidth={1.8} color={color.ink2} fill={color.ink2} style={styles.pinMark} pointerEvents="none" />
                              ) : null}
                              <Text numberOfLines={1} adjustsFontSizeToFit={false} ellipsizeMode="middle" style={[styles.presetHint, { color: color.ink3 }]}>
                                {item.hint}
                              </Text>
                            </GlassSurface>
                          </HoldMenu>
                        )
                      })}
                    </View>
                  )
                })}
              </ScrollView>
            </View>

            <PageDots
              count={pages.length}
              active={pageIdx}
              onPick={(pi) => {
                feel('tick')
                goToPage(pi)
              }}
            />
          </View>

          {/* The volume, and beside it the sound timer, where a thumb reaches it. */}
          <View style={styles.volumeRow}>
            <VolumeBar />
            {/* A tap opens the timer sheet; a hold picks a time right here. */}
            <HoldMenu
              onPress={() => setTimerOpen(true)}
              accessibilityLabel={soundTimer.label(timerSummary)}
              shape={20}
              sections={timerMenu({ value: shownTimer, unlocked, onSelect: setSoundTimer })}
            >
              <GlassSurface variant="card" radius={20} style={styles.timerButton}>
                <Timer size={18} strokeWidth={1.7} color={shownTimer !== 0 ? color.accent : color.ink2} />
              </GlassSurface>
            </HoldMenu>
          </View>

          {/* Two ways to a sound you'll like: be asked (two questions), or make your own. */}
          <View style={styles.actionRow}>
            <Pressable
              onPress={() => useNav.getState().setBedtime('pick')}
              accessibilityRole="button"
              style={({ pressed }) => [styles.helpCell, { opacity: pressed ? 0.78 : 1 }]}
            >
              <GlassSurface variant="card" radius={20} interactive style={styles.helpRow}>
                <Compass size={17} strokeWidth={1.7} color={color.accent} />
                <Text style={[styles.helpText, { color: color.ink }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}>
                  {soundsHelp.link}
                </Text>
              </GlassSurface>
            </Pressable>
            <Pressable
              onPress={() => {
                if (!canCreateCustomSound(unlocked, customSounds.length)) {
                  useNav.getState().openPaywall('custom-sound')
                  return
                }
                openStudio({ kind: 'new', from: currentName })
              }}
              accessibilityRole="button"
              accessibilityLabel={
                canCreateCustomSound(unlocked, customSounds.length) ? soundsHelp.create : `${soundsHelp.create}, locked`
              }
              style={({ pressed }) => [styles.createCell, { opacity: pressed ? 0.78 : 1 }]}
            >
              <GlassSurface variant="card" radius={20} interactive style={[styles.helpRow, styles.createRow]}>
                {canCreateCustomSound(unlocked, customSounds.length) ? (
                  <Plus size={18} strokeWidth={2} color={color.accent} />
                ) : (
                  <Lock size={15} strokeWidth={1.9} color={UPGRADE_INK} />
                )}
                <Text style={[styles.helpText, styles.createText, { color: color.ink }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}>
                  {soundsHelp.create}
                </Text>
              </GlassSurface>
            </Pressable>
          </View>
        </View>
      </Animated.ScrollView>
      <IslandBreath breath={breath} />

      <TimerSheet
        open={timerOpen}
        onClose={() => setTimerOpen(false)}
        value={shownTimer}
        endClock={endClock}
        fadingAt={fadingAt}
        onSelect={setSoundTimer}
      />

      <MixSheet
        open={mixOpen}
        target={studio}
        onClose={closeStudio}
        mix={draft ?? displayMix}
        onChange={changeDraft}
        playing={playing}
        onTogglePlay={() => {
          if (playing) stopSound(1.0)
          else playMix(draft ?? displayMix, sleepTimer, studioMeta)
        }}
        onSave={saveSound}
        onDelete={deleteSound}
        onReset={() => {
          const fallback = presetById(DEFAULT_PRESET_ID)?.mix ?? SILENT_MIX
          setSettings({ mix: SILENT_MIX })
          setSelectedId(DEFAULT_PRESET_ID)
          setDraft(fallback)
          if (playing) updateMix(fallback, null, DEFAULT_PRESET_ID)
        }}
      />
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
    justifyContent: 'space-between',
  },
  frame: {
    width: '100%',
    maxWidth: FRAME_MAX_WIDTH,
    alignItems: 'center',
  },
  nowPlaying: {
    alignItems: 'center',
    gap: 2,
    marginTop: 4,
    maxWidth: '86%',
  },
  heading: {
    textAlign: 'center',
    fontWeight: '400',
    letterSpacing: -0.5,
  },
  heroCenter: {
    alignItems: 'center',
    gap: 12,
    paddingVertical: 4,
  },
  browserBlock: {
    width: '100%',
    gap: 12,
  },
  pagerWrap: {
    width: '100%',
  },
  gridPage: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  cardWrap: {
    width: '48.4%',
  },
  presetCard: {
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 4,
    justifyContent: 'center',
  },
  presetTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  presetMarks: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  presetTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
  },
  presetName: {
    // Without it the name keeps its own width and pushes the lock off the card instead of shrinking.
    flexShrink: 1,
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: -0.15,
  },
  pinMark: {
    position: 'absolute',
    top: 7,
    right: 8,
    transform: [{ rotate: '35deg' }],
  },
  presetHint: {
    fontSize: 12,
  },
  volumeRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 10,
  },
  timerButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  volumeBar: {
    flex: 1,
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 12,
  },
  actionRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 10,
  },
  helpCell: {
    flex: 1.55,
  },
  createCell: {
    flex: 1,
  },
  helpRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 50,
    paddingHorizontal: 14,
  },
  // A short label: icon and word sit together in the middle, not pinned left.
  createRow: {
    justifyContent: 'center',
    gap: 8,
  },
  createText: {
    flex: 0,
  },
  helpText: {
    flex: 1,
    fontSize: 15,
    fontWeight: '500',
  },
  volPct: {
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    minWidth: 36,
    textAlign: 'right',
  },
})

export default function SoundsScreenTab() {
  return (
    <TabPane>
      <SoundsScreen />
    </TabPane>
  )
}
