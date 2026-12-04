import { useEffect, useState } from 'react'
import { AccessibilityInfo, Pressable, StyleSheet, View } from 'react-native'

/** Whether VoiceOver (or TalkBack) is on, kept up to date. */
export function useScreenReader(): boolean {
  const [on, setOn] = useState(false)
  useEffect(() => {
    let live = true
    void AccessibilityInfo.isScreenReaderEnabled().then((v) => live && setOn(v))
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', setOn)
    return () => {
      live = false
      sub.remove()
    }
  }, [])
  return on
}

export interface ReaderCell {
  /** What VoiceOver reads: where it is and what's on it ("Row 2, column 3, sage stone"). */
  label: string
  /** What a double tap does, when it isn't obvious. */
  hint?: string
  selected?: boolean
  disabled?: boolean
}

/**
 * A board's squares as buttons, for VoiceOver only. Boards that are played
 * with a finger on one big gesture surface (Hue, Thread, Weave, Cascade) can't
 * be touched square by square with VoiceOver; laid over the board while a
 * screen reader is on, this gives each square its name, its state and a
 * double tap. Nothing renders (and nothing changes) for anyone else.
 */
export function ScreenReaderGrid({
  rows,
  cols,
  cellSize,
  inset = 0,
  cell,
  onActivate,
}: {
  rows: number
  cols: number
  /** Distance from one square to the next, in points. */
  cellSize: number
  /** Where the first square starts inside the board. */
  inset?: number
  cell: (row: number, col: number) => ReaderCell
  onActivate: (row: number, col: number) => void
}) {
  const on = useScreenReader()
  if (!on || cellSize <= 0) return null
  const squares = []
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const info = cell(r, c)
      squares.push(
        <Pressable
          key={`${r}-${c}`}
          accessibilityRole="button"
          accessibilityLabel={info.label}
          accessibilityHint={info.hint}
          accessibilityState={{ selected: info.selected, disabled: info.disabled }}
          onPress={() => onActivate(r, c)}
          style={{ position: 'absolute', left: inset + c * cellSize, top: inset + r * cellSize, width: cellSize, height: cellSize }}
        />,
      )
    }
  }
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {squares}
    </View>
  )
}

/** A colour in plain words ("light blue", "deep orange"), for VoiceOver. */
export function colourInWords(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return 'colour'
  const n = parseInt(m[1]!, 16)
  const r = ((n >> 16) & 255) / 255
  const g = ((n >> 8) & 255) / 255
  const b = (n & 255) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  const shade = l < 0.3 ? 'deep ' : l > 0.7 ? 'light ' : ''
  if (d < 0.08) return l < 0.2 ? 'black' : l > 0.85 ? 'white' : `${shade}grey`
  let h = 0
  if (max === r) h = ((g - b) / d) % 6
  else if (max === g) h = (b - r) / d + 2
  else h = (r - g) / d + 4
  h = (h * 60 + 360) % 360
  const names: [number, string][] = [
    [15, 'red'],
    [40, 'orange'],
    [65, 'yellow'],
    [100, 'lime'],
    [160, 'green'],
    [190, 'teal'],
    [250, 'blue'],
    [290, 'purple'],
    [335, 'pink'],
    [360, 'red'],
  ]
  return `${shade}${names.find(([edge]) => h < edge)![1]}`
}
