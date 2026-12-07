import Svg, { Circle, Line, Path, Rect, Text as SvgText } from 'react-native-svg'
import type { GameId } from '@/core/games/catalog'
import { useTokenColors } from '@/ui/hooks/useTokenColors'

/**
 * A tiny picture of each game's own board, so people find "the falling-blocks one"
 * by sight rather than by remembering its name. Same palette as the games.
 */
export function GameGlyph({ id, size = 30 }: { id: GameId; size?: number }) {
  const { color, pieces } = useTokenColors()
  const grid = (xs: readonly number[], ys: readonly number[], w: number, rx: number, fills: readonly (string | [string, number])[]) =>
    fills.map((f, i) => {
      const [fill, opacity] = Array.isArray(f) ? f : [f, undefined]
      return <Rect key={i} x={xs[i % xs.length]} y={ys[Math.floor(i / xs.length)]} width={w} height={w} rx={rx} fill={fill} opacity={opacity} />
    })

  const body = (() => {
    switch (id) {
      case 'kumiko':
        return (
          <>
            <Path d="M16 4 L28 16 L16 28 L4 16 Z" stroke={color.ink4} strokeWidth={1.3} strokeLinejoin="round" />
            <Path d="M10 10 A6 6 0 0 1 16 16 A6 6 0 0 1 10 22" stroke={pieces.ochre} strokeWidth={1.8} strokeLinecap="round" />
            <Path d="M22 10 A6 6 0 0 0 16 16 A6 6 0 0 0 22 22" stroke={pieces.ochre} strokeWidth={1.8} strokeLinecap="round" />
            <Path d="M10 10 A6 6 0 0 0 16 4 A6 6 0 0 0 22 10" stroke={color.accent} strokeWidth={1.8} strokeLinecap="round" />
            <Circle cx="16" cy="16" r="2.1" fill={color.bg} stroke={color.accent} strokeWidth={1.3} />
          </>
        )
      case 'settle':
        return (
          <>
            {(
              [
                [11, 2, pieces.ochre], [11, 8, pieces.ochre], [17, 8, pieces.ochre],
                [2, 20, pieces.clay], [2, 26, pieces.clay], [8, 26, color.ink4],
                [14, 26, color.ink4], [26, 20, pieces.sage], [26, 26, pieces.sage],
              ] as const
            ).map(([x, y, fill], i) => (
              <Rect key={i} x={x} y={y} width={5.5} height={5.5} rx={1.2} fill={fill} />
            ))}
          </>
        )
      case 'cascade':
        return (
          <>
            <Rect x="4" y="4" width="7" height="7" rx="1.6" fill={pieces.clay} />
            <Rect x="12.5" y="4" width="7" height="7" rx="1.6" fill={pieces.straw} />
            <Rect x="21" y="4" width="7" height="7" rx="1.6" fill={pieces.straw} />
            <Rect x="4" y="12.5" width="7" height="7" rx="1.6" fill={pieces.clay} />
            <Rect x="13" y="14" width="7" height="7" rx="1.6" fill={pieces.ochre} transform="rotate(14 16.5 17.5)" />
            <Rect x="21.5" y="19.5" width="7" height="7" rx="1.6" fill={pieces.sage} transform="rotate(-18 25 23)" />
            <Rect x="5" y="22" width="7" height="7" rx="1.6" fill={pieces.bone} transform="rotate(24 8.5 25.5)" />
          </>
        )
      case 'hue':
        return grid([4, 12.5, 21], [4, 12.5, 21], 7, 1.8, [
          pieces.bone, pieces.ochre, pieces.sage, pieces.stone, pieces.straw, pieces.rosewood, pieces.clay, color.ink4, color.surface3,
        ])
      case 'thread':
        return (
          <>
            <Path d="M8 9 H21 A3 3 0 0 1 24 12 V23" stroke={pieces.ochre} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" opacity={0.7} />
            <Path d="M8 23 V16 H16 V23" stroke={pieces.straw} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" opacity={0.75} />
            <Circle cx="8" cy="9" r="3" fill={pieces.ochre} />
            <Circle cx="24" cy="23" r="3" fill={pieces.ochre} />
            <Rect x="5.5" y="20.5" width="5" height="5" rx="1.2" fill={pieces.straw} />
            <Rect x="13.5" y="20.5" width="5" height="5" rx="1.2" fill={pieces.straw} />
          </>
        )
      case 'kindle':
        return (
          <>
            {grid([3, 17], [3, 17], 12, 2.6, [color.surface3, pieces.straw, pieces.ochre, pieces.clay])}
            <SvgText x="23" y="12.6" fontSize="9" fontWeight="700" textAnchor="middle" fill={color.accentInk}>4</SvgText>
            <SvgText x="9" y="26.6" fontSize="9" fontWeight="700" textAnchor="middle" fill={color.accentInk}>8</SvgText>
            <SvgText x="23" y="26.2" fontSize="7.5" fontWeight="700" textAnchor="middle" fill={color.accentInk}>16</SvgText>
          </>
        )
      case 'pond':
        return (
          <>
            <Circle cx="16" cy="16" r="11.5" stroke={color.ink4} strokeWidth={1.2} />
            <Circle cx="16" cy="16" r="7.5" stroke={pieces.clay} strokeWidth={1.2} />
            <Path d="M10.5 20 C12.5 13, 18.5 11, 22 12.5 C20.5 17, 15 19, 10.5 20 Z" fill={pieces.bone} />
            <Circle cx="18" cy="14" r="1.4" fill={pieces.ochre} />
          </>
        )
      case 'drift':
        return (
          <>
            {grid([2.5, 11.8, 21.1], [2.5, 11.8, 21.1], 8.4, 1.8, [
              pieces.clay, pieces.clay, pieces.ochre, color.ink4, pieces.ochre, color.ink4, pieces.straw, pieces.straw,
            ])}
            <Rect x="21.6" y="21.6" width="7.4" height="7.4" rx="1.6" stroke={color.ink4} strokeWidth={1.1} strokeDasharray="2 1.8" />
          </>
        )
      case 'nine':
        return (
          <>
            <Rect x="3.5" y="3.5" width="25" height="25" rx="3.5" stroke={color.ink4} strokeWidth={1.4} />
            <Path d="M11.8 3.5 V28.5 M20.2 3.5 V28.5 M3.5 11.8 H28.5 M3.5 20.2 H28.5" stroke={color.ink4} strokeWidth={1} />
            <SvgText x="7.7" y="10.4" fontSize="7" fontWeight="700" textAnchor="middle" fill={pieces.ochre}>5</SvgText>
            <SvgText x="16" y="18.8" fontSize="7" fontWeight="700" textAnchor="middle" fill={color.ink}>3</SvgText>
            <SvgText x="24.3" y="10.4" fontSize="7" fontWeight="700" textAnchor="middle" fill={color.ink2}>9</SvgText>
            <SvgText x="24.3" y="27.2" fontSize="7" fontWeight="700" textAnchor="middle" fill={pieces.ochre}>8</SvgText>
          </>
        )
      case 'weave':
        return (
          <>
            {([15, 21.5, 28] as const).map((x, i) => (
              <SvgText key={`c${i}`} x={x} y={6} fontSize="5.5" fontWeight="700" textAnchor="middle" fill={color.ink3}>{i === 1 ? '3' : '1'}</SvgText>
            ))}
            {([14.5, 21, 27.5] as const).map((y, i) => (
              <SvgText key={`r${i}`} x={5} y={y} fontSize="5.5" fontWeight="700" textAnchor="middle" fill={color.ink3}>{i === 1 ? '3' : '1'}</SvgText>
            ))}
            {grid([12, 18.5, 25], [9, 15.5, 22], 6, 1, [
              color.surface3, pieces.ochre, color.surface3, pieces.straw, pieces.straw, pieces.straw, color.surface3, pieces.ochre, color.surface3,
            ])}
          </>
        )
      case 'dim':
        return grid([4, 12.5, 21], [4, 12.5, 21], 7, 1.8, [
          color.surface3, [color.accent, 0.9], color.surface3,
          [color.accent, 0.9], color.accent, [color.accent, 0.9],
          color.surface3, [color.accent, 0.9], color.ink4,
        ])
      case 'lanterns':
        return (
          <>
            <Path d="M16 27 V16 M16 16 H9 V9 M16 16 H23 V7" stroke={color.ink4} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            <Path d="M16 27 V16 M16 16 H9 V9" stroke={color.accent} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            <Circle cx="16" cy="27" r="2.6" fill={color.ink} />
            <Circle cx="9" cy="8" r="2.6" fill={color.accent} />
            <Circle cx="23" cy="6.5" r="2.6" fill={color.surface3} stroke={color.ink4} strokeWidth={1.2} />
          </>
        )
      case 'rally':
        return (
          <>
            <Rect x="11" y="5" width="10" height="3" rx="1.5" fill={pieces.clay} />
            <Line x1="6" y1="16" x2="26" y2="16" stroke={color.ink4} strokeWidth={1.2} strokeDasharray="3 3" />
            <Circle cx="19" cy="12" r="2.5" fill={pieces.ochre} />
            <Rect x="10" y="24" width="12" height="3" rx="1.5" fill={pieces.bone} />
          </>
        )
      case 'chime':
        return (
          <>
            <Rect x="4" y="5" width="7" height="4" rx="1.2" fill={pieces.sage} />
            <Rect x="12.5" y="5" width="7" height="4" rx="1.2" fill={pieces.ochre} />
            <Rect x="21" y="5" width="7" height="4" rx="1.2" fill={pieces.straw} />
            <Rect x="4" y="10.5" width="7" height="4" rx="1.2" fill={pieces.clay} />
            <Rect x="21" y="10.5" width="7" height="4" rx="1.2" fill={pieces.rosewood} />
            <Circle cx="16" cy="18.5" r="2.3" fill={pieces.ochre} />
            <Rect x="10" y="24.5" width="12" height="3" rx="1.5" fill={pieces.bone} />
          </>
        )
    }
  })()

  return (
    <Svg width={size} height={size} viewBox="0 0 32 32" fill="none">
      {body}
    </Svg>
  )
}
