import { Pressable } from 'react-native'
import type { HoldMenuProps } from './HoldMenu.types'

/**
 * Where there's no native menu (the web build, Android): the control as it
 * was, a tap doing what it always did. Holding does nothing more.
 */
export function HoldMenuFallback({ onPress, accessibilityLabel, accessibilityHint, style, children }: HoldMenuProps) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => [style, { opacity: pressed ? 0.7 : 1 }]}
    >
      {children}
    </Pressable>
  )
}
