/**
 * Pure, deterministic state & curves for onboarding:
 * - Evening light arc (warmth + dim) across onboarding pages
 * - Slowing heartbeat intervals (72 → 54 BPM)
 */

export type OnboardingPage = 'intro' | 'sink' | 'bedtime' | 'mind' | 'habits' | 'night'

export interface LightArcTarget {
  warmth: number
  dim: number
}

/**
 * One continuous evening light arc across onboarding: neutral on intro, warm
 * from the way down into the first question, then a shade deeper per question, and deepest on the last page; Play then eases back to their real
 * night light. It stays gentle: past about 0.6 warmth the multiply layer turns
 * glass muddy and white text tan, and onboarding is read at any hour.
 */
export function onboardingLightArc(page: OnboardingPage, subStep = 0): LightArcTarget {
  switch (page) {
    case 'intro':
      return { warmth: 0, dim: 0 }
    // Sinking into the deep warms it to where the questions are, so the first one doesn't change the light.
    case 'sink':
    case 'bedtime':
      return { warmth: 0.42, dim: 0.05 }
    case 'mind':
      return { warmth: 0.45, dim: 0.06 }
    case 'habits':
      return { warmth: 0.48, dim: 0.08 }
    case 'night': {
      // Their sound first, then the light beat, where the warming and dimming is the point; it stays for the rest.
      if (subStep <= 0) return { warmth: 0.5, dim: 0.09 }
      return { warmth: 0.6, dim: 0.18 }
    }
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
