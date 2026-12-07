import { skiaWeb } from '@/ui/rn/skiaWeb.web'
import type { StudioScopeProps } from './StudioScopeCanvas'

export type { StudioScopeProps }
export const StudioScope = skiaWeb<StudioScopeProps>(() => import('./StudioScopeCanvas'))
