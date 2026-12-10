import { useRef } from 'react'
import { Platform, View } from 'react-native'
import { Host } from '@expo/ui'
import { Button, Menu, RNHostView, Section, Toggle, type ButtonProps } from '@expo/ui/swift-ui'
import { accessibilityHint, accessibilityLabel, buttonStyle, clipShape, contentShape, menuIndicator, menuStyle, shapes } from '@expo/ui/swift-ui/modifiers'
import type { HoldMenuProps } from './HoldMenu.types'
import { HoldMenuFallback } from './HoldMenuFallback'

export type { HoldMenuItem, HoldMenuProps, HoldMenuSection } from './HoldMenu.types'

type Symbol = NonNullable<ButtonProps['systemImage']>

/** Longer than a tap: iOS opens a menu at about half a second. */
const HOLD_MS = 400

/**
 * A control that a tap uses as it always did, and that a hold opens into a
 * small menu: iOS's own menu (SwiftUI `Menu` with a primary action, through
 * Expo UI), so it grows out of the control the way the Photos app's buttons
 * do, and the system gives the hold its feel. Only where a hold saves a trip:
 * a quick choice that would otherwise take a sheet or another tab.
 *
 * The control is drawn by React Native (`children`) and never touched: the
 * menu takes the touch, so a Pressable inside would fight it.
 */
export function HoldMenu(props: HoldMenuProps) {
  const downAt = useRef(0)
  // Android is parked: the SwiftUI views don't exist there.
  if (Platform.OS !== 'ios') return <HoldMenuFallback {...props} />
  const { sections, onPress, fill = false, shape, style, children } = props
  const a11y = [accessibilityLabel(props.accessibilityLabel), ...(props.accessibilityHint ? [accessibilityHint(props.accessibilityHint)] : [])]
  // The control's own outline, so the menu grows out of (and the lifted
  // control keeps) its rounded corners, not a sharper default of iOS's.
  const outline =
    shape === undefined
      ? []
      : shape === 'capsule'
        ? [clipShape('capsule'), contentShape(shapes.capsule(), ['interaction', 'contextMenuPreview'])]
        : [
            clipShape('roundedRectangle', shape),
            contentShape(shapes.roundedRectangle({ cornerRadius: shape, roundedCornerStyle: 'continuous' }), ['interaction', 'contextMenuPreview']),
          ]
  // A hold opens the menu; it must never also count as a tap. Once a hold had
  // opened the timer's menu and the tap opened its sheet too, and the two
  // stuck on screen together. A press that lasted past a tap's length is a hold.
  const primary = () => {
    const held = downAt.current > 0 && Date.now() - downAt.current > HOLD_MS
    downAt.current = 0
    if (!held) onPress()
  }
  return (
    // React Native still hears the touch that lands on the menu: it times the press.
    <View
      style={style}
      onTouchStart={() => {
        downAt.current = Date.now()
      }}
    >
    <Host matchContents={!fill} colorScheme="dark" style={fill ? { flex: 1 } : undefined}>
      <Menu
        label={
          <RNHostView matchContents={!fill}>
            <View pointerEvents="none" style={fill ? { flex: 1 } : undefined}>
              {children}
            </View>
          </RNHostView>
        }
        onPrimaryAction={primary}
        // The label is the whole trigger: no button chrome, no chevron.
        modifiers={[menuStyle('button'), buttonStyle('plain'), menuIndicator('hidden'), ...outline, ...a11y]}
      >
        {sections.map((section) => (
          <Section key={section.key} title={section.title}>
            {section.items.map((item) =>
              // A choice (one of them is in force) is iOS's own menu toggle: the
              // checkmark on the leading side, the item's icon kept on the other.
              // A checkmark in place of the icon read as just another icon.
              item.checked !== undefined ? (
                <Toggle
                  key={item.key}
                  label={item.title}
                  systemImage={item.symbol as Symbol | undefined}
                  isOn={item.checked}
                  onIsOnChange={() => item.onSelect()}
                />
              ) : (
                <Button
                  key={item.key}
                  label={item.title}
                  systemImage={item.symbol as Symbol | undefined}
                  role={item.destructive ? 'destructive' : undefined}
                  onPress={item.onSelect}
                />
              ),
            )}
          </Section>
        ))}
      </Menu>
    </Host>
    </View>
  )
}
