import type { ReactNode } from 'react'
import type { StyleProp, ViewStyle } from 'react-native'
import { canPlayPreset, canUseSavedSound } from '@/core/access'
import { soundOrder } from '@/core/profile'
import { PRESETS } from '@/core/sound/catalog'
import { livePins } from '@/core/sound/soundPages'
import { useSettings } from '@/ui/state/settings'
import { playChosenSound, useSound } from '@/ui/state/sound'
import { useIsUnlocked } from '@/ui/state/unlock'
import { HoldMenu, type HoldMenuItem, type HoldMenuSection } from './HoldMenu'
import { SOUND_SYMBOLS } from './SoundGlyph'

/**
 * A sound pill (Play's, a game's top bar) that a hold opens into the sounds
 * they can play: pinned first, then their own, then the rest in the order
 * Sounds shows them. Picking one plays it and makes it tonight's sound, as a
 * tap on Sounds does, without going there. A tap does what the pill did.
 */
export function SoundSwitchMenu({
  onPress,
  accessibilityLabel,
  accessibilityHint,
  fill,
  shape,
  style,
  children,
}: {
  onPress: () => void
  accessibilityLabel: string
  accessibilityHint?: string
  fill?: boolean
  /** The control's corner radius, or 'capsule' (HoldMenu). */
  shape?: number | 'capsule'
  style?: StyleProp<ViewStyle>
  children: ReactNode
}) {
  const unlocked = useIsUnlocked()
  const own = useSettings((s) => s.customSounds)
  const pinned = useSettings((s) => s.pinnedSounds)
  const profile = useSettings((s) => s.profile)
  const tonight = useSettings((s) => s.sessionPreset)
  const loaded = useSound((s) => s.presetId ?? s.mixMeta?.id ?? null)
  const current = loaded ?? tonight

  const mine = own.filter((s) => canUseSavedSound(s.id, own, unlocked))
  const presets = (profile ? soundOrder(profile) : PRESETS.map((p) => p.id)).filter((id) => canPlayPreset(id, unlocked))
  const pins = livePins([...presets, ...mine.map((s) => s.id)], pinned)
  const item = (id: string, title: string, icon: keyof typeof SOUND_SYMBOLS): HoldMenuItem => ({
    key: id,
    title,
    symbol: SOUND_SYMBOLS[icon],
    checked: id === current,
    onSelect: () => playChosenSound(id, useSettings.getState().sleepTimer),
  })
  const presetItem = (id: string) => {
    const p = PRESETS.find((x) => x.id === id)
    return p ? item(p.id, p.name, p.icon) : null
  }
  const ownItem = (id: string) => {
    const s = mine.find((x) => x.id === id)
    return s ? item(s.id, s.name, s.icon) : null
  }
  const present = (items: (HoldMenuItem | null)[]) => items.filter((x): x is HoldMenuItem => x !== null)
  const sections: HoldMenuSection[] = [
    { key: 'pinned', items: present(pins.map((id) => ownItem(id) ?? presetItem(id))) },
    { key: 'mine', items: present(mine.filter((s) => !pins.includes(s.id)).map((s) => ownItem(s.id))) },
    { key: 'presets', items: present(presets.filter((id) => !pins.includes(id)).map(presetItem)) },
  ].filter((s) => s.items.length > 0)

  return (
    <HoldMenu
      sections={sections}
      onPress={onPress}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      fill={fill}
      shape={shape}
      style={style}
    >
      {children}
    </HoldMenu>
  )
}
