import { useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated'
import { Volume1, Volume2 } from 'lucide-react-native'
import { phoneVolume } from '@/platform/volume'
import { onboarding as copy } from '@/ui/copy'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { Text } from '@/ui/rn/Text'
import { PILL_SLIDER_INSET, PillSlider } from './controls'

/**
 * Under 60% the rain loses most of what it is (tried on an iPhone: at half it
 * was barely there; 60% was good, 70% better): the welcome asks. 9 of the
 * iPhone's 16 volume steps or fewer.
 */
const ENOUGH = 0.6
/**
 * The line to bring it up to: the first of the iPhone's 16 steps that's
 * enough, so a thumb stopped on the line, or a little short of it, is enough.
 */
const MARK = 10 / 16
/** Enough: the same green as Premium's checks. */
const GOOD_INK = '#7CE0B0'
/** Going, it fades with its line (WelcomeArc EXIT_MS). */
const EXIT_FADE_MS = 480
/** The fill runs from the rain's blue to that green as it goes up, like the other sliders' colour. */
const FILL = ['rgba(143, 176, 255, 0.16)', 'rgba(143, 176, 255, 0.28)', 'rgba(124, 224, 176, 0.42)']
const FILL_STOPS = [0, 0.45, ENOUGH + 0.05]

/**
 * Whether the welcome should ask for the volume up: only on an iPhone with
 * the volume module, and only when it's under 60%.
 */
export function volumeTooLow(): boolean {
  const v = phoneVolume?.get() ?? null
  return v !== null && v < ENOUGH
}

/**
 * The welcome's volume slider: it moves the phone's own volume, and follows
 * the side buttons. A line on it shows how far up, with "Bring it to here"
 * over the line until it's there; then, under it, "That's about right." in
 * green. It rises in with its line (`delayMs` after `shown`, as the line
 * starts writing), and goes with it.
 */
export function VolumeSlider({ shown, reduced, delayMs = 0 }: { shown: boolean; reduced: boolean; delayMs?: number }) {
  const { color } = useTokenColors()
  const [volume, setVolume] = useState(() => phoneVolume?.get() ?? 0)
  const live = useSharedValue(volume)

  useEffect(() => {
    if (!phoneVolume) return
    const vol = phoneVolume
    const off = vol.watch((v) => {
      setVolume(v)
      live.set(v)
    })
    return () => {
      off()
      vol.release()
    }
  }, [live])

  const rise = useSharedValue(0)
  useEffect(() => {
    rise.set(
      reduced
        ? shown
          ? 1
          : 0
        : withDelay(shown ? delayMs : 0, withTiming(shown ? 1 : 0, { duration: shown ? 900 : EXIT_FADE_MS, easing: shown ? Easing.bezier(0.22, 1, 0.36, 1) : Easing.inOut(Easing.quad), reduceMotion: ReduceMotion.System })),
    )
  }, [shown, reduced, rise, delayMs])
  const riseStyle = useAnimatedStyle(() => ({
    opacity: rise.get(),
    transform: [{ translateY: (1 - rise.get()) * 18 }],
  }))

  const enough = volume >= ENOUGH
  return (
    <Animated.View style={[styles.wrap, riseStyle]} pointerEvents={shown ? 'box-none' : 'none'}>
      <View style={styles.markRow} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={[styles.markSpot, { left: `${MARK * 100}%`, opacity: enough ? 0 : 1 }]}>
          <Text style={[styles.mark, { color: color.ink2 }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            {copy.volume.mark}
          </Text>
        </View>
      </View>
      <PillSlider
        value={volume}
        liveValue={live}
        hideHeader
        mark={MARK}
        label={copy.volume.label}
        valueLabel={(v) => `${Math.round(v * 100)}%`}
        fillColors={FILL}
        fillStops={FILL_STOPS}
        onChange={(v) => {
          setVolume(v)
          phoneVolume?.set(v)
        }}
        left={<Volume1 size={16} strokeWidth={1.7} color={color.ink3} />}
        right={<Volume2 size={17} strokeWidth={1.7} color={enough ? GOOD_INK : color.ink2} />}
      />
      <View style={styles.status}>
        <Text style={[styles.good, { color: GOOD_INK, opacity: enough ? 1 : 0 }]} accessibilityLiveRegion="polite">
          {enough ? copy.volume.good : ''}
        </Text>
      </View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  wrap: {
    alignSelf: 'stretch',
    gap: 10,
  },
  // As wide as the thumb's centre travels, so a percentage here is the same spot on the slider.
  markRow: {
    height: 20,
    marginHorizontal: PILL_SLIDER_INSET,
  },
  markSpot: {
    position: 'absolute',
    width: 180,
    marginLeft: -90,
    alignItems: 'center',
  },
  mark: {
    fontSize: 13.5,
    lineHeight: 20,
    fontWeight: '500',
  },
  // Its room is kept while it's empty, so nothing moves when it appears.
  status: {
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  good: {
    fontSize: 14.5,
    lineHeight: 20,
    fontWeight: '600',
  },
})
