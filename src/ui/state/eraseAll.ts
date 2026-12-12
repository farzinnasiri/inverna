import { create } from 'zustand'
import { clearAll } from '@/core/storage'
import { alarms, notifications } from '@/platform'
import { useOnboardingOverlay } from '@/ui/rn/arrival'
import { useHighScores } from './highscores'
import { useHints } from './hints'
import { resetLightPreview } from './lightPreview'
import { useNav } from './nav'
import { useSession } from './session'
import { useSettings } from './settings'
import { useSound } from './sound'
import { useUnlock } from './unlock'

/**
 * Bumped once on every "Erase all data" so mounted tab screens (e.g. Play's
 * nightly play-count snapshot or Sounds' local selection/debounced mix save)
 * drop stale in-memory state immediately instead of waiting for a relaunch.
 */
export const useEraseEpoch = create<{ epoch: number; bump: () => void }>()((set) => ({
  epoch: 0,
  bump: () => set((s) => ({ epoch: s.epoch + 1 })),
}))

/**
 * Forget everything on the phone and return to a clean first launch (Hard Rule #10).
 * Order matters:
 * 1. Cancel active visual/hint/modal state and reset session + highscores.
 * 2. Wipe every `inverna:*` KV key and reset `useSettings` BEFORE `useSound.reset()`,
 *    so sound's initial descent snapshot sees the default schedule rather than the old one.
 * 3. Cancel the alarms, then clear scheduled and delivered notifications AFTER `useSettings` is reset so the
 *    reactive reminder planner doesn't race with `{ delivered: false }`.
 * 4. Bump `useEraseEpoch` and re-enter onboarding.
 */
export async function eraseAllData(): Promise<void> {
  resetLightPreview()
  useNav.setState(useNav.getInitialState())
  useHints.getState().dismiss()
  useSession.getState().send({ type: 'reset' })
  useHighScores.getState().clearAll()

  clearAll()
  useSettings.setState(useSettings.getInitialState())
  useSound.getState().reset()
  // Dev & Web only (no-op in TestFlight and App Store): start again on the free tier.
  useUnlock.getState().setDevPreviewFree(true)

  // Alarms are on the phone too (AlarmKit keeps its own; the notification kind goes with the reminders).
  await alarms.clear()
  await notifications.clearReminders({ delivered: true })
  useEraseEpoch.getState().bump()
  useOnboardingOverlay.getState().beginOnboarding()
}
