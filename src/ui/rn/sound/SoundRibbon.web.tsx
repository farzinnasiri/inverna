import { skiaWeb } from '@/ui/rn/skiaWeb.web'
import type { RibbonProps } from './RibbonCanvas'

export type { RibbonProps }
export const SoundRibbon = skiaWeb<RibbonProps>(() => import('./RibbonCanvas'))
