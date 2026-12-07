import { useEffect, useRef } from 'react'
import { Skia, type SkPath } from '@shopify/react-native-skia'
import { useSharedValue, withSpring, type SharedValue } from 'react-native-reanimated'

const pathCache = new Map<string, SkPath>()

/** Parse and memoize an SVG path string into a Skia SkPath. */
export function skiaPathOf(d: string): SkPath {
  let p = pathCache.get(d)
  if (!p) {
    p = Skia.Path.MakeFromSVGString(d) ?? Skia.Path.Make()
    pathCache.set(d, p)
  }
  return p
}

/** Stiff wooden quarter-turn spring shared by Kumiko and Lanterns tiles. */
export function useTurnSpring(turns: number, calmness: number, reduced: boolean): SharedValue<number> {
  const angle = useSharedValue(turns * 90)
  const target = useRef(turns * 90)
  const prev = useRef(turns)
  useEffect(() => {
    const delta = (turns - prev.current + 4) % 4
    if (delta === 0) return
    prev.current = turns
    target.current += delta * 90
    if (reduced) {
      angle.set(target.current)
      return
    }
    const stiffness = Math.round(290 - calmness * 115)
    const damping = Math.round(18 + calmness * 16)
    angle.set(withSpring(target.current, { stiffness, damping, mass: 0.72 }))
  }, [turns, calmness, reduced, angle])
  return angle
}
