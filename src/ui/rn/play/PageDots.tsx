import { Pressable, StyleSheet, View } from 'react-native'
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated'
import { useTokenColors } from '@/ui/hooks/useTokenColors'

export const DOTS_H = 18

/** The page dots, as on Sounds; the first one swells as a pinned game lands on it. */
export function PageDots({
  count,
  active,
  pulse,
  onPick,
}: {
  count: number
  active: number
  pulse: SharedValue<number>
  onPick: (page: number) => void
}) {
  const { color } = useTokenColors()
  const firstStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + 0.6 * pulse.get() }],
  }))
  return (
    <View style={styles.dots}>
      {Array.from({ length: count }, (_, i) => (
        <Pressable
          key={i}
          onPress={() => onPick(i)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={`Page ${i + 1} of ${count}`}
          accessibilityState={{ selected: i === active }}
        >
          <Animated.View
            style={[
              styles.dot,
              {
                width: i === active ? 18 : 6,
                backgroundColor: i === active ? color.accent : 'rgba(255,255,255,0.22)',
              },
              i === 0 ? firstStyle : null,
            ]}
          />
        </Pressable>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  dots: {
    height: DOTS_H,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 6,
  },
  dot: {
    height: 6,
    borderRadius: 3,
  },
})
