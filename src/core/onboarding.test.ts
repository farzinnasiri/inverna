import { describe, expect, it } from 'vitest'
import { blendLightPreview, onboardingLightArc, type OnboardingPage } from './onboarding'

describe('onboarding light arc', () => {
  it('stays neutral until the dial pages, honors user calibration, and warms on the finale light beat', () => {
    const beforeDials: OnboardingPage[] = ['intro', 'ready', 'bedtime', 'mind', 'habits']
    for (const page of beforeDials) {
      expect(onboardingLightArc(page, 0, { warmth: 0.5, dim: 0.2 })).toEqual({ warmth: 0, dim: 0 })
    }
    expect(onboardingLightArc('brightness', 0, { warmth: 0, dim: 0.32 })).toEqual({ warmth: 0, dim: 0.32 })
    expect(onboardingLightArc('warmth', 0, { warmth: 0.65, dim: 0.32 })).toEqual({ warmth: 0.65, dim: 0.32 })
    expect(onboardingLightArc('night', 0, { warmth: 0.65, dim: 0.32 })).toEqual({ warmth: 0.65, dim: 0.32 })
    expect(onboardingLightArc('night', 0, null)).toEqual({ warmth: 0, dim: 0 })
    expect(onboardingLightArc('night', 1, null).warmth).toBeGreaterThan(0.5)
  })

  it('blends light preview smoothly back to the real filter', () => {
    const real = { warmth: 0.2, dim: 0.1 }
    const preview = { warmth: 0.8, dim: 0.5 }
    expect(blendLightPreview(real, preview, 1)).toEqual(preview)
    expect(blendLightPreview(real, preview, 0)).toEqual(real)
    const mid = blendLightPreview(real, preview, 0.5)
    expect(mid.warmth).toBeCloseTo(0.5, 6)
    expect(mid.dim).toBeCloseTo(0.3, 6)
  })
})
