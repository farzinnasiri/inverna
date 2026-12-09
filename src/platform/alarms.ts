/**
 * Inverna's alarm on the phone (modules/inverna-alarms): the one that ends a
 * nap.
 *
 * - iOS 26 and later: a real alarm (AlarmKit). It rings like the Clock app's,
 *   through silent mode and Focus, until they stop it. iOS asks once to let
 *   Inverna set alarms.
 * - iOS 16.4 to 18 (and Android): a notification at that time, with the
 *   default sound. It sounds once and follows silent mode and Focus, and the
 *   app says so where the alarm is set.
 * - Web: none.
 *
 * Every change goes through one queue, so turning an alarm off always has the
 * last word over one still being set.
 */
import { Platform } from 'react-native'
import { requireOptionalNativeModule } from 'expo'
import * as Notifications from 'expo-notifications'

type NativeAuth = 'authorized' | 'denied' | 'notDetermined' | 'unsupported'

interface NativeAlarms {
  isSupported(): boolean
  authorization(): NativeAuth
  requestAuthorization(): Promise<NativeAuth>
  scheduleAt(key: string, atMs: number, title: string, stop: string): Promise<void>
  cancel(key: string): void
}

function loadNative(): NativeAlarms | null {
  if (Platform.OS !== 'ios') return null
  try {
    return requireOptionalNativeModule<NativeAlarms>('InvernaAlarms')
  } catch {
    return null
  }
}

const native = loadNative()
const alarmKit = (() => {
  try {
    return native?.isSupported() === true
  } catch {
    return false
  }
})()

/** How this phone rings an alarm: a real one, a notification, or not at all. */
export type AlarmKind = 'alarm' | 'notification' | 'none'
export const alarmKind: AlarmKind = Platform.OS === 'web' ? 'none' : alarmKit ? 'alarm' : 'notification'

export type AlarmPermission = 'granted' | 'denied' | 'undetermined'

/** What the alarm says: its title, a line under it (notifications only), and the stop button's word. */
export interface AlarmWords {
  title: string
  body: string
  stop: string
}

export type AlarmResult = 'set' | 'off' | 'denied' | 'failed'

const NOTE_PREFIX = 'inverna-alarm-'

let queue: Promise<unknown> = Promise.resolve()
function serially<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job)
  queue = run.catch(() => {})
  return run
}

const fromNative = (s: NativeAuth): AlarmPermission =>
  s === 'authorized' ? 'granted' : s === 'notDetermined' ? 'undetermined' : 'denied'

/** Whether Inverna may ring alarms ('undetermined' until asked). */
export async function alarmPermission(): Promise<AlarmPermission> {
  if (alarmKind === 'none') return 'denied'
  try {
    if (alarmKind === 'alarm') return fromNative(native!.authorization())
    const { status } = await Notifications.getPermissionsAsync()
    return status === 'granted' ? 'granted' : status === 'denied' ? 'denied' : 'undetermined'
  } catch {
    return 'undetermined'
  }
}

/** Ask to ring alarms, if not asked yet (only from something they tapped). True when allowed. */
export async function allowAlarms(): Promise<boolean> {
  if (alarmKind === 'none') return false
  try {
    if (alarmKind === 'alarm') {
      const now = native!.authorization()
      if (now === 'authorized') return true
      if (now !== 'notDetermined') return false
      return (await native!.requestAuthorization()) === 'authorized'
    }
    let { status } = await Notifications.getPermissionsAsync()
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status
    return status === 'granted'
  } catch {
    return false
  }
}

async function cancelNotes(match: (id: string) => boolean): Promise<void> {
  const all = await Notifications.getAllScheduledNotificationsAsync()
  await Promise.allSettled(all.filter((n) => match(n.identifier)).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)))
}

/**
 * A morning wake-up alarm, from early test builds that had one: it repeated
 * by itself, with nothing left in the app to turn it off. Cancelled when the
 * app opens.
 */
export function clearWakeAlarm(): Promise<void> {
  return serially(async () => {
    try {
      if (alarmKind === 'alarm') native!.cancel('wake')
      else if (alarmKind === 'notification') await cancelNotes((id) => id.startsWith(`${NOTE_PREFIX}wake-`))
    } catch {
      // Nothing scheduled.
    }
  })
}

/** The nap's alarm at `at`, or none. */
export function setNapAlarm(at: Date | null, words: AlarmWords): Promise<AlarmResult> {
  return serially(async () => {
    if (alarmKind === 'none') return at ? 'failed' : 'off'
    try {
      if (alarmKind === 'alarm') {
        native!.cancel('nap')
        if (!at) return 'off'
        if (native!.authorization() !== 'authorized') return 'denied'
        await native!.scheduleAt('nap', at.getTime(), words.title, words.stop)
        return 'set'
      }
      await cancelNotes((id) => id === `${NOTE_PREFIX}nap`)
      if (!at) return 'off'
      if ((await alarmPermission()) !== 'granted') return 'denied'
      await Notifications.scheduleNotificationAsync({
        identifier: `${NOTE_PREFIX}nap`,
        content: { title: words.title, body: words.body, sound: 'default', data: { alarm: 'nap' } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at },
      })
      return 'set'
    } catch {
      return 'failed'
    }
  })
}

/** Erase all data: every alarm goes. (Notifications are cleared with the reminders.) */
export function clearAlarms(): Promise<void> {
  return serially(async () => {
    if (alarmKind !== 'alarm') return
    try {
      native!.cancel('wake')
      native!.cancel('nap')
    } catch {
      // Nothing scheduled.
    }
  })
}
