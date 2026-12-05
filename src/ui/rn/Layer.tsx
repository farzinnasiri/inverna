import type { ReactNode } from 'react'
import { Modal, Platform, StyleSheet, View } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { LayoutAnimationConfig } from 'react-native-reanimated'
import { FullWindowOverlay } from 'react-native-screens'
import { NightFilterOverlay } from './NightFilterOverlay'

/**
 * Overlay container (Al Dente pattern):
 * - On iOS: react-native-screens FullWindowOverlay avoids native Modal stacking freezes.
 * - On Android & Web: transparent Modal portal.
 *
 * Mounts the night filter's dimming on top of the portal content, so sheets
 * dim with the rest of the app (the warm layer stays in the main window).
 */
export function Layer({
  visible,
  onRequestClose,
  label,
  children,
}: {
  visible: boolean
  onRequestClose: () => void
  label?: string
  children: ReactNode
}) {
  if (!visible) return null

  // skipExiting: when the layer goes, it goes whole. Without it, a child with
  // an exiting animation (the sleep sheet's "Breathe out") kept a copy of the
  // sheet on screen to play it: the sheet came back over Goodnight's black,
  // and a sheet that had slid away seemed to go down twice.
  const content = (
    <GestureHandlerRootView style={styles.root}>
      <LayoutAnimationConfig skipExiting>
        <View style={styles.root}>
          {children}
          <NightFilterOverlay dimOnly />
        </View>
      </LayoutAnimationConfig>
    </GestureHandlerRootView>
  )

  if (Platform.OS === 'ios') {
    return <FullWindowOverlay>{content}</FullWindowOverlay>
  }

  return (
    <Modal
      transparent
      visible={visible}
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onRequestClose}
      accessibilityLabel={label}
    >
      {content}
    </Modal>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
})
