import { useEffect, useState } from 'react'
import { Linking, StyleSheet, View } from 'react-native'
import { Text } from '@/ui/rn/Text'
import { BellRing } from 'lucide-react-native'
import { feel } from '@/ui/feel'
import { reminderOffer as copy } from '@/ui/copy'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { useNav } from '@/ui/state/nav'
import { useSettings } from '@/ui/state/settings'
import { Button, Sheet } from './controls'
import { useTimers } from './hooks'
import { planRemindersNow } from './reminders'

/**
 * The bedtime reminder, offered now and then while it's off (core/reminderOffer
 * decides when). "Not now" twice and it stops asking.
 */
export function ReminderOfferSheet() {
  const open = useNav((s) => s.reminderOffer)
  const [mounted, setMounted] = useState(open)
  if (open && !mounted) setMounted(true)
  if (!mounted) return null
  return <ReminderOfferBody open={open} onDismiss={() => setMounted(false)} />
}

function ReminderOfferBody({ open, onDismiss }: { open: boolean; onDismiss: () => void }) {
  const { color } = useTokenColors()
  const setOpen = useNav((s) => s.setReminderOffer)
  const [state, setState] = useState<'ask' | 'denied' | 'failed' | 'done'>('ask')
  const timers = useTimers()

  useEffect(() => {
    timers.clear()
    if (open) setState('ask')
  }, [open, timers])

  const close = (declined: boolean) => {
    timers.clear()
    if (declined && state === 'ask') {
      const st = useSettings.getState()
      st.set({ reminderOfferDeclines: st.reminderOfferDeclines + 1 })
    }
    setOpen(false)
  }

  const accept = async () => {
    feel('commit')
    // Stays on when iOS says no: allowing it in iPhone Settings later is enough.
    useSettings.getState().set({ reminders: true })
    const res = await planRemindersNow({ ask: true })
    if (res === 'denied' || res === 'failed') {
      setState(res)
      return
    }
    setState('done')
    timers.clear()
    timers.later(() => setOpen(false), 1400)
  }

  return (
    <Sheet open={open} onClose={() => close(true)} onDismiss={onDismiss} label={copy.title}>
      <View style={[styles.icon, { backgroundColor: color.accentWash }]}>
        <BellRing size={20} strokeWidth={1.7} color={color.accent} />
      </View>
      <Text style={[styles.title, { color: color.ink }]}>{copy.title}</Text>
      {state === 'denied' ? (
        <>
          <Text style={[styles.body, { color: color.ink2 }]}>{copy.denied}</Text>
          <View style={styles.actions}>
            <Button variant="primary" block onPress={() => void Linking.openSettings()}>
              {copy.openSettings}
            </Button>
            <Button variant="quiet" size="sm" block onPress={() => close(false)}>
              {copy.notNow}
            </Button>
          </View>
        </>
      ) : state === 'done' ? (
        <Text style={[styles.body, { color: color.ink2 }]}>{copy.done}</Text>
      ) : state === 'failed' ? (
        // It stays open to be read, so it needs a way out that looks like one.
        <>
          <Text style={[styles.body, { color: color.ink2 }]}>{copy.failed}</Text>
          <View style={styles.actions}>
            <Button variant="quiet" block onPress={() => close(false)}>
              {copy.okay}
            </Button>
          </View>
        </>
      ) : (
        <>
          <Text style={[styles.body, { color: color.ink2 }]}>{copy.body}</Text>
          <View style={styles.actions}>
            <Button variant="primary" block onPress={() => void accept()}>
              {copy.yes}
            </Button>
            <Button variant="quiet" size="sm" block onPress={() => close(true)}>
              {copy.notNow}
            </Button>
          </View>
        </>
      )}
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
