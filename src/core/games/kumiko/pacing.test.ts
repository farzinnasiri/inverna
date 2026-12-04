import { describe, expect, it } from 'vitest'
import {
  contextSleepPrior,
  createPacing,
  DEFAULT_NIGHT_CONTEXT,
  initialChallenge,
  kumikoKinetics,
  recordKnotClosed,
  recordTap,
  sleepReading,
} from './pacing'
import type { KumikoNightContext } from './types'

describe('Kumiko night-aware pacing and drowsiness sensing', () => {
  it('starts brisker for wide-awake / overthinking nights and gentler for sleepy / past-bedtime nights', () => {
    const wired: KumikoNightContext = {
      ...DEFAULT_NIGHT_CONTEXT,
      calm: 0.1,
      eveningKind: 'evening',
      tonightNow: 'overthinking',
      tonightIntent: 'focus',
      profileMind: 0.85,
      profileHabits: ['short_video'],
    }
    const drowsy: KumikoNightContext = {
      ...DEFAULT_NIGHT_CONTEXT,
      calm: 0.75,
      eveningKind: 'past',
      tonightNow: 'sleepy',
      tonightDay: 'exhausting',
      tonightIntent: 'melt',
    }

    expect(contextSleepPrior(drowsy)).toBeGreaterThan(contextSleepPrior(wired) + 0.3)
    expect(initialChallenge(wired)).toBeGreaterThan(initialChallenge(drowsy) + 0.25)
  })

  it('detects sustained tap slowdown and overshoot against the player’s own baseline, and hands the sleep prompt a reading', () => {
    const ctx: KumikoNightContext = {
      ...DEFAULT_NIGHT_CONTEXT,
      calm: 0.45,
      eveningKind: 'winding',
      windowProgress: 0.7,
      tonightNow: 'worn_out',
    }
    let p = createPacing(ctx)
    let t = 1_000

    // Establish a brisk ~360ms personal baseline with clean taps.
    for (let i = 0; i < 7; i++) {
      t += 360
      p = recordTap(p, t, false, ctx, 1)
    }
    expect(p.baselineTapMs).toBeGreaterThan(250)
    expect(p.baselineTapMs).toBeLessThan(500)
    const alertSleepy = p.sleepySignal
    // Brisk play tells the sleep prompt nothing, even on a worn-out evening (the prompt counts the evening itself).
    expect(sleepReading(p)).toBeLessThan(0.2)

    // Now simulate drifting off: 950ms+ sluggish taps with overshoots and long gaps between knots.
    t = 46_000
    for (let knot = 1; knot <= 4; knot++) {
      for (let i = 0; i < 4; i++) {
        t += 1_050
        p = recordTap(p, t, i % 2 === 0, ctx, knot)
      }
      t += 11_000
      p = recordKnotClosed(p, t, ctx, knot)
    }

    expect(p.sleepySignal).toBeGreaterThan(alertSleepy + 0.25)
    expect(p.sleepySignal).toBeGreaterThanOrEqual(0.68)
    expect(sleepReading(p)).toBeGreaterThan(0.6)
    expect(kumikoKinetics(p, ctx.calm).gentleCrests).toBe(true)
    expect(kumikoKinetics(p, ctx.calm).rotateMs).toBeGreaterThan(330)
  })

})
