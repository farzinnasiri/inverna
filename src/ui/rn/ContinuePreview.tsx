import { StyleSheet, View } from 'react-native'
import Svg, { Circle, Rect } from 'react-native-svg'
import type { GameId } from '@/core/games/catalog'
import { isRecord } from '@/core/decode'
import { isCascadeState } from '@/core/games/cascade/engine'
import { isHueState } from '@/core/games/hue/engine'
import { isKindleState } from '@/core/games/kindle/engine'
import { isThreadState } from '@/core/games/thread/engine'
import { loadSaved } from '@/core/storage'
import { GameGlyph } from './GameGlyph'
import { useTokenColors } from '@/ui/hooks/useTokenColors'

const KINDLE_RAMP: Record<number, string> = {
  2: '#171A20',
  4: '#20252E',
  8: '#2A3442',
  16: '#364B5E',
  32: '#3E6157',
  64: '#585275',
  128: '#87434B',
  256: '#9E7F43',
  512: '#B89450',
  1024: '#C9B07C',
  2048: '#DCE0E6',
}

/**
 * A game's saved board, only once its own check accepts it: a damaged save
 * shows no preview instead of breaking Play.
 */
function savedState<T>(id: GameId, isState: (v: unknown) => v is T): T | null {
  const save = loadSaved<Record<string, unknown> | null>(`game:${id}`, null, (v): v is Record<string, unknown> => isRecord(v))
  return save && isState(save.state) ? save.state : null
}

/** Static native SVG miniature preview of a saved board (Play's lead tile). */
export function ContinuePreview({ id, size }: { id: GameId; size: number }) {
  const { color, pieces } = useTokenColors()

  const stoneColor = (key: string): string => {
    const map: Record<string, string> = {
      ember: pieces.clay,
      saffron: pieces.ochre,
      honey: pieces.straw,
      moss: pieces.sage,
      clay: pieces.rosewood,
      rose: pieces.stone,
      sand: pieces.bone,
      ochre: pieces.ochre,
      straw: pieces.straw,
      sage: pieces.sage,
      bone: pieces.bone,
    }
    return map[key] ?? pieces.clay
  }

  const glyph = <GameGlyph id={id} size={size} />
  if (id === 'kindle') {
    const grid = Array<number>(16).fill(0)
    const tiles = savedState('kindle', isKindleState)?.tiles
    if (!tiles?.length) return glyph
    for (const tile of tiles) grid[tile.row * 4 + tile.col] = tile.value
    return (
      <View style={[styles.wrap, { width: size, height: size, backgroundColor: color.bg }]}>
        <Svg width={size - 6} height={size - 6} viewBox="0 0 42 42">
          {grid.map((v, i) => {
            const r = Math.floor(i / 4)
            const c = i % 4
            return (
              <Rect
                key={i}
                x={c * 10.7}
                y={r * 10.7}
                width={9.2}
                height={9.2}
                rx={2}
                fill={v ? (KINDLE_RAMP[Math.min(2048, v)] ?? KINDLE_RAMP[2048]) : color.surface1}
              />
            )
          })}
        </Svg>
      </View>
    )
  }

  if (id === 'hue') {
    const state = savedState('hue', isHueState)
    if (!state) return glyph
    const { tiles, cols, rows } = state
    const inner = size - 6
    const cw = inner / cols
    const ch = inner / rows
    return (
      <View style={[styles.wrap, { width: size, height: size, backgroundColor: color.bg }]}>
        <Svg width={inner} height={inner}>
          {tiles.slice(0, cols * rows).map((t, i) => (
            <Rect
              key={i}
              x={(i % cols) * cw + 0.5}
              y={Math.floor(i / cols) * ch + 0.5}
              width={Math.max(1, cw - 1)}
              height={Math.max(1, ch - 1)}
              rx={1.2}
              fill={t.color}
            />
          ))}
        </Svg>
      </View>
    )
  }

  if (id === 'cascade') {
    const state = savedState('cascade', isCascadeState)
    if (!state) return glyph
    const { cols, rows } = state
    const tiles = state.board.flat().filter((t) => t !== null)
    if (tiles.length === 0) return glyph
    const inner = size - 6
    const cw = inner / cols
    const ch = inner / rows
    return (
      <View style={[styles.wrap, { width: size, height: size, backgroundColor: color.bg }]}>
        <Svg width={inner} height={inner}>
          {tiles.map((t, i) => (
            <Rect
              key={i}
              x={t.col * cw + 0.4}
              y={t.row * ch + 0.4}
              width={Math.max(1, cw - 0.8)}
              height={Math.max(1, ch - 0.8)}
              rx={0.8}
              fill={stoneColor(t.color)}
            />
          ))}
        </Svg>
      </View>
    )
  }

  if (id === 'thread') {
    const state = savedState('thread', isThreadState)
    if (!state) return glyph
    const { size: n, pairs } = state
    const inner = size - 6
    const step = inner / n
    return (
      <View style={[styles.wrap, { width: size, height: size, backgroundColor: color.bg }]}>
        <Svg width={inner} height={inner}>
          {pairs.flatMap((p, idx) => [
            <Circle key={`a-${idx}`} cx={(p.a.col + 0.5) * step} cy={(p.a.row + 0.5) * step} r={step * 0.28} fill={stoneColor(p.color)} />,
            <Circle key={`b-${idx}`} cx={(p.b.col + 0.5) * step} cy={(p.b.row + 0.5) * step} r={step * 0.28} fill={stoneColor(p.color)} />,
          ])}
        </Svg>
      </View>
    )
  }

  return glyph
}

const styles = StyleSheet.create({
  wrap: {
    borderRadius: 9,
    padding: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
