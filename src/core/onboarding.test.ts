import { describe, expect, it } from 'vitest'
import { blendLightPreview, onboardingLightArc, slowingHeartbeatSchedule } from './onboarding'

describe('onboarding core', () => {
  it('deepens warmth and dimming page by page until lights out on night', () => {
    const intro = onboardingLightArc('intro')
    const ready = onboardingLightArc('ready')
    const bedtime = onboardingLightArc('bedtime')
    const mind = onboardingLightArc('mind')
    const habits = onboardingLightArc('habits')
    const recap = onboardingLightArc('recap')
    const nightEnd = onboardingLightArc('night', 2)

    expect(intro).toEqual({ warmth: 0, dim: 0 })
    expect(ready.warmth).toBeGreaterThan(intro.warmth)
    expect(bedtime.warmth).toBeGreaterThan(ready.warmth)
    expect(mind.warmth).toBeGreaterThan(bedtime.warmth)
    expect(habits.warmth).toBeGreaterThan(mind.warmth)
    // The recap holds the last question's light; the finale's light beat is the next step up.
    expect(recap).toEqual(habits)
    expect(nightEnd.warmth).toBeGreaterThan(recap.warmth)
    expect(nightEnd.dim).toBeGreaterThan(habits.dim)
    // Deeper than this, the multiply layer turns the glass muddy and white text tan.
    expect(nightEnd.warmth).toBeLessThanOrEqual(0.6)
    expect(nightEnd.dim).toBeLessThanOrEqual(0.2)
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
