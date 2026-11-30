import { Pressable, StyleSheet, View } from 'react-native'
import { useTokenColors } from '@/ui/hooks/useTokenColors'

export const DOTS_H = 18

export function PageDots({
  count,
  active,
  onPick,
}: {
  count: number
  active: number
  onPick: (page: number) => void
}) {
  const { color } = useTokenColors()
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
          <View
            style={[
              styles.dot,
              {
                width: i === active ? 18 : 6,
                backgroundColor: i === active ? color.accent : 'rgba(255,255,255,0.22)',
              },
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
