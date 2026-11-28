import KumikoLoomCanvas, { type KumikoLoomProps } from './KumikoLoomCanvas'

export type { KumikoLoomProps }

/** Native: Skia is built in, draw directly. Web loads CanvasKit first (KumikoLoom.web.tsx). */
export function KumikoLoom(props: KumikoLoomProps) {
  return <KumikoLoomCanvas {...props} />
}
