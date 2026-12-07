import { skiaWeb } from '@/ui/rn/skiaWeb.web'
import type { KumikoLoomProps } from './KumikoLoomCanvas'

export type { KumikoLoomProps }
export const KumikoLoom = skiaWeb<KumikoLoomProps>(() => import('./KumikoLoomCanvas'))
