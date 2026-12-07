import { skiaWeb } from '@/ui/rn/skiaWeb.web'
import type { LanternsCanvasProps } from './LanternsCanvas'

export type { LanternsCanvasProps }
export const Lanterns = skiaWeb<LanternsCanvasProps>(() => import('./LanternsCanvas'))
