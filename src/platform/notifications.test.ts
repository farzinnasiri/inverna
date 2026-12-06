import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SCHEDULE, type Schedule } from '@/core/night'

// A fake notification centre: what's scheduled, and whether permission is given.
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
  requestPermissionsAsync: async () => {
    centre.asked++
    return { status: centre.status }
  },
  getAllScheduledNotificationsAsync: async () => [...centre.scheduled.keys()].map((identifier) => ({ identifier })),
  cancelScheduledNotificationAsync: async (id: string) => void centre.scheduled.delete(id),
  cancelAllScheduledNotificationsAsync: async () => {
    if (centre.failCancelAll) throw new Error('Notification centre unavailable')
    centre.scheduled.clear()
  },
  dismissAllNotificationsAsync: async () => {
    centre.dismissed++
  },
  getPresentedNotificationsAsync: async () => centre.presented.map((identifier) => ({ request: { identifier } })),
  dismissNotificationAsync: async (id: string) => {
    centre.presented = centre.presented.filter((p) => p !== id)
  },
  scheduleNotificationAsync: async ({
    identifier,
    content,
    trigger,
  }: {
    identifier: string
    content: { title?: string; body?: string; sound?: unknown; data?: unknown }
    trigger: { date: Date }
  }) => {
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
  it('schedules one reminder a night for the next week, an hour before bedtime', async () => {
    const now = new Date(2026, 10, 2, 12, 0)
    expect(await planReminders(schedule, MESSAGES, { now })).toBe('scheduled')
    const dates = [...centre.scheduled.values()].map((v) => v.date).sort((a, b) => +a - +b)
    expect(dates).toHaveLength(7)
    expect(dates[0]!.getHours()).toBe(22)
    expect(dates[0]!.getDate()).toBe(2)
  })

  it("doesn't ask for permission unless told to", async () => {
    centre.status = 'undetermined'
    expect(await planReminders(schedule, MESSAGES)).toBe('denied')
    expect(centre.asked).toBe(0)
  })

  // Every night's reminder stayed in Notification Centre, so a week of them stacked up.
  it("takes away reminders already delivered when it plans, and leaves other apps' alone", async () => {
    centre.presented = ['inverna-winddown-2026-11-01', 'inverna-winddown-2026-10-31', 'someone-else']
    await planReminders(schedule, MESSAGES, { now: new Date(2026, 10, 2, 12, 0) })
    expect(centre.presented).toEqual(['someone-else'])
  })

  it('clearing removes every reminder', async () => {
    await planReminders(schedule, MESSAGES, { now: new Date(2026, 10, 2, 12, 0) })
    await clearReminders()
    expect(centre.scheduled.size).toBe(0)
  })

  // Ids came from UTC days, so across the spring change two nights
  // could share one id and one reminder was lost.
  it('every night keeps its own reminder across daylight saving', async () => {
    vi.stubEnv('TZ', 'Europe/Rome')
    try {
      const late: Schedule = { ...schedule, bedtime: '02:00', leadMinutes: 30 }
      await planReminders(late, MESSAGES, { now: new Date('2026-03-26T12:00:00+01:00') })
      expect(centre.scheduled.size).toBe(7)
    } finally {
      vi.unstubAllEnvs()
    }
  })

  // Turning reminders off while a plan was still running used to
  // lose, and the plan scheduled the week anyway.
  it('turning reminders off wins over a plan still running', async () => {
    const plan = planReminders(schedule, MESSAGES, { now: new Date(2026, 10, 2, 12, 0) })
    await clearReminders()
    expect(await plan).toBe('superseded')
    expect(centre.scheduled.size).toBe(0)
  })

  it('the newest plan is the one that stays', async () => {
    const first = planReminders(schedule, MESSAGES, { now: new Date(2026, 10, 2, 12, 0) })
    const later: Schedule = { ...schedule, bedtime: '22:00' }
    const second = planReminders(later, MESSAGES, { now: new Date(2026, 10, 2, 12, 0) })
    await Promise.all([first, second])
    const hours = new Set([...centre.scheduled.values()].map((v) => v.date.getHours()))
    expect([...hours]).toEqual([21])
  })

  it('names each reminder by its local date', async () => {
    await planReminders(schedule, MESSAGES, { now: new Date(2026, 10, 2, 12, 0) })
    expect([...centre.scheduled.keys()].sort()[0]).toBe('inverna-winddown-2026-11-02')
  })

  it.each([
    [22, 30, '23:59', [2, 22, 59]],
    [21, 30, '22:00', [3, 22, 0]],
  ] as const)('replaces only tonight’s reminder when the new bedtime crosses its original start', async (hours, minutes, bedtime, expected) => {
    const now = new Date(2026, 10, 2, hours, minutes)
    await planReminders(schedule, MESSAGES, { now, tonight: { night: '2026-11-02', bedtime } })
    const [first] = [...centre.scheduled.values()]
    expect(first && [first.date.getDate(), first.date.getHours(), first.date.getMinutes()]).toEqual(expected)
    expect(centre.scheduled.size).toBe(7)
  })

  it('moves a reminder across midnight without changing the following night', async () => {
    const now = new Date(2026, 10, 2, 22, 30)
    await planReminders(schedule, MESSAGES, { now, tonight: { night: '2026-11-02', bedtime: '01:30' } })
    const [first, second] = [...centre.scheduled.values()].map(({ date }) => date)
    expect(first).toEqual(new Date(2026, 10, 3, 0, 30))
    expect(second).toEqual(new Date(2026, 10, 3, 22, 0))
    expect(centre.scheduled.size).toBe(7)
  })

  it('dismisses delivered reminders even if cancellation fails and retries on the next clear', async () => {
    centre.failCancelAll = true
    expect(await clearReminders({ delivered: true })).toBe(false)
    expect(centre.dismissed).toBe(1)
    centre.failCancelAll = false
    expect(await clearReminders()).toBe(true)
    expect(centre.dismissed).toBe(2)
  })

  it('uses the system default sound so the user’s iOS notification settings stay in charge', async () => {
    await planReminders(schedule, MESSAGES, { now: new Date(2026, 10, 2, 12, 0) })
    for (const item of centre.scheduled.values()) {
      expect(item.content.sound).toBe('default')
      expect(item.content.data).toEqual({ reminder: true })
    }
  })

  it('Erase all data also clears delivered reminders', async () => {
    await clearReminders({ delivered: true })
    expect(centre.dismissed).toBe(1)
  })
})
