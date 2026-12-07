import { coreHaptics } from '@/platform'
import { useSettings } from '@/ui/state/settings'
import { feel, type HapticIntent } from './feel'

/**
 * The welcome's own haptics: the one deliberate exception to the five-event
 * rule (docs/DESIGN.md, Haptics). Only the welcome arc and the breath into Play
 * use these; every question page follows the five-event rule.
 */
export type OnboardingMoment = 'clockBeat' | 'reveal' | 'exhale'

/** [ms from start, event]. Gaps respect the haptic gate (core/hapticGate). */
const PHRASES: Record<OnboardingMoment, readonly (readonly [number, HapticIntent])[]> = {
  clockBeat: [[0, 'settle'], [175, 'reward']],
  reveal: [[0, 'settle']],
  exhale: [[0, 'commit'], [200, 'reward'], [480, 'settle'], [860, 'tick']],
}

/** Plays a moment; the returned function stops what's left of it (leaving the page). */
export function feelMoment(moment: OnboardingMoment): () => void {
  if (!useSettings.getState().haptics) return () => {}

  if (coreHaptics.isAvailable) {
    if (moment === 'clockBeat') {
      coreHaptics.playHeartbeat(0.55, 0.24)
      return () => coreHaptics.stopAll()
    }
    if (moment === 'exhale') {
      coreHaptics.playExhale(2100)
      return () => coreHaptics.stopAll()
    }
  }

  const timers = PHRASES[moment].map(([at, intent]) => setTimeout(() => feel(intent), at))
  return () => timers.forEach(clearTimeout)
}
