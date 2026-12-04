import { useEffect } from 'react'
import { Pressable, StyleSheet, Text } from 'react-native'
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated'
import { play as copy } from '@/ui/copy'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { GlassSurface } from '@/ui/rn/Glass'
import { EASE_OUT } from '@/ui/rn/motion'
import { useNav } from '@/ui/state/nav'
import { useSettings } from '@/ui/state/settings'
import { isAppUnlocked, useUnlock } from '@/ui/state/unlock'

/**
 * The Free capsule (GLOSSARY): the way back to Inverna Premium on the free tier, a small "Free" capsule in
 * Play's top corner. It comes once they've said "Not now" to the sheet, fading
 * in as the sheet goes, so they see where it went; after the second "Not now"
 * the sheet never opens by itself again, and this is the door. Quiet on
 * purpose: grey, no brass, no motion. The locked tiles already say what's missing.
 */
export function FreeDoor({ hidden }: { hidden: boolean }) {
  const { color } = useTokenColors()
  const free = useUnlock((s) => s.status !== 'checking' && !isAppUnlocked(s))
  const saidNotNow = useSettings((s) => s.launchPaywallDeclines > 0)
  const sheetOpen = useNav((s) => s.paywall !== null)
  const shown = free && saidNotNow && !hidden

  const fade = useSharedValue(0)
  useEffect(() => {
    // After the sheet has gone, not while it is still leaving.
    fade.set(
      shown && !sheetOpen
        ? withDelay(450, withTiming(1, { duration: 700, easing: EASE_OUT, reduceMotion: ReduceMotion.System }))
        : withTiming(shown ? fade.get() : 0, { duration: 300, easing: EASE_OUT, reduceMotion: ReduceMotion.System }),
    )
  }, [shown, sheetOpen, fade])
  const style = useAnimatedStyle(() => ({ opacity: fade.get() }))

  if (!free || !saidNotNow) return null
  return (
    <Animated.View style={[styles.slot, style]} pointerEvents={shown ? 'box-none' : 'none'}>
      <Pressable
        onPress={() => useNav.getState().openPaywall('general')}
        accessibilityRole="button"
        accessibilityLabel={copy.freeBadgeLabel}
        hitSlop={10}
        style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
      >
        <GlassSurface variant="pill" radius={14} style={styles.capsule}>
          <Text style={[styles.label, { color: color.ink3 }]}>{copy.freeBadge}</Text>
        </GlassSurface>
      </Pressable>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  slot: {
    position: 'absolute',
    top: 6,
    left: 0,
    zIndex: 2,
  },
  capsule: {
    height: 28,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
})
