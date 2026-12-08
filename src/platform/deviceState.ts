/**
 * What the phone asks of the app right now, read from iOS (modules/inverna-device-state):
 * Low Power Mode, how hot it's running, and which iPhone it is.
 *
 * Apple's energy guidance: in Low Power Mode, dial back animation; at a
 * serious or critical thermal state, cut screen updates and animation. Charging
 * (wired or wireless) isn't a reason by itself; the heat it makes shows up in
 * the thermal state. And the oldest iPhones we support (X to 11) get the same
 * lighter scene all the time.
 *
 * `easeScene` is the one answer the rest of the app uses: true means the
 * moving scene steps half as often. Everything still moves; it just costs less.
 */
import { useSyncExternalStore } from 'react'
import { Platform } from 'react-native'
import { requireOptionalNativeModule } from 'expo'

export type Thermal = 'nominal' | 'fair' | 'serious' | 'critical'
export interface DeviceState {
  lowPower: boolean
  thermal: Thermal
  /** "iPhone17,3"; empty where unknown. */
  model: string
}

interface NativeDeviceState {
  read(): DeviceState
  addListener(event: 'onChange', fn: (s: DeviceState) => void): { remove(): void }
}

const CALM: DeviceState = { lowPower: false, thermal: 'nominal', model: '' }

function loadNative(): NativeDeviceState | null {
  if (Platform.OS !== 'ios') return null
  try {
    return requireOptionalNativeModule<NativeDeviceState>('InvernaDeviceState')
  } catch {
    return null
  }
}

const native = loadNative()

function readNow(): DeviceState {
  try {
    return native ? { ...CALM, ...native.read() } : CALM
  } catch {
    return CALM
  }
}

let state: DeviceState = readNow()
const listeners = new Set<() => void>()
let sub: { remove(): void } | null = null

function subscribe(l: () => void): () => void {
  listeners.add(l)
  if (!sub && native) {
    try {
      sub = native.addListener('onChange', (next) => {
        state = { ...CALM, ...next }
        listeners.forEach((fn) => fn())
      })
      // Anything that changed before we started listening.
      state = readNow()
    } catch {
      sub = null
    }
  }
  return () => {
    listeners.delete(l)
    if (listeners.size === 0 && sub) {
      sub.remove()
      sub = null
    }
  }
}

/**
 * iPhone X, XS, XR and 11 (A11 to A13): "iPhone10,x" to "iPhone12,x".
 * Newer ones are fast enough for the full scene.
 */
export function olderIPhone(model: string): boolean {
  const m = /^iPhone(\d+),/.exec(model)
  return m !== null && Number(m[1]) <= 12
}

/** The scene steps half as often: Low Power Mode, running hot, or an older iPhone. */
export function easeScene(s: DeviceState): boolean {
  return s.lowPower || s.thermal === 'serious' || s.thermal === 'critical' || olderIPhone(s.model)
}

export function getDeviceState(): DeviceState {
  return state
}

export function useDeviceState(): DeviceState {
  return useSyncExternalStore(subscribe, getDeviceState, getDeviceState)
}

export function useEaseScene(): boolean {
  return easeScene(useDeviceState())
}

/** Outside React (the ambient clock): called with the current answer, then on every change. */
export function watchEaseScene(fn: (ease: boolean) => void): () => void {
  let last = easeScene(state)
  fn(last)
  return subscribe(() => {
    const next = easeScene(state)
    if (next !== last) {
      last = next
      fn(next)
    }
  })
}
