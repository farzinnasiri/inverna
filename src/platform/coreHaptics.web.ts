import type { CoreHapticsAdapter } from './coreHaptics'

/** Web has no Core Haptics; onboarding automatically falls back to the standard haptic phrases. */
export const deviceCoreHaptics: CoreHapticsAdapter = {
  isAvailable: false,
  playHeartbeat() {},
  startGrit() {},
  updateGrit() {},
  stopGrit() {},
  playSlowingHeartbeat() {},
  playWarmSwell() {},
  playExhale() {},
  stopAll() {},
}
