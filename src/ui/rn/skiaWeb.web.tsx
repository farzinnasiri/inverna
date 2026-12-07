import type { ComponentType } from 'react'
import { WithSkiaWeb } from '@shopify/react-native-skia/lib/module/web'

const SKIA_OPTS = { locateFile: (file: string) => `/${file}` }

/** Web: load CanvasKit (`public/canvaskit.wasm`) before evaluating a Skia canvas module. */
export function skiaWeb<P extends object>(getComponent: () => Promise<{ default: ComponentType<P> }>) {
  return function SkiaWebHost(props: P) {
    return <WithSkiaWeb getComponent={getComponent} componentProps={props} opts={SKIA_OPTS} fallback={null} />
  }
}
