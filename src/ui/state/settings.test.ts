import { describe, expect, it, vi } from 'vitest'
import { kv, NAMESPACE } from '@/core/storage'

vi.mock('@/platform', () => ({ bootPlatform: () => {} }))

const { useSettings } = await import('./settings')

/** Write a stored settings blob the way zustand's persist does, then load it. */
async function hydrate(state: Record<string, unknown>, version: number) {
  useSettings.setState(useSettings.getInitialState(), true)
  kv().setItem(NAMESPACE + 'settings', JSON.stringify({ state, version }))
  await useSettings.persist.rehydrate()
  return useSettings.getState()
}

describe('settings: loading what was saved', () => {
  it('loads a current save as it was', async () => {
    const st = await hydrate({ onboarded: true, userName: 'Sam', volume: 0.4, sleepTimer: 45 }, 10)
    expect(st).toMatchObject({ onboarded: true, userName: 'Sam', volume: 0.4, sleepTimer: 45 })
  })

  it('fills in anything the save is missing with the defaults', async () => {
    const st = await hydrate({ onboarded: true }, 10)
    expect(st.customSounds).toEqual([])
    expect(st.adaptiveLight).toBe(true)
  })

  it('ignores removed legacy fields like autoDescent when loading old saves', async () => {
    const st = await hydrate({ onboarded: true, userName: 'Sam', autoDescent: false }, 10)
    expect(st).toMatchObject({ onboarded: true, userName: 'Sam' })
    expect('autoDescent' in st).toBe(false)
  })

  it('forgets check-in answers from before the questions changed (v3 → v4)', async () => {
    const st = await hydrate({ tonightIntent: 'calm', lastCheckInDate: '2026-01-01' }, 3)
    expect(st.tonightIntent).toBeNull()
    expect(st.checkInAnsweredNight).toBeNull()
  })

  it('keeps compatible settings and saved sounds from the previous version', async () => {
    const sound = { id: 'mine-1', name: 'Rain', hint: '', icon: 'rain', createdAt: 1, mix: { layers: { rain: 0.5 }, band: null, bandGain: 0.3, carrier: 140 } }
    const schedule = { enabled: true, bedtime: '22:45', rangeMinutes: 60, leadMinutes: 60, days: [1, 2] }
    const legacy = { onboarded: true, userName: 'Sam', volume: 0.4, customSounds: [sound], schedule }
    expect(await hydrate(legacy, 9)).toMatchObject(legacy)
  })

  it('a damaged field falls back to its default', async () => {
    const st = await hydrate({ onboarded: true, volume: 'loud' }, 10)
    expect(st.onboarded).toBe(true)
    expect(st.volume).toBe(0.85)
  })

  it('drops a saved sound that is damaged but keeps the others', async () => {
    const good = { id: 'mine-1', name: 'Rain', hint: '', icon: 'rain', createdAt: 1, mix: { layers: { rain: 0.5 }, band: null, bandGain: 0.3, carrier: 140 } }
    const st = await hydrate({ customSounds: [good] }, 10)
    expect(st.customSounds).toHaveLength(1)
    const st2 = await hydrate({ customSounds: [good, { ...good, id: 'mine-2', mix: { layers: { lava: 1 } } }] }, 10)
    expect(st2.customSounds.map((c) => c.id)).toEqual(['mine-1'])
  })
})
