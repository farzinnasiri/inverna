import SoundLayerCanvas, { type SoundLayerCanvasProps } from './SoundLayerCanvas'

/** Native: Skia is built in, render directly. Web loads CanvasKit first (SoundLayerSkia.web.tsx). */
export function SoundLayerSkia(props: SoundLayerCanvasProps) {
  return <SoundLayerCanvas {...props} />
}
