import { Pressable, StyleSheet, View } from 'react-native'
import { Text } from '@/ui/rn/Text'
import { Lock } from 'lucide-react-native'
import { formatRange, giveOrTakeOf, GIVE_OR_TAKE_MIN, rangeAround, rangeCentre, type Schedule } from '@/core/night'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { sleepAround as copy } from '@/ui/copy'
import { useNav } from '@/ui/state/nav'
import { Segmented } from './controls'
import { GlassSurface } from './Glass'
import { UPGRADE_INK } from './Paywall'
import { TimeWheel } from './TimeWheel'

const GIVE_OR_TAKE_OPTIONS = GIVE_OR_TAKE_MIN.map((g) => ({ value: g, label: copy.giveOrTakeLabel(g) }))

/**
 * When they usually fall asleep, asked the way people say it: "around 11:45,
 * give or take half an hour". The time is a wheel, any time of day (late
 * shifts fit too). It writes the same range the rest of the app uses (see
 * `rangeAround`).
 *
 * `showSummary` spells the range out underneath; leave it off where the range
 * is already shown just above (Settings).
 *
 * `giveOrTake`: 'edit' shows the choices; 'locked' shows the current one with a
 * lock that opens Inverna Premium (free tier); 'hidden' leaves it at what it is
 * (30 minutes by default), as onboarding does.
 */
export function SleepAround({
  schedule,
  onChange,
  compact = false,
  showSummary = true,
  showAroundLabel = true,
  giveOrTake: mode = 'edit',
}: {
  schedule: Schedule
  onChange: (patch: Pick<Schedule, 'bedtime' | 'rangeMinutes'>) => void
  compact?: boolean
  showSummary?: boolean
  showAroundLabel?: boolean
  giveOrTake?: 'edit' | 'locked' | 'hidden'
}) {
  const { color } = useTokenColors()
  const centre = rangeCentre(schedule)
  const giveOrTake = giveOrTakeOf(schedule)

  return (
    <View style={styles.wrap}>
      {showAroundLabel ? <Text style={[styles.label, { color: color.ink2 }]}>{copy.around}</Text> : null}
      <TimeWheel compact={compact} value={centre} onChange={(hhmm) => onChange(rangeAround(hhmm, giveOrTake))} />

      {mode === 'edit' ? (
        <View style={styles.giveOrTake}>
          <Text style={[styles.label, { color: color.ink2 }]}>{copy.giveOrTake}</Text>
          <Segmented
            label={copy.giveOrTake}
            options={GIVE_OR_TAKE_OPTIONS}
            value={giveOrTake}
            onChange={(g) => onChange(rangeAround(centre, g))}
          />
        </View>
      ) : mode === 'locked' ? (
        <Pressable
          onPress={() => useNav.getState().openPaywall('give-or-take')}
          accessibilityRole="button"
          accessibilityLabel={`${copy.giveOrTake}, ${copy.giveOrTakeLabel(giveOrTake)}, locked`}
          style={({ pressed }) => [styles.giveOrTake, { opacity: pressed ? 0.8 : 1 }]}
        >
          <GlassSurface variant="pill" radius={999} style={styles.lockedRow}>
            <Text style={[styles.lockedLabel, { color: color.ink2 }]}>{copy.giveOrTake}</Text>
            <View style={styles.lockedValue}>
              <Text style={[styles.lockedLabel, { color: color.ink }]}>{copy.giveOrTakeLabel(giveOrTake)}</Text>
              <Lock size={12} strokeWidth={1.9} color={UPGRADE_INK} />
            </View>
          </GlassSurface>
        </Pressable>
      ) : null}
      {showSummary ? (
        <Text style={[styles.summary, { color: color.ink2 }]} accessibilityLiveRegion="polite">
          {copy.summary(formatRange(schedule))}
        </Text>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: {
    gap: 8,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: -0.1,
    marginLeft: 2,
  },
  giveOrTake: {
    gap: 8,
    marginTop: 10,
  },
  lockedRow: {
    minHeight: 40,
    paddingVertical: 8,
    gap: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  lockedValue: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  lockedLabel: {
    flexShrink: 1,
    fontSize: 14,
    fontWeight: '500',
  },
  summary: {
    fontSize: 14,
    textAlign: 'center',
    marginTop: 12,
    fontVariant: ['tabular-nums'],
  },
})
