import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SCHEDULE, type Schedule } from '@/core/night'

const centre = vi.hoisted(() => ({
  status: 'granted' as string,
  asked: 0,
  dismissed: 0,
  failCancelAll: false,
  presented: [] as string[],
  scheduled: new Map<string, { date: Date; content: { title?: string; body?: string; sound?: unknown; data?: unknown } }>(),
}))

vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }))
vi.mock('expo-notifications', () => ({
  SchedulableTriggerInputTypes: { DATE: 'date' },
  getPermissionsAsync: async () => ({ status: centre.status }),
  requestPermissionsAsync: async () => { centre.asked++; return { status: centre.status } },
  getAllScheduledNotificationsAsync: async () => [...centre.scheduled.keys()].map((identifier) => ({ identifier })),
  cancelScheduledNotificationAsync: async (id: string) => void centre.scheduled.delete(id),
  cancelAllScheduledNotificationsAsync: async () => {
    if (centre.failCancelAll) throw new Error('Notification centre unavailable')
    centre.scheduled.clear()
  },
  dismissAllNotificationsAsync: async () => { centre.dismissed++ },
  getPresentedNotificationsAsync: async () => centre.presented.map((identifier) => ({ request: { identifier } })),
  dismissNotificationAsync: async (id: string) => { centre.presented = centre.presented.filter((p) => p !== id) },
  scheduleNotificationAsync: async ({ identifier, content, trigger }: { identifier: string; content: { title?: string; body?: string; sound?: unknown; data?: unknown }; trigger: { date: Date } }) => {
    centre.scheduled.set(identifier, { date: trigger.date, content })
    return identifier
  },
}))

const { planReminders, clearReminders } = await import('./notifications')

const MESSAGES = [{ title: 'Time to wind down', body: 'Your evening starts now.' }]
const schedule: Schedule = { ...DEFAULT_SCHEDULE, enabled: true, days: [0, 1, 2, 3, 4, 5, 6], bedtime: '23:00', leadMinutes: 60 }

beforeEach(() => {
  centre.status = 'granted'
  centre.asked = 0
  centre.dismissed = 0
  centre.failCancelAll = false
  centre.presented = []
  centre.scheduled.clear()
})

describe('reminders', () => {
  it('plans 7 nightly reminders with local-date IDs and default sound, clearing only Inverna’s delivered ones', async () => {
    centre.presented = ['inverna-winddown-2026-11-01', 'someone-else']
    expect(await planReminders(schedule, MESSAGES, { now: new Date(2026, 10, 2, 12, 0) })).toBe('scheduled')
    expect(centre.presented).toEqual(['someone-else'])
    expect(centre.scheduled.size).toBe(7)
    expect([...centre.scheduled.keys()].sort()[0]).toBe('inverna-winddown-2026-11-02')
    for (const item of centre.scheduled.values()) {
      expect(item.content.sound).toBe('default')
      expect(item.content.data).toEqual({ reminder: true })
    }
    await clearReminders()
    expect(centre.scheduled.size).toBe(0)
  })

  it('never requests permission unless ask:true', async () => {
    centre.status = 'undetermined'
    expect(await planReminders(schedule, MESSAGES)).toBe('denied')
    expect(centre.asked).toBe(0)
  })

  it('keeps distinct reminders across DST transitions', async () => {
    vi.stubEnv('TZ', 'Europe/Rome')
    try {
      await planReminders({ ...schedule, bedtime: '02:00', leadMinutes: 30 }, MESSAGES, { now: new Date('2026-03-26T12:00:00+01:00') })
      expect(centre.scheduled.size).toBe(7)
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('serializes concurrent updates so clearReminders and the newest plan always win', async () => {
    const now = new Date(2026, 10, 2, 12, 0)
    const clearing = planReminders(schedule, MESSAGES, { now })
    await clearReminders()
    expect(await clearing).toBe('superseded')
    expect(centre.scheduled.size).toBe(0)

    const p1 = planReminders(schedule, MESSAGES, { now })
    const p2 = planReminders({ ...schedule, bedtime: '22:00' }, MESSAGES, { now })
    await Promise.all([p1, p2])
    expect([...new Set([...centre.scheduled.values()].map((v) => v.date.getHours()))]).toEqual([21])
  })

  it('applies tonight overrides across original start and midnight without shifting tomorrow', async () => {
    await planReminders(schedule, MESSAGES, { now: new Date(2026, 10, 2, 22, 30), tonight: { night: '2026-11-02', bedtime: '01:30' } })
    const [first, second] = [...centre.scheduled.values()].map(({ date }) => date)
    expect(first).toEqual(new Date(2026, 10, 3, 0, 30))
    expect(second).toEqual(new Date(2026, 10, 3, 22, 0))
    expect(centre.scheduled.size).toBe(7)

    // Moving tonight earlier past now skips tonight and starts tomorrow.
    await planReminders(schedule, MESSAGES, { now: new Date(2026, 10, 2, 21, 30), tonight: { night: '2026-11-02', bedtime: '22:00' } })
    expect([...centre.scheduled.values()][0]!.date.getDate()).toBe(3)
  })

  it('persists erase-pending and retries full clear if cancelAll fails', async () => {
    centre.failCancelAll = true
    expect(await clearReminders({ delivered: true })).toBe(false)
    expect(centre.dismissed).toBe(1)
    centre.failCancelAll = false
    expect(await clearReminders()).toBe(true)
    expect(centre.dismissed).toBe(2)
  })
})
