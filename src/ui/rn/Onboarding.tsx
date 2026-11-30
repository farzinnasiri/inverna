import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react'
import { ActivityIndicator, AppState, Pressable, ScrollView, useWindowDimensions, type StyleProp, type ViewStyle, StyleSheet, Text, View } from 'react-native'
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import { router } from 'expo-router'
import {
  BookOpen,
  Check,
  ChevronLeft,
  Ellipsis,
  Film,
  Gamepad2,
  Headphones,
  Lock,
  Moon,
  Newspaper,
  Users,
  Volume2,
  VolumeX,
  Waves,
} from 'lucide-react-native'
import { nightKey } from '@/core/night'
import { canPreviewFreeTier, sound } from '@/platform'
import { feel } from '@/ui/feel'
import {
  EMPTY_PROFILE,
  PHONE_HABITS,
  profileDifficulty,
  profileWindDownMinutes,
  type PhoneHabit,
  type SleepProfile,
} from '@/core/profile'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { onboarding as copy, paywall as paywallCopy } from '@/ui/copy'
import { useSettings } from '@/ui/state/settings'
import { useSound } from '@/ui/state/sound'
import { useIsUnlocked, useUnlock } from '@/ui/state/unlock'
import { AmbientBackdrop } from './AmbientBackdrop'
import { sceneFocus } from './backdrop/breath'
import { swing, useAmbientTime, useCovered } from './ambientClock'
import { Button, FRAME_MAX_WIDTH, PillSlider } from './controls'
import { GlassLens, GlassSurface } from './Glass'
import { useAppActive, useReducedMotion, useResponsiveLayout } from './hooks'
import { InvernaMark } from './InvernaMark'
import { AnswerLayer, EASE_OUT, EdgeSwipeBack, HandoffTitle, itemDelay, Rise, TITLE_MAX_SCALE } from './motion'
import { MindTangle } from './MindTangle'
import { TrustPillGrid, UnlockFeatureStack, UPGRADE_INK } from './Paywall'
import { SleepAround } from './SleepAround'
import { holdPrompts } from './promptGate'
import { ScienceLink, ScienceSheet } from './ScienceSheet'
import { SignalsLoop } from './SignalsLoop'

type Page = 'intro' | 'science' | 'bedtime' | 'mind' | 'habits' | 'ready'
const BASE_PAGES: readonly Page[] = ['intro', 'science', 'bedtime', 'mind', 'habits']
/** Setup questions begin on page 3 (bedtime). Intro and science are the welcome. */
const SETUP_START = 2

/** The one sound of onboarding: rain, free, from the first screen on into the app. Never asked, never saved as a choice. */
const TOUR_SOUND = 'theta-rain'
/** Seconds for the rain to rise out of silence on the first screen. */
const TOUR_FADE_IN = 9
/** Onboarding's rain sits below the chosen volume; the app's level returns on the way in. */
const TOUR_LEVEL = 0.6

/**
 * Each page shows a different scene behind the question (twilight indigo and
 * dusk plum lead the welcome, fire warms the busy-mind page), while the rain
 * plays on underneath.
 */
const PAGE_SCENE: Record<Page, string> = {
  intro: 'deep-drift',
  science: 'nocturne',
  bedtime: 'low-tide',
  mind: 'hearth',
  habits: 'mist-pine',
  ready: 'theta-rain',
}
const HABIT_ICON: Record<PhoneHabit, typeof Film> = {
  short_video: Film,
  x_news: Newspaper,
  reading: BookOpen,
  audio: Headphones,
  games: Gamepad2,
  other: Ellipsis,
}

/** The busy-mind slider's fill runs from the calm thread colour to the busy one. */
const MIND_CALM_FILL = 'rgba(143, 176, 255, 0.20)'
const MIND_BUSY_FILL = 'rgba(242, 148, 74, 0.46)'

/** Title box: two lines of the title style, so one- and two-line questions sit alike. */
const TITLE_BOX = 76

/**
 * First run, kept short for someone who just arrived from an ad at 11pm: the
 * welcome, how it works (a looping picture, few words), then three one-tap
 * questions, each already answered with a default so Continue always works:
 * when they usually fall asleep, how busy their mind is, and what they do on
 * their phone in bed. The answers set the starting point (core/profile.ts);
 * Play keeps learning from what they actually play. Rain plays throughout and
 * carries on into the app with the usual fade; nothing about sound is asked.
 * The reminder and their name are offered later, inside the app.
 *
 * Every page has the same frame: a glass back button, the progress dots and
 * "Skip setup" at the top, the question in a fixed box at eye level, the
 * answers centred below it, and Continue at the bottom. Titles hand over in
 * place and answers swap in place, so nothing on screen jumps between pages.
 */
export function Onboarding() {
  const { color } = useTokenColors()
  const { height, insets, sideMargin } = useResponsiveLayout()
  const { fontScale } = useWindowDimensions()
  const reduced = useReducedMotion()
  const unlocked = useIsUnlocked()
  const unlockPrice = useUnlock((s) => s.price)
  const unlockLoading = useUnlock((s) => s.loadingProduct)
  const unlockBusy = useUnlock((s) => s.busy)
  const unlockFamily = useUnlock((s) => s.familyShareable)
  const unlockUnreachable = useUnlock((s) => s.unreachable)
  const devPreviewFree = useUnlock((s) => s.devPreviewFree)

  const schedule = useSettings((s) => s.schedule)
  const savedProfile = useSettings((s) => s.profile)
  const set = useSettings((s) => s.set)
  const setSchedule = useSettings((s) => s.setSchedule)

  const volume = useSound((s) => s.volume)
  const stopSound = useSound((s) => s.stop)

  const pages: readonly Page[] = unlocked ? BASE_PAGES : [...BASE_PAGES, 'ready']
  const setupPages: readonly Page[] = pages.slice(SETUP_START)

  const [index, setIndex] = useState(0)
  const [dir, setDir] = useState<1 | -1>(1)
  /** The page whose answers are fading out under the new ones. */
  const [leaving, setLeaving] = useState<Page | null>(null)
  const [profile, setProfile] = useState<SleepProfile>(savedProfile ?? { ...EMPTY_PROFILE, volume })
  const [answered, setAnswered] = useState(Boolean(savedProfile))
  const [scienceOpen, setScienceOpen] = useState(false)
  /** Onboarding's own mute for the rain. */
  const [muted, setMuted] = useState(false)
  const [unlockNote, setUnlockNote] = useState<string | null>(null)
  const finishingRef = useRef(false)
  /** They moved the bedtime wheel (Continue past it also counts as choosing it). */
  const bedtimeTouched = useRef(false)
  const safeIndex = Math.min(index, pages.length - 1)
  const page = pages[safeIndex]!
  const inSetup = safeIndex >= SETUP_START

  // Refresh StoreKit price once they reach the final tier-explainer step.
  useEffect(() => {
    if (page !== 'ready') return
    setUnlockNote(null)
    void useUnlock.getState().check()
  }, [page])

  // If an out-of-band approval (Ask to Buy / foreground sync) unlocks while on
  // the final tier-explainer step, enter the app instead of stepping back a page.
  const wasOnReadyRef = useRef(false)
  useEffect(() => {
    if (page === 'ready') {
      wasOnReadyRef.current = true
      return
    }
    if (wasOnReadyRef.current && unlocked && !finishingRef.current) {
      wasOnReadyRef.current = false
      finish()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, unlocked])

  // Rain from the first screen, one sound throughout (the scenes change, the
  // sound doesn't). Started with no timer; it gets the usual fade on the way in.
  // It rises slowly out of silence and stays a little below the app's volume:
  // someone may be asleep next to them, and the mute button is there from the
  // first frame, before the rain is loud enough to wake anyone.
  useEffect(() => {
    if (finishingRef.current || muted) return
    const st = useSound.getState()
    if (!st.playing || st.presetId !== TOUR_SOUND) st.playPreset(TOUR_SOUND, 0, { fadeIn: TOUR_FADE_IN, level: TOUR_LEVEL })
  }, [muted])

  // Locking the phone mid-onboarding: the rain keeps going, but now with the
  // usual fade, so it never plays all night by accident.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next !== 'background' || finishingRef.current) return
      const st = useSound.getState()
      if (st.playing && st.stopAt === null) st.setTimer(useSettings.getState().sleepTimer)
    })
    return () => sub.remove()
  }, [])

  const toggleMuted = () => {
    tap()
    // Unmuting plays the rain again through the effect above.
    if (!muted) stopSound(0.8)
    setMuted(!muted)
  }

  // Leaving: the page fades & settles gently before Play cascades in.
  const frameOpacity = useSharedValue(1)
  const frameScale = useSharedValue(1)
  const frameStyle = useAnimatedStyle(() => ({
    opacity: frameOpacity.get(),
    transform: [{ scale: frameScale.get() }],
  }))

  /** Answers and page turns tick; finishing onboarding is the one commit. */
  const tap = (kind: 'tick' | 'commit' = 'tick') => feel(kind)
  const update = (patch: Partial<SleepProfile>) => {
    setAnswered(true)
    setProfile((p) => ({ ...p, ...patch }))
  }

  const finish = () => {
    if (finishingRef.current) return
    finishingRef.current = true
    tap('commit')
    // The rain carries on into the app, now with the usual fade (the end of
    // their sleep time unless they've chosen otherwise).
    const st = useSound.getState()
    if (st.playing) {
      st.setTimer(useSettings.getState().sleepTimer)
      // Back up to their volume, slowly enough not to notice.
      sound.setMaster(st.volume, 4)
    }
    const final = { ...profile, volume: st.volume }
    // Play's first prompts wait until the change of screen has settled.
    holdPrompts(2500)
    // Skipped before choosing a bedtime: Play calls 11:00 PM a default, not theirs.
    const sawBedtime = safeIndex > pages.indexOf('bedtime') || bedtimeTouched.current
    set({
      onboarded: true,
      onboardedNight: nightKey(new Date()),
      bedtimeDefault: !sawBedtime,
      // Answers set the starting point: games, difficulty, wind-down length.
      ...(answered
        ? {
            profile: final,
            defaultDifficulty: profileDifficulty(final),
            sessionMinutes: profileWindDownMinutes(final),
          }
        : null),
    })
    if (reduced) {
      router.replace('/')
      return
    }
    frameOpacity.set(withTiming(0, { duration: 280, easing: EASE_OUT, reduceMotion: ReduceMotion.System }))
    frameScale.set(withTiming(0.97, { duration: 280, easing: EASE_OUT, reduceMotion: ReduceMotion.System }))
    setTimeout(() => router.replace('/'), 260)
  }

  const buyFromOnboarding = async () => {
    if (unlockBusy) return
    tap('commit')
    setUnlockNote(null)
    const res = await useUnlock.getState().buy()
    if (res === 'bought') {
      finish()
      return
    }
    if (res === 'pending') setUnlockNote(paywallCopy.pending)
    else if (res === 'failed') setUnlockNote(useUnlock.getState().unreachable ? paywallCopy.unreachable : paywallCopy.failed)
  }

  const restoreFromOnboarding = async () => {
    if (unlockBusy) return
    setUnlockNote(null)
    const owned = await useUnlock.getState().restore()
    if (owned === true) {
      finish()
      return
    }
    if (owned === null) setUnlockNote(paywallCopy.unreachable)
    else setUnlockNote(paywallCopy.nothingToRestore)
  }

  // A double tap on Continue turns one page, not two (the second tap lands on
  // the next page's button while it arrives).
  const lastTurnRef = useRef(0)
  const go = (to: number) => {
    const now = Date.now()
    if (now - lastTurnRef.current < 450) return
    lastTurnRef.current = now
    tap()
    const target = Math.max(0, Math.min(pages.length - 1, to))
    if (target === safeIndex) return
    setDir(to > safeIndex ? 1 : -1)
    if (!reduced) setLeaving(page)
    setIndex(target)
  }
  const next = () => (safeIndex === pages.length - 1 ? finish() : go(safeIndex + 1))
  // "Skip setup" goes straight into the app; anything unanswered keeps its default.
  const skip = () => finish()

  const toggleHabit = (h: PhoneHabit) => {
    tap()
    update({ habits: profile.habits.includes(h) ? profile.habits.filter((x) => x !== h) : [...profile.habits, h] })
  }


  const mindStage = (p: number) => copy.mind.stages[Math.min(copy.mind.stages.length - 1, Math.floor(p * copy.mind.stages.length))]!
  const scene = PAGE_SCENE[page]
  const button = page === 'intro' ? copy.intro.button : page === 'science' ? copy.science.button : copy.continue
  const inDevPreview = canPreviewFreeTier && devPreviewFree
  // The question sits at the same height on every page, a little below the
  // dots; the answers follow right under it (the intro is the one centred page).
  const titleTop = Math.round(height * 0.045)

  /** One page's answers. Rendered for the page arriving, and for the one fading out under it. */
  const renderAnswers = (pg: Page) => (
    <>
              {pg === 'intro' ? (
                <View style={styles.introWrap}>
                  <Rise delay={itemDelay(0)} reduced={reduced} style={styles.center}>
                    <FloatingLens reduced={reduced} />
                  </Rise>
                  <Rise delay={itemDelay(2)} reduced={reduced} style={styles.introCopy}>
                    {/* The question leads; the lens already says it's Inverna. */}
                    <Text style={[styles.brandName, { color: color.ink3 }]}>{copy.intro.name}</Text>
                    <Text
                      style={[styles.tagline, { color: color.ink }]}
                      accessibilityRole="header"
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                    >
                      {copy.intro.tagline}
                    </Text>
                    <Text style={[styles.subline, { color: color.ink2 }]}>{copy.intro.subline}</Text>
                    <Text style={[styles.madeFor, { color: color.ink3 }]}>{copy.intro.madeFor}</Text>
                    {unlocked ? null : <Text style={[styles.note, styles.oneTime, { color: color.ink3 }]}>{copy.intro.oneTime}</Text>}
                  </Rise>
                </View>
              ) : null}

              {pg === 'science' ? (
                <View style={styles.scienceStack}>
                  <Rise delay={itemDelay(0)} reduced={reduced}>
                    <SignalsLoop reduced={reduced} />
                  </Rise>
                  <Rise delay={itemDelay(2)} reduced={reduced}>
                    <ScienceLink
                      label={`${copy.science.more} ›`}
                      onPress={() => {
                        setScienceOpen(true)
                      }}
                    />
                  </Rise>
                </View>
              ) : null}

              {pg === 'bedtime' ? (
                <View style={styles.stack}>
                  <Rise delay={itemDelay(0)} reduced={reduced}>
                    <SleepAround
                      schedule={schedule}
                      giveOrTake="hidden"
                      onChange={(patch) => {
                        bedtimeTouched.current = true
                        setSchedule({ ...patch, enabled: true })
                      }}
                    />
                  </Rise>
                  <Rise delay={itemDelay(1)} reduced={reduced} style={styles.privacy}>
                    <Lock size={13} strokeWidth={1.8} color={color.ink3} />
                    <Text style={[styles.privacyText, { color: color.ink3 }]}>{copy.bedtime.private}</Text>
                  </Rise>
                </View>
              ) : null}

              {pg === 'mind' ? (
                <Rise delay={itemDelay(0)} reduced={reduced} style={styles.stack}>
                  <View style={{ marginHorizontal: -(sideMargin + 4) }}>
                    <MindTangle busy={profile.mind} reduced={reduced} height={Math.round(Math.min(190, Math.max(120, height * 0.19)))} />
                  </View>
                  <PillSlider
                    fillColors={[MIND_CALM_FILL, MIND_BUSY_FILL]}
                    value={profile.mind}
                    onChange={(v) => update({ mind: v })}
                    title={copy.mind.label}
                    valueLabel={mindStage}
                    left={<Moon size={16} strokeWidth={1.65} color={color.ink3} />}
                    right={<Waves size={17} strokeWidth={1.65} color={color.accent} />}
                  />
                </Rise>
              ) : null}

              {pg === 'habits' ? (
                <View style={styles.habitList}>
                  {PHONE_HABITS.map((h, i) => {
                    const on = profile.habits.includes(h)
                    const Icon = HABIT_ICON[h]
                    return (
                      <Rise key={h} delay={itemDelay(i)} reduced={reduced}>
                        <Pressable
                          onPress={() => toggleHabit(h)}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: on }}
                          style={({ pressed }) => [{ transform: [{ scale: pressed ? 0.98 : 1 }] }]}
                        >
                          <GlassSurface variant="card" radius={16} accent={on} interactive style={styles.habitRow}>
                            <Icon size={18} strokeWidth={1.7} color={on ? color.accent : color.ink2} />
                            <Text style={[styles.habitText, { color: on ? color.ink : color.ink2 }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
                              {copy.habits.habits[h]}
                            </Text>
                            <View style={[styles.check, { borderColor: on ? color.accent : color.line, backgroundColor: on ? color.accent : 'transparent' }]}>
                              {on ? <Check size={13} strokeWidth={2.6} color={color.accentInk} /> : null}
                            </View>
                          </GlassSurface>
                        </Pressable>
                      </Rise>
                    )
                  })}
                  <Rise delay={itemDelay(PHONE_HABITS.length)} reduced={reduced} style={styles.privacy}>
                    <Lock size={13} strokeWidth={1.8} color={color.ink3} />
                    <Text style={[styles.privacyText, { color: color.ink3 }]}>{copy.habits.note}</Text>
                  </Rise>
                </View>
              ) : null}

              {pg === 'ready' ? (
                <View style={styles.readyStack}>
                  <Rise delay={itemDelay(0)} reduced={reduced}>
                    <GlassSurface variant="card" radius={18} style={styles.freeCard}>
                      <View style={styles.freeHead}>
                        <View style={styles.freeCheck}>
                          <Check size={12} strokeWidth={2.6} color="#7CE0B0" />
                        </View>
                        <Text style={[styles.freeHeading, { color: color.ink }]}>{copy.ready.freeHeading}</Text>
                      </View>
                      <Text style={[styles.freeSummary, { color: color.ink2 }]}>{copy.ready.freeSummary}</Text>
                    </GlassSurface>
                  </Rise>
                  <Rise delay={itemDelay(1)} reduced={reduced} style={styles.readySection}>
                    <Text style={[styles.readyKicker, { color: UPGRADE_INK }]}>{copy.ready.unlockHeading}</Text>
                    <UnlockFeatureStack compact />
                  </Rise>
                  <Rise delay={itemDelay(2)} reduced={reduced}>
                    <TrustPillGrid />
                  </Rise>
                  {unlockFamily ? (
                    <View style={styles.readyFamily}>
                      <Users size={13} strokeWidth={1.8} color={UPGRADE_INK} />
                      <Text style={[styles.readySubNote, { color: color.ink3 }]}>{paywallCopy.familySharing}</Text>
                    </View>
                  ) : null}
                  {inDevPreview ? (
                    <Text style={[styles.readySubNote, styles.readyCenter, { color: UPGRADE_INK }]}>
                      {paywallCopy.devPreviewNote}
                    </Text>
                  ) : null}
                  {unlockNote || (unlockUnreachable && !unlockPrice && !unlockLoading && !inDevPreview) ? (
                    <View style={styles.readyStatusWrap}>
                      <Text accessibilityLiveRegion="polite" style={[styles.readySubNote, styles.readyCenter, { color: color.ink2 }]}>
                        {unlockNote ?? paywallCopy.unreachable}
                      </Text>
                      {unlockUnreachable && !unlockPrice && !unlockLoading && !inDevPreview ? (
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => {
                            setUnlockNote(null)
                            void useUnlock.getState().check()
                          }}
                          hitSlop={8}
                        >
                          <Text style={[styles.readyRetry, { color: UPGRADE_INK }]}>{paywallCopy.retry}</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              ) : null}
    </>
  )

  return (
    <View style={styles.root}>
      <AmbientBackdrop presetId={scene} />
      <EdgeSwipeBack onBack={() => go(safeIndex - 1)} enabled={safeIndex > 0}>
        <Animated.View
          style={[
            styles.frame,
            { paddingTop: insets.top + 6, paddingBottom: Math.max(insets.bottom, 16) + 8, paddingHorizontal: sideMargin + 4 },
            frameStyle,
          ]}
        >
          {/* Back on the left, the steps in the middle, Skip setup and mute on the right. */}
          <View style={styles.top}>
            <View style={styles.topSide}>
              {safeIndex > 0 ? (
                <GlassButton onPress={() => go(safeIndex - 1)} label={copy.back}>
                  <ChevronLeft size={21} strokeWidth={1.9} color={color.ink} style={{ marginLeft: -2 }} />
                </GlassButton>
              ) : null}
            </View>
            {inSetup ? (
              <View style={styles.dots} accessibilityLabel={`Step ${safeIndex - SETUP_START + 1} of ${setupPages.length}`}>
                {setupPages.map((p, i) => (
                  <StepDot key={p} active={i === safeIndex - SETUP_START} accent={color.accent} reduced={reduced} />
                ))}
              </View>
            ) : (
              <View style={styles.dots} />
            )}
            <View style={[styles.topSide, styles.topSideEnd]}>
              {page !== 'ready' ? (
                <Pressable
                  onPress={skip}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={copy.skip}
                  style={({ pressed }) => [{ opacity: pressed ? 0.75 : 1 }]}
                >
                  <GlassSurface variant="pill" radius={999} interactive style={styles.skipPill}>
                    <Text style={[styles.skipText, { color: color.ink2 }]} numberOfLines={1}>
                      {copy.skip}
                    </Text>
                  </GlassSurface>
                </Pressable>
              ) : null}
              <GlassButton onPress={toggleMuted} label={muted ? copy.unmute : copy.mute}>
                {muted ? (
                  <VolumeX size={18} strokeWidth={1.8} color={color.ink3} />
                ) : (
                  <Volume2 size={18} strokeWidth={1.8} color={color.ink} />
                )}
              </GlassButton>
            </View>
          </View>

          <HandoffTitle
            text={copy[page].title}
            dir={dir}
            reduced={reduced}
            style={[styles.titleBox, { marginTop: titleTop, height: TITLE_BOX * Math.min(TITLE_MAX_SCALE, Math.max(1, fontScale)) }]}
            textStyle={[styles.title, { color: color.ink }]}
          />

          {/* Answers: centred in the space below the question, swapped in place. */}
          <View style={styles.answers}>
            {/* The page you left keeps its elements while it fades, so nothing replays. */}
            {(leaving && leaving !== page ? [leaving, page] : [page]).map((pg) => (
              <AnswerLayer
                key={pg}
                leaving={pg !== page}
                onGone={() => setLeaving((l) => (l === pg ? null : l))}
                style={styles.answerLayer}
              >
                {/* Scrolls when large text or a short window (iPad Split View) needs more room. */}
                <FitScroll
                  bleed={pg === 'mind'}
                  contentContainerStyle={[styles.answerScroll, pg === 'intro' ? styles.answerCentred : null]}
                >
                  {renderAnswers(pg)}
                </FitScroll>
              </AnswerLayer>
            ))}
          </View>
          {/* Same place on every page; the final tier-explainer gives two equal, honest choices. */}
          {page === 'ready' ? (
            <View style={styles.readyFooter}>
              <Button
                variant="upgrade"
                block
                disabled={unlockBusy !== null || unlockLoading || !unlockPrice}
                onPress={() => void buyFromOnboarding()}
              >
                {unlockBusy === 'buy' || (unlockLoading && !unlockPrice) ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  paywallCopy.cta(unlockPrice)
                )}
              </Button>
              <Button variant="quiet" block onPress={finish}>
                {copy.ready.startFree}
              </Button>
              <Pressable
                accessibilityRole="button"
                disabled={unlockBusy !== null}
                onPress={() => void restoreFromOnboarding()}
                hitSlop={8}
                style={styles.restoreLink}
              >
                <Text style={[styles.restoreLinkText, { color: color.ink3 }]}>
                  {unlockBusy === 'restore' ? '…' : paywallCopy.restore}
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.footer}>
              <View style={styles.fill}>
                <Button variant="primary" block onPress={next}>
                  {button}
                </Button>
              </View>
            </View>
          )}
        </Animated.View>
      </EdgeSwipeBack>
      <ScienceSheet open={scienceOpen} onClose={() => setScienceOpen(false)} />
    </View>
  )
}

/**
 * Scrolls only when its content doesn't fit, so the bedtime wheel and the
 * sliders keep their own gestures on a normal screen.
 */
function FitScroll({
  bleed = false,
  contentContainerStyle,
  children,
}: {
  bleed?: boolean
  contentContainerStyle: StyleProp<ViewStyle>
  children: ReactNode
}) {
  const [box, setBox] = useState(0)
  const [content, setContent] = useState(0)
  return (
    <ScrollView
      bounces={false}
      scrollEnabled={content > box + 1}
      showsVerticalScrollIndicator={content > box + 1}
      keyboardShouldPersistTaps="handled"
      style={bleed ? { overflow: 'visible' } : undefined}
      onLayout={(e) => setBox(e.nativeEvent.layout.height)}
      onContentSizeChange={(_, h) => setContent(h)}
      contentContainerStyle={contentContainerStyle}
    >
      {children}
    </ScrollView>
  )
}

/** The intro's mark in a glass lens over twilight indigo, drifting gently. */
function FloatingLens({ reduced }: { reduced: boolean }) {
  const covered = useCovered()
  // Still while the phone is locked or Inverna is in the background.
  const appActive = useAppActive()
  const time = useAmbientTime(!reduced && !covered && appActive)
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: -4 + 8 * swing(time.get(), 8.4) }] }))
  // The scene's rings grow from the lens, not from a fixed spot up the screen.
  // Measured after the page has risen into place.
  const ref = useRef<ComponentRef<typeof View>>(null)
  useEffect(() => {
    const id = setTimeout(() => {
      ref.current?.measureInWindow((_x, y, _w, h) => {
        if (h > 0) sceneFocus.set(y + h / 2)
      })
    }, 900)
    return () => {
      clearTimeout(id)
      sceneFocus.set(null)
    }
  }, [])
  return (
    <Animated.View style={style}>
      <View ref={ref} collapsable={false}>
      <GlassLens size={164} bounce="#9D8DF7" light="#F2DFB6">
        <InvernaMark size={104} draw={!reduced} delay={280} duration={1500} />
      </GlassLens>
      </View>
    </Animated.View>
  )
}

/** A round glass button for the top bar (back, mute), like the system's own. */
function GlassButton({ onPress, label, children }: { onPress: () => void; label: string; children: ReactNode }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [{ transform: [{ scale: pressed ? 0.92 : 1 }] }]}
    >
      <GlassSurface variant="pill" radius={20} interactive style={styles.glassBtn}>
        {children}
      </GlassSurface>
    </Pressable>
  )
}

/** Progress: the active dot is a pill that slides between steps. */
function StepDot({ active, accent, reduced }: { active: boolean; accent: string; reduced: boolean }) {
  const w = useSharedValue(active ? 18 : 6)
  useEffect(() => {
    w.set(reduced ? (active ? 18 : 6) : withTiming(active ? 18 : 6, { duration: 260, easing: EASE_OUT, reduceMotion: ReduceMotion.System }))
  }, [active, reduced, w])
  const style = useAnimatedStyle(() => ({ width: w.get() }))
  return <Animated.View style={[styles.dot, { backgroundColor: active ? accent : 'rgba(255,255,255,0.26)' }, style]} />
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000000',
  },
  fill: {
    flex: 1,
  },
  frame: {
    flex: 1,
    width: '100%',
    maxWidth: FRAME_MAX_WIDTH,
    alignSelf: 'center',
  },
  top: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topSide: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  topSideEnd: {
    justifyContent: 'flex-end',
  },
  glassBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipPill: {
    height: 40,
    paddingHorizontal: 15,
    justifyContent: 'center',
  },
  skipText: {
    fontSize: 14.5,
    fontWeight: '500',
  },
  dots: {
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
  },
  dot: {
    height: 5,
    borderRadius: 2.5,
  },
  titleBox: {
    height: TITLE_BOX,
  },
  title: {
    fontSize: 30,
    fontWeight: '600',
    letterSpacing: -0.6,
    lineHeight: 36,
  },
  answers: {
    flex: 1,
  },
  answerLayer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  answerScroll: {
    flexGrow: 1,
    paddingTop: 28,
    paddingBottom: 12,
    justifyContent: 'flex-start',
  },
  /** The welcome: centred a little above the middle, where the eye rests (the slot above has no title). */
  answerCentred: {
    paddingTop: 0,
    paddingBottom: 120,
    justifyContent: 'center',
  },
  center: {
    alignItems: 'center',
  },
  introWrap: {
    alignItems: 'center',
    gap: 30,
    paddingHorizontal: 8,
  },
  introCopy: {
    alignItems: 'center',
    gap: 10,
  },
  brandName: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: 2.4,
    textTransform: 'uppercase',
  },
  /** One line: the question reads as one thought. Shrinks a little on narrow phones rather than breaking. */
  tagline: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '600',
    letterSpacing: -0.7,
    textAlign: 'center',
    alignSelf: 'stretch',
  },
  subline: {
    fontSize: 18,
    lineHeight: 26,
    textAlign: 'center',
    marginTop: 4,
  },
  madeFor: {
    fontSize: 16,
    lineHeight: 23,
    textAlign: 'center',
    marginTop: 10,
  },
  scienceStack: {
    gap: 10,
  },
  stack: {
    gap: 14,
  },
  privacy: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
  },
  privacyText: {
    fontSize: 13,
  },
  habitList: {
    gap: 8,
  },
  habitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    height: 50,
  },
  habitText: {
    flex: 1,
    fontSize: 15,
    fontWeight: '500',
  },
  check: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  note: {
    fontSize: 13,
    marginLeft: 4,
  },
  oneTime: {
    marginLeft: 0,
    marginTop: 6,
    textAlign: 'center',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 12,
  },
  readyStack: {
    gap: 12,
  },
  freeCard: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 4,
  },
  freeHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  freeCheck: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(82, 204, 146, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(82, 204, 146, 0.36)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  freeHeading: {
    fontSize: 14.5,
    fontWeight: '600',
  },
  freeSummary: {
    fontSize: 13.5,
    lineHeight: 19,
  },
  readySection: {
    gap: 8,
  },
  readyKicker: {
    fontSize: 13,
    fontWeight: '600',
    marginLeft: 2,
  },
  readyFamily: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  readySubNote: {
    fontSize: 12.5,
    lineHeight: 17,
  },
  readyCenter: {
    textAlign: 'center',
  },
  readyStatusWrap: {
    alignItems: 'center',
    gap: 4,
  },
  readyRetry: {
    fontSize: 13,
    fontWeight: '600',
  },
  readyFooter: {
    gap: 8,
    paddingTop: 10,
  },
  restoreLink: {
    alignSelf: 'center',
    paddingVertical: 4,
  },
  restoreLinkText: {
    fontSize: 13,
  },
})
