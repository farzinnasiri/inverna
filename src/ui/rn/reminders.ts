import { useEffect, useState } from 'react'
import { AppState } from 'react-native'
import { notifications } from '@/platform'
import { tonightLightsOut } from '@/core/night'
import { reminders as lines } from '@/ui/copy'
import { useSettings } from '@/ui/state/settings'
import { askingNow, whileAsking } from './promptGate'

/** This week's reminder lines, with the user's name on the entries meant for it. */
function messages(name: string) {
  const n = name.trim()
  return lines.map((l) => ({ title: n && l.named ? l.named.replaceAll('{name}', n) : l.title, body: l.body }))
}

/** Re-plan the coming week's wind-down reminders from current settings. */
export async function planRemindersNow({ ask = false }: { ask?: boolean } = {}) {
  // Saying yes turns reminders on and plans them, asking iOS. The planner sees
  // the same change and planned again without asking; as the newer plan it won,
  // so the question was never put and the reminders stayed off. Turning them
  // off still goes through at once: off always has the last word.
  if (!ask && askingNow() && useSettings.getState().reminders) return 'superseded' as const
  const st = useSettings.getState()
  if (!st.reminders || !st.onboarded) {
    await notifications.clearReminders()
    return 'denied' as const
  }
  // An Unplug tonight counts as tonight's lights out: its reminder time has passed, so none is left for tonight.
  const tonight = tonightLightsOut(st.tonightBedtime, st.unplugLightsOut, new Date())
  const plan = () => notifications.planReminders(st.schedule, messages(st.userName), { ask, tonight })
  return ask ? whileAsking(plan) : plan()
}

/**
 * Keeps reminders in step with bedtime, name and the toggle, and tops them up
 * whenever the app opens. Also notes when the app is left at night, for the
 * learned sleep range.
 */
export function useReminderPlanner() {
  const schedule = useSettings((s) => s.schedule)
  const enabled = useSettings((s) => s.reminders)
  const name = useSettings((s) => s.userName)
  const onboarded = useSettings((s) => s.onboarded)
  const tonight = useSettings((s) => s.tonightBedtime)
  const unplug = useSettings((s) => s.unplugLightsOut)

  useEffect(() => {
    void planRemindersNow()
  }, [schedule, enabled, name, onboarded, tonight, unplug])

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void planRemindersNow()
      // Leaving Inverna at night is one hint of when they fall asleep (core/sleepRange).
      // recordSleep ignores the daytime; a changed range re-plans the reminders above.
      if (state === 'background' && useSettings.getState().onboarded) useSettings.getState().recordSleep('leftApp')
    })
    return () => sub.remove()
  }, [])
}

/**
 * Whether iOS lets reminders through, checked again whenever the app comes
 * back (they may have just allowed them in iPhone Settings).
 */
export function useReminderPermission(): 'granted' | 'denied' | 'undetermined' {
  const [permission, setPermission] = useState<'granted' | 'denied' | 'undetermined'>('undetermined')
  useEffect(() => {
    let live = true
    const check = () => void notifications.reminderPermission().then((p) => live && setPermission(p))
    check()
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check()
    })
    return () => {
      live = false
      sub.remove()
    }
  }, [])
  return permission
}
