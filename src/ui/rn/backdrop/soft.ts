import type { SkMaskFilter, SkPaint } from '@shopify/react-native-skia'
import type { Gfx } from './draw'

/**
 * Sets up `g.soft` as a blurred fill or stroke and returns it.
 *
 * Its own module because both draw.ts and upper.ts use it, and draw.ts imports
 * upper.ts. A worklet captures its imports when its module loads, so taking it
 * from draw.ts would capture `undefined` on the UI thread
 * ("undefined is not a function" in rainStreaks). Keep worklet helpers that
 * upper.ts needs out of draw.ts.
 */
export function softPaint(g: Gfx, fill: boolean, blur: SkMaskFilter, width = 1): SkPaint {
  'worklet'
  g.soft.setStyle(fill ? g.styleFill : g.styleStroke)
  g.soft.setStrokeWidth(width)
  g.soft.setMaskFilter(blur)
  return g.soft
}
