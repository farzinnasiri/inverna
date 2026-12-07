import { Platform, StyleSheet, View, type GestureResponderHandlers, type LayoutChangeEvent } from 'react-native'
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { GlassSurface } from '@/ui/rn/Glass'

/** VoiceOver's paddle: move it a tenth of the court each way, and launch/serve. */
const PADDLE_ACTIONS = [{ name: 'increment' }, { name: 'decrement' }, { name: 'activate' }] as const

/**
 * Shared horizontal touch rail beneath the court in Chime and Rally.
 * Drives its brass marker directly from a UI-thread SharedValue (zero React renders).
 */
export function PaddleRail({
  railWidth,
  paddleX,
  panHandlers,
  onLayout,
  accessibilityHint,
  onStep,
  onActivate,
}: {
  railWidth: number
  /** Normalized 0..1 paddle x driven on the UI thread. */
  paddleX: SharedValue<number>
  panHandlers: GestureResponderHandlers
  onLayout: (e: LayoutChangeEvent) => void
  accessibilityHint: string
  onStep: (delta: number) => void
  onActivate: () => void
}) {
  const { color } = useTokenColors()
  const markerStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: Math.max(0, Math.min(railWidth - 24, paddleX.get() * railWidth - 12)) }],
  }))

  return (
    <GlassSurface variant="chrome" radius={20} style={styles.rail}>
      <View pointerEvents="none" style={[styles.track, { backgroundColor: color.lineStrong }]} />
      {railWidth > 0 && (
        <Animated.View pointerEvents="none" style={[styles.marker, { backgroundColor: color.accent }, markerStyle]} />
      )}
      <View
        {...panHandlers}
        collapsable={false}
        onLayout={onLayout}
        style={styles.hitSurface}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Paddle"
        accessibilityHint={accessibilityHint}
        accessibilityActions={PADDLE_ACTIONS}
        onAccessibilityAction={(e) => {
          const step = e.nativeEvent.actionName === 'increment' ? 0.1 : e.nativeEvent.actionName === 'decrement' ? -0.1 : 0
          if (step !== 0) onStep(step)
          else if (e.nativeEvent.actionName === 'activate') onActivate()
        }}
      />
    </GlassSurface>
  )
}

const styles = StyleSheet.create({
  rail: { height: 56, justifyContent: 'center' },
  track: { position: 'absolute', left: 12, right: 12, height: 1 },
  marker: { position: 'absolute', left: 0, width: 24, height: 4, borderRadius: 2, opacity: 0.7 },
  hitSurface: { ...StyleSheet.absoluteFill, ...Platform.select({ web: { touchAction: 'none' } }) },
})
