/**
 * Free taste vs. Inverna Premium boundaries. Pure TypeScript: no React, no I/O.
 *
 * Inverna is free to download and genuinely usable every night:
 * - 3 games: the two flagships (Kumiko, Pond) and Settle
 * - 4 core sound presets covering rain, piano, waves and deep brown noise
 * - The one sound they made in onboarding, changed in the Composer and saved again
 * - Adaptive night light, getting ready for bed, naps, and a sleep timer that
 *   fades at the end of their sleep time (or plays all night)
 *
 * A single non-consumable purchase unlocks all 14 games, all 12 sound presets,
 * unlimited custom sounds in the Composer, manual brightness & warmth, timer
 * lengths (15 minutes to an hour), the bedtime's give or take, and the nap's alarm.
 */
import type { GameId } from './games/catalog'
import { UNTIL_LIGHTS_OUT } from './night'
import { DEFAULT_PRESET_ID, presetById, type CustomSound } from './sound/catalog'

/** Games open to everyone without paying (flagships Kumiko & Pond, and Settle). */
export const FREE_GAMES: readonly GameId[] = ['kumiko', 'pond', 'settle']

/** Sound presets open to everyone (matches all 3 onboarding families + brown noise). */
export const FREE_PRESETS: readonly string[] = ['theta-rain', 'nocturne', 'low-tide', 'deep-drift']

/** How many of their own sounds a free user keeps: the one made in onboarding. */
export const FREE_CUSTOM_SOUND_LIMIT = 1

const FREE_GAME_SET = new Set<GameId>(FREE_GAMES)
const FREE_PRESET_SET = new Set<string>(FREE_PRESETS)

export function canPlayGame(id: GameId, unlocked: boolean): boolean {
  return unlocked || FREE_GAME_SET.has(id)
}

export function isPresetFree(id: string): boolean {
  const resolved = presetById(id)?.id ?? id
  return FREE_PRESET_SET.has(resolved)
}

export function canPlayPreset(id: string, unlocked: boolean): boolean {
  return unlocked || isPresetFree(id)
}

/**
 * Guarantees a playable preset id: keeps `id` when unlocked or free,
 * otherwise falls back to the default free rain preset.
 */
export function fallbackFreePreset(id: string | null | undefined, unlocked: boolean): string {
  const resolved = presetById(id)?.id
  if (resolved && canPlayPreset(resolved, unlocked)) return resolved
  return DEFAULT_PRESET_ID
}

/**
 * The free plan keeps one saved sound: usually the one made in onboarding
 * (saveCustomSound's `fromOnboarding`), or, with none saved (onboarding's
 * sound skipped or deleted), one made in the Composer. More is Premium.
 */
export function canCreateCustomSound(unlocked: boolean, savedCount: number): boolean {
  return unlocked || savedCount < FREE_CUSTOM_SOUND_LIMIT
}

/** Adaptive night light is free; manual brightness & warmth sliders require Inverna Premium. */
export function canUseManualLight(unlocked: boolean): boolean {
  return unlocked
}

/** Preserve a former owner's library on disk while keeping the first saved sound available. */
export function canUseSavedSound(id: string, sounds: readonly { id: string }[], unlocked: boolean): boolean {
  const index = sounds.findIndex((sound) => sound.id === id)
  return index >= 0 && (unlocked || index < FREE_CUSTOM_SOUND_LIMIT)
}

/**
 * Sleep-timer choices open to everyone: fade at the end of the sleep time (the
 * default) and all night. Set lengths are Inverna Premium.
 */
export function canUseTimer(choice: number, unlocked: boolean): boolean {
  return unlocked || choice === UNTIL_LIGHTS_OUT || choice === 0
}

/** The timer choice in force: a locked length falls back to the end of the sleep time. */
export function allowedTimer(choice: number, unlocked: boolean): number {
  return canUseTimer(choice, unlocked) ? choice : UNTIL_LIGHTS_OUT
}

/** Help me pick a sound's timer: half an hour, the first time. */
export const PICK_TIMER_DEFAULT = 30
/** Its choices: lengths up to an hour and a half, then 0, playing until they stop it. */
export const PICK_TIMERS: readonly number[] = [15, 30, 45, 60, 75, 90, 0]

/**
 * The pick's timer in force: what they chose last, if it's still a choice
 * (an older "until the end of the sleep time" isn't). The lengths are
 * Premium, as every set length is, so the free plan plays until they stop it.
 */
export function pickTimerFor(saved: number, unlocked: boolean): number {
  if (!unlocked) return 0
  return PICK_TIMERS.includes(saved) ? saved : PICK_TIMER_DEFAULT
}

/** Free users set their bedtime; the give or take around it (default 30 minutes) is Inverna Premium. */
/** A nap's alarm is Premium. */
export function canUseAlarms(unlocked: boolean): boolean {
  return unlocked
}

export function canChangeGiveOrTake(unlocked: boolean): boolean {
  return unlocked
}

/** Tonight's sound, ready to play: a preset, or one of their own sounds. */
export type TonightsSound = { presetId: string; saved: null } | { presetId: null; saved: CustomSound }

/**
 * Tonight's sound (settings' `sessionPreset`) holds a preset's id or the id of
 * one of their own sounds. It plays as their sound while that's theirs to use;
 * otherwise as the preset, or the default rain when the preset is locked or
 * their sound is gone.
 */
export function tonightsSound(id: string | null | undefined, sounds: readonly CustomSound[], unlocked: boolean): TonightsSound {
  const own = id ? sounds.find((sound) => sound.id === id) : undefined
  if (own && canUseSavedSound(own.id, sounds, unlocked)) return { presetId: null, saved: own }
  return { presetId: fallbackFreePreset(id, unlocked), saved: null }
}
