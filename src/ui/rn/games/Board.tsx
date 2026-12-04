import { View, type ViewProps } from 'react-native'
import { radius as radii } from '@/design/tokens'
import { useTokenColors } from '@/ui/hooks/useTokenColors'

/**
 * The ground every game board sits on: black with a hairline edge. No glass,
 * no bezel, so the pieces on it are the only light (ui/rn/games/material).
 * `lit` turns the edge brass, for a solved board.
 */
export function Board({ radius = radii.lg, lit = false, style, ...rest }: ViewProps & { radius?: number; lit?: boolean }) {
  const { color } = useTokenColors()
  return (
    <View
      {...rest}
      style={[
        {
          borderRadius: radius,
          borderCurve: 'continuous',
          borderWidth: 1,
          borderColor: lit ? color.accent : color.lineStrong,
          backgroundColor: 'rgba(0, 0, 0, 0.92)',
          overflow: 'hidden',
        },
        style,
      ]}
    />
  )
}
