import { useEffect, useState } from 'react'
import { StyleSheet, View, type ImageSourcePropType } from 'react-native'
import { NativeTabs } from 'expo-router/native-tabs'
import type { SoundIconId } from '@/core/sound/catalog'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { AmbientBackdrop } from '@/ui/rn/AmbientBackdrop'
import { useOnboardingOverlay } from '@/ui/rn/arrival'
import { useAppActive } from '@/ui/rn/hooks'
import { useAmbientIcon } from '@/ui/state/sound'
import { useUnlock } from '@/ui/state/unlock'

/**
 * See-through tabs: one backdrop lives behind all three tabs, so switching tabs
 * never swaps it out (no restart, no stale frame, one canvas instead of three).
 * The container gets an almost-clear colour rather than 'transparent', which
 * the native side could read as "unset" and replace with the system background.
 */
const SEE_THROUGH = { backgroundColor: 'rgba(0,0,0,0.004)' } as const
const CLEAR_CONTENT = { backgroundColor: 'transparent' } as const
/**
 * The Sounds tab shows the sound that's on (or would play), with the same icon
 * it has everywhere else (SoundGlyph), instead of a generic waveform. The native
 * tab bar only takes SF Symbols or images, so these are SoundGlyph's icons drawn
 * as template images by scripts/tab-sound-icons.cjs (rerun it if SoundGlyph changes).
 */
const SOUND_TAB_ICON: Record<SoundIconId, ImageSourcePropType> = {
  rain: require('../../assets/tab-sounds/rain.png'),
  piano: require('../../assets/tab-sounds/piano.png'),
  fire: require('../../assets/tab-sounds/fire.png'),
  waves: require('../../assets/tab-sounds/waves.png'),
  moon: require('../../assets/tab-sounds/moon.png'),
  wind: require('../../assets/tab-sounds/wind.png'),
  feather: require('../../assets/tab-sounds/feather.png'),
  disc: require('../../assets/tab-sounds/disc.png'),
  orbit: require('../../assets/tab-sounds/orbit.png'),
  book: require('../../assets/tab-sounds/book.png'),
  trees: require('../../assets/tab-sounds/trees.png'),
  compass: require('../../assets/tab-sounds/compass.png'),
  leaf: require('../../assets/tab-sounds/leaf.png'),
  mountain: require('../../assets/tab-sounds/mountain.png'),
  snow: require('../../assets/tab-sounds/snow.png'),
  'cloud-moon': require('../../assets/tab-sounds/cloud-moon.png'),
  star: require('../../assets/tab-sounds/star.png'),
  heart: require('../../assets/tab-sounds/heart.png'),
  shell: require('../../assets/tab-sounds/shell.png'),
  bed: require('../../assets/tab-sounds/bed.png'),
  mix: require('../../assets/tab-sounds/mix.png'),
}

/** A new Sounds tab icon waits this long, so coming back the app is fully in front first. */
const TAB_ICON_SETTLE_MS = 400

/**
 * The Sounds tab's icon, changed only while the app is in front. iOS loads a
 * tab image on its own time, and one changed in the background (the sound
 * stopping in the night) came back blank in the morning; so it holds the last
 * icon while the app is away and takes the new one on coming back.
 */
function useTabIcon(): SoundIconId {
  const live = useAmbientIcon()
  const active = useAppActive()
  const [shown, setShown] = useState(live)
  useEffect(() => {
    if (!active) return
    const t = setTimeout(() => setShown(live), TAB_ICON_SETTLE_MS)
    return () => clearTimeout(t)
  }, [active, live])
  return shown
}

/** How long launch waits for StoreKit before opening as free. */
const CHECK_GRACE_MS = 1200

/**
 * Native iOS 26 Liquid Glass tab bar via `NativeTabs` (UIKit UITabBar).
 * - No tab bar `backgroundColor`, so Liquid Glass stays active.
 * - `disableAutomaticContentInsets`: each screen pads itself for the status bar
 *   and tab bar. Without it, react-native-screens switches the first ScrollView
 *   in a tab back to UIKit's automatic insets and the top gap doubles.
 * - Works on iOS, Android and web.
 */
export default function TabsLayout() {
  const { color } = useTokenColors()
  const checking = useUnlock((s) => s.status === 'checking')
  const overlayPhase = useOnboardingOverlay((s) => s.phase)
  const ambientIcon = useTabIcon()
  // StoreKit usually answers in a moment; give it that (black, under the launch
  // veil), so a buyer doesn't see locks flash. If it's slow, open as free and
  // unlock in place when it answers: there's nothing to hold back.
  const [waited, setWaited] = useState(false)
  useEffect(() => {
    if (!checking) return
    const t = setTimeout(() => setWaited(true), CHECK_GRACE_MS)
    return () => clearTimeout(t)
  }, [checking])
  if (checking && !waited && overlayPhase === 'idle') return <View style={styles.root} />

  return (
    <View style={styles.root}>
      {/* While onboarding is active on top, it owns the single living backdrop;
          the moment handoff begins, Play's backdrop picks up the shared simulation seamlessly. */}
      {overlayPhase !== 'active' ? <AmbientBackdrop /> : null}
      <NativeTabs
        unstable_nativeProps={{ nativeContainerStyle: SEE_THROUGH }}
        iconColor={{ default: color.ink3, selected: color.accent }}
        labelStyle={{
          default: { color: color.ink3 },
          selected: { color: color.ink },
        }}
        tintColor={color.accent}
        minimizeBehavior="never"
      >
        <NativeTabs.Trigger name="index" contentStyle={CLEAR_CONTENT} disableAutomaticContentInsets>
          <NativeTabs.Trigger.Label>Play</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: 'square.grid.2x2', selected: 'square.grid.2x2.fill' }} />
        </NativeTabs.Trigger>

        <NativeTabs.Trigger name="sounds" contentStyle={CLEAR_CONTENT} disableAutomaticContentInsets>
          <NativeTabs.Trigger.Label>Sounds</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon src={SOUND_TAB_ICON[ambientIcon]} renderingMode="template" />
        </NativeTabs.Trigger>

        <NativeTabs.Trigger name="settings" contentStyle={CLEAR_CONTENT} disableAutomaticContentInsets>
          <NativeTabs.Trigger.Label>Settings</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: 'gearshape', selected: 'gearshape.fill' }} />
        </NativeTabs.Trigger>
      </NativeTabs>
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000000',
  },
})
