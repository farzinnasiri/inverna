import type { HoldMenuProps } from './HoldMenu.types'
import { HoldMenuFallback } from './HoldMenuFallback'

export type { HoldMenuItem, HoldMenuProps, HoldMenuSection } from './HoldMenu.types'

/** The web build has no native menu: the control taps as it always did. */
export function HoldMenu(props: HoldMenuProps) {
  return <HoldMenuFallback {...props} />
}
