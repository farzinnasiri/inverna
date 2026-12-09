/**
 * Draws one of onboarding's sound layer pictures (soft noise, soft chords)
 * with its shader (soundLayerShaders). Default export so the web build can
 * lazy-load it after CanvasKit is ready (SoundLayerSkia.web.tsx).
 *
 * Drawn at about 2 pixels a point and scaled up by the compositor, as the
 * scene behind the tabs is (backdrop/BackdropCanvas): everything in it is
 * soft, and on a 3x screen that's under half the pixels to shade.
 */
import { PixelRatio, View } from 'react-native'
import { Canvas, Fill, Shader, Skia } from '@shopify/react-native-skia'
import { useDerivedValue, type SharedValue } from 'react-native-reanimated'
import { CHORDS_SKSL, NOISE_SKSL } from './soundLayerShaders'

export interface SoundLayerCanvasProps {
  kind: 'noise' | 'chords'
  /** 0..1, live under the finger. */
  amount: SharedValue<number>
  /** Seconds on the ambient clock (still when motion is reduced). */
  time: SharedValue<number>
  width: number
  height: number
  /** The layer's colour, 0..1 RGB. */
  ink: readonly [number, number, number]
}

const EFFECTS = {
  noise: Skia.RuntimeEffect.Make(NOISE_SKSL),
  chords: Skia.RuntimeEffect.Make(CHORDS_SKSL),
}
if (__DEV__ && (!EFFECTS.noise || !EFFECTS.chords)) console.warn('[onboarding] a sound layer shader failed to compile')

/** Pixels per point drawn, at most. */
const PX_PER_PT = 2

export default function SoundLayerCanvas({ kind, amount, time, width, height, ink }: SoundLayerCanvasProps) {
  const effect = EFFECTS[kind]
  const r = ink[0]
  const g = ink[1]
  const b = ink[2]
  // How much smaller the canvas is than the picture (1.5 on a 3x screen); the compositor scales it back up.
  const k = Math.max(1, PixelRatio.get() / PX_PER_PT)
  const cw = Math.max(1, Math.round(width / k))
  const ch = Math.max(1, Math.round(height / k))
  const px = width / cw
  const uniforms = useDerivedValue(() => ({ res: [width, height], t: time.get(), a: amount.get(), ink: [r, g, b], px }))
  if (!effect) return null
  return (
    // The transform lives on a wrapping View: Skia's web Canvas ignores transforms in its own style.
    <View style={{ width, height }} pointerEvents="none">
      <View
        style={{
          position: 'absolute',
          width: cw,
          height: ch,
          left: (width - cw) / 2,
          top: (height - ch) / 2,
          transform: [{ scaleX: width / cw }, { scaleY: height / ch }],
        }}
      >
        <Canvas style={{ width: cw, height: ch }}>
          <Fill>
            <Shader source={effect} uniforms={uniforms} />
          </Fill>
        </Canvas>
      </View>
    </View>
  )
}
