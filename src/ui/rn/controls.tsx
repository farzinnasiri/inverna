import { useCallback, Children, createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Animated, Easing, KeyboardAvoidingView, PanResponder, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native'
import { MAX_FONT_SCALE, Text } from '@/ui/rn/Text'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Reanimated, {
  Easing as REasing,
  interpolateColor,
  FadeOut,
  LinearTransition,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { useDeviceInsets } from './insets'
import { haptics } from '@/platform'
import { feel } from '@/ui/feel'
import { useCoverScreen } from './ambientClock'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { ChevronLeft, X } from 'lucide-react-native'
import { useSession } from '@/ui/state/session'
import { useSettings } from '@/ui/state/settings'
import { getNativeGlassBinding, GLASS_TINT, GlassSurface } from './Glass'
import { Layer } from './Layer'

/** A sheet's own surface: one step up from the OLED black behind it. */
export const SHEET_BG = '#0E1016'

export const FRAME_MAX_WIDTH = 440

/* --- Buttons ------------------------------------------------------------- */

type BtnVariant = 'primary' | 'upgrade' | 'quiet' | 'ghost'

export function Button({
  variant = 'quiet',
  size,
  block,
  disabled,
  onPress,
  children,
  style,
  accessibilityLabel,
}: {
  variant?: BtnVariant
  size?: 'sm'
  block?: boolean
  disabled?: boolean
  onPress?: () => void
  children: ReactNode
  style?: StyleProp<ViewStyle>
  accessibilityLabel?: string
}) {
  const { color } = useTokenColors()
  const isSm = size === 'sm'
  const isPrimary = variant === 'primary'
  const isUpgrade = variant === 'upgrade'
  const fg = isUpgrade ? '#FFFFFF' : color.ink
  // A floor, not a fixed height: with large text the words wrap and the button grows.
  const height = isSm ? 42 : 52
  const radius = isSm ? 21 : 26
  const textStyle = [styles.btnText, { color: fg, fontSize: isSm ? 15 : 16 }, isPrimary || isUpgrade ? styles.btnTextPrimary : null]
  // Words go in a Text wherever they are, so an icon beside a label works too
  // (a bare string inside the glass View crashes on native).
  const label = Children.map(children, (child) =>
    typeof child === 'string' || typeof child === 'number' ? (
      <Text style={[textStyle, styles.btnTextWrap]}>
        {child}
      </Text>
    ) : (
      child
    ),
  )

  // Every visible button is genuine Liquid Glass (`GlassSurface`):
  // - primary: warm antique brass tint inside interactive glass
  // - upgrade: twilight indigo tint inside interactive glass (Inverna Premium)
  // - quiet: neutral obsidian-silver interactive glass (on iOS, with a little light in it: see GLASS_TINT.quiet)
  // - ghost: plain text
  const glassTint = isPrimary
    ? GLASS_TINT.primary
    : isUpgrade
      ? 'rgba(130, 114, 245, 0.34)'
      : getNativeGlassBinding()
        ? GLASS_TINT.quiet
        : undefined
  const glassBorder = isUpgrade ? { borderColor: 'rgba(205, 196, 255, 0.32)' } : undefined

  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [
        {
          width: block ? '100%' : undefined,
          opacity: disabled ? 0.38 : pressed ? 0.88 : 1,
          transform: [{ scale: pressed && !disabled ? 0.975 : 1 }],
        },
        variant === 'ghost' ? [styles.btn, { minHeight: height, paddingHorizontal: isSm ? 16 : 22 }, style] : null,
      ]}
    >
      {variant === 'ghost' ? (
        label
      ) : (
        <GlassSurface
          variant="pill"
          radius={radius}
          accent={isPrimary}
          tint={glassTint}
          interactive
          style={[styles.btn, { minHeight: height, paddingVertical: 8, paddingHorizontal: isSm ? 18 : 24 }, glassBorder, style]}
        >
          {label}
        </GlassSurface>
      )}
    </Pressable>
  )
}

export function IconButton({
  label,
  onPress,
  children,
  style,
}: {
  label: string
  onPress?: () => void
  children: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  const { color } = useTokenColors()
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      style={({ pressed }) => [
        styles.iconBtn,
        {
          backgroundColor: pressed ? color.surface2 : 'transparent',
          transform: [{ scale: pressed ? 0.94 : 1 }],
        },
        style,
      ]}
    >
      {children}
    </Pressable>
  )
}

/* --- HoldButton (1.6s deliberate destructive confirm) ------------------- */

export function HoldButton({ label, onConfirm }: { label: string; onConfirm: () => void }) {
  const { color } = useTokenColors()
  const progress = useRef(new Animated.Value(0)).current
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const animRef = useRef<Animated.CompositeAnimation | null>(null)

  const start = () => {
    animRef.current?.stop()
    progress.setValue(0)
    animRef.current = Animated.timing(progress, {
      toValue: 1,
      duration: 1600,
      easing: Easing.linear,
      useNativeDriver: false,
    })
    animRef.current.start()
    timerRef.current = setTimeout(() => {
      onConfirm()
    }, 1600)
  }

  const cancel = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    animRef.current?.stop()
    Animated.timing(progress, {
      toValue: 0,
      duration: 200,
      useNativeDriver: false,
    }).start()
  }

  // Leaving: stop the timer and the fill (no need to animate it back).
  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current)
      animRef.current?.stop()
    },
    [],
  )

  const fillWidth = progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] })

  return (
    <Pressable
      onPressIn={start}
      onPressOut={cancel}
      accessibilityRole="button"
      accessibilityLabel={label}
      // VoiceOver can't hold: its double tap confirms (the step before already asked).
      accessibilityHint="Double tap to confirm"
      accessibilityActions={[{ name: 'activate' }]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'activate') onConfirm()
      }}
      style={[
        styles.holdBtn,
        { backgroundColor: color.surface2, borderColor: color.line },
      ]}
    >
      <Animated.View style={[styles.holdFill, { backgroundColor: color.accentWash, width: fillWidth }]} />
      <Text style={[styles.btnText, { color: color.ink2, fontSize: 15 }]}>{label}</Text>
    </Pressable>
  )
}

/* --- Shared UI-thread horizontal slider track ---------------------------- */

function useHorizontalTrack({
  value,
  onChange,
  disabled = false,
  inset,
  thumbWidth,
  initialWidth,
  throttleMs,
  hapticTicks = false,
  liveValue,
}: {
  value: number
  onChange: (position: number) => void
  disabled?: boolean
  inset: number
  thumbWidth: number
  initialWidth: number
  throttleMs: number
  hapticTicks?: boolean
  liveValue?: SharedValue<number>
}) {
  const hapticsOn = useSettings((s) => s.haptics)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  const hapticsRef = useRef(hapticsOn)
  hapticsRef.current = hapticsOn
  /** The last value sent out: when it comes back as `value`, it isn't news. */
  const lastEmittedRef = useRef<number | null>(null)
  const lastHapticTickRef = useRef(Math.round(value * 10))

  const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
  const valueSV = useSharedValue(clamp01(value))
  const widthSV = useSharedValue(initialWidth)
  const draggingSV = useSharedValue(0)
  // UI-thread throttle timestamp so 120Hz drags don't flood the JS bridge only to drop ~90% of calls.
  const lastEmitSV = useSharedValue(0)
  const lastTickSV = useSharedValue(Math.round(clamp01(value) * 10))
  const [live, setLive] = useState(() => clamp01(value))

  useEffect(() => {
    if (draggingSV.get() !== 0 || value === lastEmittedRef.current) return
    const next = clamp01(value)
    valueSV.set(disabled ? withTiming(next, { duration: 600, reduceMotion: ReduceMotion.System }) : next)
    liveValue?.set(next)
    setLive(next)
  }, [value, valueSV, draggingSV, disabled, liveValue])

  const emit = useCallback(
    (next: number, emitValue: boolean) => {
      const clamped = Math.min(1, Math.max(0, next))
      if (hapticTicks) {
        const tick10 = Math.round(clamped * 10)
        if (tick10 !== lastHapticTickRef.current) {
          lastHapticTickRef.current = tick10
          if (hapticsRef.current) haptics.play('tick')
        }
      }
      if (!emitValue) return
      const emitted = Math.round(clamped * 100) / 100
      lastEmittedRef.current = emitted
      setLive(emitted)
      onChangeRef.current(emitted)
    },
    [hapticTicks],
  )

  const stepBy = useCallback(
    (delta: number) => {
      if (disabled) return
      const next = Math.min(1, Math.max(0, Math.round((valueSV.get() + delta) * 10) / 10))
      valueSV.set(next)
      liveValue?.set(next)
      emit(next, true)
    },
    [disabled, valueSV, liveValue, emit],
  )

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .enabled(!disabled)
        .minDistance(0)
        .onBegin((e) => {
          'worklet'
          draggingSV.set(1)
          const usable = Math.max(1, widthSV.get() - inset * 2 - thumbWidth)
          const next = Math.min(1, Math.max(0, (e.x - inset - thumbWidth * 0.5) / usable))
          valueSV.set(next)
          if (liveValue) liveValue.set(next)
          lastEmitSV.set(Date.now())
          lastTickSV.set(Math.round(next * 10))
          scheduleOnRN(emit, next, true)
        })
        .onUpdate((e) => {
          'worklet'
          const usable = Math.max(1, widthSV.get() - inset * 2 - thumbWidth)
          const next = Math.min(1, Math.max(0, (e.x - inset - thumbWidth * 0.5) / usable))
          valueSV.set(next)
          if (liveValue) liveValue.set(next)
          const now = Date.now()
          const due = now - lastEmitSV.get() >= throttleMs
          const tick = Math.round(next * 10)
          const tickMoved = hapticTicks && tick !== lastTickSV.get()
          if (due || tickMoved) {
            if (due) lastEmitSV.set(now)
            if (tickMoved) lastTickSV.set(tick)
            scheduleOnRN(emit, next, due)
          }
        })
        .onFinalize(() => {
          'worklet'
          const finalV = valueSV.get()
          draggingSV.set(0)
          if (liveValue) liveValue.set(finalV)
          lastEmitSV.set(Date.now())
          scheduleOnRN(emit, finalV, true)
        }),
    [valueSV, widthSV, draggingSV, lastEmitSV, lastTickSV, disabled, inset, thumbWidth, throttleMs, hapticTicks, liveValue, emit],
  )

  return { valueSV, widthSV, draggingSV, live, pan, stepBy }
}

/* --- Pill slider ----------------------------------------------------------- */

const LIGHT_THUMB_W = 24
const LIGHT_PAD = 6

/**
 * The app's big pill slider (night light, onboarding scales): a title on the
 * left, the live answer in brass on the right, icons at both ends. `value` and
 * `onChange` are the thumb position, 0 (left) to 1 (right).
 */
export function PillSlider({
  value,
  onChange,
  title,
  valueLabel,
  left,
  right,
  label,
  disabled = false,
  fillColors,
  fillStops,
  liveValue,
  hideHeader = false,
}: {
  value: number
  onChange: (position: number) => void
  title?: string
  valueLabel: (position: number) => string
  left?: ReactNode
  right?: ReactNode
  label?: string
  /** Shows the value but can't be moved (something else sets it); outside changes glide in. */
  disabled?: boolean
  /**
   * The fill's colour as the thumb moves: at the left and right ends, or more
   * stops spread evenly (or at `fillStops`, 0..1), blending between them.
   */
  fillColors?: readonly string[]
  fillStops?: readonly number[]
  /** Optional UI-thread shared value mirrored live while dragging (0..1) for zero-lag paired visuals. */
  liveValue?: SharedValue<number>
  /** Omit the meta row above the slider when the screen renders its own stage display. */
  hideHeader?: boolean
}) {
  const { color } = useTokenColors()
  const { valueSV, widthSV, draggingSV, live, pan, stepBy } = useHorizontalTrack({
    value,
    onChange,
    disabled,
    inset: LIGHT_PAD,
    thumbWidth: LIGHT_THUMB_W,
    initialWidth: 300,
    throttleMs: 90,
    hapticTicks: true,
    liveValue,
  })

  const fills = fillColors && fillColors.length >= 2 ? fillColors : ['rgba(255, 255, 255, 0.12)', 'rgba(255, 255, 255, 0.12)']
  const stops = fillStops && fillStops.length === fills.length ? fillStops : fills.map((_, i) => i / (fills.length - 1))
  const fillStyle = useAnimatedStyle(() => {
    const usable = Math.max(1, widthSV.get() - LIGHT_PAD * 2 - LIGHT_THUMB_W)
    const x = LIGHT_PAD + valueSV.get() * usable
    return {
      width: Math.max(LIGHT_THUMB_W + LIGHT_PAD * 2, x + LIGHT_THUMB_W + LIGHT_PAD),
      backgroundColor: interpolateColor(valueSV.get(), stops as number[], fills as string[]),
    }
  })

  const thumbStyle = useAnimatedStyle(() => {
    const usable = Math.max(1, widthSV.get() - LIGHT_PAD * 2 - LIGHT_THUMB_W)
    const x = LIGHT_PAD + valueSV.get() * usable
    const active = draggingSV.get() === 1
    return {
      transform: [
        { translateX: x },
        {
          scale: withSpring(active ? 1.08 : 1, {
            duration: 180,
            dampingRatio: 0.8,
            reduceMotion: ReduceMotion.System,
          }),
        },
      ],
    }
  })

  return (
    <View style={[styles.lightOuter, disabled ? styles.lightLocked : null]}>
      {!hideHeader ? (
        <View style={styles.lightMetaRow}>
          {title ? <Text style={[styles.lightMetaTitle, { color: color.ink3 }]}>{title}</Text> : <View />}
          <Text style={[styles.lightMetaStage, { color: color.accent }]}>{valueLabel(live)}</Text>
        </View>
      ) : null}
      <GestureDetector gesture={pan}>
        <View
          onLayout={(e: LayoutChangeEvent) => {
            widthSV.set(Math.max(1, e.nativeEvent.layout.width))
          }}
          accessible
          accessibilityRole="adjustable"
          accessibilityState={{ disabled }}
          accessibilityLabel={label ?? title}
          accessibilityValue={{ text: valueLabel(live) }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) => stepBy(e.nativeEvent.actionName === 'increment' ? 0.1 : -0.1)}
        >
          <GlassSurface variant="pill" radius={18} interactive={!disabled} style={styles.lightSlider}>
            {/* Smooth UI-thread luminous fill */}
            <Reanimated.View
              pointerEvents="none"
              style={[
                styles.lightSliderFill,
                { borderCurve: 'continuous' },
                fillStyle,
              ]}
            />

            <View pointerEvents="none" style={styles.lightEndLeft}>
              {left}
            </View>
            <View pointerEvents="none" style={[styles.lightEndRight, { opacity: 0.4 + live * 0.6 }]}>
              {right}
            </View>

            {/* Smooth 120fps UI-thread physical thumb */}
            <Reanimated.View
              pointerEvents="none"
              style={[
                styles.lightThumb,
                {
                  backgroundColor: color.ink,
                  borderColor: 'rgba(255, 255, 255, 0.45)',
                  borderCurve: 'continuous',
                },
                thumbStyle,
              ]}
            >
              <View style={styles.lightThumbGrip} />
            </Reanimated.View>
          </GlassSurface>
        </View>
      </GestureDetector>
    </View>
  )
}

/* --- Continuous 120fps Reanimated Horizontal Slider ---------------------- */

const SLIDER_THUMB = 20

export function Slider({
  value,
  onChange,
  label,
}: {
  value: number
  onChange: (v: number) => void
  label: string
}) {
  const { color } = useTokenColors()
  const { valueSV, widthSV, draggingSV, live, pan, stepBy } = useHorizontalTrack({
    value,
    onChange,
    inset: 0,
    thumbWidth: SLIDER_THUMB,
    initialWidth: 240,
    throttleMs: 60,
  })

  const fillStyle = useAnimatedStyle(() => ({
    width: Math.max(0, valueSV.get() * widthSV.get()),
  }))

  const thumbStyle = useAnimatedStyle(() => {
    const usable = Math.max(0, widthSV.get() - SLIDER_THUMB)
    const active = draggingSV.get() === 1
    return {
      transform: [
        { translateX: valueSV.get() * usable },
        {
          scale: withSpring(active ? 1.15 : 1, {
            duration: 160,
            dampingRatio: 0.78,
            reduceMotion: ReduceMotion.System,
          }),
        },
      ],
    }
  })

  return (
    <GestureDetector gesture={pan}>
      <View
        onLayout={(e) => {
          widthSV.set(Math.max(1, e.nativeEvent.layout.width))
        }}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ min: 0, max: 100, now: Math.round(live * 100) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => stepBy(e.nativeEvent.actionName === 'increment' ? 0.1 : -0.1)}
        style={styles.sliderWrap}
      >
        <View pointerEvents="none" style={[styles.sliderTrack, { backgroundColor: 'rgba(255,255,255,0.12)' }]}>
          <Reanimated.View
            style={[
              styles.sliderFill,
              { backgroundColor: color.accent },
              fillStyle,
            ]}
          />
        </View>
        <Reanimated.View
          pointerEvents="none"
          style={[
            styles.sliderThumb,
            {
              backgroundColor: color.ink,
              borderColor: 'rgba(0,0,0,0.28)',
            },
            thumbStyle,
          ]}
        />
      </View>
    </GestureDetector>
  )
}

/* --- Segmented ----------------------------------------------------------- */

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly { value: T; label: string }[]
  value: T
  onChange: (v: T) => void
  label: string
}) {
  const { color } = useTokenColors()
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={[
        styles.seg,
        {
          backgroundColor: 'rgba(10, 12, 16, 0.85)',
          borderColor: 'rgba(255, 255, 255, 0.12)',
          borderCurve: 'continuous',
        },
      ]}
    >
      {options.map((o) => {
        const active = o.value === value
        return (
          <Pressable
            key={String(o.value)}
            onPress={() => {
              if (o.value === value) return
              feel('tick')
              onChange(o.value)
            }}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            style={[
              styles.segOpt,
              active
                ? {
                    backgroundColor: 'rgba(255, 255, 255, 0.12)',
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: 'rgba(255, 255, 255, 0.22)',
                    borderCurve: 'continuous',
                  }
                : null,
            ]}
          >
            <Text style={[styles.segText, { color: active ? color.ink : color.ink3 }]}>{o.label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

/* --- Toggle -------------------------------------------------------------- */

export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
}) {
  const { color } = useTokenColors()
  return (
    <Pressable
      onPress={() => {
        feel('tick')
        onChange(!checked)
      }}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      style={[
        styles.toggle,
        { backgroundColor: checked ? color.accent : 'rgba(255, 255, 255, 0.14)' },
      ]}
    >
      <View
        style={[
          styles.toggleKnob,
          {
            backgroundColor: checked ? color.accentInk : color.ink2,
            transform: [{ translateX: checked ? 20 : 0 }],
          },
        ]}
      />
    </Pressable>
  )
}

/* --- Sheet (uniform continuous border — zero iOS corner clip notch) ------ */

const CLOSE_MS = 220
/** When the sheet now sliding away will be gone; the next one waits for it. */
let sheetClosingUntil = 0

/** No height limit on the card (the frame still holds it to 86% of the screen). */
const NO_CAP = 100000
/** A half sheet's fade over its content: steps of the sheet's own colour, clear to solid. */
const FADE_STEPS = [0.08, 0.2, 0.36, 0.52, 0.68, 0.82, 0.93]
const SHEET_RESIZE = LinearTransition.duration(260).easing(REasing.bezier(0.32, 0.72, 0, 1)).reduceMotion(ReduceMotion.System)

/**
 * Lets a control inside a sheet stop the sheet scrolling while a finger is on
 * it (a vertical fader would otherwise move the sheet too).
 */
/** The strip at the top of every sheet: the handle and the close button. */
const SHEET_TOP_H = 48

const SheetScrollLock = createContext<(locked: boolean) => void>(() => {})
export const useSheetScrollLock = () => useContext(SheetScrollLock)

export function Sheet({
  open,
  onClose,
  onDismiss,
  onDragUp,
  children,
  label,
  footer,
  compact = false,
  header,
  darkenMs,
  keepOverCurtain = false,
  onBack,
}: {
  open: boolean
  onClose: () => void
  /** A step back inside the sheet (a sheet with steps): a round back button, opposite Close. */
  onBack?: (() => void) | null
  /**
   * Goodnight is falling: the whole sheet fades to black over this long, with
   * the screen behind it, and closing once it's dark is instant. A sheet that
   * slid down over the black showed every re-render of lights out as a
   * stutter (on the phone, the sheet seemed to go down two or three times).
   */
  darkenMs?: number | null
  /** Only the bedtime sheet stays up over Goodnight while its own fade-to-black runs; all other sheets yield to Goodnight/Morning. */
  keepOverCurtain?: boolean
  onDismiss?: () => void
  /**
   * A half sheet that opens to full height (the Premium peek). While it's
   * half, dragging up anywhere on it grows it under the finger, and letting
   * go past a little way calls this: the parent then drops `compact`, and the
   * sheet grows the rest of the way in one move. Its content is never swapped.
   */
  onDragUp?: () => void
  children: ReactNode
  label: string
  /** Pinned under the content (a "Got it" button): always in reach, the content scrolls behind it. */
  footer?: ReactNode
  header?: ReactNode
  compact?: boolean
}) {
  const insets = useDeviceInsets()
  const { color } = useTokenColors()
  // Sheets live in iOS FullWindowOverlay above SessionCurtain, so any sheet
  // except the bedtime sheet automatically yields when Goodnight or Good morning is up.
  const curtainUp = useSession((s) => s.ended || s.morning)
  const visible = open && (keepOverCurtain || !curtainUp)
  // A half sheet grows with the text size (58% of the screen, up to 82% at the
  // largest), so its words still show above its buttons instead of one line of them.
  const { fontScale, height: screenH } = useWindowDimensions()
  const grow = (Math.min(MAX_FONT_SCALE, Math.max(1, fontScale)) - 1) / (MAX_FONT_SCALE - 1)
  const compactPx = Math.round(screenH * ((58 + 24 * grow) / 100))
  // The card's height limit, animated: a half sheet opening to full grows it
  // frame by frame, so the buttons stay on the bottom edge and the list just
  // shows more. (Resizing the card by a layout transition laid the buttons
  // out at the full height first, and they jumped while the card caught up.)
  const cap = useSharedValue(compact ? compactPx : NO_CAP)
  const capStyle = useAnimatedStyle(() => ({ maxHeight: cap.get() }))
  // The layout transition stays off while the cap moves, so the two never fight.
  const [capMoving, setCapMoving] = useState(false)
  const expandable = compact && Boolean(onDragUp)
  const expandableRef = useRef(expandable)
  expandableRef.current = expandable
  const compactPxRef = useRef(compactPx)
  compactPxRef.current = compactPx
  /** The frame (the tallest the card gets), and the scroll's view and content, for how tall "full" is. */
  const frameH = useRef(screenH * 0.86)
  const scrollViewH = useRef(0)
  const scrollContentH = useRef(0)
  // While open, the moving scene behind it rests (it's dimmed under the sheet anyway).
  useCoverScreen(visible)
  const [scrollLocked, setScrollLocked] = useState(false)
  // Reanimated, like the rest of the app (RN's Animated warned "onAnimatedValueUpdate with no listeners").
  // Starts below the screen, so even a tall sheet slides in from off the bottom edge.
  const translateY = useSharedValue(screenH)
  const backdropOpacity = useSharedValue(0)
  // Stays mounted through the exit so closing slides down instead of vanishing.
  const [mounted, setMounted] = useState(visible)
  const sheetHeight = useRef(360)
  // Resizes animate only once the opening slide has landed. Content that
  // changed while it was still sliding up (the paywall's price arriving)
  // ran a resize against the slide, and the sheet bobbed up and down.
  const [settled, setSettled] = useState(false)

  // Half, or open to full: from wherever a drag left it, up to all of its
  // content (or the frame), then no limit at all.
  useEffect(() => {
    if (compact) {
      cap.set(compactPx)
      return
    }
    if (cap.get() >= NO_CAP) return
    const natural = sheetHeight.current - scrollViewH.current + scrollContentH.current
    const target = Math.min(frameH.current, Math.max(cap.get(), natural))
    setCapMoving(true)
    cap.set(
      withTiming(target, { duration: 380, easing: REasing.bezier(0.32, 0.72, 0, 1), reduceMotion: ReduceMotion.System }, (finished) => {
        if (finished) cap.set(NO_CAP)
        scheduleOnRN(setCapMoving, false)
      }),
    )
  }, [compact, compactPx, cap])

  // Closing shows what it showed as it closed. A sheet whose content changes
  // after that (its state reset for next time, a step's timer firing) would
  // resize mid-slide, and the card's resize fights the slide: the reminder
  // sheet hung half way down with artefacts. Later content waits for next time.
  const shown = useRef({ children, header, footer })
  if (visible) shown.current = { children, header, footer }
  const body = shown.current

  const onDismissRef = useRef(onDismiss)
  onDismissRef.current = onDismiss
  const visibleRef = useRef(visible)
  visibleRef.current = visible
  // Each open or close is one cycle. A close finishes only for its own cycle,
  // and only once: the slide's end and the back-up timer both try, and a
  // reopen in between makes both stale.
  const cycle = useRef(0)
  // Gone with its screen: a close already on its way to finishing does nothing.
  useEffect(
    () => () => {
      cycle.current++
    },
    [],
  )
  /** The card is up or on its way up (not before the first rise, nor after it's gone). */
  const onScreen = useRef(false)
  const finishClose = useCallback((c: number) => {
    if (c !== cycle.current || visibleRef.current) return
    cycle.current++
    onScreen.current = false
    setMounted(false)
    onDismissRef.current?.()
  }, [])

  // Black over the whole sheet, its backdrop included, while Goodnight falls.
  const dark = useSharedValue(0)
  const darkening = darkenMs != null
  useEffect(() => {
    if (darkenMs == null) return
    dark.set(withTiming(1, { duration: darkenMs, easing: REasing.inOut(REasing.quad) }))
  }, [darkenMs, dark])
  const darkStyle = useAnimatedStyle(() => ({ opacity: dark.get() }))

  useEffect(() => {
    const ease = REasing.bezier(0.32, 0.72, 0, 1)
    const c = ++cycle.current
    if (!visible) {
      if (!mounted) return
      // Already black, over black: nothing left to see go.
      if (darkening) {
        finishClose(c)
        return
      }
      sheetClosingUntil = Date.now() + CLOSE_MS
      backdropOpacity.set(withTiming(0, { duration: 200 }))
      translateY.set(
        withTiming(sheetHeight.current + 24, { duration: CLOSE_MS, easing: ease }, (finished) => {
          if (finished) scheduleOnRN(finishClose, c)
        }),
      )
      // The slide can be cut short (it used to be, by a drag on the handle),
      // and a card left on screen with touches off blocked the app. It goes regardless.
      const backup = setTimeout(() => finishClose(c), CLOSE_MS + 200)
      return () => clearTimeout(backup)
    }
    setMounted(true)
    setSettled(false)
    // Reopened while still sliding away: it turns back from where it is.
    const turningBack = onScreen.current
    onScreen.current = true
    if (!turningBack) {
      dark.set(0)
      translateY.set(screenH)
      backdropOpacity.set(0)
    }
    const rise = () => {
      backdropOpacity.set(withTiming(1, { duration: 200 }))
      translateY.set(
        withTiming(0, { duration: 300, easing: ease }, (finished) => {
          if (finished) scheduleOnRN(setSettled, true)
        }),
      )
    }
    // One sheet at a time: when another is still sliding away (Timer handing
    // over to Premium), this one rises once it has gone.
    const wait = sheetClosingUntil - Date.now()
    if (wait <= 0 || turningBack) {
      rise()
      return
    }
    const later = setTimeout(rise, wait)
    return () => clearTimeout(later)
    // `mounted` and the screen height are read, not watched: re-running when they change would restart the slide.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, translateY, backdropOpacity, finishClose, dark])

  // Dragging it down runs exactly what tapping outside runs: the latest
  // onClose, not the one from the first render. If `onDragUp` is supplied,
  // dragging upward smoothly expands a half-height peek sheet into full height.
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const onDragUpRef = useRef(onDragUp)
  onDragUpRef.current = onDragUp
  const drag = {
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => {
      if (expandableRef.current) setCapMoving(true)
    },
    onPanResponderMove: (_: unknown, g: { dy: number }) => {
      if (!visibleRef.current) return
      if (g.dy < 0 && expandableRef.current) {
        // A half sheet grows under the finger; its bottom edge stays put.
        translateY.set(0)
        cap.set(Math.min(frameH.current, compactPxRef.current - g.dy))
      } else {
        if (expandableRef.current) cap.set(compactPxRef.current)
        translateY.set(Math.max(0, g.dy))
      }
    },
    onPanResponderRelease: (_: unknown, g: { dy: number; vy: number }) => {
      if (!visibleRef.current) return
      if (expandableRef.current && onDragUpRef.current && (g.dy < -36 || g.vy < -0.45)) {
        onDragUpRef.current()
      } else if (g.dy > 80 || g.vy > 0.6) {
        onCloseRef.current()
      } else {
        translateY.set(withSpring(0, { duration: 260, dampingRatio: 1 }))
        if (expandableRef.current) {
          cap.set(withTiming(compactPxRef.current, { duration: 240, easing: REasing.out(REasing.cubic) }, () => scheduleOnRN(setCapMoving, false)))
        }
      }
    },
    onPanResponderTerminate: () => {
      if (!visibleRef.current) return
      translateY.set(withSpring(0, { duration: 260, dampingRatio: 1 }))
      if (expandableRef.current) {
        cap.set(withTiming(compactPxRef.current, { duration: 240 }, () => scheduleOnRN(setCapMoving, false)))
      }
    },
  }
  const isVerticalDrag = (g: { dx: number; dy: number }) => Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx)
  const dismissResponder = useRef(
    PanResponder.create({
      // The grab area is only for dragging, so it takes the touch at once
      // and doesn't give it up (NAT-06: on device the drag never started).
      // A closing sheet can't be grabbed: a drag that moved it stopped its
      // slide away, and the card stayed on screen with touches off.
      onStartShouldSetPanResponder: () => visibleRef.current,
      onMoveShouldSetPanResponder: (_, g) => visibleRef.current && (g.dy > 6 || (expandableRef.current && g.dy < -6)) && Math.abs(g.dy) > Math.abs(g.dx),
      ...drag,
    }),
  ).current
  // A half sheet that opens to full is dragged by its whole body, not just the
  // handle: a drag on the list (which doesn't scroll while it's half) moves the
  // sheet, and a tap still reaches what's under the finger.
  const bodyResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => visibleRef.current && expandableRef.current && isVerticalDrag(g),
      ...drag,
    }),
  ).current

  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdropOpacity.get() }))
  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: translateY.get() }] }))

  if (!mounted && !visible) return null

  // Back or Escape on a sheet that's already going does nothing (it used to run onClose again).

  return (
    <Layer visible={mounted} onRequestClose={() => visibleRef.current && onClose()} label={label}>
      {/* Rises with the keyboard, so a field in the sheet is never hidden under it. */}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.sheetRoot}
        pointerEvents={visible ? 'auto' : 'none'}
      >
        <Reanimated.View style={[styles.sheetBackdrop, backdropStyle]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close sheet" />
        </Reanimated.View>

        {/* The frame is always the full sheet height and lets touches through; the card
            sits on its bottom edge. So when the card changes height (a step in a sheet, a
            half sheet opening to full) only the card moves, growing up from the bottom
            edge: a frame that resized itself would jump first and lift the card's
            bottom off the screen while it caught up. */}
        <Reanimated.View
          pointerEvents="box-none"
          onLayout={(e: LayoutChangeEvent) => {
            frameH.current = e.nativeEvent.layout.height
          }}
          style={[styles.sheetWrap, sheetStyle]}
        >
          <Reanimated.View
            layout={visible && settled && !capMoving ? SHEET_RESIZE : undefined}
            onLayout={(e: LayoutChangeEvent) => {
              sheetHeight.current = e.nativeEvent.layout.height
            }}
            style={[styles.sheetCard, capStyle]}
          >
            {/* Every sheet's top strip, the same on all of them: the handle to drag it
                away (swipe-to-dismiss lives only here, so faders never drag the sheet)
                and a round close button. The strip has its own height, so the sheet's
                content always starts below the button and never under it. */}
            <View {...dismissResponder.panHandlers} style={styles.sheetGrabArea}>
              <View style={[styles.sheetGrab, { backgroundColor: 'rgba(255, 255, 255, 0.28)' }]} />
              {onBack ? (
                <Pressable
                  onPress={onBack}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel="Back"
                  style={({ pressed }) => [styles.sheetClose, styles.sheetBack, { opacity: pressed ? 0.7 : 1 }]}
                >
                  <ChevronLeft size={17} strokeWidth={2} color={color.ink2} />
                </Pressable>
              ) : null}
              <Pressable
                onPress={onClose}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Close"
                style={({ pressed }) => [styles.sheetClose, { opacity: pressed ? 0.7 : 1 }]}
              >
                <X size={16} strokeWidth={2} color={color.ink2} />
              </Pressable>
            </View>
            {body.header}
            {/* The home-indicator space is inside the scroll, so long sheets run to the bottom edge. */}
            {/* The bottom inset is counted once, here: "never" stops iOS adding the
                home-indicator inset to the scroll a second time (an empty band under every sheet). */}
            <View {...bodyResponder.panHandlers} style={styles.sheetBody}>
              <ScrollView
                bounces={false}
                contentInsetAdjustmentBehavior="never"
                automaticallyAdjustsScrollIndicatorInsets={false}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="interactive"
                scrollEnabled={!scrollLocked && !expandable}
                onLayout={(e: LayoutChangeEvent) => {
                  scrollViewH.current = e.nativeEvent.layout.height
                }}
                onContentSizeChange={(_w: number, h: number) => {
                  scrollContentH.current = h
                }}
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ paddingBottom: body.footer ? 16 : Math.max(insets.bottom, 12) + 4 }}
              >
                <SheetScrollLock.Provider value={setScrollLocked}>{body.children}</SheetScrollLock.Provider>
              </ScrollView>
            </View>
            {body.footer ? (
              <View style={[styles.sheetFooter, { paddingBottom: Math.max(insets.bottom, 12) + 4 }]}>
                {/* A half sheet's content runs on under its buttons, fading out: there's more. */}
                {expandable ? (
                  <Reanimated.View exiting={FadeOut.duration(220)} pointerEvents="none" style={styles.sheetFade}>
                    {FADE_STEPS.map((o) => (
                      <View key={o} style={[styles.sheetFadeStep, { opacity: o }]} />
                    ))}
                  </Reanimated.View>
                ) : null}
                {body.footer}
              </View>
            ) : null}
          </Reanimated.View>
        </Reanimated.View>
        {darkening ? <Reanimated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.sheetDark, darkStyle]} /> : null}
      </KeyboardAvoidingView>
    </Layer>
  )
}

const styles = StyleSheet.create({
  sheetDark: {
    backgroundColor: '#000000',
  },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  btnText: {
    fontWeight: '500',
    letterSpacing: -0.1,
  },
  btnTextWrap: {
    flexShrink: 1,
    textAlign: 'center',
  },
  btnTextPrimary: {
    fontWeight: '600',
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  holdBtn: {
    width: '100%',
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  holdFill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
  },
  lightOuter: {
    width: '100%',
    gap: 8,
  },
  lightLocked: {
    opacity: 0.62,
  },
  lightSlider: {
    height: 52,
    width: '100%',
    overflow: 'hidden',
    justifyContent: 'center',
  },
  lightSliderFill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: 16,
  },
  lightEndLeft: {
    position: 'absolute',
    left: 14,
  },
  lightEndRight: {
    position: 'absolute',
    right: 14,
  },
  lightThumb: {
    position: 'absolute',
    left: 0,
    width: LIGHT_THUMB_W,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lightThumbGrip: {
    width: 2.5,
    height: 14,
    borderRadius: 2,
    backgroundColor: 'rgba(18, 16, 11, 0.45)',
  },
  lightMetaRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  lightMetaStage: {
    fontSize: 13,
    fontWeight: '500',
  },
  lightMetaTitle: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  sliderWrap: {
    height: 32,
    width: '100%',
    justifyContent: 'center',
  },
  sliderTrack: {
    height: 4,
    width: '100%',
    borderRadius: 99,
    overflow: 'hidden',
  },
  sliderFill: {
    height: '100%',
  },
  sliderThumb: {
    position: 'absolute',
    left: 0,
    width: SLIDER_THUMB,
    height: SLIDER_THUMB,
    borderRadius: SLIDER_THUMB / 2,
    borderWidth: 1,
  },
  seg: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 14,
    borderWidth: 1,
    gap: 3,
  },
  segOpt: {
    flex: 1,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  toggle: {
    width: 50,
    height: 30,
    borderRadius: 15,
    padding: 3,
    justifyContent: 'center',
  },
  toggleKnob: {
    width: 24,
    height: 24,
    borderRadius: 12,
  },
  sheetRoot: {
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  sheetBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0,0,0,0.70)',
  },
  sheetWrap: {
    width: '100%',
    maxWidth: FRAME_MAX_WIDTH + 40,
    height: '86%',
    // Gives way to the keyboard's padding.
    flexShrink: 1,
    justifyContent: 'flex-end',
  },
  sheetCard: {
    width: '100%',
    // Shrinks to the frame (86% of the screen) so long sheets scroll inside instead of running off screen.
    flexShrink: 1,
    backgroundColor: SHEET_BG,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    borderCurve: 'continuous',
    borderTopWidth: 1,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: 0,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    paddingTop: 2,
    paddingHorizontal: 20,
    overflow: 'hidden',
  },
  // A half sheet: half the screen (the frame is 86% of it).
  sheetFooter: {
    paddingTop: 10,
    backgroundColor: SHEET_BG,
  },
  sheetBody: { flexShrink: 1 },
  sheetFade: { position: 'absolute', left: 0, right: 0, bottom: '100%' },
  sheetFadeStep: { height: 5, backgroundColor: SHEET_BG },
  sheetClose: {
    position: 'absolute',
    top: 10,
    // Lines up with the right edge of the sheet's content.
    right: 0,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    zIndex: 2,
  },
  sheetBack: {
    right: undefined,
    left: 0,
  },
  sheetGrabArea: {
    width: '100%',
    // A strip to drag from, not just the 4pt bar, tall enough to hold the close button.
    height: SHEET_TOP_H,
    paddingTop: 10,
    alignItems: 'center',
  },
  sheetGrab: {
    width: 38,
    height: 4,
    borderRadius: 2,
  },
})
