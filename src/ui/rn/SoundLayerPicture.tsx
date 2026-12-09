import { useState } from 'react'
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native'
import type { SharedValue } from 'react-native-reanimated'
import { useAmbientTime, useCovered } from './ambientClock'
import { useAppActive } from './hooks'
import { SoundLayerSkia } from './SoundLayerSkia'

/**
 * The pictures on onboarding's soft noise and soft chords pages, made like
 * the busy-mind page's MindTangle: they follow the slider under the finger
 * (`amount`, 0..1, on the UI thread) and drift on the ambient clock. Each
 * runs the whole width of the screen (soundLayerShaders has how they look).
 */

type PictureProps = { amount: SharedValue<number>; height: number; reduced: boolean; ink: string }

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

function LayerPicture({ kind, amount, height, reduced, ink }: PictureProps & { kind: 'noise' | 'chords' }) {
  const [w, setW] = useState(0)
  const covered = useCovered()
  const appActive = useAppActive()
  const time = useAmbientTime(!reduced && !covered && appActive)
  return (
    <View
      style={[styles.wrap, { height }]}
      onLayout={(e: LayoutChangeEvent) => setW(Math.round(e.nativeEvent.layout.width))}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {w > 0 ? <SoundLayerSkia kind={kind} amount={amount} time={time} width={w} height={height} ink={rgb(ink)} /> : null}
    </View>
  )
}

/** Soft noise: drifting light dust over a rolling haze, from a seam to the whole picture. */
export function NoiseGrain(props: PictureProps) {
  return <LayerPicture kind="noise" {...props} />
}

/** Soft chords: ribbons of light, one per voice, joining and swelling with more. */
export function ChordLines(props: PictureProps) {
  return <LayerPicture kind="chords" {...props} />
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
  },
})
