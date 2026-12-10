import { StyleSheet, View } from 'react-native'
import { AlarmClock, Moon, Play, Volume2, VolumeX } from 'lucide-react-native'
import { sessionEnd, type Session } from '@/core/session'
import { bedtimeSheet as planCopy, stopSheet as copy } from '@/ui/copy'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { Text } from '@/ui/rn/Text'
import { useSound } from '@/ui/state/sound'
import { PlanRow, type PlanItem } from '../BedtimeSheet'
import { Button, Sheet } from '../controls'
import { clock12 } from './hero'

export type StopAsk = 'ready' | 'alarm'

/**
 * What tapping the bedtime bar to stop opens: what's going on, and a choice,
 * with "keep going" first. Getting ready shows its timeline (when it started,
 * when the screen goes dark, when the sound fades); a nap's alarm says when it rings.
 */
export function StopSheet({
  ask,
  session,
  alarmAt,
  now,
  onClose,
  onStop,
}: {
  ask: StopAsk | null
  session: Session | null
  /** The nap alarm's time, or null. */
  alarmAt: Date | null
  now: Date
  onClose: () => void
  onStop: (ask: StopAsk) => void
}) {
  const { color } = useTokenColors()
  const playing = useSound((s) => s.playing)
  const stopAt = useSound((s) => s.stopAt)
  const ready = ask === 'ready' && session !== null
  const alarm = ask === 'alarm' && alarmAt !== null
  const open = ready || alarm

  let body = null
  if (ready) {
    const dark = new Date(sessionEnd(session))
    const left = Math.max(1, Math.ceil((dark.getTime() - now.getTime()) / 60_000))
    const items: PlanItem[] = [
      { icon: Play, time: clock12(new Date(session.startedAt)), caption: copy.started },
      { icon: Moon, time: clock12(dark), caption: planCopy.darkAt },
    ]
    if (playing) {
      items.push(
        stopAt === null
          ? { icon: Volume2, time: planCopy.allNight, caption: planCopy.soundStays }
          : { icon: VolumeX, time: clock12(new Date(stopAt)), caption: planCopy.soundOff },
      )
    }
    body = (
      <>
        <View style={[styles.icon, { backgroundColor: color.accentWash }]}>
          <Moon size={20} strokeWidth={1.7} color={color.accent} />
        </View>
        <Text style={[styles.title, { color: color.ink }]}>{copy.readyTitle}</Text>
        <Text style={[styles.body, { color: color.ink2 }]}>{playing ? copy.readyBody : copy.readyBodyNoSound}</Text>
        <View style={styles.plan}>
          <PlanRow items={items} span={copy.left(left)} />
        </View>
      </>
    )
  } else if (alarm) {
    body = (
      <>
        <View style={[styles.icon, { backgroundColor: color.accentWash }]}>
          <AlarmClock size={20} strokeWidth={1.7} color={color.accent} />
        </View>
        <Text style={[styles.title, { color: color.ink }]}>{copy.alarmTitle}</Text>
        <Text style={[styles.body, { color: color.ink2 }]}>{copy.alarmBody(clock12(alarmAt))}</Text>
      </>
    )
  }

  return (
    <Sheet open={open} onClose={onClose} label={ask === 'alarm' ? copy.alarmTitle : copy.readyTitle}>
      {body}
      {open ? (
        <View style={styles.actions}>
          <Button variant="primary" block onPress={onClose}>
            {alarm ? copy.keepAlarm : copy.keepGoing}
          </Button>
          <Button variant="quiet" size="sm" block onPress={() => onStop(alarm ? 'alarm' : 'ready')}>
            {alarm ? copy.turnOff : copy.stop}
          </Button>
        </View>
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
  plan: {
    marginTop: 20,
  },
  actions: {
    gap: 8,
    marginTop: 20,
  },
})
