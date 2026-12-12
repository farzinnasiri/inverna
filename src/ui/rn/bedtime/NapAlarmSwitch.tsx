import { useEffect, useState } from 'react'
import { Linking, Pressable, StyleSheet, View } from 'react-native'
import { AlarmClock, Lock } from 'lucide-react-native'
import { alarms } from '@/platform'
import { allowAlarms } from '@/ui/alarms'
import { alarm as alarmCopy } from '@/ui/copy'
import { feel } from '@/ui/feel'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { Text } from '@/ui/rn/Text'
import { useSettings } from '@/ui/state/settings'
import { useIsUnlocked } from '@/ui/state/unlock'
import { Button, Toggle } from '../controls'
import { UPGRADE_INK } from '../Paywall'

/**
 * A nap's alarm (Premium): "Wake me up at 3:15 PM", the time following the
 * slider. Turning it on asks iOS the first time; it's remembered for the next nap.
 * If iOS says no (then, or later in iPhone Settings), the switch shows off and
 * a button opens Settings; once they allow it there, the switch is back on.
 */
export function NapAlarmSwitch({ clock, permission, onLocked }: { clock: string; permission: 'granted' | 'denied' | 'undetermined'; onLocked: () => void }) {
  const { color } = useTokenColors()
  const unlocked = useIsUnlocked()
  const on = useSettings((s) => s.napAlarm)
  const [denied, setDenied] = useState(false)
  // They asked for it here, then allowed it in Settings: it's on when they come back.
  useEffect(() => {
    if (!denied || permission !== 'granted') return
    setDenied(false)
    useSettings.getState().set({ napAlarm: true })
  }, [denied, permission])
  if (!unlocked) {
    return (
      <Pressable onPress={onLocked} accessibilityRole="button" style={({ pressed }) => [styles.alarmRow, { opacity: pressed ? 0.75 : 1 }]}>
        <AlarmClock size={17} strokeWidth={1.8} color={UPGRADE_INK} />
        <Text style={[styles.alarmText, { color: UPGRADE_INK }]} numberOfLines={1}>
          {alarmCopy.napLocked(clock)}
        </Text>
        <Lock size={14} strokeWidth={1.9} color={UPGRADE_INK} />
      </Pressable>
    )
  }
  const toggle = async (next: boolean) => {
    feel('tick')
    if (next && !(await allowAlarms())) {
      setDenied(true)
      return
    }
    setDenied(false)
    useSettings.getState().set({ napAlarm: next })
  }
  // Asked for, but iOS won't let it ring. Someone who never turned it on isn't told.
  const off = (on && permission === 'denied') || (denied && permission !== 'granted')
  return (
    <View style={styles.alarmRow}>
      <AlarmClock size={17} strokeWidth={1.8} color={on && !off ? color.accent : color.ink2} />
      <View style={styles.alarmWords}>
        <Text style={[styles.alarmText, { color: color.ink }]} numberOfLines={1}>
          {alarmCopy.napSwitch(clock)}
        </Text>
        {off ? (
          <Text style={[styles.alarmNote, { color: color.ink3 }]} numberOfLines={2}>
            {alarmCopy.napDenied}
          </Text>
        ) : on && alarms.kind === 'notification' ? (
          <Text style={[styles.alarmNote, { color: color.ink3 }]} numberOfLines={2}>
            {alarmCopy.notificationOnly}
          </Text>
        ) : null}
      </View>
      {off ? (
        <Button size="sm" onPress={() => void Linking.openSettings()}>
          {alarmCopy.allow}
        </Button>
      ) : (
        <Toggle label={alarmCopy.napSwitch(clock)} checked={on} onChange={(v) => void toggle(v)} />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  alarmRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
    marginTop: 8,
  },
  alarmWords: {
    flex: 1,
  },
  alarmText: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: '500',
  },
  alarmNote: {
    fontSize: 12.5,
    marginTop: 2,
  },
})
