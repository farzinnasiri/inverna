import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react'
import { Platform, Pressable, ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native'
import { Text } from '@/ui/rn/Text'
import { formatHHMM, parseHHMM, stepWheelHour } from '@/core/night'
import { feel } from '@/ui/feel'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { GlassSurface } from './Glass'

const ITEM_H = 46
/**
 * The digits start at 28pt, already display size, and the rows snap at a fixed
 * height. Like iOS's own time picker, they follow the text size only a little
 * (1.25×, which still fits a row); VoiceOver reads the value in full.
 */
const DIGIT_MAX_SCALE = 1.25
const VISIBLE_ROWS = 5
const WHEEL_H = ITEM_H * VISIBLE_ROWS
const PAD_V = ITEM_H * 2

const LOOP_CYCLES = 5
const CENTER_CYCLE = 2

const HOURS_12 = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const
const MINUTES_5 = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55] as const
const PERIODS = ['PM', 'AM'] as const

function to12Hour(hhmm: string): { hourIdx: number; minIdx: number; periodIdx: number } {
  const { h, m } = parseHHMM(hhmm)
  const isAm = h < 12
  const h12 = h % 12 === 0 ? 12 : h % 12
  const hourIdx = HOURS_12.indexOf(h12 as (typeof HOURS_12)[number])
  const roundedMin = (Math.round(m / 5) * 5) % 60
  const minIdx = MINUTES_5.indexOf(roundedMin as (typeof MINUTES_5)[number])
  return {
    hourIdx: hourIdx >= 0 ? hourIdx : 11,
    minIdx: minIdx >= 0 ? minIdx : 0,
    periodIdx: isAm ? 1 : 0,
  }
}

function from12Hour(hourIdx: number, minIdx: number, periodIdx: number): string {
  const h12 = HOURS_12[Math.max(0, Math.min(HOURS_12.length - 1, hourIdx))] ?? 11
  const min = MINUTES_5[Math.max(0, Math.min(MINUTES_5.length - 1, minIdx))] ?? 0
  const period = PERIODS[Math.max(0, Math.min(PERIODS.length - 1, periodIdx))] ?? 'PM'
  let h24 = h12 % 12
  if (period === 'PM') h24 += 12
  return formatHHMM(h24, min)
}

function DrumColumn({
  items,
  selectedIndex,
  onSelect,
  onCyclePreview,
  width,
  loop = false,
  animateExternal = false,
  accessibilityLabel,
}: {
  items: readonly string[]
  selectedIndex: number
  onSelect: (index: number, cycleCrossings: number) => void
  /** Fires live while dragging a looping drum whenever the unwrapped 12h cycle changes. */
  onCyclePreview?: (cycleCrossings: number) => void
  width: number
  loop?: boolean
  /** Smoothly animate scroll when `selectedIndex` changes externally (e.g. AM/PM auto-flip). */
  animateExternal?: boolean
  accessibilityLabel: string
}) {
  const { color } = useTokenColors()
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null)
  const baseLen = items.length

  const displayRows = useMemo(() => {
    if (!loop) return items.map((label, idx) => ({ key: `${idx}`, label, modIdx: idx }))
    const rows: { key: string; label: string; modIdx: number }[] = []
    for (let c = 0; c < LOOP_CYCLES; c++) {
      for (let i = 0; i < baseLen; i++) {
        rows.push({ key: `${c}-${i}`, label: items[i]!, modIdx: i })
      }
    }
    return rows
  }, [items, loop, baseLen])

  const centerRowFor = (modIdx: number) => (loop ? CENTER_CYCLE * baseLen + modIdx : modIdx)

  const [activeRow, setActiveRow] = useState(() => centerRowFor(selectedIndex))
  const lastModIdxRef = useRef(selectedIndex)
  const activeRowRef = useRef(activeRow)
  const draggingRef = useRef(false)
  // Last value + unwrapped row handed to onSelect: drags only tick; the choice is saved once the wheel settles.
  const committedRef = useRef(selectedIndex)
  const committedRowRef = useRef(centerRowFor(selectedIndex))
  const previewCycleRef = useRef(0)
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => {
    if (settleTimer.current) clearTimeout(settleTimer.current)
  }, [])
  const mountedRef = useRef(false)

  useEffect(() => {
    const changed = committedRef.current !== selectedIndex
    lastModIdxRef.current = selectedIndex
    committedRef.current = selectedIndex
    if (!draggingRef.current) {
      const targetRow = loop ? CENTER_CYCLE * baseLen + selectedIndex : selectedIndex
      activeRowRef.current = targetRow
      committedRowRef.current = targetRow
      previewCycleRef.current = 0
      setActiveRow(targetRow)
      // On web initial mount, wait a frame so ScrollView layout is measurable.
      const scroll = (animated: boolean) => scrollRef.current?.scrollTo({ y: targetRow * ITEM_H, animated })
      if (!mountedRef.current) {
        mountedRef.current = true
        scroll(false)
        requestAnimationFrame(() => scroll(false))
      } else {
        scroll(animateExternal && changed)
      }
    }
  }, [selectedIndex, loop, baseLen, animateExternal])

  const commitOffset = (y: number, recenter: boolean, commit = recenter) => {
    const rawRow = Math.round(y / ITEM_H)
    const clampedRow = Math.max(0, Math.min(displayRows.length - 1, rawRow))
    const modIdx = loop ? ((clampedRow % baseLen) + baseLen) % baseLen : clampedRow
    const cycleDelta = loop ? Math.floor(clampedRow / baseLen) - Math.floor(committedRowRef.current / baseLen) : 0

    if (clampedRow !== activeRowRef.current) {
      activeRowRef.current = clampedRow
      setActiveRow(clampedRow)
    }

    if (loop && onCyclePreview && !commit && cycleDelta !== previewCycleRef.current) {
      previewCycleRef.current = cycleDelta
      onCyclePreview(cycleDelta)
    }

    if (modIdx !== lastModIdxRef.current) {
      lastModIdxRef.current = modIdx
      feel('tick')
    }
    if (commit) {
      if (previewCycleRef.current !== 0) {
        previewCycleRef.current = 0
        onCyclePreview?.(0)
      }
      if (modIdx !== committedRef.current || cycleDelta !== 0) {
        committedRef.current = modIdx
        committedRowRef.current = clampedRow
        onSelect(modIdx, cycleDelta)
      }
    }

    if (recenter && loop && (clampedRow < baseLen * 2 || clampedRow >= baseLen * (LOOP_CYCLES - 2))) {
      const centered = centerRowFor(modIdx)
      activeRowRef.current = centered
      committedRowRef.current = centered
      setActiveRow(centered)
      scrollRef.current?.scrollTo({ y: centered * ITEM_H, animated: false })
    }
  }

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (Platform.OS === 'web') return
    commitOffset(e.nativeEvent.contentOffset.y, false)
  }

  const handleMomentumEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    draggingRef.current = false
    commitOffset(e.nativeEvent.contentOffset.y, true)
  }

  // VoiceOver: one adjustable drum (swipe up or down to step), not sixty looped rows.
  const stepBy = (dir: 1 | -1) => {
    const row = activeRowRef.current + dir
    if (row < 0 || row >= displayRows.length) return
    draggingRef.current = false
    scrollRef.current?.scrollTo({ y: row * ITEM_H, animated: false })
    commitOffset(row * ITEM_H, true)
  }
  const shownIdx = loop ? ((activeRow % baseLen) + baseLen) % baseLen : activeRow

  return (
    <View
      style={[styles.colWrap, { width }]}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ text: items[shownIdx] ?? '' }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => stepBy(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
    >
      <ScrollView
        ref={scrollRef}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        showsVerticalScrollIndicator={false}
        snapToInterval={ITEM_H}
        decelerationRate="fast"
        bounces={!loop}
        nestedScrollEnabled
        contentOffset={{ x: 0, y: centerRowFor(selectedIndex) * ITEM_H }}
        contentContainerStyle={{ paddingVertical: PAD_V }}
        onScrollBeginDrag={() => {
          // A quick second drag: the first one's settle must not snap the drum under the finger.
          if (settleTimer.current) clearTimeout(settleTimer.current)
          settleTimer.current = null
          draggingRef.current = true
        }}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        onMomentumScrollEnd={handleMomentumEnd}
        onMomentumScrollBegin={() => {
          if (settleTimer.current) clearTimeout(settleTimer.current)
        }}
        onScrollEndDrag={(e) => {
          const y = e.nativeEvent.contentOffset.y
          if (Platform.OS === 'web') {
            draggingRef.current = false
            commitOffset(y, true)
            return
          }
          // A lift without momentum never fires onMomentumScrollEnd: settle here instead.
          if (settleTimer.current) clearTimeout(settleTimer.current)
          settleTimer.current = setTimeout(() => {
            draggingRef.current = false
            commitOffset(y, true)
          }, 140)
        }}
      >
        {displayRows.map((row, rowIdx) => {
          const dist = Math.abs(rowIdx - activeRow)
          const active = dist === 0
          return (
            <Pressable
              key={row.key}
              onPress={() => {
                draggingRef.current = false
                const cycleDelta = loop ? Math.floor(rowIdx / baseLen) - Math.floor(committedRowRef.current / baseLen) : 0
                activeRowRef.current = rowIdx
                setActiveRow(rowIdx)
                scrollRef.current?.scrollTo({ y: rowIdx * ITEM_H, animated: true })
                if (row.modIdx !== lastModIdxRef.current) {
                  lastModIdxRef.current = row.modIdx
                  feel('tick')
                }
                if (row.modIdx !== committedRef.current || cycleDelta !== 0) {
                  committedRef.current = row.modIdx
                  committedRowRef.current = rowIdx
                  onSelect(row.modIdx, cycleDelta)
                }
              }}
              style={styles.itemRow}
            >
              <Text
                maxFontSizeMultiplier={DIGIT_MAX_SCALE}
                style={[
                  styles.itemText,
                  {
                    color: active ? color.ink : dist === 1 ? color.ink2 : color.ink3,
                    opacity: active ? 1 : dist === 1 ? 0.62 : 0.28,
                    fontWeight: active ? '500' : '300',
                    transform: [{ scale: active ? 1 : dist === 1 ? 0.88 : 0.78 }],
                  },
                ]}
              >
                {row.label}
              </Text>
            </Pressable>
          )
        })}
      </ScrollView>
    </View>
  )
}

/**
 * An iOS-style time wheel: hour, minute (5-minute steps) and AM/PM drums that
 * snap, with a tick as each value passes. Hours and minutes loop both ways, and
 * crossing 11 ↔ 12 automatically flips AM/PM (both live during drag and on commit).
 * The value is "HH:MM", 24h. Used for "Around" in the sleep-time control.
 */
export function TimeWheel({
  value,
  onChange,
  compact,
}: {
  value: string
  onChange: (hhmm: string) => void
  compact?: boolean
}) {
  const { color } = useTokenColors()
  const { hourIdx, minIdx, periodIdx } = to12Hour(value)
  const [previewFlip, setPreviewFlip] = useState(0)

  const hourLabels = useMemo(() => HOURS_12.map((h) => String(h)), [])
  const minLabels = useMemo(() => MINUTES_5.map((m) => String(m).padStart(2, '0')), [])

  const wheelHeight = compact ? ITEM_H * 3 : WHEEL_H
  const shownPeriodIdx = (periodIdx + previewFlip) % 2

  return (
    <GlassSurface variant="card" radius={24} style={[styles.shell, { height: wheelHeight }]}>
      {/* Center Liquid Glass selection lens */}
      <View
        pointerEvents="none"
        style={[
          styles.lens,
          {
            top: (wheelHeight - ITEM_H) / 2,
            backgroundColor: 'rgba(255, 255, 255, 0.07)',
            borderColor: 'rgba(255, 236, 200, 0.18)',
            borderCurve: 'continuous',
          },
        ]}
      />

      <View style={styles.drums}>
        <DrumColumn
          items={hourLabels}
          selectedIndex={hourIdx}
          width={76}
          loop
          accessibilityLabel="Hour"
          onCyclePreview={(delta) => setPreviewFlip(Math.abs(delta) % 2)}
          onSelect={(nextH, cycleCrossings) => {
            setPreviewFlip(0)
            const nextHour12 = HOURS_12[nextH] ?? 11
            onChange(stepWheelHour(value, nextHour12, cycleCrossings))
          }}
        />
        <Text maxFontSizeMultiplier={DIGIT_MAX_SCALE} style={[styles.colon, { color: color.accent }]}>
          :
        </Text>
        <DrumColumn
          items={minLabels}
          selectedIndex={minIdx}
          width={76}
          loop
          accessibilityLabel="Minute"
          onSelect={(nextM) => onChange(from12Hour(hourIdx, nextM, periodIdx))}
        />
        <DrumColumn
          items={PERIODS}
          selectedIndex={shownPeriodIdx}
          width={70}
          animateExternal
          accessibilityLabel="AM or PM"
          onSelect={(nextP) => {
            setPreviewFlip(0)
            onChange(from12Hour(hourIdx, minIdx, nextP))
          }}
        />
      </View>
    </GlassSurface>
  )
}

const styles = StyleSheet.create({
  shell: {
    width: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  lens: {
    position: 'absolute',
    left: 12,
    right: 12,
    height: ITEM_H,
    borderRadius: 14,
    borderWidth: 1,
  },
  drums: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: WHEEL_H,
  },
  colWrap: {
    height: WHEEL_H,
  },
  itemRow: {
    height: ITEM_H,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemText: {
    fontSize: 28,
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.6,
  },
  colon: {
    fontSize: 26,
    fontWeight: '400',
    marginHorizontal: 2,
    marginBottom: 3,
  },
})
