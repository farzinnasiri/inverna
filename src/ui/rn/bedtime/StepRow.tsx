import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { ChevronsUpDown, Timer, type LucideIcon } from 'lucide-react-native'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { Text } from '@/ui/rn/Text'
import { GlassSurface, GLASS_TINT } from '../Glass'

/**
 * A setting in one line: what it is, and its value as a button that steps to
 * the next one. A plain button: a hold menu (Expo UI's Host) never drew
 * inside this sheet.
 */
export function StepRow({
  icon: Icon = Timer,
  label,
  value,
  a11y,
  onStep,
  style,
}: {
  icon?: LucideIcon
  label: string
  value: string
  a11y: { label: string; hint: string }
  onStep: () => void
  style?: StyleProp<ViewStyle>
}) {
  const { color } = useTokenColors()
  return (
    <View style={[styles.row, style]}>
      <Icon size={17} strokeWidth={1.8} color={color.ink2} />
      <Text style={[styles.label, { color: color.ink }]} numberOfLines={1}>
        {label}
      </Text>
      <Pressable
        onPress={onStep}
        accessibilityRole="button"
        accessibilityLabel={a11y.label}
        accessibilityHint={a11y.hint}
        hitSlop={8}
        style={({ pressed }) => [styles.hold, { opacity: pressed ? 0.7 : 1 }]}
      >
        <GlassSurface variant="pill" radius={15} tint={GLASS_TINT.selected} style={styles.button}>
          <Text style={[styles.value, { color: color.ink }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
            {value}
          </Text>
          <ChevronsUpDown size={12} strokeWidth={2} color={color.ink2} />
        </GlassSurface>
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
  },
  label: {
    flex: 1,
    fontSize: 15,
    fontWeight: '500',
  },
  hold: {
    width: 124,
    height: 30,
  },
  button: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 12,
  },
  value: {
    flexShrink: 1,
    fontSize: 13.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
})
