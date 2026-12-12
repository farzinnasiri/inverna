/**
 * Play's hero: the big line and the one under it (tap to change tonight's
 * bedtime), and the sound's ribbon.
 */
import { useEffect, useRef, useState, type ComponentRef } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { Text } from '@/ui/rn/Text'
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { useIsFocused } from 'expo-router'
import { paletteFamily, resolveBackdrop, SCENE_PALETTES } from '@/core/backdrop/scenes'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { onboarding as onboardingCopy } from '@/ui/copy'
import { useCovered } from '@/ui/rn/ambientClock'
import { useOnboardingOverlay, type OverlayPhase } from '@/ui/rn/arrival'
import { WaveLift } from '@/ui/rn/IslandBreath'
import { useAppActive, useReducedMotion } from '@/ui/rn/hooks'
import { EASE_OUT, FadeSwap, Rise } from '@/ui/rn/motion'
import { SoundRibbon } from '@/ui/rn/sound/SoundRibbon'
import { useSceneSound, useSound } from '@/ui/state/sound'
import type { Hero } from './hero'

/** Least height the hero needs: the big line, one line under it, and the accessory slot. */
export const HERO_MIN = 144
/** How far below its place the ribbon and subtitle wait before rising in. */
const AROUND_RISE = 10
const ARRIVE_HERO = { distance: 16, scaleFrom: 0.985, duration: 720 } as const
/** The big line's slot, kept at its old countdown height so the bar and games below don't move. */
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
}) {
  const { color } = useTokenColors()
  const phraseFont = isCompact ? 28 : 32
  // "See you tonight" stays until onboarding lets it go, then crossfades to Play's own line.
  const [heldPhrase, setHeldPhrase] = useState(holdHeroPhrase)
  const titleFade = useSharedValue(1)
  const subFade = useSharedValue(1)
  useEffect(() => {
    if (holdHeroPhrase) {
      setHeldPhrase(true)
      return
    }
    if (!heldPhrase) return
    const swap = () => {
      setHeldPhrase(false)
      const back = { duration: 520, easing: EASE_OUT, reduceMotion: ReduceMotion.System }
      titleFade.set(withTiming(1, back))
      subFade.set(withTiming(1, back))
    }
    if (reduced) return swap()
    subFade.set(0)
    // Play's own line is the same words (most evenings): they stay, and only the line under them comes in.
    if (hero.big === onboardingCopy.night.seeYouTonight) return swap()
    titleFade.set(
      withTiming(0, { duration: 280, easing: EASE_OUT, reduceMotion: ReduceMotion.System }, (done) => {
        if (done) scheduleOnRN(swap)
      }),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the hold changes
  }, [holdHeroPhrase])
  const titleStyle = useAnimatedStyle(() => ({ opacity: titleFade.get() }))
  const subStyle = useAnimatedStyle(() => ({ opacity: subFade.get() }))
  const displayBig = heldPhrase ? onboardingCopy.night.seeYouTonight : hero.big

  // Measure the exact window Y of the big hero text so Onboarding's "See you tonight"
  // sits on the exact same pixel and hands off without moving. Only while
  // onboarding covers Play: later, the arrival's wave is moving it.
  const bigRef = useRef<ComponentRef<typeof Text>>(null)
  const measureBig = () => {
    if (revealPhase !== 'active') return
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
  }, [revealPhase, insetTop, width, isCompact, topReserve])

  // During onboarding, surrounding elements (subtitle, ribbon) wait at 0,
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
  // Onboarding draws the words until it's gone: two of them, a few points apart, read as two rows.
  const titleOpacity = revealPhase === 'idle' ? 1 : 0

  return (
    <WaveLift baseX={0} baseY={insetTop} amount={0.5} style={styles.heroLift}>
      {/* While hidden behind onboarding, skip the initial Rise offset so measureInWindow captures exact resting Y. */}
      <Rise {...ARRIVE_HERO} delay={90} reduced={reduced || revealPhase !== 'idle'} style={[styles.hero, { minHeight: HERO_MIN + topReserve, paddingTop: topReserve }]}>
        <Pressable
          onPress={onBedtime}
          // The words move with this (the Free capsule takes its room once the App Store answers), which
          // their own onLayout doesn't see.
          onLayout={measureBig}
          disabled={running || revealPhase !== 'idle'}
          accessibilityRole="button"
          accessibilityLabel={heldPhrase ? displayBig : `${displayBig} ${hero.sub}`}
          accessibilityHint="Change tonight's bedtime"
          style={({ pressed }) => [styles.heroTap, { opacity: pressed ? 0.78 : 1 }]}
        >
          {/* A new idea of the evening (getting ready starts, bedtime passes) fades in. */}
          <FadeSwap swapKey={hero.big} reduced={reduced || revealPhase !== 'idle'}>
            {/* One height for every line, so a change up here never moves what's below. */}
            <Animated.View style={[titleStyle, styles.titleSlot, { height: isCompact ? TITLE_SLOT_COMPACT : TITLE_SLOT }]}>
              <Text
                ref={bigRef}
                onLayout={measureBig}
                style={[
                  styles.phrase,
                  {
                    color: color.ink,
                    fontSize: phraseFont,
                    opacity: titleOpacity,
                  },
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
                // Display text, already 32pt: it doesn't grow with the text size (grown, it shrank to fit and ran under Free).
                maxFontSizeMultiplier={1}
              >
                {displayBig}
              </Text>
            </Animated.View>
            {/* Nothing under "See you tonight": Play's own line comes in with Play's own words. */}
            <Animated.View style={[aroundStyle, subStyle]}>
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
})
