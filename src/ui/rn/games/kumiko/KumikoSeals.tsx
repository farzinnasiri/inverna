/**
 * Crest seals: when a crest closes, a small vermilion hanko is pressed into
 * the clear space at its heart, and it stays on the cloth as the weave moves on,
 * so the night's crests stay where you wove them.
 *
 * Drawn as views over the loom (Skia on the web has no Japanese font), moved
 * by the same camera and zoom as the canvas so they ride with the cloth.
 */
import { memo, useEffect } from 'react'
import { StyleSheet, View } from 'react-native'
import { Text } from '@/ui/rn/Text'
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import { over, sealSize } from './loomGeometry'

export interface SealData {
  /** The crest panel's id. */
  key: number
  chars: string[]
  name: string
  /** Centre in loom pixels. */
  x: number
  y: number
  scale: number
  /** Fades with the panel's age, more slowly than the weave. */
  alpha: number
}

/** The seal lands just after the light has run round the crest. */
const PRESS_DELAY_MS = 520

const Seal = memo(function Seal({
  seal,
  cell,
  fill,
  fresh,
  reduced,
}: {
  seal: SealData
  cell: number
  fill: string
  fresh: boolean
  reduced: boolean
}) {
  const { w, h, glyph, pad } = sealSize(seal.chars.length, cell, seal.scale)
  const press = useSharedValue(fresh && !reduced ? 0 : 1)
  useEffect(() => {
    if (press.get() === 1) return
    press.set(withDelay(PRESS_DELAY_MS, withTiming(1, { duration: 420, easing: Easing.out(Easing.cubic) })))
  }, [press])
  // Pressed down onto the cloth: it arrives a little large and settles to size.
  const pressStyle = useAnimatedStyle(() => ({
    opacity: press.get(),
    transform: [{ scale: 1.3 - 0.3 * press.get() }],
  }))
  return (
    <View
      style={[styles.slot, { left: seal.x - w / 2, top: seal.y - h / 2, width: w, height: h, opacity: seal.alpha }]}
    >
      <Animated.View
        style={[styles.seal, { backgroundColor: fill, borderRadius: Math.max(2, Math.round(glyph * 0.16)), paddingVertical: pad }, pressStyle]}
      >
        {seal.chars.map((ch, i) => (
          <Text key={i} allowFontScaling={false} style={[styles.glyph, { fontSize: Math.round(glyph * 0.9), lineHeight: glyph, height: glyph }]}>
            {ch}
          </Text>
        ))}
      </Animated.View>
    </View>
  )
})

export function KumikoSeals({
  seals,
  cell,
  gridX,
  cameraY,
  zoom,
  color,
  activeId,
  reduced,
}: {
  seals: SealData[]
  cell: number
  gridX: number
  cameraY: SharedValue<number>
  zoom: SharedValue<number>
  /** The vermilion of the loom; the seal is a darker ink of it, with the characters cut out. */
  color: string
  activeId: number
  reduced: boolean
}) {
  const zoomStyle = useAnimatedStyle(() => ({ transform: [{ scale: zoom.get() }] }))
  const cameraStyle = useAnimatedStyle(() => ({ transform: [{ translateX: gridX }, { translateY: cameraY.get() }] }))
  const fill = over(color, '#000000', 0.5)
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, zoomStyle]}
    >
      <Animated.View style={[StyleSheet.absoluteFill, cameraStyle]}>
        {seals.map((s) => (
          <Seal key={s.key} seal={s} cell={cell} fill={fill} fresh={s.key === activeId} reduced={reduced} />
        ))}
      </Animated.View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  slot: {
    position: 'absolute',
  },
  seal: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glyph: {
    color: '#000000',
    fontWeight: '600',
    textAlign: 'center',
    includeFontPadding: false,
  },
})
