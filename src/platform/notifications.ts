import { Platform } from 'react-native'
import * as Notifications from 'expo-notifications'
import { upcomingWindDowns, type BedtimeOverride, type Schedule } from '@/core/night'
import { kv, NAMESPACE, STORAGE_KEYS } from '@/core/storage'

const ID_PREFIX = 'inverna-winddown-'
/** All reminders share one thread, so iOS shows them as one stack, not a list. */
const THREAD_ID = 'inverna-bedtime'
const ERASE_PENDING = NAMESPACE + STORAGE_KEYS.notificationErasePending
/** Nights scheduled ahead; topped up every time the app opens. */
const NIGHTS_AHEAD = 7

export interface ReminderMessage {
  title: string
  body: string
}

/**
 * Every change to scheduled reminders goes through here, one at a time.
 * Each call takes a new generation; a plan still running checks it after
 * every await and stops as soon as a newer call exists, so turning
 * reminders off or erasing everything always has the last word.
 */
let generation = 0
let queue: Promise<unknown> = Promise.resolve()
function serially<T>(job: (isCurrent: () => boolean) => Promise<T>): Promise<T> {
  const mine = ++generation
  const run = queue.then(() => job(() => mine === generation))
  queue = run.catch(() => {})
  return run
}

/** The night's own id: its local date, so a clock change can't give two nights one id. */
function reminderId(start: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${ID_PREFIX}${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}`
}

/** Days since 1970 by the local calendar, for rotating the messages. */
const localDay = (d: Date) => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000)

/**
 * One reminder a night an hour before bedtime, each night a different message.
 * iOS can't rotate a repeating notification's text, so the next week is
 * scheduled as one-off notifications and re-planned whenever the app opens or
 * the bedtime changes. Uses the system default sound so the user's own iOS
 * notification, silent-mode and Focus settings stay in charge. Tapping one
 * opens Play.
 *
 * Old reminders don't pile up: each plan (every time the app opens) takes
 * away the ones already delivered. A reminder has done its job once Inverna is
 * open, and last night's has nothing left to say. iOS can't swap a delivered
 * notification for the next night's without the app running, so the ones that
 * arrive while Inverna stays closed share a thread and show as one stack.
 *
 * `ask`: request permission if not granted yet (only from a user action).
 */
export function planReminders(
  schedule: Schedule,
  messages: readonly ReminderMessage[],
  { ask = false, now = new Date(), tonight }: { ask?: boolean; now?: Date; tonight?: BedtimeOverride | null } = {},
): Promise<'scheduled' | 'denied' | 'superseded' | 'failed'> {
  if (Platform.OS === 'web') return Promise.resolve('denied')
  return serially(async (isCurrent) => {
    try {
      if (!(await finishNotificationErase())) return 'failed'
      if (!isCurrent()) return 'superseded'
      await dismissDelivered()
      if (!isCurrent()) return 'superseded'
      let { status } = await Notifications.getPermissionsAsync()
      if (status !== 'granted' && ask) status = (await Notifications.requestPermissionsAsync()).status
      if (status !== 'granted') return 'denied'
      if (!isCurrent()) return 'superseded'

      await cancelOurs()
      if (messages.length === 0) return 'scheduled'
      const starts = upcomingWindDowns(schedule, now, NIGHTS_AHEAD, tonight)
      const ids = new Set<string>()
      for (const start of starts) {
        if (!isCurrent()) return 'superseded'
        // Rotate by calendar day so the same night always gets the same line.
        const msg = messages[localDay(start) % messages.length]!
        const dayId = reminderId(start)
        const identifier = ids.has(dayId) ? `${dayId}-${start.getTime()}` : dayId
        ids.add(identifier)
        await Notifications.scheduleNotificationAsync({
          identifier,
          content: { title: msg.title, body: msg.body, sound: 'default', data: { reminder: true }, threadIdentifier: THREAD_ID },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: start },
        })
      }
      // Turned off while the last one was being added: take them all back.
      if (!isCurrent()) return 'superseded'
      return 'scheduled'
    } catch {
      // Not a refusal: Settings only says "turned off in iPhone Settings" for that.
      return 'failed'
    }
  })
}

async function cancelOurs(): Promise<void> {
  const all = await Notifications.getAllScheduledNotificationsAsync()
  const results = await Promise.allSettled(
    all
      .filter((n) => n.identifier.startsWith(ID_PREFIX))
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  )
  const failed = results.find((result) => result.status === 'rejected')
  if (failed) throw failed.reason
}

/** Take Inverna's reminders out of Notification Centre and the lock screen. Best effort: a failure here never stops a plan. */
async function dismissDelivered(): Promise<void> {
  try {
    const shown = await Notifications.getPresentedNotificationsAsync()
    await Promise.allSettled(
      shown
        .filter((n) => n.request.identifier.startsWith(ID_PREFIX))
        .map((n) => Notifications.dismissNotificationAsync(n.request.identifier)),
    )
  } catch {
    // Nothing to clear, or iOS wouldn't say: the next open tries again.
  }
}

async function finishNotificationErase(): Promise<boolean> {
  if (kv().getItem(ERASE_PENDING) === null) return true
  const results = await Promise.allSettled([
    Notifications.cancelAllScheduledNotificationsAsync(),
    Notifications.dismissAllNotificationsAsync(),
  ])
  if (results.some((result) => result.status === 'rejected')) return false
  kv().removeItem(ERASE_PENDING)
  return true
}

/** Whether iOS lets Inverna show notifications ('undetermined' until asked). */
export async function reminderPermission(): Promise<'granted' | 'denied' | 'undetermined'> {
  if (Platform.OS === 'web') return 'denied'
  try {
    const { status } = await Notifications.getPermissionsAsync()
    return status === 'granted' ? 'granted' : status === 'denied' ? 'denied' : 'undetermined'
  } catch {
    return 'undetermined'
  }
}

/**
 * Remove every reminder. Wins over any plan still running. `delivered` also
 * clears ones already in Notification Centre (Erase all data).
 */
export function clearReminders({ delivered = false }: { delivered?: boolean } = {}): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(true)
  if (delivered) kv().setItem(ERASE_PENDING, '1')
  return serially(async () => {
    try {
      if (!(await finishNotificationErase())) return false
      if (!delivered) {
        await cancelOurs()
        // Reminders turned off: the ones already delivered go too.
        await dismissDelivered()
      }
      return true
    } catch {
      return false
    }
  })
}

/**
 * While Inverna is open, its bedtime reminders stay silent: they only ask
 * someone to come back, and they're already here. Everything else, like a
 * nap's alarm before iOS 26, shows and rings as usual: it may be the open
 * app's dark Goodnight screen that it has to wake them from.
 */
export function quietRemindersInApp(): void {
  if (Platform.OS === 'web') return
  Notifications.setNotificationHandler({
    handleNotification: async (n) => {
      const reminder = Boolean((n.request.content.data as { reminder?: boolean } | undefined)?.reminder)
      return { shouldShowBanner: !reminder, shouldShowList: !reminder, shouldPlaySound: !reminder, shouldSetBadge: false }
    },
  })
}

const handledTaps = new Set<string>()

/** Calls `onOpen` when the user taps a bedtime reminder (also the one that launched the app). */
export function onReminderOpened(onOpen: () => void): () => void {
  if (Platform.OS === 'web') return () => {}
  const isOurs = (r: Notifications.NotificationResponse | null) =>
    Boolean(r && (r.notification.request.content.data as { reminder?: boolean } | undefined)?.reminder)
  // The tap that launched the app is reported again on every call; open it once.
  const once = (r: Notifications.NotificationResponse | null) => {
    if (!r || !isOurs(r)) return
    const id = `${r.notification.request.identifier}@${r.notification.date}`
    if (handledTaps.has(id)) return
    handledTaps.add(id)
    onOpen()
  }
  void Notifications.getLastNotificationResponseAsync()
    .then(once)
    .catch(() => {})
  const sub = Notifications.addNotificationResponseReceivedListener(once)
  return () => sub.remove()
}
