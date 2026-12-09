/**
 * Pure, deterministic state & curves for onboarding:
 * - Onboarding's screen light (warmth + dim) page by page
 * - Blending onboarding's light preview with the app's real night light
 * - Slowing heartbeat intervals (72 → 54 BPM)
 */

/**
 * `ready` and `recap` are the bridges into and out of the questions.
 * `brightness` and `warmth` are the night light's two dials, a page each,
 * after `lightAsk` (somewhere dark, or skip them); all three only in the
 * evening or at night;
 * `sound` is the sounds Inverna picked them, to change, `noise` how much soft
 * noise under them and `music` how much soft chords (or piano), a page each. `yourSound` shows them the sound that was made for
 * them, before the finale.
 */
export type OnboardingPage =
  | 'intro'
  | 'ready'
  | 'bedtime'
  | 'mind'
  | 'habits'
  | 'lightAsk'
  | 'brightness'
  | 'warmth'
  | 'sound'
  | 'noise'
  | 'music'
  | 'recap'
  | 'yourSound'
  | 'night'

/** After the night light's dials: the app's own light, as it will be in Play. */
const AFTER_DIALS: readonly OnboardingPage[] = ['sound', 'noise', 'music', 'recap', 'yourSound', 'night']

export interface LightArcTarget {
  warmth: number
  dim: number
}

/** Onboarding's light, and how much of the screen it owns (1: all of it; 0: the app's real light shows). */
export interface OnboardingLight extends LightArcTarget {
  ownership: number
}

/** Inverna's own night, for the finale's light beat when they kept no dial. */
const FINALE_NIGHT: LightArcTarget = { warmth: 0.58, dim: 0.14 }

/**
 * Onboarding's screen light. Until the night light's dials the screen is theirs,
 * as bright and as white as they keep it: no warmth, no dimming, whatever the
 * hour. On the dials it shows what they turn (`mine`): that's their screen at
 * night. After the dials it's the app's real light (ownership 0): the same
 * adaptive light as Play, for this hour and this room, with what they just set.
 * A night look kept on screen through the rest of the pages was far too dark
 * and warm in a lit room in the afternoon. The finale's light beat shows their
 * night once more, on purpose, then hands back. It stays gentle: past about
 * 0.6 warmth the multiply layer turns glass muddy and ink tan.
 */
export function onboardingLight(page: OnboardingPage, subStep = 0, mine: LightArcTarget | null = null): OnboardingLight {
  if (page === 'brightness' || page === 'warmth') return { ...(mine ?? { warmth: 0, dim: 0 }), ownership: 1 }
  if (page === 'night' && subStep >= 1) return { ...(mine ?? FINALE_NIGHT), ownership: 1 }
  if (AFTER_DIALS.includes(page)) return { warmth: 0, dim: 0, ownership: 0 }
  return { warmth: 0, dim: 0, ownership: 1 }
}

/**
 * Blends the app's real night light (`real`) with onboarding's light arc (`preview`).
 *
 * When `ownership` is 1 (onboarding active), onboarding owns the screen light
 * completely so opening the app at 1 AM still starts neutral on the intro and
 * visibly warms across the arc instead of drowning in sepia from frame zero.
 * During the handoff into Play, `ownership` eases 1 → 0 so the screen glides
 * seamlessly into the user's real adaptive or manual night light.
 */
export function blendLightPreview(
  real: LightArcTarget,
  preview: LightArcTarget,
  ownership: number,
): LightArcTarget {
  const k = Math.min(1, Math.max(0, ownership))
  // Released, the real light is the whole of it: the preview keeps its last values after the
  // handoff, and holding on to them would leave Play at onboarding's candlelight until a relaunch.
  if (k <= 0) return real
  return {
    warmth: real.warmth + (preview.warmth - real.warmth) * k,
    dim: real.dim + (preview.dim - real.dim) * k,
  }
}
