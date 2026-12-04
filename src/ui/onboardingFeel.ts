import { slowingHeartbeatSchedule } from '@/core/onboarding'
import { coreHaptics } from '@/platform'
import { useSettings } from '@/ui/state/settings'
import { feel, type HapticIntent } from './feel'

/**
 * The welcome's own haptics: the one deliberate exception to the five-event
 * rule (docs/DESIGN.md, Haptics). Only the welcome arc and the breath into Play
 * use these; every question page follows the five-event rule.
 *
 * Uses Apple's Core Haptics (`modules/inverna-core-haptics`) when available on
 * iPhone for continuous textures (slowing heartbeat,
 * thermal swell, long exhale), and falls back cleanly to timed phrases of the
 * five standard events otherwise. Settings → Haptics turns all of it off.
 */
export type OnboardingMoment = 'clockBeat' | 'reveal' | 'warm' | 'exhale' | 'sink'

/** [ms from start, event]. Gaps respect the haptic gate (core/hapticGate). */
const PHRASES: Record<OnboardingMoment, readonly (readonly [number, HapticIntent])[]> = {
  // Soft lub-dub heartbeat.
  clockBeat: [
    [0, 'settle'],
    [175, 'reward'],
  ],
  // One line arriving.
  reveal: [[0, 'settle']],
  // A slow swell as the light warms.
  warm: [
    [0, 'tick'],
    [220, 'tick'],
    [440, 'settle'],
    [700, 'settle'],
    [1000, 'reward'],
  ],
  // A breath let out: strongest first, then softer and further apart.
  exhale: [
    [0, 'commit'],
    [200, 'reward'],
    [480, 'settle'],
    [860, 'tick'],
  ],
  // Going under the water: one deep thud, then quiet.
  sink: [[0, 'commit']],
}

const hapticsOn = () => useSettings.getState().haptics

/** Plays a moment; the returned function stops what's left of it (leaving the page). */
export function feelMoment(moment: OnboardingMoment): () => void {
  if (!hapticsOn()) return () => {}

  if (coreHaptics.isAvailable) {
    if (moment === 'clockBeat') {
      coreHaptics.playHeartbeat(0.55, 0.24)
      return () => coreHaptics.stopAll()
    }
    if (moment === 'warm') {
      coreHaptics.playWarmSwell(2100)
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

/**
 * Plays a slowing heartbeat (72 → 54 BPM) under the thumb, firing `onBeat`
 * in sync with every beat so the calmed line can pulse visually in lockstep.
 * Returns a cancel function.
 */
export function feelSlowingHeartbeat(
  opts: { startBpm?: number; endBpm?: number; beats?: number; onBeat?: (index: number, intervalMs: number) => void } = {},
): () => void {
  const startBpm = opts.startBpm ?? 72
  const endBpm = opts.endBpm ?? 54
  const beats = opts.beats ?? 6
  const schedule = slowingHeartbeatSchedule(beats, startBpm, endBpm)
  const timers: ReturnType<typeof setTimeout>[] = []

  const canHaptic = hapticsOn()
  const useNative = canHaptic && coreHaptics.isAvailable
  if (useNative) {
    coreHaptics.playSlowingHeartbeat(startBpm, endBpm, beats)
  }

  schedule.forEach((step, idx) => {
    timers.push(
      setTimeout(() => {
        opts.onBeat?.(idx, step.intervalMs)
        if (!useNative && hapticsOn()) {
          // Lub-dub fallback using the standard vocabulary.
          feel(idx < 2 ? 'reward' : 'settle')
          timers.push(
            setTimeout(() => {
              if (hapticsOn()) feel(idx < 3 ? 'settle' : 'tick')
            }, 175),
          )
        }
      }, step.atMs),
    )
  })

  return () => {
    timers.forEach(clearTimeout)
    if (useNative) coreHaptics.stopAll()
  }
}
