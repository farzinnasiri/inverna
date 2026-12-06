/**
 * Hints: the controls that don't explain themselves, shown at the moment
 * they're useful, one lit and the rest of the screen dimmed. "Get ready for
 * bed" on Play in the evening, a game's moon, and a puzzle's Hint button when
 * they seem stuck (core/stuck). Pure: no React, no I/O.
 *
 * A hint stops for good once they use the control. Otherwise it comes at most
 * once a night and on three nights in all: seen and passed by that often is
 * an answer, and asking again would nag.
 */

export type HintId = 'windDown' | 'moon' | 'gameHint'
export const HINT_IDS: readonly HintId[] = ['windDown', 'moon', 'gameHint']

export interface HintState {
  /** nightKey()s of the nights it was shown, oldest first. */
  nights: string[]
  /** They've used the control: never again. */
  used: boolean
}

export const HINT_NIGHTS = 3

export const NO_HINT: HintState = { nights: [], used: false }

export function isHintState(v: unknown): v is HintState {
  if (typeof v !== 'object' || v === null) return false
  const h = v as Record<string, unknown>
  return Array.isArray(h.nights) && h.nights.every((n) => typeof n === 'string') && typeof h.used === 'boolean'
}

export function hintDue(state: HintState | undefined, night: string): boolean {
  const s = state ?? NO_HINT
  return !s.used && s.nights.length < HINT_NIGHTS && !s.nights.includes(night)
}

export function hintShown(state: HintState | undefined, night: string): HintState {
  const s = state ?? NO_HINT
  return s.nights.includes(night) ? s : { ...s, nights: [...s.nights, night] }
}

export function hintUsed(state: HintState | undefined): HintState {
  return { ...(state ?? NO_HINT), used: true }
}
