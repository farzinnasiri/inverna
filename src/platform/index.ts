/**
 * Universal Expo platform seam (iOS, Android, Web).
 * Storage, sound, haptics, and notifications all resolve cleanly per platform.
 */
import { installKeyValueStore } from '@/core/storage'
import type { SoundEngine } from '@/core/sound/engine'
import { deviceStorage } from './storage'
import { deviceHaptics, type HapticsAdapter } from './haptics'
import { deviceCoreHaptics, type CoreHapticsAdapter } from './coreHaptics'
import { createPlatformSoundEngine } from './sound'
import { clearReminders, onReminderOpened, planReminders, quietRemindersInApp, reminderPermission } from './notifications'
import { alarmKind, alarmPermission, allowAlarms, clearAlarms, clearWakeAlarm, setNapAlarm } from './alarms'
import { Platform } from 'react-native'
import Constants from 'expo-constants'
import { createStore } from './store'
import type { Store } from './store.types'

let booted = false

export function bootPlatform(): void {
  if (booted) return
  booted = true
  installKeyValueStore(deviceStorage())
  quietRemindersInApp()
}

export const sound: SoundEngine = createPlatformSoundEngine()
export const haptics: HapticsAdapter = deviceHaptics
export const coreHaptics: CoreHapticsAdapter = deviceCoreHaptics
export const notifications = {
  planReminders,
  reminderPermission,
  clearReminders,
  onReminderOpened,
}
/** A nap's alarm: a real alarm from iOS 26, a notification before. */
export const alarms = {
  kind: alarmKind,
  permission: alarmPermission,
  allow: allowAlarms,
  clearWake: clearWakeAlarm,
  setNap: setNapAlarm,
  clear: clearAlarms,
}
export type { AlarmKind, AlarmPermission, AlarmResult, AlarmWords } from './alarms'

const extra = (Constants.expoConfig?.extra ?? {}) as { variant?: string; unlockProductId?: string }
/** Inverna Dev and Inverna Internal have no App Store product, so they skip StoreKit; Inverna (TestFlight sandbox and the App Store) enforces real StoreKit 2. */
export const skipPaywall = extra.variant === 'development' || extra.variant === 'internal' || Platform.OS === 'web'
/** Dev, Internal and Web builds expose a local-only "Preview free tier" switch for testing locks & paywall without paying. Never enabled in Inverna. */
export const canPreviewFreeTier = skipPaywall
export const store: Store = createStore(extra.unlockProductId ?? 'com.oooflabs.inverna.unlock')
