import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { Text } from '@/ui/rn/Text'
import { Infinity as InfinityIcon, Lock, Moon } from 'lucide-react-native'
import { allowedTimer, canUseTimer } from '@/core/access'
import { feel } from '@/ui/feel'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { soundTimer as copy } from '@/ui/copy'
import { useNav } from '@/ui/state/nav'
import { napOf } from '@/core/sessionState'
import { useSession } from '@/ui/state/session'
import { UNTIL_LIGHTS_OUT } from '@/ui/state/sound'
import { useIsUnlocked } from '@/ui/state/unlock'
import { Sheet } from './controls'
import { GlassSurface } from './Glass'
import type { HoldMenuSection } from './HoldMenu'
import { UPGRADE_INK } from './Paywall'

const MINUTES = [15, 30, 45, 60] as const

/**
 * The lengths as a hold menu, for the round timer buttons on Play and
 * Sounds: a tap opens this sheet, a hold picks without it. Just the lengths
 * and "Keep playing"; the end of the sleep time stays in the sheet. A length
 * on the free plan opens Premium, as its tile here does.
 */
export function timerMenu({
  value,
  unlocked,
  onSelect,
}: {
  value: number
  unlocked: boolean
  onSelect: (choice: number) => void
}): HoldMenuSection[] {
  const shown = allowedTimer(value, unlocked)
  const pick = (choice: number) => {
    if (!canUseTimer(choice, unlocked)) {
      useNav.getState().openPaywall('timer')
      return
    }
    feel('tick')
    onSelect(choice)
  }
  return [
    {
      key: 'lengths',
      items: MINUTES.map((m) => ({
        key: String(m),
        title: copy.after(m),
        symbol: canUseTimer(m, unlocked) ? undefined : 'lock',
        checked: shown === m,
        onSelect: () => pick(m),
      })),
    },
    { key: 'all', items: [{ key: 'all', title: copy.keepPlaying, symbol: 'infinity', checked: shown === 0, onSelect: () => pick(0) }] },
  ]
}

/**
 * The sound timer: when the sound fades out, as tiles you can take in at a glance: the end of
 * your sleep time (with its clock time) on top, four lengths in a row, all
 * night at the bottom. Picking one closes the sheet. The four lengths are
 * Inverna Premium; free users see them with a lock that opens the unlock sheet.
 */
export function TimerSheet({
  open,
  onClose,
  value: requested,
  endClock,
  fadingAt,
  onSelect,
}: {
  open: boolean
  onClose: () => void
  /** The timer choice: UNTIL_LIGHTS_OUT, minutes, or 0 for all night. */
  value: number
  /** Clock time of the end of tonight's sleep time, "1:15 AM". */
  endClock: string
  /** When the playing sound will fade, if it's playing with a timer. */
  fadingAt: string | null
  onSelect: (choice: number) => void
}) {
  const { color } = useTokenColors()
  const unlocked = useIsUnlocked()
  // A length kept from an unlocked time shows as what plays now: the free default.
  const value = allowedTimer(requested, unlocked)
  const windingDown = useSession((s) => s.phase.kind === 'windDown')
  const beforeNap = useSession((s) => napOf(s.phase) !== null)
  const pick = (choice: number) => {
    feel('tick')
    onClose()
    if (!canUseTimer(choice, unlocked)) {
      useNav.getState().openPaywall('timer')
      return
    }
    onSelect(choice)
  }

  return (
    <Sheet open={open} onClose={onClose} label={copy.title}>
      <Text style={[styles.title, { color: color.ink }]}>{copy.title}</Text>
      <Text style={[styles.sub, { color: color.ink3 }]}>{fadingAt ? (beforeNap ? copy.beforeNap(fadingAt) : windingDown ? copy.windDown(fadingAt) : copy.fadingAt(fadingAt)) : copy.sub}</Text>

      <View style={styles.grid}>
        <Tile selected={value === UNTIL_LIGHTS_OUT} onPress={() => pick(UNTIL_LIGHTS_OUT)} label={copy.untilEnd(endClock)} wide>
          <Moon size={18} strokeWidth={1.7} color={value === UNTIL_LIGHTS_OUT ? color.accent : color.ink2} />
          <View style={styles.wideText}>
            <Text style={[styles.big, { color: value === UNTIL_LIGHTS_OUT ? color.accent : color.ink }]}>{endClock}</Text>
            <Text style={[styles.small, { color: color.ink3 }]}>{copy.endOfSleep}</Text>
          </View>
        </Tile>

        <View style={styles.row}>
          {MINUTES.map((m) => {
            const locked = !canUseTimer(m, unlocked)
            return (
              <Tile key={m} selected={value === m} onPress={() => pick(m)} label={locked ? `${copy.after(m)}, locked` : copy.after(m)}>
                <Text style={[styles.big, { color: value === m ? color.accent : locked ? color.ink3 : color.ink }]}>{m === 60 ? '1' : m}</Text>
                <View style={styles.unit}>
                  {locked ? <Lock size={10} strokeWidth={2} color={UPGRADE_INK} /> : null}
                  <Text style={[styles.small, { color: color.ink3 }]}>{m === 60 ? copy.hour : copy.min}</Text>
                </View>
              </Tile>
            )
          })}
        </View>

        <Tile selected={value === 0} onPress={() => pick(0)} label={copy.allNight} wide>
          <InfinityIcon size={18} strokeWidth={1.7} color={value === 0 ? color.accent : color.ink2} />
          <View style={styles.wideText}>
            <Text style={[styles.mid, { color: value === 0 ? color.accent : color.ink }]}>{copy.allNightShort}</Text>
            <Text style={[styles.small, { color: color.ink3 }]}>{copy.allNightNote}</Text>
          </View>
        </Tile>
      </View>
    </Sheet>
  )
}

function Tile({
  selected,
  onPress,
  label,
  wide = false,
  children,
}: {
  selected: boolean
  onPress: () => void
  label: string
  wide?: boolean
  children: ReactNode
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={label}
      style={({ pressed }) => [wide ? styles.wideCell : styles.cell, { transform: [{ scale: pressed ? 0.97 : 1 }] }]}
    >
      <GlassSurface variant="card" radius={18} accent={selected} interactive style={wide ? styles.wideTile : styles.tile}>
        {children}
      </GlassSurface>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  title: {
    fontSize: 24,
    fontWeight: '600',
    letterSpacing: -0.4,
  },
  sub: {
    fontSize: 14,
    marginTop: 4,
    marginBottom: 16,
  },
  grid: {
    gap: 10,
  },
  row: {
    flexDirection: 'row',
    gap: 10,
  },
  cell: {
    flex: 1,
  },
  wideCell: {
    width: '100%',
  },
  // Heights are floors, not fixed: with large text a tile grows to fit its number and unit.
  tile: {
    minHeight: 78,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
  },
  wideTile: {
    minHeight: 68,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 18,
  },
  wideText: {
    flexShrink: 1,
    gap: 1,
  },
  unit: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  big: {
    fontSize: 24,
    fontWeight: '300',
    letterSpacing: -0.6,
    fontVariant: ['tabular-nums'],
  },
  mid: {
    fontSize: 18,
    fontWeight: '500',
  },
  small: {
    fontSize: 12.5,
    fontWeight: '500',
  },
})
