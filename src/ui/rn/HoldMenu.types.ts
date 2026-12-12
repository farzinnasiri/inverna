import type { ReactNode } from 'react'
import type { StyleProp, ViewStyle } from 'react-native'

/** One choice in a hold menu. */
export interface HoldMenuItem {
  key: string
  title: string
  /** An SF Symbol beside it. */
  symbol?: string
  /**
   * Set (true or false) on a choice among others: the one in force gets
   * iOS's checkmark on the leading side. Leave it out for a plain action.
   */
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
  /** The control's corner radius, or 'capsule': the menu grows out of that shape. */
  shape?: number | 'capsule'
  /**
   * The control sits on a capsule of glass (a circle when it's as wide as it's
   * tall), filling `style`, and `children` is only what's on it, centred.
   * HoldMenu draws the glass, because on iOS 26 a menu only opens out of a
   * button's exact outline when the glass is iOS's own button's.
   */
  glass?: boolean
  style?: StyleProp<ViewStyle>
  /** The control as it looks: drawn, never touched (the menu takes the touch). */
  children: ReactNode
}
