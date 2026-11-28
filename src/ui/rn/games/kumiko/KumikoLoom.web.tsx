import { WithSkiaWeb } from '@shopify/react-native-skia/lib/module/web'
import type { KumikoLoomProps } from './KumikoLoomCanvas'

export type { KumikoLoomProps }

/** Web: load CanvasKit before the Skia module is evaluated. */
export function KumikoLoom(props: KumikoLoomProps) {
  return (
    <WithSkiaWeb
      getComponent={() => import('./KumikoLoomCanvas')}
      componentProps={props}
      opts={{ locateFile: (file: string) => `/${file}` }}
      fallback={null}
    />
  )
}
