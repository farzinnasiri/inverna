import { describe, expect, it } from 'vitest'
import { launchPaywallDue } from './launchPaywall'

const at = (d: number, h: number) => new Date(2026, 11, d, h, 0)

describe('launchPaywallDue', () => {
  it('opens on a first launch', () => {
    expect(launchPaywallDue({ lastShownAt: null, declines: 0 }, at(2, 21))).toBe(true)
  })

  it('opens at most once a night, counting after midnight as the same night', () => {
    // Prevents the nag of a paywall on every cold start.
    const shown = at(2, 22).getTime()
    expect(launchPaywallDue({ lastShownAt: shown, declines: 1 }, at(2, 23))).toBe(false)
    expect(launchPaywallDue({ lastShownAt: shown, declines: 1 }, at(3, 1))).toBe(false)
    expect(launchPaywallDue({ lastShownAt: shown, declines: 1 }, at(3, 21))).toBe(true)
  })

  it('never opens by itself again after a second "Not now"', () => {
    expect(launchPaywallDue({ lastShownAt: at(1, 22).getTime(), declines: 2 }, at(9, 21))).toBe(false)
  })
})
