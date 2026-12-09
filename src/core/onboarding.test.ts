import { describe, expect, it } from 'vitest'
import { blendLightPreview, onboardingLight, type OnboardingPage } from './onboarding'

describe('onboarding light arc', () => {
  it('stays neutral until the dials, shows the dials, then hands over to the real light', () => {
    const beforeDials: OnboardingPage[] = ['intro', 'ready', 'bedtime', 'mind', 'habits']
    for (const page of beforeDials) {
      expect(onboardingLight(page, 0, { warmth: 0.5, dim: 0.2 })).toEqual({ warmth: 0, dim: 0, ownership: 1 })
    }
    expect(onboardingLight('brightness', 0, { warmth: 0, dim: 0.32 })).toEqual({ warmth: 0, dim: 0.32, ownership: 1 })
    expect(onboardingLight('warmth', 0, { warmth: 0.65, dim: 0.32 })).toEqual({ warmth: 0.65, dim: 0.32, ownership: 1 })
    // After the dials, a night look never stays on screen: the app's own adaptive light shows.
    const afterDials: OnboardingPage[] = ['sound', 'noise', 'music', 'recap', 'yourSound']
    for (const page of afterDials) expect(onboardingLight(page, 0, { warmth: 0.65, dim: 0.32 }).ownership).toBe(0)
    expect(onboardingLight('night', 0, { warmth: 0.65, dim: 0.32 }).ownership).toBe(0)
    // The finale's light beat shows their night, or Inverna's.
    expect(onboardingLight('night', 1, { warmth: 0.65, dim: 0.32 })).toEqual({ warmth: 0.65, dim: 0.32, ownership: 1 })
    expect(onboardingLight('night', 1, null).warmth).toBeGreaterThan(0.5)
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
