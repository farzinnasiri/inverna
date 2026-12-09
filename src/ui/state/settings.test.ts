import { beforeEach, describe, expect, it, vi } from 'vitest'
import { kv, NAMESPACE, STORAGE_KEYS } from '@/core/storage'
import { SILENT_MIX, type Mix } from '@/core/sound/catalog'

vi.mock('@/platform', () => ({ bootPlatform: () => {} }))

const { deleteCustomSound, saveCustomSound, useSettings } = await import('./settings')
const { useHighScores } = await import('./highscores')

const RAIN: Mix = { ...SILENT_MIX, layers: { rain: 0.5 } }

async function hydrateSettings(state: Record<string, unknown>, version: number) {
  useSettings.setState(useSettings.getInitialState(), true)
  kv().setItem(NAMESPACE + STORAGE_KEYS.settings, JSON.stringify({ state, version }))
  await useSettings.persist.rehydrate()
  return useSettings.getState()
}

beforeEach(() => {
  useSettings.setState(useSettings.getInitialState(), true)
  useHighScores.setState(useHighScores.getInitialState(), true)
})

describe('settings persistence & schema recovery', () => {
  it('hydrates current saves, fills missing defaults, strips removed fields, and drops the old check-in', async () => {
    const st = await hydrateSettings({ onboarded: true, userName: 'Sam', volume: 0.4, autoDescent: false, lastLightsOut: '11 PM' }, 10)
    expect(st).toMatchObject({ onboarded: true, userName: 'Sam', volume: 0.4, adaptiveLight: true, customSounds: [] })
    expect('autoDescent' in st).toBe(false)
    expect('lastLightsOut' in st).toBe(false)

    const v3 = await hydrateSettings({ tonightIntent: 'calm', lastCheckInDate: '2026-01-01' }, 3)
    expect(v3).toMatchObject({ tonightFeel: null })
    expect('tonightIntent' in v3).toBe(false)
  })

  it('salvages compatible fields across previous and future versions, and recovers damaged fields & sounds individually', async () => {
    const good = { id: 'mine-1', name: 'Rain', hint: '', icon: 'rain', createdAt: 1, mix: RAIN }
    const bad = { ...good, id: 'mine-2', mix: { layers: { lava: 1 } } }

    // Previous version (v9) and newer version (downgrade v12) both keep compatible fields.
    expect(await hydrateSettings({ onboarded: true, userName: 'Sam', volume: 0.4, customSounds: [good] }, 9)).toMatchObject({
      onboarded: true,
      userName: 'Sam',
      volume: 0.4,
    })
    expect(await hydrateSettings({ onboarded: true, userName: 'Ada', volume: 'loud', customSounds: [good, bad] }, 12)).toMatchObject({
      onboarded: true,
      userName: 'Ada',
      volume: 0.85,
    })
    expect(useSettings.getState().customSounds.map((c) => c.id)).toEqual(['mine-1'])
  })

  it('resets sleep learning only when bedtime or rangeMinutes moves, and learns from nightly signals', () => {
    for (let day = 1; day <= 10; day++) {
      useSettings.getState().recordSleep('lightsOut', new Date(2026, 10, day, 23, 30))
    }
    expect(useSettings.getState().sleepSignals).toHaveLength(10)
    expect(useSettings.getState().rangeLearnedNights).toBe(10)

    // Toggling enabled/days leaves learned signals intact; moving bedtime resets learning.
    useSettings.getState().setSchedule({ enabled: false })
    expect(useSettings.getState().sleepSignals).toHaveLength(10)
    useSettings.getState().setSchedule({ bedtime: '22:00' })
    expect(useSettings.getState()).toMatchObject({ sleepSignals: [], rangeLearnedNights: null, bedtimeDefault: false })
  })

  it('enforces custom sound limits on save and cleans pins + sessionPreset atomically on delete', () => {
    const first = saveCustomSound({ name: 'First', hint: '', icon: 'rain', mix: RAIN }, null, false)!
    expect(first).not.toBeNull()
    expect(saveCustomSound({ name: 'Second', hint: '', icon: 'rain', mix: RAIN }, null, false)).toBeNull()

    // Editing the single free sound succeeds; onboarding sound slots at index 0.
    const edited = saveCustomSound({ name: 'Edited', hint: '', icon: 'rain', mix: RAIN }, first.id, false)!
    expect(edited.name).toBe('Edited')
    useSettings.getState().set({ pinnedSounds: [first.id, 'theta-rain'], sessionPreset: first.id })

    deleteCustomSound(first.id, { keepMix: true })
    expect(useSettings.getState()).toMatchObject({
      customSounds: [],
      pinnedSounds: ['theta-rain'],
      sessionPreset: null,
      mix: RAIN,
    })
  })
})

describe('highscores persistence & variant cleanup', () => {
  it('recovers valid entries individually when one stored record is damaged and clears all size variants', async () => {
    kv().setItem(
      NAMESPACE + STORAGE_KEYS.highscores,
      JSON.stringify({
        state: {
          table: {
            settle: { value: 42, updatedAt: 100 },
            'drift:3x3': { value: 18, updatedAt: 100 },
            'drift:4x4': { value: 60, updatedAt: 100 },
            corrupt: { value: 'nope', updatedAt: 100 },
          },
        },
        version: 3,
      }),
    )
    await useHighScores.persist.rehydrate()
    expect(useHighScores.getState().bestOf('settle')).toBe(42)
    expect(useHighScores.getState().bestOf('drift', '3x3')).toBe(18)
    expect('corrupt' in useHighScores.getState().table).toBe(false)

    useHighScores.getState().clearGame('drift')
    expect(useHighScores.getState().bestOf('drift', '3x3')).toBeNull()
    expect(useHighScores.getState().bestOf('drift', '4x4')).toBeNull()
    expect(useHighScores.getState().bestOf('settle')).toBe(42)
  })
})
