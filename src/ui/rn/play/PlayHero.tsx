/**
 * Play's hero: the big line and the one under it (tap to change tonight's
 * bedtime), the accessory slot (the wind-down timeline, the two choices past
 * bedtime, or the sound's ribbon), and the sound with its timer.
 */
import { useEffect, useRef, useState, type ComponentRef } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { Text } from '@/ui/rn/Text'
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { useIsFocused, useRouter } from 'expo-router'
import { Pause, Play, Timer } from 'lucide-react-native'
import { paletteFamily, resolveBackdrop, SCENE_PALETTES } from '@/core/backdrop/scenes'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { onboarding as onboardingCopy, play as copy } from '@/ui/copy'
import { useCovered } from '@/ui/rn/ambientClock'
import { useOnboardingOverlay, type OverlayPhase } from '@/ui/rn/arrival'
import { GlassSurface } from '@/ui/rn/Glass'
import { WaveLift } from '@/ui/rn/IslandBreath'
import { useAppActive, useReducedMotion } from '@/ui/rn/hooks'
import { EASE_OUT, FadeSwap, Rise } from '@/ui/rn/motion'
import { holdPrompts } from '@/ui/rn/promptGate'
import { SoundGlyph } from '@/ui/rn/SoundGlyph'
import { SoundRibbon } from '@/ui/rn/sound/SoundRibbon'
import { resolveTimer, UNTIL_LIGHTS_OUT, useAmbientToggle, useSceneSound, useSound } from '@/ui/state/sound'
import { useSettings } from '@/ui/state/settings'
import { useIsUnlocked } from '@/ui/state/unlock'
import { HoldMenu } from '@/ui/rn/HoldMenu'
import { SoundSwitchMenu } from '@/ui/rn/SoundSwitchMenu'
import { timerMenu } from '@/ui/rn/TimerSheet'
import { clock12, type Hero } from './hero'

/** How far the sound pill's words follow the text size: the pill doesn't grow. */
const SOUND_ROW_MAX_SCALE = 1.25

/** Least height the hero needs: the big line, one line under it, and the accessory slot. */
export const HERO_MIN = 144
export const SOUND_ROW_H = 48
/** How far below its place the ribbon, sound row and subtitle wait before rising in. */
const AROUND_RISE = 10
const ARRIVE_HERO = { distance: 16, scaleFrom: 0.985, duration: 720 } as const
/** The big line's slot: fits the countdown (54pt, 44pt compact), which is taller than a phrase. */
const TITLE_SLOT = 68
const TITLE_SLOT_COMPACT = 56

export function PlayHero({
  hero,
  running,
  insetTop,
  sideMargin,
  width,
  isCompact,
  reduced,
  revealPhase = 'idle',
  holdHeroPhrase = false,
  topReserve = 0,
  onBedtime,
  onTimer,
}: {
  hero: Hero
  /** A wind-down is running: the bedtime can't be changed from here meanwhile. */
  running: boolean
  insetTop: number
  sideMargin: number
  width: number
  isCompact: boolean
  reduced: boolean
  /** Onboarding overlay state: while active, Play waits silently; on handoff, builds around the title. */
  revealPhase?: OverlayPhase
  /** Holds "See you tonight" in the hero slot during the onboarding handoff so nothing jumps. */
  holdHeroPhrase?: boolean
  /**
   * Room kept clear at the top for the Free capsule (its measured bottom edge).
   * The big line is centred across the whole width, so whatever its words and
   * however big the text, it can only meet the capsule by sharing its band.
   */
  topReserve?: number
  onBedtime: () => void
  onTimer: () => void
}) {
  const router = useRouter()
  const { color } = useTokenColors()
  const ambient = useAmbientToggle()
  // While a sound plays, its pill says when it fades.
  const stopAt = useSound((s) => s.stopAt)
  const soundTimerChoice = useSound((s) => s.timer)
  const sleepTimer = useSettings((s) => s.sleepTimer)
  const unlocked = useIsUnlocked()
  const fadeClock = ambient.playing && stopAt ? clock12(new Date(stopAt)) : null
  const fadeLine = ambient.playing ? (fadeClock ? copy.untilShort(fadeClock) : copy.playsAllNightShort) : null

  const phraseFont = isCompact ? 28 : 32
  // "See you tonight" stays until onboarding lets it go, then crossfades to Play's own line.
  const [heldPhrase, setHeldPhrase] = useState(holdHeroPhrase)
  const titleFade = useSharedValue(1)
  useEffect(() => {
    if (holdHeroPhrase) {
      setHeldPhrase(true)
      return
    }
    if (!heldPhrase) return
    const swap = () => {
      setHeldPhrase(false)
      titleFade.set(
        withTiming(1, {
          duration: 520,
          easing: EASE_OUT,
          reduceMotion: ReduceMotion.System,
        }),
      )
    }
    if (reduced) return swap()
    titleFade.set(
      withTiming(0, { duration: 280, easing: EASE_OUT, reduceMotion: ReduceMotion.System }, (done) => {
        if (done) scheduleOnRN(swap)
      }),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the hold changes
  }, [holdHeroPhrase])
  const titleStyle = useAnimatedStyle(() => ({ opacity: titleFade.get() }))
  const showingPhrase = heldPhrase || Boolean(hero.phrase)
  const displayBig = heldPhrase ? onboardingCopy.night.seeYouTonight : hero.big

  // Measure the exact window Y of the big hero text so Onboarding's "See you tonight"
  // sits on the exact same pixel and hands off without moving.
  const bigRef = useRef<ComponentRef<typeof Text>>(null)
  const measureBig = () => {
    bigRef.current?.measureInWindow((_x, y, _w, h) => {
      if (h > 0 && Number.isFinite(y)) {
        useOnboardingOverlay.getState().setHeroSlot(y, phraseFont)
      }
    })
  }
  useEffect(() => {
    if (revealPhase !== 'active') return
    const t = setTimeout(measureBig, 300)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealPhase, insetTop, width, isCompact])

  // During onboarding, surrounding elements (subtitle, ribbon, sound pill) wait at 0,
  // then rise calmly around "See you tonight" when handoff begins.
  const around = useSharedValue(revealPhase === 'active' ? 0 : 1)
  useEffect(() => {
    if (revealPhase === 'active') {
      around.set(0)
      return
    }
    if (revealPhase === 'handoff') {
      around.set(0)
      around.set(
        reduced
          ? 1
          : withDelay(
              520,
              withTiming(1, {
                duration: 1050,
                easing: EASE_OUT,
                reduceMotion: ReduceMotion.System,
              }),
            ),
      )
      return
    }
    around.set(1)
  }, [revealPhase, reduced, around])
  const aroundStyle = useAnimatedStyle(() => ({
    opacity: around.get(),
    transform: [{ translateY: (1 - around.get()) * AROUND_RISE }],
  }))
  const titleOpacity = revealPhase === 'active' ? 0 : 1

  return (
    <WaveLift baseX={0} baseY={insetTop} amount={0.5} style={styles.heroLift}>
      {/* While hidden behind onboarding, skip the initial Rise offset so measureInWindow captures exact resting Y. */}
      <Rise {...ARRIVE_HERO} delay={90} reduced={reduced || revealPhase !== 'idle'} style={[styles.hero, { minHeight: HERO_MIN + topReserve, paddingTop: topReserve }]}>
        <Pressable
          onPress={onBedtime}
          disabled={running || revealPhase !== 'idle'}
          accessibilityRole="button"
          accessibilityLabel={heldPhrase ? displayBig : `${displayBig} ${hero.sub}`}
          accessibilityHint="Change tonight's bedtime"
          style={({ pressed }) => [styles.heroTap, { opacity: pressed ? 0.78 : 1 }]}
        >
          {/* A new idea of the evening (getting ready starts, bedtime passes) fades in; a ticking countdown just ticks. */}
          <FadeSwap swapKey={hero.phrase ? `p:${hero.big}` : 'countdown'} reduced={reduced || revealPhase !== 'idle'}>
            {/* One height for the greeting and the countdown alike, so a change up here never moves what's below. */}
            <Animated.View style={[titleStyle, styles.titleSlot, { height: isCompact ? TITLE_SLOT_COMPACT : TITLE_SLOT }]}>
              <Text
                ref={bigRef}
                onLayout={measureBig}
                style={[
                  showingPhrase ? styles.phrase : styles.big,
                  {
                    color: color.ink,
                    fontSize: showingPhrase ? phraseFont : isCompact ? 44 : 54,
                    opacity: titleOpacity,
                  },
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
                // Display text, already 54pt: it doesn't grow with the text size (grown, it shrank to fit and ran under Free).
                maxFontSizeMultiplier={1}
              >
                {displayBig}
              </Text>
            </Animated.View>
            {/* Nothing under "See you tonight": Play's own line comes in with Play's own words. */}
            <Animated.View style={[aroundStyle, titleStyle]}>
              <Text style={[styles.sub, { color: color.ink2 }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
                {heldPhrase ? ' ' : hero.sub}
              </Text>
            </Animated.View>
          </FadeSwap>
        </Pressable>

        {/* The sound, as a ribbon of light. Always here: the evening's progress is the
            countdown above and the bar filling toward lights out, so nothing swaps in. */}
        <Animated.View style={[styles.accessory, aroundStyle]}>
          <View style={[styles.ribbon, { marginHorizontal: -sideMargin }]} pointerEvents="none">
            <PlayRibbon width={width} active={revealPhase !== 'active'} />
          </View>
        </Animated.View>
        {/* The sound, right by its ribbon: what plays and when it fades (tap to open Sounds), play or pause, and its timer. */}
        <Animated.View style={[styles.soundRow, aroundStyle]}>
          {/* No scale on press: scaling iOS glass makes it resample and flicker. */}
          {/* A tap opens Sounds; a hold opens the sounds right here, to switch without going there. */}
          <SoundSwitchMenu
            fill
            style={styles.soundSlot}
            onPress={() => {
              holdPrompts(4000)
              router.push('/sounds')
            }}
            accessibilityLabel={`${ambient.name}${fadeLine ? `, ${stopAt ? copy.fadesAt(fadeClock ?? '') : copy.playsAllNight}` : ''}`}
            accessibilityHint={copy.soundOpenHint}
          >
          <GlassSurface variant="pill" radius={SOUND_ROW_H / 2} accent={ambient.playing} style={[styles.soundSlot, styles.soundPill]}>
            <View style={styles.soundOpen}>
              <View
                style={[
                  styles.soundIcon,
                  {
                    backgroundColor: ambient.playing ? color.accentWash : 'rgba(255,255,255,0.06)',
                  },
                ]}
              >
                <SoundGlyph icon={ambient.icon} size={16} color={ambient.playing ? color.accent : color.ink2} />
              </View>
              {/* A pill of fixed height: its words stop at 1.25× (like the time wheel's digits), and both give a little to fit. */}
              <Text
                style={[styles.soundName, { color: color.ink }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.7}
                maxFontSizeMultiplier={SOUND_ROW_MAX_SCALE}
              >
                {ambient.name}
              </Text>
              <Text
                style={[styles.soundFade, { color: color.ink3 }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
                maxFontSizeMultiplier={SOUND_ROW_MAX_SCALE}
              >
                {fadeLine ?? ''}
              </Text>
            </View>
          </GlassSurface>
          </SoundSwitchMenu>
          {/* Play or pause, and the timer: round glass buttons together at the right. */}
          <Pressable
            onPress={() => {
              holdPrompts(4000)
              ambient.toggle()
            }}
            accessibilityRole="button"
            accessibilityLabel={ambient.playing ? `Pause ${ambient.name}` : `Play ${ambient.name}`}
            style={({ pressed }) => [{ opacity: pressed ? 0.7 : 1 }]}
          >
            <GlassSurface variant="pill" radius={SOUND_ROW_H / 2} interactive style={styles.roundBtn}>
              {ambient.playing ? (
                <Pause size={17} strokeWidth={2} color={color.ink} fill={color.ink} />
              ) : (
                <Play size={17} strokeWidth={2} color={color.ink} fill={color.ink} style={styles.playNudge} />
              )}
            </GlassSurface>
          </Pressable>
          {/* A tap opens the timer sheet; a hold picks a time right here. */}
          <HoldMenu
            onPress={() => {
              holdPrompts(4000)
              onTimer()
            }}
            accessibilityLabel={copy.timerLabel}
            accessibilityHint={copy.timerHint}
            sections={timerMenu({
              value: ambient.playing ? soundTimerChoice : sleepTimer,
              endClock: clock12(new Date(Date.now() + resolveTimer(UNTIL_LIGHTS_OUT) * 60_000)),
              unlocked,
              onSelect: (m) => useSound.getState().setTimer(m),
            })}
          >
            <GlassSurface variant="pill" radius={SOUND_ROW_H / 2} style={styles.roundBtn}>
              <Timer size={18} strokeWidth={1.7} color={stopAt && ambient.playing ? color.accent : color.ink2} />
            </GlassSurface>
          </HoldMenu>
        </Animated.View>
      </Rise>
    </WaveLift>
  )
}

/** Room above and below the ribbon's waves for their glow to fade out (it overflows its slot). */
const RIBBON_PAD = 22

/** The ribbon on Play follows whatever sound is playing (or would play), in its scene's colour. */
function PlayRibbon({ width, active = true }: { width: number; active?: boolean }) {
  const { color } = useTokenColors()
  const playing = useSound((s) => s.playing)
  const breathHz = useSound((s) => s.descent.breathHz)
  const focused = useIsFocused()
  const appActive = useAppActive()
  const covered = useCovered()
  const reduced = useReducedMotion()
  const sceneOf = useSceneSound()
  const mix = sceneOf.mix
  const palette = SCENE_PALETTES[paletteFamily(resolveBackdrop(sceneOf.presetId, mix))]
  const l = mix?.layers ?? {}
  const energy = (l.rain ?? 0) + (l.waves ?? 0) + (l.fire ?? 0) + (l.wind ?? 0) + (l.brown ?? 0) + (l.pink ?? 0) + (mix?.padGain ?? 0) * 0.8
  return (
    <SoundRibbon
      width={width}
      height={56 + RIBBON_PAD * 2}
      pad={RIBBON_PAD}
      playing={playing}
      animate={active && focused && appActive && !reduced && !covered}
      motion={Math.min(1, energy / 2.4)}
      breathHz={breathHz}
      tint={palette.caustic}
      accent={color.accent}
    />
  )
}

const styles = StyleSheet.create({
  heroLift: {
    flex: 1,
  },
  hero: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  titleSlot: {
    justifyContent: 'center',
    alignItems: 'center',
    alignSelf: 'stretch',
  },
  heroTap: {
    alignItems: 'center',
    alignSelf: 'stretch',
    paddingHorizontal: 12,
  },
  big: {
    fontWeight: '200',
    letterSpacing: -1.6,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  phrase: {
    fontWeight: '300',
    letterSpacing: -0.6,
    textAlign: 'center',
    marginVertical: 8,
  },
  sub: {
    fontSize: 15,
    height: 20,
    // Its fade wrapper stretches the full width, so the line centres itself.
    textAlign: 'center',
  },
  accessory: {
    alignSelf: 'stretch',
    height: 56,
    justifyContent: 'flex-end',
  },
  ribbon: {
    height: 56,
    // The canvas is taller than the slot so the glow can fade out; it overlaps
    // the space around it without taking any.
    justifyContent: 'center',
    overflow: 'visible',
  },
  soundRow: {
    alignSelf: 'stretch',
    height: SOUND_ROW_H,
    flexDirection: 'row',
    gap: 10,
  },
  soundSlot: {
    flex: 1,
  },
  soundPill: {
    height: SOUND_ROW_H,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 8,
  },
  soundOpen: {
    flex: 1,
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingRight: 16,
  },

  soundIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  soundName: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  // The time keeps its room on a small iPhone; a long name gives way first.
  soundFade: {
    flexGrow: 1,
    flexShrink: 0.5,
    fontSize: 13,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  /** The play triangle sits a touch right of centre so it looks centred. */
  playNudge: {
    marginLeft: 2,
  },
  roundBtn: {
    width: SOUND_ROW_H,
    height: SOUND_ROW_H,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
