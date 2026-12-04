import { describe, expect, it } from 'vitest'
import { onboardingLightArc, slowingHeartbeatSchedule } from './onboarding'

describe('onboarding core', () => {
  it('deepens warmth and dimming page by page until lights out on night', () => {
    const intro = onboardingLightArc('intro')
    const bedtime = onboardingLightArc('bedtime')
    const mind = onboardingLightArc('mind')
    const habits = onboardingLightArc('habits')
    const nightEnd = onboardingLightArc('night', 2)

    expect(intro).toEqual({ warmth: 0, dim: 0 })
    expect(bedtime.warmth).toBeGreaterThan(intro.warmth)
    expect(mind.warmth).toBeGreaterThan(bedtime.warmth)
    expect(habits.warmth).toBeGreaterThan(mind.warmth)
    expect(nightEnd.warmth).toBeGreaterThan(habits.warmth)
    expect(nightEnd.dim).toBeGreaterThan(habits.dim)
    // Deeper than this, the multiply layer turns the glass muddy and white text tan.
    expect(nightEnd.warmth).toBeLessThanOrEqual(0.6)
    expect(nightEnd.dim).toBeLessThanOrEqual(0.2)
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
