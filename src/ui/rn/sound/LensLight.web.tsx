import { skiaWeb } from '@/ui/rn/skiaWeb.web'
import type { LensLightProps } from './LensLightCanvas'

export type { LensLightProps }
export const LensLight = skiaWeb<LensLightProps>(() => import('./LensLightCanvas'))
