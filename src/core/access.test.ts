import { describe, expect, it } from 'vitest'
import {
  allowedTimer,
  canChangeGiveOrTake,
  canCreateCustomSound,
  canPlayGame,
  canPlayPreset,
  canUseManualLight,
  canUseTimer,
  fallbackFreePreset,
  FREE_CUSTOM_SOUND_LIMIT,
  FREE_GAMES,
  FREE_PRESETS,
  isPresetFree,
  tonightsSound,
} from './access'
import { GAMES } from './games/catalog'
import { UNTIL_LIGHTS_OUT } from './night'
import { DEFAULT_PRESET_ID, PRESETS, SILENT_MIX, type CustomSound } from './sound/catalog'

describe('freemium access boundaries', () => {
  it('allows the free games when locked and locks the rest until unlocked', () => {
    for (const id of FREE_GAMES) {
      expect(canPlayGame(id, false)).toBe(true)
    }
    const locked = GAMES.map((g) => g.id).filter((id) => !FREE_GAMES.includes(id))
    expect(locked.length).toBeGreaterThan(0)
    for (const id of locked) {
      expect(canPlayGame(id, false)).toBe(false)
      expect(canPlayGame(id, true)).toBe(true)
    }
  })

  it('allows the 4 free presets when locked and falls back safely for locked presets', () => {
    expect(isPresetFree(DEFAULT_PRESET_ID)).toBe(true)
    for (const id of FREE_PRESETS) {
      expect(canPlayPreset(id, false)).toBe(true)
      expect(fallbackFreePreset(id, false)).toBe(id)
    }
    const locked = PRESETS.map((p) => p.id).filter((id) => !FREE_PRESETS.includes(id))
    expect(locked.length).toBeGreaterThan(0)
    for (const id of locked) {
      expect(canPlayPreset(id, false)).toBe(false)
      expect(canPlayPreset(id, true)).toBe(true)
      expect(fallbackFreePreset(id, false)).toBe(DEFAULT_PRESET_ID)
      expect(fallbackFreePreset(id, true)).toBe(id)
    }
  })

  // The free tier made its one sound in the Composer; now that only happens in onboarding.
  it('keeps making sounds in the Composer for Inverna Premium, and keeps one of their own on the free tier', () => {
    expect(FREE_CUSTOM_SOUND_LIMIT).toBe(1)
    expect(canCreateCustomSound(false, 0)).toBe(true)
    expect(canCreateCustomSound(false, 1)).toBe(false)
    expect(canCreateCustomSound(true, 5)).toBe(true)
  })

  it('locks manual night light sliders while free and unlocks them after purchase', () => {
    expect(canUseManualLight(false)).toBe(false)
    expect(canUseManualLight(true)).toBe(true)
  })

  it('keeps the two flagships and Settle free', () => {
    expect([...FREE_GAMES].sort()).toEqual(['kumiko', 'pond', 'settle'])
  })

  // Free: the sound fades at the end of the sleep time, or plays all night.
  it('locks set timer lengths while free, falling back to the end of the sleep time', () => {
    expect(canUseTimer(UNTIL_LIGHTS_OUT, false)).toBe(true)
    expect(canUseTimer(0, false)).toBe(true)
    for (const m of [15, 30, 45, 60]) {
      expect(canUseTimer(m, false)).toBe(false)
      expect(canUseTimer(m, true)).toBe(true)
      expect(allowedTimer(m, false)).toBe(UNTIL_LIGHTS_OUT)
      expect(allowedTimer(m, true)).toBe(m)
    }
    expect(allowedTimer(0, false)).toBe(0)
  })

  it('locks the give or take around bedtime while free', () => {
    expect(canChangeGiveOrTake(false)).toBe(false)
    expect(canChangeGiveOrTake(true)).toBe(true)
  })

  // Their onboarding sound was kept as tonight's sound, but wind down and the
  // Play pill started the default rain after a relaunch: only presets resolved.
  it("plays their own sound as tonight's sound while it's theirs, else a preset", () => {
    const sound = (id: string): CustomSound => ({ id, name: id, hint: '', icon: 'mix', mix: SILENT_MIX, createdAt: 0 })
    const sounds = [sound('mine-1'), sound('mine-2')]
    expect(tonightsSound('mine-1', sounds, false)).toEqual({ presetId: null, saved: sounds[0] })
    // A second sound from a lapsed Inverna Premium stays on disk but isn't theirs to play.
    expect(tonightsSound('mine-2', sounds, false)).toEqual({ presetId: DEFAULT_PRESET_ID, saved: null })
    expect(tonightsSound('mine-2', sounds, true)).toEqual({ presetId: null, saved: sounds[1] })
    // Deleted, the default rain.
    expect(tonightsSound('mine-1', [], false)).toEqual({ presetId: DEFAULT_PRESET_ID, saved: null })
    const locked = PRESETS.find((p) => !isPresetFree(p.id))!
    expect(tonightsSound(locked.id, sounds, false)).toEqual({ presetId: DEFAULT_PRESET_ID, saved: null })
    expect(tonightsSound(locked.id, sounds, true)).toEqual({ presetId: locked.id, saved: null })
  })
})

describe('check-in suggestions on the free plan', () => {
  it('never ends on two locked sounds', async () => {
    const { planTonight, DAY_ANSWERS, NOW_ANSWERS } = await import('./tonight')
    const { playableSuggestions, canPlayPreset } = await import('./access')
    for (const day of DAY_ANSWERS) {
      for (const now of NOW_ANSWERS) {
        const plan = planTonight(day, now)
        const picks = playableSuggestions(plan.sounds, plan.intent, false)
        expect(picks.some((id) => canPlayPreset(id, false))).toBe(true)
        expect(new Set(picks).size).toBe(2)
        expect(playableSuggestions(plan.sounds, plan.intent, true)).toEqual(plan.sounds)
      }
    }
  })
})
