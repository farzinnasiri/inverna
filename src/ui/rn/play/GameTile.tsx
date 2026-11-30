import { useEffect, useRef, type ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import { Lock, Pin } from 'lucide-react-native'
import { gameMeta, type GameId } from '@/core/games/catalog'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { play as copy } from '@/ui/copy'
import { ContinuePreview } from '@/ui/rn/ContinuePreview'
import { GameGlyph } from '@/ui/rn/GameGlyph'
import { GlassSurface } from '@/ui/rn/Glass'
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

export function GameTile({
  rect,
  page,
  screenX,
  screenY,
  reduced,
  arriveDelay,
  onPress,
  onPeek,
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
  accessibilityLabel: string
  children: ReactNode
}) {
  const x = useSharedValue(rect.x)
  const y = useSharedValue(rect.y)
  const w = useSharedValue(rect.w)
  const h = useSharedValue(rect.h)
  const pressed = useSharedValue(0)
  const lastPage = useRef(page)

  useEffect(() => {
    const snap = reduced || lastPage.current !== page
    const to = (v: number) => (snap ? v : withSpring(v, TILE_SPRING))
    w.set(to(rect.w))
    h.set(to(rect.h))
    x.set(to(rect.x))
    y.set(to(rect.y))
    lastPage.current = page
  }, [rect.x, rect.y, rect.w, rect.h, page, reduced, x, y, w, h])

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

  const hold = Gesture.LongPress()
    .minDuration(HOLD_MS)
    .onStart(() => {
      scheduleOnRN(onPeek)
    })
  const gesture = Gesture.Exclusive(hold, tap)

  const style = useAnimatedStyle(() => ({
    width: w.get(),
    height: h.get(),
    transform: [{ translateX: x.get() }, { translateY: y.get() }, { scale: 1 - 0.03 * pressed.get() }],
  }))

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

export function TileFace({
  id,
  wide,
  rowH,
  locked,
  pinned,
  lead,
  lastPlayed,
}: {
  id: GameId
  wide: boolean
  rowH: number
  locked: boolean
  pinned: boolean
  lead: boolean
  lastPlayed: boolean
}) {
  const { color } = useTokenColors()
  const game = gameMeta(id)
  const showKind = wide || rowH >= 82
  const hasPreview = !locked && lead && ['kindle', 'hue', 'cascade', 'thread'].includes(id)
  const artSize = wide ? Math.min(rowH - 20, 66) : Math.min(44, rowH - (showKind ? 50 : 37))
  return (
    <GlassSurface variant="card" radius={22} style={[styles.tile, wide && styles.featured]}>
      <View style={locked ? { opacity: 0.68 } : undefined}>
        {hasPreview ? <ContinuePreview id={id} size={artSize} /> : <GameGlyph id={id} size={artSize} />}
      </View>
      <View style={wide ? styles.featuredText : undefined}>
        <Text style={[styles.tileName, { color: color.ink }]} numberOfLines={1}>{game.name}</Text>
        {showKind ? (
          <Text style={[styles.tileKind, { color: color.ink3 }]} numberOfLines={1}>
            {wide ? `${game.classic} · ${game.effect}` : lastPlayed ? 'Continue' : game.classic}
          </Text>
        ) : null}
      </View>
      {locked || pinned ? (
        <View style={styles.corner} pointerEvents="none">
          {locked ? (
            <View style={styles.lockTag}><Lock size={11} strokeWidth={1.9} color={UPGRADE_INK} /></View>
          ) : (
            <Pin size={14} strokeWidth={1.8} color={color.ink2} fill={color.ink2} style={styles.pin} />
          )}
        </View>
      ) : null}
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
    paddingHorizontal: 10,
    paddingVertical: 6,
    justifyContent: 'center',
    gap: 2,
  },
  featured: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 14,
  },
  featuredText: { flex: 1 },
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
