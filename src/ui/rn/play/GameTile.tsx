import { useEffect, useRef, type ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import { Award, Lock } from 'lucide-react-native'
import { gameMeta, type GameId } from '@/core/games/catalog'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { play as copy } from '@/ui/copy'
import { ContinuePreview } from '@/ui/rn/ContinuePreview'
import { GameGlyph } from '@/ui/rn/GameGlyph'
import { GLASS_TINT, GlassSurface } from '@/ui/rn/Glass'
import { WaveLift } from '@/ui/rn/IslandBreath'
import { EASE_OUT, Rise } from '@/ui/rn/motion'
import { UPGRADE_INK } from '@/ui/rn/Paywall'

export type Rect = { x: number; y: number; w: number; h: number }

/** The tiles' spring, the one Play has always used: settles without a wobble you'd notice. */
const TILE_SPRING = {
  damping: 22,
  stiffness: 185,
  mass: 0.9,
  reduceMotion: ReduceMotion.System,
} as const
/** Holding a tile this long peeks at it, or (a pinned one on the first page) picks it up. */
const HOLD_MS = 350
const ARRIVE_TILE = { distance: 16, scaleFrom: 0.95, duration: 400 } as const

/**
 * One game on the pages. It sits where Play puts it and springs to a new
 * place when the order changes (a pin, an unpin, a pin moved), so one motion
 * explains every change. Going to another page, it dips a little on the way,
 * like an icon flying into a folder.
 *
 * Tap opens it. Hold to peek. A pinned game lifts instead when held, and
 * follows the finger; the other pins slide out of its way. Let go without
 * moving and it's a peek after all.
 */
export function GameTile({
  rect,
  page,
  screenX,
  screenY,
  draggable,
  pinCenters,
  pinIndex,
  reduced,
  arriveDelay,
  onPress,
  onPeek,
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
  draggable: boolean
  pinCenters: readonly { x: number; y: number }[]
  pinIndex: number
  reduced: boolean
  arriveDelay: number
  onPress: () => void
  onPeek: () => void
  onLift: () => void
  onMoveTo: (index: number) => void
  onDrop: (still: boolean) => void
  accessibilityLabel: string
  children: ReactNode
}) {
  const x = useSharedValue(rect.x)
  const y = useSharedValue(rect.y)
  const w = useSharedValue(rect.w)
  const h = useSharedValue(rect.h)
  const tx = useSharedValue(rect.x)
  const ty = useSharedValue(rect.y)
  const dx = useSharedValue(0)
  const dy = useSharedValue(0)
  const held = useSharedValue(0)
  const pressed = useSharedValue(0)
  const flight = useSharedValue(1)
  const slot = useSharedValue(pinIndex)
  const lastPage = useRef(page)

  useEffect(() => {
    tx.set(rect.x)
    ty.set(rect.y)
    const to = (v: number) => (reduced ? withTiming(v, { duration: 0 }) : withSpring(v, TILE_SPRING))
    w.set(to(rect.w))
    h.set(to(rect.h))
    // A tile being held stays under the finger; it goes to its new place when let go.
    if (held.get() === 0) {
      x.set(to(rect.x))
      y.set(to(rect.y))
    }
    if (lastPage.current !== page && !reduced) {
      flight.set(withSequence(withTiming(0.86, { duration: 170, easing: EASE_OUT }), withSpring(1, TILE_SPRING)))
    }
    lastPage.current = page
  }, [rect.x, rect.y, rect.w, rect.h, page, reduced, x, y, w, h, tx, ty, held, flight])

  useEffect(() => {
    slot.set(pinIndex)
  }, [pinIndex, slot])

  const tap = Gesture.Tap()
    .maxDuration(HOLD_MS + 250)
    .onBegin(() => {
      pressed.set(withTiming(1, { duration: 90 }))
    })
    .onFinalize(() => {
      pressed.set(withTiming(0, { duration: 160 }))
    })
    .onEnd((_e, ok) => {
      if (ok) scheduleOnRN(onPress)
    })

  const centers = pinCenters.map((c) => ({ x: c.x, y: c.y }))
  const hold = draggable
    ? Gesture.Pan()
        .activateAfterLongPress(HOLD_MS)
        .onStart(() => {
          held.set(withSpring(1, TILE_SPRING))
          dx.set(0)
          dy.set(0)
          scheduleOnRN(onLift)
        })
        .onUpdate((e) => {
          dx.set(e.translationX)
          dy.set(e.translationY)
          // The pin slot nearest the tile's centre.
          const cx = x.get() + w.get() / 2 + e.translationX
          const cy = y.get() + h.get() / 2 + e.translationY
          let best = slot.get()
          let bestD = Infinity
          for (let i = 0; i < centers.length; i++) {
            const d = (centers[i]!.x - cx) ** 2 + (centers[i]!.y - cy) ** 2
            if (d < bestD) {
              bestD = d
              best = i
            }
          }
          if (best !== slot.get()) {
            slot.set(best)
            scheduleOnRN(onMoveTo, best)
          }
        })
        .onEnd((e) => {
          scheduleOnRN(onDrop, Math.hypot(e.translationX, e.translationY) < 10)
        })
        .onFinalize(() => {
          if (held.get() === 0) return
          // Land: from under the finger to its place.
          x.set(x.get() + dx.get())
          y.set(y.get() + dy.get())
          dx.set(0)
          dy.set(0)
          held.set(withSpring(0, TILE_SPRING))
          x.set(withSpring(tx.get(), TILE_SPRING))
          y.set(withSpring(ty.get(), TILE_SPRING))
        })
    : Gesture.LongPress()
        .minDuration(HOLD_MS)
        .onStart(() => {
          scheduleOnRN(onPeek)
        })
  const gesture = Gesture.Exclusive(hold, tap)

  const style = useAnimatedStyle(() => {
    const lift = held.get()
    return {
      width: w.get(),
      height: h.get(),
      zIndex: lift > 0.01 ? 10 : 1,
      opacity: 1 - 0.06 * lift,
      transform: [
        { translateX: x.get() + dx.get() },
        { translateY: y.get() + dy.get() },
        {
          scale: flight.get() * (1 - 0.03 * pressed.get()) * (1 + 0.05 * lift),
        },
      ],
    }
  })

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        style={[styles.tileWrap, style]}
        accessible
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={copy.peekHint}
        accessibilityActions={[{ name: 'activate' }, { name: 'longpress' }]}
        onAccessibilityAction={(e) => (e.nativeEvent.actionName === 'longpress' ? onPeek() : onPress())}
      >
        <WaveLift baseX={screenX} baseY={screenY} style={styles.fill}>
          <Rise {...ARRIVE_TILE} delay={arriveDelay} reduced={reduced} style={styles.fill}>
            {children}
          </Rise>
        </WaveLift>
      </Animated.View>
    </GestureDetector>
  )
}

/** What a tile shows: the game's picture, a tag (lock, best, continue), its name and kind. */
export function TileFace({
  id,
  wide,
  rowH,
  locked,
  pick,
  best,
  lead,
  lastPlayed,
}: {
  id: GameId
  wide: boolean
  rowH: number
  locked: boolean
  pick: boolean
  best: string | null
  lead: boolean
  lastPlayed: boolean
}) {
  const { color } = useTokenColors()
  const game = gameMeta(id)
  const roomy = rowH >= 90
  const hasPreview = !locked && lead && ['kindle', 'hue', 'cascade', 'thread'].includes(id)
  return (
    <GlassSurface variant="card" radius={22} tint={pick && !locked ? GLASS_TINT.suggested : undefined} style={styles.tile}>
      <View style={styles.tileTop}>
        <View style={[styles.tileArt, locked ? { opacity: 0.68 } : null]}>
          {hasPreview ? <ContinuePreview id={id} size={roomy ? 44 : 34} /> : <GameGlyph id={id} size={roomy ? (wide ? 36 : 32) : 26} />}
        </View>
        {locked ? (
          <View style={styles.lockTag}>
            <Lock size={11} strokeWidth={1.9} color={UPGRADE_INK} />
          </View>
        ) : best ? (
          <View style={styles.bestTag}>
            <Award size={10} strokeWidth={1.8} color={color.accent} />
            <Text style={[styles.bestTagText, { color: color.ink2 }]}>{best}</Text>
          </View>
        ) : lastPlayed ? (
          <View style={styles.continueTag}>
            <Text style={[styles.continueText, { color: color.accent }]}>Continue</Text>
          </View>
        ) : null}
      </View>
      <View>
        <Text style={[styles.tileName, { color: color.ink }]} numberOfLines={1}>
          {game.name}
        </Text>
        {rowH >= 76 ? (
          <Text style={[styles.tileKind, { color: color.ink3 }]} numberOfLines={1}>
            {wide && roomy ? `${game.classic} · ${game.effect}` : game.classic}
          </Text>
        ) : null}
      </View>
    </GlassSurface>
  )
}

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
    paddingHorizontal: 14,
    paddingVertical: 12,
    justifyContent: 'space-between',
  },
  tileTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 6,
  },
  tileArt: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  bestTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 20,
    paddingHorizontal: 6,
    borderRadius: 7,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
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
  bestTagText: {
    fontSize: 10.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  continueTag: {
    height: 20,
    paddingHorizontal: 7,
    borderRadius: 7,
    backgroundColor: 'rgba(194, 161, 95, 0.14)',
    justifyContent: 'center',
  },
  continueText: {
    fontSize: 10.5,
    fontWeight: '600',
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
