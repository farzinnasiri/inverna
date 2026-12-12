import { StyleSheet, View } from 'react-native'
import { usePathname } from 'expo-router'
import { Moon } from 'lucide-react-native'
import { napDue as copy } from '@/ui/copy'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { Text } from '@/ui/rn/Text'
import { clock12 } from '@/ui/rn/play/hero'
import { useNav } from '@/ui/state/nav'
import { useSession } from '@/ui/state/session'
import { useSettings } from '@/ui/state/settings'
import { endWindDown, fiveMoreMinutes, startNap } from '@/ui/windDown'
import { Button, Sheet } from './controls'
import { MOON_FILL, MOON_INK } from './SleepMoon'

/**
 * "Time for your nap": their time to play first is up, wherever in Inverna
 * they are. The nap now, or five more minutes; the second time, the nap or no
 * nap. Closing it is the second choice. No answer, and the nap begins by
 * itself (core/sessionState `due`).
 *
 * Not over the moon's one breath: someone already breathing toward their nap
 * isn't asked about it.
 */
export function NapDueSheet() {
  const { color } = useTokenColors()
  const nap = useSession((s) => (s.phase.kind === 'napDue' ? s.phase.nap : null))
  const breathing = useNav((s) => s.breathing)
  const alarmSet = useSettings((s) => s.napAlarmAt !== null)
  const inGame = usePathname().startsWith('/game')
  const open = nap !== null && !breathing
  const last = nap?.extended ?? false
  const putOff = last ? endWindDown : fiveMoreMinutes
  return (
    <Sheet open={open} onClose={putOff} label={copy.title} keepOverCurtain>
      {nap ? (
        <>
          <View style={[styles.icon, { backgroundColor: MOON_FILL }]}>
            <Moon size={20} strokeWidth={1.7} color={MOON_INK} />
          </View>
          <Text style={[styles.title, { color: color.ink }]}>{copy.title}</Text>
          <Text style={[styles.body, { color: color.ink2 }]}>
            {inGame ? `${copy.saved} ` : ''}
            {alarmSet ? copy.bodyAlarm(clock12(new Date(Date.now() + nap.minutes * 60_000))) : copy.body}
          </Text>
          <View style={styles.actions}>
            <Button variant="primary" block onPress={() => startNap()}>
              {copy.start}
            </Button>
            <Button variant="quiet" block onPress={putOff}>
              {last ? copy.skip : copy.more}
            </Button>
          </View>
        </>
      ) : null}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  icon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  title: {
    fontSize: 22,
    fontWeight: '600',
    letterSpacing: -0.4,
  },
  body: {
    fontSize: 16,
    lineHeight: 23,
    marginTop: 8,
  },
  actions: {
    gap: 8,
    marginTop: 20,
  },
})
