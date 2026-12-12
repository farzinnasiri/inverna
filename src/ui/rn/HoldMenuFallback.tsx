import { Pressable, StyleSheet } from 'react-native'
import { GlassSurface } from './Glass'
import type { HoldMenuProps } from './HoldMenu.types'

/** More than half of any control's height, so the ends are always round. */
const CAPSULE = 100

/** A HoldMenu's `glass`, where it isn't iOS's own button's. */
export function HoldMenuGlass({ children }: Pick<HoldMenuProps, 'children'>) {
  return (
    <GlassSurface variant="pill" radius={CAPSULE} style={styles.glass}>
      {children}
    </GlassSurface>
  )
}

/**
 * Where there's no native menu (the web build, Android): the control as it
 * was, a tap doing what it always did. Holding does nothing more.
 */
export function HoldMenuFallback({ onPress, accessibilityLabel, accessibilityHint, glass = false, style, children }: HoldMenuProps) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => [style, { opacity: pressed ? 0.7 : 1 }]}
    >
      {glass ? <HoldMenuGlass>{children}</HoldMenuGlass> : children}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  glass: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
