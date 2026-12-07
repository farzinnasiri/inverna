import { skiaWeb } from '@/ui/rn/skiaWeb.web'
import type { PondCanvasProps } from './PondCanvas'

export const PondWater = skiaWeb<PondCanvasProps>(() => import('./PondCanvas'))
