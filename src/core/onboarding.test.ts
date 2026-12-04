import { describe, expect, it } from 'vitest'
import { blendLightPreview, onboardingLightArc, slowingHeartbeatSchedule } from './onboarding'

describe('onboarding core', () => {
  // Replaying onboarding at night, the questions came up warm and dim before
  // they'd touched the night light: the screen is theirs until the dial.
  it('leaves the screen as they have it until the dial, then shows the night on the light beat', () => {
    for (const page of ['intro', 'ready', 'bedtime', 'mind', 'habits'] as const) expect(onboardingLightArc(page)).toEqual({ warmth: 0, dim: 0 })
    // Skipped the dial: still neutral through their sound and the recap.
    for (const page of ['sound', 'extras', 'recap'] as const) expect(onboardingLightArc(page)).toEqual({ warmth: 0, dim: 0 })
    expect(onboardingLightArc('night', 0)).toEqual({ warmth: 0, dim: 0 })
    const lightBeat = onboardingLightArc('night', 1)
    expect(lightBeat.warmth).toBeGreaterThan(0)
    expect(lightBeat.dim).toBeGreaterThan(0)
    // Deeper than this, the multiply layer turns the glass muddy and white text tan.
    expect(lightBeat.warmth).toBeLessThanOrEqual(0.6)
    expect(lightBeat.dim).toBeLessThanOrEqual(0.2)
  })

  it('shows what they turn on the dial, and keeps it theirs to the end once set', () => {
    const mine = { warmth: 0.93, dim: 0.38 }
    for (const page of ['warmth', 'brightness', 'sound', 'extras', 'recap'] as const) expect(onboardingLightArc(page, 0, mine)).toEqual(mine)
    expect(onboardingLightArc('night', 1, mine)).toEqual(mine)
    // Back on a question before the dial, the screen is theirs again.
    expect(onboardingLightArc('habits', 0, mine)).toEqual(onboardingLightArc('habits'))
  })

  it('prevents late-night adaptive dimming from drowning onboarding intro on frame zero', () => {
    const lateNightReal = { warmth: 0.85, dim: 0.5 }
    const intro = onboardingLightArc('intro')
    const nightEnd = onboardingLightArc('night', 1)

    // Full ownership during onboarding: intro stays crisp neutral even at 1 AM.
    expect(blendLightPreview(lateNightReal, intro, 1)).toEqual({ warmth: 0, dim: 0 })
    // Mid-handoff: blends smoothly from onboarding's candlelight toward the real night light.
    const mid = blendLightPreview(lateNightReal, nightEnd, 0.5)
    expect(mid.warmth).toBeCloseTo((lateNightReal.warmth + nightEnd.warmth) / 2)
    expect(mid.dim).toBeCloseTo((lateNightReal.dim + nightEnd.dim) / 2)
    // Ownership released (normal app): real night light wins.
    expect(blendLightPreview(lateNightReal, { warmth: 0, dim: 0 }, 0)).toEqual(lateNightReal)
    // Released after the handoff, the preview still holds onboarding's candlelight; the real light alone shows.
    const daytimeReal = { warmth: 0, dim: 0 }
    expect(blendLightPreview(daytimeReal, nightEnd, 0)).toEqual(daytimeReal)
    // And the release is continuous: nearly released is nearly the real light.
    expect(blendLightPreview(daytimeReal, nightEnd, 0.001).warmth).toBeCloseTo(0, 2)
  })

  it('slows the heartbeat monotonically from 72 BPM to 54 BPM', () => {
    const beats = slowingHeartbeatSchedule(6, 72, 54)
    expect(beats).toHaveLength(6)
    expect(beats[0]!.bpm).toBe(72)
    expect(beats[beats.length - 1]!.bpm).toBe(54)
    for (let i = 1; i < beats.length; i++) {
      expect(beats[i]!.intervalMs).toBeGreaterThan(beats[i - 1]!.intervalMs)
      expect(beats[i]!.atMs).toBeGreaterThan(beats[i - 1]!.atMs)
    }
  })
})
