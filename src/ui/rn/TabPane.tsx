import { type ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import { useIsFocused } from 'expo-router'

/**
 * A tab's content, shown only while it's the tab on screen. The tabs are
 * see-through (one moving scene behind all three), so when iOS fades from one
 * tab to the next both showed at once, one over the other: on iOS 26 and a
 * 60 Hz phone, long enough to look broken. The tab being left hides its own
 * content at once, and the scene behind stays put.
 */
export function TabPane({ children }: { children: ReactNode }) {
  const focused = useIsFocused()
  return (
    <View style={[styles.pane, !focused && styles.hidden]} pointerEvents={focused ? 'box-none' : 'none'}>
      {children}
    </View>
  )
}

const styles = StyleSheet.create({
  pane: { flex: 1 },
  hidden: { opacity: 0 },
})
