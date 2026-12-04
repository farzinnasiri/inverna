/**
 * Pure, deterministic state & curves for onboarding:
 * - Evening light arc (warmth + dim) across onboarding pages
 * - Blending onboarding's light preview with the app's real night light
 * - Slowing heartbeat intervals (72 → 54 BPM)
 */

/** `ready` and `recap` are the bridges into and out of the three questions. */
export type OnboardingPage = 'intro' | 'ready' | 'bedtime' | 'mind' | 'habits' | 'recap' | 'night'

export interface LightArcTarget {
  warmth: number
  dim: number
}

/**
 * One continuous evening light arc across onboarding: neutral on intro so the
 * opening reads crisp at any hour, warming gently through the three questions,
 * and blooming to candlelight on the light beat of the finale. It stays gentle:
 * past about 0.6 warmth the multiply layer turns glass muddy and ink tan.
 */
export function onboardingLightArc(page: OnboardingPage, subStep = 0): LightArcTarget {
  switch (page) {
    case 'intro':
      return { warmth: 0, dim: 0 }
    // The first touch of warmth, as the questions are about to begin.
    case 'ready':
      return { warmth: 0.08, dim: 0.01 }
    case 'bedtime':
      return { warmth: 0.16, dim: 0.02 }
    case 'mind':
      return { warmth: 0.28, dim: 0.04 }
    case 'habits':
    case 'recap':
      return { warmth: 0.38, dim: 0.06 }
    case 'night': {
      // Their sound first, then the light beat, where the warming and dimming is the point; it stays for the rest.
      if (subStep <= 0) return { warmth: 0.38, dim: 0.06 }
      return { warmth: 0.58, dim: 0.14 }
    }
  }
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

/**
 * Computes timestamps (ms from 0) and inter-beat intervals (ms) for a heartbeat
 * slowing linearly in BPM from `startBpm` (default 72) to `endBpm` (default 54).
 */
export function slowingHeartbeatSchedule(
  beats = 6,
  startBpm = 72,
  endBpm = 54,
): readonly { atMs: number; intervalMs: number; bpm: number }[] {
  const count = Math.max(1, Math.floor(beats))
  const out: { atMs: number; intervalMs: number; bpm: number }[] = []
  let atMs = 0
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 1 : i / (count - 1)
    const bpm = startBpm + (endBpm - startBpm) * t
    const intervalMs = Math.round(60_000 / bpm)
    out.push({ atMs, intervalMs, bpm })
    atMs += intervalMs
  }
  return out
}
