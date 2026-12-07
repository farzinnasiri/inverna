import { Platform } from 'react-native'
import { requireOptionalNativeModule } from 'expo'

export interface CoreHapticsAdapter {
  /** True only on iOS devices where the native Core Haptics module is compiled in and supported. */
  readonly isAvailable: boolean
  playHeartbeat(intensity?: number, sharpness?: number): void
  playExhale(durationMs: number): void
  stopAll(): void
}

interface NativeCoreHapticsModule {
  isSupported(): boolean
  playHeartbeat(intensity: number, sharpness: number): void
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

const run = (fn: (m: NativeCoreHapticsModule) => void) => {
  if (!supported || !native) return
  try {
    fn(native)
  } catch {
    /* ignore */
  }
}

export const deviceCoreHaptics: CoreHapticsAdapter = {
  get isAvailable() {
    return supported
  },
  playHeartbeat: (intensity = 0.55, sharpness = 0.25) => run((m) => m.playHeartbeat(intensity, sharpness)),
  playExhale: (durationMs) => run((m) => m.playExhale(Math.max(0.3, durationMs / 1000))),
  stopAll: () => run((m) => m.stopAll()),
}
