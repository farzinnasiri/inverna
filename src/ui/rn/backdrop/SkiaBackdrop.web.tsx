import { skiaWeb } from '@/ui/rn/skiaWeb.web'
import type { BackdropCanvasProps } from './BackdropCanvas'

export type { BackdropCanvasProps }
export const SkiaBackdrop = skiaWeb<BackdropCanvasProps>(() => import('./BackdropCanvas'))
