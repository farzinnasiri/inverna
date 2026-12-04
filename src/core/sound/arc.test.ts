import { describe, expect, it } from 'vitest'


describe('the pulse rate shown is the one playing', () => {
  // NAT-03: the Sounds chip showed the slow-down's resting 5 Hz while Lunar tide played its own α pulse.
  it("outside Unplug it's the sound's own band (even near bedtime); during Unplug, the slow-down's", async () => {
    const { computeDescent, pulseRate } = await import('./arc')
    const { DEFAULT_SCHEDULE } = await import('../night')
    const base = { schedule: { ...DEFAULT_SCHEDULE, bedtime: '23:00' }, depth: 'subtle' as const }
    const afternoon = computeDescent({ ...base, now: new Date(2026, 10, 2, 15, 0), band: 'alpha' })
    expect(afternoon.autoActive).toBe(false)
    expect(afternoon.modHz).toBe(8.5)
    expect(pulseRate('alpha', afternoon)).toBe(8.5)

    // Bedtime alone never triggers passive descent.
    const nearBedtime = computeDescent({ ...base, now: new Date(2026, 10, 2, 22, 30), band: 'alpha' })
    expect(nearBedtime.autoActive).toBe(false)
    expect(pulseRate('alpha', nearBedtime)).toBe(8.5)

    // An active Unplug session drives the descent.
    const startedAt = new Date(2026, 10, 2, 22, 30).getTime()
    const unplugging = computeDescent({
      ...base,
      now: new Date(startedAt + 15 * 60_000),
      session: { startedAt, minutes: 30, presetId: null },
      band: 'alpha',
    })
    expect(unplugging.autoActive).toBe(true)
    expect(pulseRate('alpha', unplugging)).toBe(unplugging.modHz)
    expect(pulseRate(null, unplugging)).toBeNull()
  })
})
