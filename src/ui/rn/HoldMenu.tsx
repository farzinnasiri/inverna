import { useRef } from 'react'
import { Platform, View } from 'react-native'
import { Host } from '@expo/ui'
import { Button, Menu, RNHostView, Section, Toggle, ZStack, type ButtonProps } from '@expo/ui/swift-ui'
import { accessibilityHint, accessibilityLabel, buttonBorderShape, buttonStyle, clipShape, contentShape, frame, menuIndicator, menuStyle, shapes } from '@expo/ui/swift-ui/modifiers'
import type { HoldMenuProps } from './HoldMenu.types'
import { glassKind } from './Glass'
import { HoldMenuFallback, HoldMenuGlass } from './HoldMenuFallback'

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
  const { sections, onPress, glass = false, shape, style, children } = props
  // A glass control is iOS's own glass button, so it opens into its menu from
  // its exact outline, circle or pill, and back (a plain button opens from its
  // square corners, whatever its label looks like). Before iOS 26, our glass.
  const glassButton = glass && glassKind() === 'native'
  const fill = props.fill || glass
  const a11y = [accessibilityLabel(props.accessibilityLabel), ...(props.accessibilityHint ? [accessibilityHint(props.accessibilityHint)] : [])]
  // The control's own outline, so the menu grows out of (and the lifted
  // control keeps) its rounded corners, not a sharper default of iOS's.
  const outline =
    shape === undefined || glassButton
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
          glassButton ? (
            // SwiftUI fills the control with the button and centres what's on it, so a control that
            // changes width never waits for React Native to hear its new size. The zero minimums
            // keep the button at the control's size while it shrinks: SwiftUI hears the content's
            // size a frame late, and without them the button grew back to the content's last width.
            <ZStack modifiers={[frame({ minWidth: 0, maxWidth: Infinity, minHeight: 0, maxHeight: Infinity })]}>
              <RNHostView matchContents>
                <View pointerEvents="none">{children}</View>
              </RNHostView>
            </ZStack>
          ) : (
            <RNHostView matchContents={!fill}>
              <View pointerEvents="none" style={fill ? { flex: 1 } : undefined}>
                {glass ? <HoldMenuGlass>{children}</HoldMenuGlass> : children}
              </View>
            </RNHostView>
          )
        }
        onPrimaryAction={primary}
        // The label is the whole trigger: no button chrome (but the glass), no chevron.
        modifiers={[
          menuStyle('button'),
          ...(glassButton ? [buttonStyle('glass'), buttonBorderShape('capsule')] : [buttonStyle('plain')]),
          menuIndicator('hidden'),
          ...outline,
          ...a11y,
        ]}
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
