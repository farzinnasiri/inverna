import { describe, expect, it } from 'vitest'
import {
  allowedTimer,
  canChangeGiveOrTake,
  canCreateCustomSound,
  canPlayGame,
  canPlayPreset,
  canUseManualLight,
  fallbackFreePreset,
  FREE_GAMES,
  FREE_PRESETS,
  isPresetFree,
  playableSuggestions,
  tonightsSound,
} from './access'
import { GAMES } from './games/catalog'
import { UNTIL_LIGHTS_OUT } from './night'
import { DEFAULT_PRESET_ID, PRESETS, SILENT_MIX, type CustomSound } from './sound/catalog'
import { DAY_ANSWERS, NOW_ANSWERS, planTonight } from './tonight'

describe('free tier & Inverna Premium access boundaries', () => {
  it('gates games, presets, manual light, give-or-take, timers, and custom sounds consistently', () => {
    for (const { id } of GAMES) {
      expect(canPlayGame(id, false)).toBe(FREE_GAMES.includes(id))
      expect(canPlayGame(id, true)).toBe(true)
    }
    for (const { id } of PRESETS) {
      expect(canPlayPreset(id, false)).toBe(FREE_PRESETS.includes(id))
      expect(fallbackFreePreset(id, false)).toBe(isPresetFree(id) ? id : DEFAULT_PRESET_ID)
      expect(fallbackFreePreset(id, true)).toBe(id)
    }
    expect(canCreateCustomSound(false, 0)).toBe(true)
    expect(canCreateCustomSound(false, 1)).toBe(false)
    expect(canCreateCustomSound(true, 5)).toBe(true)
    expect(canUseManualLight(false)).toBe(false)
    expect(canUseManualLight(true)).toBe(true)
    expect(canChangeGiveOrTake(false)).toBe(false)
    expect(canChangeGiveOrTake(true)).toBe(true)
    expect(allowedTimer(0, false)).toBe(0)
    expect(allowedTimer(30, false)).toBe(UNTIL_LIGHTS_OUT)
    expect(allowedTimer(30, true)).toBe(30)
  })

  it('resolves tonight’s sound across saved sounds, lapsed Premium, deletion, and locked presets', () => {
    const mk = (id: string): CustomSound => ({ id, name: id, hint: '', icon: 'mix', mix: SILENT_MIX, createdAt: 0 })
    const sounds = [mk('mine-1'), mk('mine-2')]
    expect(tonightsSound('mine-1', sounds, false)).toEqual({ presetId: null, saved: sounds[0] })
    expect(tonightsSound('mine-2', sounds, false)).toEqual({ presetId: DEFAULT_PRESET_ID, saved: null })
    expect(tonightsSound('mine-2', sounds, true)).toEqual({ presetId: null, saved: sounds[1] })
    expect(tonightsSound('mine-1', [], false)).toEqual({ presetId: DEFAULT_PRESET_ID, saved: null })
    const locked = PRESETS.find((p) => !isPresetFree(p.id))!
    expect(tonightsSound(locked.id, sounds, false)).toEqual({ presetId: DEFAULT_PRESET_ID, saved: null })
    expect(tonightsSound(locked.id, sounds, true)).toEqual({ presetId: locked.id, saved: null })
  })

  it('never leaves free-tier check-in suggestions with two locked sounds', () => {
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
