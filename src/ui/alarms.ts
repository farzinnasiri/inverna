/**
 * The nap's alarm as the app keeps it (platform/alarms for the phone). It's
 * set as the nap starts (takeANap), and cleared once it has rung or they turn
 * it off on Play. It's Premium. Turning its switch on asks iOS first; without
 * Premium none is set. There's no morning alarm: the phone's own Clock does that.
 */
import { useEffect, useState } from 'react'
import { AppState } from 'react-native'
import { canUseAlarms } from '@/core/access'
import { alarms } from '@/platform'
import { alarm as copy } from '@/ui/copy'
import { useSettings } from '@/ui/state/settings'
import { isAppUnlocked } from '@/ui/state/unlock'

/**
 * Turn an alarm's switch on: asks iOS if it hasn't yet. False when iOS says
 * no; the switch stays off and the note says where to allow it.
 */
export async function allowAlarms(): Promise<boolean> {
  return alarms.allow()
}

/** The latest word on the alarm: one set before it, still on its way to the phone, doesn't speak over it. */
let latest = 0

/** A nap is starting (or will): its alarm, if the switch is on, rings at `at`. */
export async function setNapAlarm(at: Date): Promise<void> {
  const mine = ++latest
  const st = useSettings.getState()
  if (!st.napAlarm || !canUseAlarms(isAppUnlocked())) {
    // No alarm for this one: one left from an earlier nap goes too.
    if (st.napAlarmAt !== null) await clearNapAlarm()
    return
  }
  const res = await alarms.setNap(at, copy.napWords)
  if (mine === latest) useSettings.getState().set({ napAlarmAt: res === 'set' ? at.getTime() : null })
}

/** Turn the nap's alarm off (Play), or forget one that has rung. */
export async function clearNapAlarm(): Promise<void> {
  latest++
  useSettings.getState().set({ napAlarmAt: null })
  await alarms.setNap(null, copy.napWords)
}

/** Forgets a nap alarm that has rung, and clears a morning alarm left by an early test build. */
export function useAlarmPlanner() {
  useEffect(() => {
    void alarms.clearWake()
    const tidy = () => {
      const at = useSettings.getState().napAlarmAt
      if (at !== null && at <= Date.now()) useSettings.getState().set({ napAlarmAt: null })
    }
    tidy()
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') tidy()
    })
    return () => sub.remove()
  }, [])
}

/** Whether iOS lets Inverna ring alarms, checked again whenever the app comes back. */
export function useAlarmPermission(): 'granted' | 'denied' | 'undetermined' {
  const [permission, setPermission] = useState<'granted' | 'denied' | 'undetermined'>('undetermined')
  useEffect(() => {
    let live = true
    const check = () => void alarms.permission().then((p) => live && setPermission(p))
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
