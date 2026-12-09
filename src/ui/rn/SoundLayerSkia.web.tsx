import { skiaWeb } from '@/ui/rn/skiaWeb.web'
import type { SoundLayerCanvasProps } from './SoundLayerCanvas'

export const SoundLayerSkia = skiaWeb<SoundLayerCanvasProps>(() => import('./SoundLayerCanvas'))
