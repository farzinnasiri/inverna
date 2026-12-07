import { useEffect, useState } from 'react'
import { AccessibilityInfo, Pressable, StyleSheet, View } from 'react-native'
import { Text } from '@/ui/rn/Text'
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated'
import Svg, { Path } from 'react-native-svg'
import { hintsCopy } from '@/ui/copy'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { recordHintShown, useHints } from '@/ui/state/hints'
import { useCovered } from './ambientClock'
import { useReducedMotion, useResponsiveLayout } from './hooks'
import { EASE_OUT } from './motion'
import { promptsHeld } from './promptGate'

/** Room around the lit control, and how dark the rest of the screen goes. */
const PAD = 8
const VEIL = 0.84

type Rect = { x: number; y: number; w: number; h: number }

/** A rectangle with round corners, as a path, for cutting out of the veil. */
function rounded({ x, y, w, h }: Rect, r: number): string {
  return [
    `M ${x + r} ${y}`,
    `H ${x + w - r}`,
    `A ${r} ${r} 0 0 1 ${x + w} ${y + r}`,
    `V ${y + h - r}`,
    `A ${r} ${r} 0 0 1 ${x + w - r} ${y + h}`,
    `H ${x + r}`,
    `A ${r} ${r} 0 0 1 ${x} ${y + h - r}`,
    `V ${y + r}`,
    `A ${r} ${r} 0 0 1 ${x + r} ${y}`,
    'Z',
  ].join(' ')
}

/**
 * The hint over everything (core/hints): the screen dims slowly except for
 * one control, and two lines say what it does, on the side with more room.
 * Tapping the control does what it always does; tapping anywhere else closes
 * the hint. Nothing is felt: they didn't cause it.
 */
export function Spotlight() {
  const active = useHints((s) => s.active)
  const target = useHints((s) => (s.active ? s.targets[s.active] : undefined))
  const covered = useCovered()
  const { color } = useTokenColors()
  const { width, height, sideMargin } = useResponsiveLayout()
  const reduced = useReducedMotion()
  const [rect, setRect] = useState<Rect | null>(null)
  const veil = useSharedValue(0)
  const words = useSharedValue(0)

  useEffect(() => {
    setRect(null)
    veil.set(0)
    words.set(0)
    if (!active || !target) return
    if (covered || promptsHeld()) {
      useHints.getState().dismiss()
      return
    }
    let cancelled = false
    target.ref.current?.measureInWindow((x: number, y: number, w: number, h: number) => {
      if (cancelled) return
      // Not on screen (scrolled away, not laid out): nothing to light, and it doesn't count as shown.
      if (w <= 0 || h <= 0 || y < 0 || y + h > height) {
        useHints.getState().dismiss()
        return
      }
      recordHintShown(active)
      setRect({ x: x - PAD, y: y - PAD, w: w + PAD * 2, h: h + PAD * 2 })
      const ease = (ms: number) => ({ duration: reduced ? 0 : ms, easing: EASE_OUT, reduceMotion: ReduceMotion.System })
      veil.set(withTiming(1, ease(900)))
      words.set(withDelay(reduced ? 0 : 500, withTiming(1, ease(800))))
      AccessibilityInfo.announceForAccessibility(`${hintsCopy[active].line} ${hintsCopy[active].more}`)
    })
    return () => {
      cancelled = true
    }
  }, [active, target, covered, veil, words, reduced, height])

  const veilStyle = useAnimatedStyle(() => ({ opacity: veil.get() }))
  const wordStyle = useAnimatedStyle(() => ({ opacity: words.get(), transform: [{ translateY: (1 - words.get()) * 6 }] }))

  if (!active || !target || !rect) return null
  const text = hintsCopy[active]
  const below = rect.y + rect.h / 2 < height / 2
  const r = Math.min(rect.h / 2, 30)
  const dismiss = () => useHints.getState().dismiss()
  const use = () => {
    dismiss()
    target.onPress()
  }

  return (
    <View style={[StyleSheet.absoluteFill, styles.root]} pointerEvents="box-none">
      <Animated.View style={[StyleSheet.absoluteFill, veilStyle]} pointerEvents="none">
        <Svg width={width} height={height}>
          <Path d={`M 0 0 H ${width} V ${height} H 0 Z ${rounded(rect, r)}`} fill="#000000" fillOpacity={VEIL} fillRule="evenodd" />
        </Svg>
      </Animated.View>
      <Pressable style={StyleSheet.absoluteFill} onPress={dismiss} accessibilityRole="button" accessibilityLabel={hintsCopy.dismiss} />
      <Pressable
        onPress={use}
        accessibilityRole="button"
        accessibilityLabel={text.line}
        style={{ position: 'absolute', left: rect.x, top: rect.y, width: rect.w, height: rect.h, borderRadius: r }}
      />
      <Animated.View
        pointerEvents="none"
        style={[
          styles.words,
          { left: sideMargin + 8, right: sideMargin + 8 },
          below ? { top: rect.y + rect.h + 22 } : { bottom: height - rect.y + 22 },
          wordStyle,
        ]}
      >
        <Text style={[styles.line, { color: color.ink }]}>{text.line}</Text>
        <Text style={[styles.more, { color: color.ink2 }]}>{text.more}</Text>
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    zIndex: 93,
  },
  words: {
    position: 'absolute',
    alignItems: 'center',
    gap: 6,
  },
  line: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '600',
    letterSpacing: -0.2,
    textAlign: 'center',
  },
  more: {
    fontSize: 15,
    lineHeight: 21,
    textAlign: 'center',
  },
})
