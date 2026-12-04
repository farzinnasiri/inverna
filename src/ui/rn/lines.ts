import { PixelRatio } from 'react-native'

/** From this Dynamic Type scale up, text wraps where it must instead of shrinking to keep our lines. */
const WRAP_FROM_SCALE = 1.3

/**
 * Our line breaks, not the screen's. Display copy that runs over a line says
 * where it breaks with "\n" (in `ui/copy.ts`), and the text keeps exactly
 * those lines: on a narrower screen it shrinks a little instead of wrapping
 * somewhere else. At the larger accessibility text sizes the person's choice
 * wins: the text keeps its size and wraps as it needs to.
 *
 *   <Text {...ownLines(onboarding.bedtime.title)}>{onboarding.bedtime.title}</Text>
 */
export function ownLines(text: string) {
  if (PixelRatio.getFontScale() >= WRAP_FROM_SCALE) return {} as const
  return {
    numberOfLines: text.split('\n').length,
    adjustsFontSizeToFit: true,
    minimumFontScale: 0.72,
  } as const
}
