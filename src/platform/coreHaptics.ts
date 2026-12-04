import { Platform } from 'react-native'
import { requireOptionalNativeModule } from 'expo'

export interface CoreHapticsAdapter {
  /** True only on iOS devices where the native Core Haptics module is compiled in and supported. */
  readonly isAvailable: boolean
  playHeartbeat(intensity?: number, sharpness?: number): void
  startGrit(): void
  updateGrit(roughness: number): void
  stopGrit(): void
  playSlowingHeartbeat(startBpm: number, endBpm: number, beats: number): void
  playWarmSwell(durationMs: number): void
  playExhale(durationMs: number): void
  stopAll(): void
}

interface NativeCoreHapticsModule {
  isSupported(): boolean
  playHeartbeat(intensity: number, sharpness: number): void
  startGrit(): void
  updateGrit(roughness: number): void
  stopGrit(): void
  playSlowingHeartbeat(startBpm: number, endBpm: number, beats: number): void
  playWarmSwell(durationSec: number): void
  playExhale(durationSec: number): void
  stopAll(): void
}

function loadNative(): NativeCoreHapticsModule | null {
  if (Platform.OS !== 'ios') return null
  try {
    return requireOptionalNativeModule<NativeCoreHapticsModule>('InvernaCoreHaptics')
  } catch {
    return null
  }
}

const native = loadNative()
const supported = (() => {
  if (!native) return false
  try {
    return Boolean(native.isSupported())
  } catch {
    return false
  }
})()

export const deviceCoreHaptics: CoreHapticsAdapter = {
  get isAvailable() {
    return supported
  },
  playHeartbeat(intensity = 0.55, sharpness = 0.25) {
    if (!supported || !native) return
    try {
      native.playHeartbeat(intensity, sharpness)
    } catch {
      /* ignore */
    }
  },
  startGrit() {
    if (!supported || !native) return
    try {
      native.startGrit()
    } catch {
      /* ignore */
    }
  },
  updateGrit(roughness: number) {
    if (!supported || !native) return
    try {
      native.updateGrit(Math.min(1, Math.max(0, roughness)))
    } catch {
      /* ignore */
    }
  },
  stopGrit() {
    if (!supported || !native) return
    try {
      native.stopGrit()
    } catch {
      /* ignore */
    }
  },
  playSlowingHeartbeat(startBpm: number, endBpm: number, beats: number) {
    if (!supported || !native) return
    try {
      native.playSlowingHeartbeat(startBpm, endBpm, beats)
    } catch {
      /* ignore */
    }
  },
  playWarmSwell(durationMs: number) {
    if (!supported || !native) return
    try {
      native.playWarmSwell(Math.max(0.2, durationMs / 1000))
    } catch {
      /* ignore */
    }
  },
  playExhale(durationMs: number) {
    if (!supported || !native) return
    try {
      native.playExhale(Math.max(0.3, durationMs / 1000))
    } catch {
      /* ignore */
    }
  },
  stopAll() {
    if (!supported || !native) return
    try {
      native.stopAll()
    } catch {
      /* ignore */
    }
  },
}
