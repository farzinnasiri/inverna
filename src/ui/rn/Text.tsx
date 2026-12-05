import { forwardRef, type ComponentRef } from 'react'
// eslint-disable-next-line no-restricted-imports -- this is the one place that wraps them
import { Text as RNText, TextInput as RNTextInput, type TextInputProps, type TextProps } from 'react-native'
import Animated from 'react-native-reanimated'

/**
 * How far Inverna's text follows the system text size: up to the first
 * accessibility size (about 1.6×). Every screen is laid out to hold text this
 * big; past it, Play's grid, the time pickers and the sheets would cut words in
 * half (App Review found "Get re…" at the largest size). Larger sizes still get
 * all of this; a screen that can take more passes its own `maxFontSizeMultiplier`.
 */
export const MAX_FONT_SCALE = 1.6

/** React Native's Text, with Inverna's text-size ceiling. Use this, never react-native's. */
export const Text = forwardRef<ComponentRef<typeof RNText>, TextProps>(function Text(props, ref) {
  return <RNText maxFontSizeMultiplier={MAX_FONT_SCALE} {...props} ref={ref} />
})

/** React Native's TextInput, with the same ceiling. */
export const TextInput = forwardRef<ComponentRef<typeof RNTextInput>, TextInputProps>(function TextInput(props, ref) {
  return <RNTextInput maxFontSizeMultiplier={MAX_FONT_SCALE} {...props} ref={ref} />
})

/** Reanimated's Animated.Text, with the same ceiling. */
export const AnimatedText = Animated.createAnimatedComponent(Text)
