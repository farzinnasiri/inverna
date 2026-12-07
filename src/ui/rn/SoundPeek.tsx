import { StyleSheet, View } from 'react-native'
import { Text } from '@/ui/rn/Text'
import { Lock, PenLine, Pin, PinOff, SlidersHorizontal } from 'lucide-react-native'
import type { SoundIconId } from '@/core/sound/catalog'
import { play as playCopy, soundPeek as copy } from '@/ui/copy'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { Button } from './controls'
import { GlassSurface } from './Glass'
import { UPGRADE_INK } from './Paywall'
import { SoundGlyph } from './SoundGlyph'

/**
 * Hold a sound in Sounds and this comes up, as a game's card does on Play,
 * with less in it: what the sound is, then Fine-tune (the Composer, on this
 * sound) and Pin. Pinning is Premium: on the free plan Pin shows a lock and
 * opens Premium. A sound they can't play yet offers Premium instead.
 */
/** Shared Pin / Unpin button for GamePeek and SoundPeek. */
export function PinButton({
  pinned,
  pinLocked,
  pinsFull,
  label,
  onPress,
}: {
  pinned: boolean
  pinLocked: boolean
  pinsFull: boolean
  label: string
  onPress: () => void
}) {
  const { color } = useTokenColors()
  const enabled = pinned || pinLocked || !pinsFull
  return (
    <Button variant="quiet" block onPress={onPress} disabled={!enabled}>
      {pinned ? (
        <PinOff size={15} strokeWidth={1.8} color={color.ink} />
      ) : pinLocked ? (
        <Lock size={14} strokeWidth={1.9} color={UPGRADE_INK} />
      ) : (
        <Pin size={15} strokeWidth={1.8} color={enabled ? color.ink : color.ink3} />
      )}
      <Text style={[styles.pinLabel, { color: enabled ? color.ink : color.ink3 }]}>
        {pinned ? playCopy.unpin : pinsFull && !pinLocked ? playCopy.pinsFull : label}
      </Text>
    </Button>
  )
}

export function SoundPeek({
  name,
  hint,
  icon,
  mine,
  locked,
  canPin,
  pinned,
  pinLocked,
  pinsFull,
  onFineTune,
  onPin,
  onUnlock,
}: {
  name: string
  hint: string
  icon: SoundIconId
  /** One of their own sounds (a small pen says so). */
  mine: boolean
  /** A sound the free plan doesn't include. */
  locked: boolean
  /** "Your mix" isn't on a page, so it can't be pinned. */
  canPin: boolean
  pinned: boolean
  pinLocked: boolean
  pinsFull: boolean
  onFineTune: () => void
  onPin: () => void
  onUnlock: () => void
}) {
  const { color } = useTokenColors()

  return (
    <View style={styles.peek}>
      <View style={styles.head}>
        <GlassSurface variant="card" radius={20} style={styles.art}>
          <SoundGlyph icon={icon} size={30} color={color.accent} />
        </GlassSurface>
        <View style={styles.titles}>
          <View style={styles.nameRow}>
            <Text style={[styles.name, { color: color.ink }]} numberOfLines={1}>
              {name}
            </Text>
            {mine ? <PenLine size={14} strokeWidth={1.7} color={color.ink3} /> : null}
          </View>
          <Text style={[styles.hint, { color: color.ink3 }]} numberOfLines={2}>
            {hint}
          </Text>
        </View>
      </View>

      <View style={styles.actions}>
        {locked ? (
          <Button variant="upgrade" block onPress={onUnlock}>
            <Lock size={15} strokeWidth={2} color="#FFFFFF" />
            <Text style={[styles.label, { color: '#FFFFFF' }]}>{copy.premium}</Text>
          </Button>
        ) : (
          <Button variant="primary" block onPress={onFineTune}>
            <SlidersHorizontal size={15} strokeWidth={1.9} color={color.ink} />
            <Text style={[styles.label, { color: color.ink }]}>{copy.fineTune}</Text>
          </Button>
        )}
        {!locked && canPin ? (
          <PinButton pinned={pinned} pinLocked={pinLocked} pinsFull={pinsFull} label={copy.pin} onPress={onPin} />
        ) : null}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  peek: {
    gap: 20,
    paddingTop: 2,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  art: {
    width: 64,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titles: {
    flex: 1,
    gap: 2,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  name: {
    flexShrink: 1,
    fontSize: 24,
    fontWeight: '600',
    letterSpacing: -0.5,
  },
  hint: {
    fontSize: 14,
    lineHeight: 19,
  },
  actions: {
    gap: 8,
  },
  label: {
    fontSize: 16,
    fontWeight: '600',
  },
  pinLabel: {
    fontSize: 15,
    fontWeight: '500',
  },
})
