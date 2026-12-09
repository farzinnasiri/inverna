/**
 * The phone's own volume (modules/inverna-volume, iOS only), for onboarding's
 * "turn it up a little" line and its slider. Null where it isn't there: the
 * web, Android, and a build made before the module was added.
 */
import { Platform } from 'react-native'
import { requireOptionalNativeModule } from 'expo'

interface NativeVolume {
  get(): number
  set(value: number): Promise<void>
  release(): Promise<void>
  addListener(event: 'onVolume', cb: (e: { volume: number }) => void): { remove(): void }
}

function loadNative(): NativeVolume | null {
  if (Platform.OS !== 'ios') return null
  try {
    return requireOptionalNativeModule<NativeVolume>('InvernaVolume')
  } catch {
    return null
  }
}

const native = loadNative()

export interface PhoneVolume {
  /** 0..1, or null when it can't be read. */
  get(): number | null
  /** Moves the phone's volume, as the side buttons do. */
  set(value: number): void
  /** Every change, from the slider, the side buttons or Control Center. Returns the unsubscribe. */
  watch(cb: (volume: number) => void): () => void
  /** Done with the slider: iOS shows its own volume pop-up again. */
  release(): void
}

export const phoneVolume: PhoneVolume | null = native
  ? {
      get() {
        try {
          const v = native.get()
          return Number.isFinite(v) ? v : null
        } catch {
          return null
        }
      },
      set(value) {
        void native.set(value).catch(() => {})
      },
      watch(cb) {
        const sub = native.addListener('onVolume', (e) => cb(e.volume))
        return () => sub.remove()
      },
      release() {
        void native.release().catch(() => {})
      },
    }
  : null
