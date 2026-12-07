import { memo, useCallback, useEffect, useMemo, useRef, type ReactNode } from 'react'
import { StyleSheet, View, type AccessibilityActionEvent } from 'react-native'
import { Text } from '@/ui/rn/Text'
import Animated, {
  cancelAnimation,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import { Lock, Pin } from 'lucide-react-native'
import { gameMeta, type GameId } from '@/core/games/catalog'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { play as copy } from '@/ui/copy'
import { useCovered } from '@/ui/rn/ambientClock'
import { GameGlyph } from '@/ui/rn/GameGlyph'
import { GlassSurface } from '@/ui/rn/Glass'
import { useAppActive, useLatest } from '@/ui/rn/hooks'
import { WaveLift } from '@/ui/rn/IslandBreath'
import { Rise } from '@/ui/rn/motion'
import { UPGRADE_INK } from '@/ui/rn/Paywall'

export type Rect = { x: number; y: number; w: number; h: number }

/** The tiles' spring, the one Play has always used: settles without a wobble you'd notice. */
const TILE_SPRING = {
  damping: 22,
  stiffness: 185,
  mass: 0.9,
  reduceMotion: ReduceMotion.System,
} as const
const HOLD_MS = 350
const ARRIVE_TILE = { distance: 16, scaleFrom: 0.95, duration: 400 } as const

/** A pin's spot while reordering: its centre, in the pages' coordinates. */
export type PinSlot = { x: number; y: number }

/**
 * One game on the pages. It springs to a new place when the order changes,
 * so one motion explains every change.
 *
 * Normally: tap opens it, hold peeks. While reordering (`mode`): a pinned
 * game wiggles and follows the finger straight away, with no hold, and the
 * other pins slide out of its way; every other game is dimmed and a tap on it
 * ends reordering. Reordering is a mode of its own so a touch only ever means
 * one thing (holding to drag inside a sideways pager fought the pager).
 */
export const GameTile = memo(function GameTile({
  rect,
  page,
  screenX,
  screenY,
  reduced,
  arriveDelay,
  onPress,
  onPeek,
  mode = 'normal',
  pinSlots = [],
  pinIndex = -1,
  onLift,
  onMoveTo,
  onDrop,
  accessibilityLabel,
  children,
}: {
  rect: Rect
  page: number
  /** Where the tile sits on screen when its page is showing (for the breath's wave). */
  screenX: number
  screenY: number
  reduced: boolean
  arriveDelay: number
  onPress: () => void
  onPeek: () => void
  /** `drag`: a pin while reordering. `dim`: any other game while reordering. */
  mode?: 'normal' | 'drag' | 'dim'
  pinSlots?: readonly PinSlot[]
  pinIndex?: number
  onLift?: () => void
  onMoveTo?: (index: number) => void
  onDrop?: () => void
  accessibilityLabel: string
  children: ReactNode
}) {
  const x = useSharedValue(rect.x)
  const y = useSharedValue(rect.y)
  const w = useSharedValue(rect.w)
  const h = useSharedValue(rect.h)
  /** Where it belongs now, for landing after a drag. */
  const homeX = useSharedValue(rect.x)
  const homeY = useSharedValue(rect.y)
  const homeW = useSharedValue(rect.w)
  const homeH = useSharedValue(rect.h)
  const dx = useSharedValue(0)
  const dy = useSharedValue(0)
  const held = useSharedValue(0)
  const pressed = useSharedValue(0)
  const wiggle = useSharedValue(0)
  const dim = useSharedValue(0)
  const slot = useSharedValue(pinIndex)
  const lastPage = useRef(page)

  useEffect(() => {
    homeX.set(rect.x)
    homeY.set(rect.y)
    homeW.set(rect.w)
    homeH.set(rect.h)
    const snap = reduced || lastPage.current !== page
    const to = (v: number) => (snap ? v : withSpring(v, TILE_SPRING))
    // A tile being dragged stays under the finger at its size; it takes its new place and size when let go.
    if (held.get() === 0) {
      w.set(to(rect.w))
      h.set(to(rect.h))
      x.set(to(rect.x))
      y.set(to(rect.y))
    }
    lastPage.current = page
  }, [rect.x, rect.y, rect.w, rect.h, page, reduced, x, y, w, h, homeX, homeY, homeW, homeH, held])

  useEffect(() => {
    slot.set(pinIndex)
  }, [pinIndex, slot])

  const appActive = useAppActive()
  const covered = useCovered()
  const cbRef = useLatest({ onPress, onPeek, onLift, onMoveTo, onDrop })

  // The wiggle says "these can move" (each pin a little out of step); the dim says "these can't".
  useEffect(() => {
    dim.set(withTiming(mode === 'dim' ? 1 : 0, { duration: 220, reduceMotion: ReduceMotion.System }))
    cancelAnimation(wiggle)
    if (mode !== 'drag' || reduced || !appActive || covered) {
      wiggle.set(withTiming(0, { duration: 120 }))
      return
    }
    const beat = 120
    wiggle.set(
      withDelay(
        (pinIndex % 3) * 70,
        withRepeat(
          withSequence(withTiming(1, { duration: beat }), withTiming(-1, { duration: beat * 2 }), withTiming(0, { duration: beat })),
          -1,
        ),
      ),
    )
  }, [mode, reduced, appActive, covered, pinIndex, wiggle, dim])

  const callPress = useCallback(() => cbRef.current.onPress(), [cbRef])
  const callPeek = useCallback(() => cbRef.current.onPeek(), [cbRef])
  const callLift = useCallback(() => cbRef.current.onLift?.(), [cbRef])
  const callMoveTo = useCallback((i: number) => cbRef.current.onMoveTo?.(i), [cbRef])
  const callDrop = useCallback(() => cbRef.current.onDrop?.(), [cbRef])

  const gesture = useMemo(() => {
    const tap = Gesture.Tap()
      .maxDuration(HOLD_MS + 250)
      .onBegin(() => {
        pressed.set(withTiming(1, { duration: 90 }))
      })
      .onFinalize(() => {
        pressed.set(withTiming(0, { duration: 160 }))
      })
      .onEnd((_e, ok) => {
        if (ok) scheduleOnRN(callPress)
      })
    if (mode === 'dim') return tap
    if (mode === 'drag') {
      const slots = pinSlots.map((c) => ({ x: c.x, y: c.y }))
      return Gesture.Pan()
        .minDistance(2)
        .onStart(() => {
          held.set(withSpring(1, TILE_SPRING))
          dx.set(0)
          dy.set(0)
          scheduleOnRN(callLift)
        })
        .onUpdate((e) => {
          dx.set(e.translationX)
          dy.set(e.translationY)
          const cx = x.get() + w.get() / 2 + e.translationX
          const cy = y.get() + h.get() / 2 + e.translationY
          let best = slot.get()
          let bestD = Infinity
          for (let i = 0; i < slots.length; i++) {
            const d = (slots[i]!.x - cx) ** 2 + (slots[i]!.y - cy) ** 2
            if (d < bestD) {
              bestD = d
              best = i
            }
          }
          if (best !== slot.get()) {
            slot.set(best)
            scheduleOnRN(callMoveTo, best)
          }
        })
        .onFinalize(() => {
          if (held.get() === 0) return
          x.set(x.get() + dx.get())
          y.set(y.get() + dy.get())
          dx.set(0)
          dy.set(0)
          held.set(withSpring(0, TILE_SPRING))
          x.set(withSpring(homeX.get(), TILE_SPRING))
          y.set(withSpring(homeY.get(), TILE_SPRING))
          w.set(withSpring(homeW.get(), TILE_SPRING))
          h.set(withSpring(homeH.get(), TILE_SPRING))
          scheduleOnRN(callDrop)
        })
    }
    const hold = Gesture.LongPress()
      .minDuration(HOLD_MS)
      .onStart(() => {
        scheduleOnRN(callPeek)
      })
    return Gesture.Exclusive(hold, tap)
  }, [mode, pinSlots, pressed, held, dx, dy, x, y, w, h, slot, homeX, homeY, homeW, homeH, callPress, callPeek, callLift, callMoveTo, callDrop])

  const style = useAnimatedStyle(() => {
    const lift = held.get()
    return {
      width: w.get(),
      height: h.get(),
      zIndex: lift > 0.01 ? 10 : 1,
      opacity: 1 - 0.6 * dim.get() - 0.06 * lift,
      transform: [
        { translateX: x.get() + dx.get() },
        { translateY: y.get() + dy.get() },
        { rotate: `${wiggle.get() * 1.1 * (1 - lift)}deg` },
        { scale: (1 - 0.03 * pressed.get()) * (1 + 0.05 * lift) },
      ],
    }
  })

  const step = (by: -1 | 1) => {
    const to = pinIndex + by
    if (to >= 0 && to < pinSlots.length) onMoveTo?.(to)
  }

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        style={[styles.tileWrap, style]}
        accessible
        {...(mode === 'drag'
          ? {
              // VoiceOver: swipe up or down to move a pin.
              accessibilityRole: 'adjustable' as const,
              accessibilityLabel,
              accessibilityValue: { text: copy.pinPosition(pinIndex + 1, pinSlots.length) },
              accessibilityActions: [{ name: 'increment' }, { name: 'decrement' }],
              onAccessibilityAction: (e: AccessibilityActionEvent) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1),
            }
          : {
              accessibilityRole: 'button' as const,
              accessibilityLabel,
              accessibilityHint: mode === 'dim' ? copy.reorderDoneHint : copy.peekHint,
              accessibilityActions: mode === 'dim' ? [{ name: 'activate' }] : [{ name: 'activate' }, { name: 'longpress' }],
              onAccessibilityAction: (e: AccessibilityActionEvent) => (e.nativeEvent.actionName === 'longpress' ? onPeek() : onPress()),
            })}
      >
        <WaveLift baseX={screenX} baseY={screenY} style={styles.fill}>
          <Rise {...ARRIVE_TILE} delay={arriveDelay} reduced={reduced} style={styles.fill}>
            {children}
          </Rise>
        </WaveLift>
      </Animated.View>
    </GestureDetector>
  )
})

export const TileFace = memo(function TileFace({
  id,
  rowH,
  locked,
  pinned,
  lastPlayed,
}: {
  id: GameId
  rowH: number
  locked: boolean
  pinned: boolean
  lastPlayed: boolean
}) {
  const { color } = useTokenColors()
  const game = gameMeta(id)
  const showKind = rowH >= 82
  const artSize = Math.min(44, rowH - (showKind ? 50 : 37))
  return (
    <GlassSurface variant="card" radius={22} style={styles.tile}>
      <View style={locked ? { opacity: 0.68 } : undefined}>
        <GameGlyph id={id} size={artSize} />
      </View>
      <View>
        {/* The grid is sized to the screen: with large text a name shrinks to fit its tile rather than turn into "K…". */}
        <Text style={[styles.tileName, { color: color.ink }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.4}>
          {game.name}
        </Text>
        {showKind ? (
          <Text style={[styles.tileKind, { color: color.ink3 }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.4}>
            {lastPlayed ? 'Continue' : game.classic}
          </Text>
        ) : null}
      </View>
      {locked || pinned ? (
        <View style={styles.corner} pointerEvents="none">
          {locked ? (
            <View style={styles.lockTag}>
              <Lock size={11} strokeWidth={1.9} color={UPGRADE_INK} />
            </View>
          ) : (
            <Pin size={14} strokeWidth={1.8} color={color.ink2} fill={color.ink2} style={styles.pin} />
          )}
        </View>
      ) : null}
    </GlassSurface>
  )
})

const styles = StyleSheet.create({
  tileWrap: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
  fill: {
    flex: 1,
  },
  tile: {
    flex: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
    justifyContent: 'center',
    gap: 2,
  },
  corner: { position: 'absolute', top: 9, right: 9 },
  pin: { transform: [{ rotate: '35deg' }] },
  lockTag: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(142, 124, 255, 0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(142, 124, 255, 0.30)',
  },
  tileName: {
    fontSize: 15.5,
    fontWeight: '500',
    letterSpacing: -0.15,
  },
  tileKind: {
    fontSize: 12,
    fontWeight: '400',
    marginTop: 1,
  },
})
