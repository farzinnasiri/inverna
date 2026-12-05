/**
 * A game's own dark room, lit by one soft lamp behind the board, in a colour
 * of the playing sound (Kumiko, Lanterns). Still; when the colour changes (a
 * new room or landing) the lamps crossfade. Drawn as a GameShell immersive
 * backdrop, under everything, edge to edge.
 */
import { useEffect, type ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg'
import { AnimatedText } from '@/ui/rn/Text'
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated'

export function RoomLamp({ color, children }: { color: string; children?: ReactNode }) {
  const id = `roomLamp${color.replace('#', '')}`
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.room]}>
      <Animated.View key={color} entering={FadeIn.duration(1600)} exiting={FadeOut.duration(1600)} style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%">
          <Defs>
            <RadialGradient id={id} cx="50%" cy="50%" rx="70%" ry="42%">
              <Stop offset="0%" stopColor={color} stopOpacity="0.2" />
              <Stop offset="55%" stopColor={color} stopOpacity="0.06" />
              <Stop offset="100%" stopColor={color} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x={0} y={0} width="100%" height="100%" fill={`url(#${id})`} />
        </Svg>
      </Animated.View>
      {children}
    </View>
  )
}

/** A room's name, shown once as you walk in, then gone. */
export function RoomCaption({ name, color }: { name: string; color: string }) {
  const opacity = useSharedValue(0)
  useEffect(() => {
    opacity.set(
      withSequence(
        withDelay(1400, withTiming(1, { duration: 900, easing: Easing.out(Easing.quad) })),
        withDelay(4200, withTiming(0, { duration: 1800, easing: Easing.inOut(Easing.quad) })),
      ),
    )
  }, [opacity])
  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }))
  return <AnimatedText style={[styles.caption, { color }, style]}>{name}</AnimatedText>
}

const styles = StyleSheet.create({
  caption: {
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 0.7,
  },
  room: {
    backgroundColor: '#000000',
  },
})
