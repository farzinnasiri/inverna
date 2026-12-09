/**
 * The alarms as the app keeps them (core/alarm for the rules, platform/alarms
 * for the phone):
 *
 * - The wake-up alarm follows Settings: on, its time, and the bedtime days
 *   (it rings the morning after each). It's set again whenever one of those
 *   changes, and when the app opens, so the phone always has what Settings shows.
 * - A nap's alarm is set as the nap starts (takeANap), and cleared once it
 *   has rung or they turn it off on Play.
 *
 * Both are Premium. Turning one on asks iOS first; without Premium (known for
 * sure, not while the App Store is still being asked) none is set.
 */
import { useEffect, useState } from 'react'
import { AppState } from 'react-native'
import { canUseAlarms } from '@/core/access'
import { wakeDays } from '@/core/alarm'
import { parseHHMM } from '@/core/night'
import { alarms, type AlarmResult } from '@/platform'
import { alarm as copy } from '@/ui/copy'
import { useSettings } from '@/ui/state/settings'
import { isAppUnlocked, useUnlock } from '@/ui/state/unlock'

/** Set the phone's wake-up alarm to what Settings says. */
export function planWakeAlarm(): Promise<AlarmResult> {
  const { wakeAlarm, schedule, onboarded } = useSettings.getState()
  // The App Store hasn't answered yet: leave it as it is, rather than take a paid alarm away for a moment.
  if (useUnlock.getState().status === 'checking') return Promise.resolve('off')
  const on = onboarded && wakeAlarm.on && canUseAlarms(isAppUnlocked())
  const { h, m } = parseHHMM(wakeAlarm.time)
  return alarms.setWake(on ? { hour: h, minute: m, weekdays: wakeDays(schedule) } : null, copy.wakeWords)
}

/**
 * Turn an alarm's switch on: asks iOS if it hasn't yet. False when iOS says
 * no; the switch stays off and the note says where to allow it.
 */
export async function allowAlarms(): Promise<boolean> {
  return alarms.allow()
}

/** The wake-up alarm's switch in Settings. */
export async function setWakeAlarmOn(on: boolean): Promise<AlarmResult | 'blocked'> {
  const st = useSettings.getState()
  if (on && !(await allowAlarms())) return 'blocked'
  st.set({ wakeAlarm: { ...st.wakeAlarm, on } })
  return planWakeAlarm()
}

export function setWakeAlarmTime(time: string): Promise<AlarmResult> {
  const st = useSettings.getState()
  st.set({ wakeAlarm: { ...st.wakeAlarm, time } })
  return planWakeAlarm()
}

/** A nap is starting: its alarm, if the switch is on, rings at `at`. */
export async function setNapAlarm(at: Date): Promise<void> {
  const st = useSettings.getState()
  if (!st.napAlarm || !canUseAlarms(isAppUnlocked())) {
    // No alarm for this one: one left from an earlier nap goes too.
    if (st.napAlarmAt !== null) await clearNapAlarm()
    return
  }
  const res = await alarms.setNap(at, copy.napWords)
  if (res === 'set') useSettings.getState().set({ napAlarmAt: at.getTime() })
}

/** Turn the nap's alarm off (Play), or forget one that has rung. */
export async function clearNapAlarm(): Promise<void> {
  useSettings.getState().set({ napAlarmAt: null })
  await alarms.setNap(null, copy.napWords)
}

/** Keeps the wake-up alarm in step with Settings and Premium, and forgets a nap alarm that has rung. */
export function useAlarmPlanner() {
  const wake = useSettings((s) => s.wakeAlarm)
  const days = useSettings((s) => s.schedule.days.join(','))
  const enabled = useSettings((s) => s.schedule.enabled)
  const onboarded = useSettings((s) => s.onboarded)
  const status = useUnlock((s) => s.status)
  const preview = useUnlock((s) => s.devPreviewFree)

  useEffect(() => {
    void planWakeAlarm()
  }, [wake, days, enabled, onboarded, status, preview])

  useEffect(() => {
    const tidy = () => {
      const at = useSettings.getState().napAlarmAt
      if (at !== null && at <= Date.now()) useSettings.getState().set({ napAlarmAt: null })
    }
    tidy()
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return
      tidy()
      void planWakeAlarm()
    })
    return () => sub.remove()
  }, [])
}

/** The mornings it rings, said plainly: "every morning", "Monday to Friday", "Mon, Wed, Sat". */
export function wakeDaysPhrase(days: readonly number[]): string {
  const set = [...new Set(days)].sort((a, b) => a - b)
  if (set.length === 7) return copy.everyMorning
  if (set.length === 1) return copy.dayNames[set[0]!]!
  // A run of days (Monday to Friday), even across the weekend (Saturday to Monday).
  for (let start = 0; start < 7; start++) {
    const run = Array.from({ length: set.length }, (_, i) => (start + i) % 7)
    if (run.every((d) => set.includes(d))) return copy.dayRange(copy.dayNames[run[0]!]!, copy.dayNames[run[run.length - 1]!]!)
  }
  return set.map((d) => copy.dayShort[d]).join(', ')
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
