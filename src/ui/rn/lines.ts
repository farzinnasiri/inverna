/**
 * Our line breaks, not the screen's. Display copy that runs over a line says
 * where it breaks with "\n" (in `ui/copy.ts`), and the text keeps exactly
 * those lines: on a narrower screen it shrinks a little instead of wrapping
 * somewhere else.
 *
 *   <Text {...ownLines(onboarding.bedtime.title)}>{onboarding.bedtime.title}</Text>
 */
export function ownLines(text: string) {
  return {
    numberOfLines: text.split('\n').length,
    adjustsFontSizeToFit: true,
    minimumFontScale: 0.72,
  } as const
}
