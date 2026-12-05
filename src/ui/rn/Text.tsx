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

/**
 * A line kept to a set number of lines may shrink this far before it's cut
 * with "…": back to its normal size at the largest text size (1 / 1.6).
 */
export const FIT_MIN_SCALE = 1 / MAX_FONT_SCALE

/**
 * React Native's Text, with Inverna's text-size ceiling. Use this, never react-native's.
 *
 * Text kept to `numberOfLines` shrinks to fit before it's cut: a label that
 * fits at the normal size never ends in "…" just because the text size went
 * up (App Review found "Overthinki…", "Name your s…", "No data collec…").
 * A screen can still choose its own `adjustsFontSizeToFit`/`minimumFontScale`.
 */
export const Text = forwardRef<ComponentRef<typeof RNText>, TextProps>(function Text(props, ref) {
  const fit = props.numberOfLines != null && props.adjustsFontSizeToFit === undefined
  return (
    <RNText
      maxFontSizeMultiplier={MAX_FONT_SCALE}
      {...(fit ? { adjustsFontSizeToFit: true, minimumFontScale: FIT_MIN_SCALE } : null)}
      {...props}
      ref={ref}
    />
  )
})

/** React Native's TextInput, with the same ceiling. */
export const TextInput = forwardRef<ComponentRef<typeof RNTextInput>, TextInputProps>(function TextInput(props, ref) {
  return <RNTextInput maxFontSizeMultiplier={MAX_FONT_SCALE} {...props} ref={ref} />
})

/** Reanimated's Animated.Text, with the same ceiling. */
export const AnimatedText = Animated.createAnimatedComponent(Text)
