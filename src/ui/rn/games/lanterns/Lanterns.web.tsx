import { WithSkiaWeb } from '@shopify/react-native-skia/lib/module/web'
import type { LanternsCanvasProps } from './LanternsCanvas'

export type { LanternsCanvasProps }

/** Web: load CanvasKit before the Skia module is evaluated. */
export function LanternsTower(props: LanternsCanvasProps) {
  return (
    <WithSkiaWeb
      getComponent={() => import('./LanternsCanvas')}
      componentProps={props}
      opts={{ locateFile: (file: string) => `/${file}` }}
      fallback={null}
    />
  )
}
