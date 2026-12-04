import { afterEach, describe, expect, it, vi } from 'vitest'
import { useOnboardingOverlay } from './arrival'

vi.mock('@/ui/state/settings', () => ({ useSettings: { getState: () => ({ onboarded: true }) } }))

afterEach(() => {
  vi.useRealTimers()
})

describe('onboarding handoff', () => {
  // The release was one of Onboarding's own timers, and Onboarding unmounts as
  // the handoff finishes, cancelling it: "See you tonight" stayed on Play for good.
  it('lets "See you tonight" go after Onboarding is gone', () => {
    vi.useFakeTimers()
    const overlay = useOnboardingOverlay.getState()
    overlay.beginHandoff(true)
    overlay.finishHandoff(2250)
    expect(useOnboardingOverlay.getState()).toMatchObject({ phase: 'idle', holdHeroPhrase: true })
    vi.advanceTimersByTime(2250)
    expect(useOnboardingOverlay.getState().holdHeroPhrase).toBe(false)
  })
})
