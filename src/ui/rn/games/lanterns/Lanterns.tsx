import LanternsCanvas, { type LanternsCanvasProps } from './LanternsCanvas'

export type { LanternsCanvasProps }

/** Native: Skia is built in, draw directly. Web loads CanvasKit first (Lanterns.web.tsx). */
export function LanternsTower(props: LanternsCanvasProps) {
  return <LanternsCanvas {...props} />
}
