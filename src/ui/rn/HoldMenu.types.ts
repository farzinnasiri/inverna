import type { ReactNode } from 'react'
import type { StyleProp, ViewStyle } from 'react-native'

/** One choice in a hold menu. */
export interface HoldMenuItem {
  key: string
  title: string
  /** An SF Symbol beside it (a checkmark replaces it when `checked`). */
  symbol?: string
  /** The one in force now: a checkmark. */
  checked?: boolean
  destructive?: boolean
  onSelect: () => void
}

/** A group of choices, with a line between groups. */
export interface HoldMenuSection {
  key: string
  title?: string
  items: readonly HoldMenuItem[]
}

export interface HoldMenuProps {
  sections: readonly HoldMenuSection[]
  /** A tap: what the control already did. Holding opens the menu instead. */
  onPress: () => void
  accessibilityLabel: string
  accessibilityHint?: string
  /**
   * Fill the space `style` gives it (flex, a set width), the label stretched
   * to it. Otherwise it takes the size of its label.
   */
  fill?: boolean
  style?: StyleProp<ViewStyle>
  /** The control as it looks: drawn, never touched (the menu takes the touch). */
  children: ReactNode
}
