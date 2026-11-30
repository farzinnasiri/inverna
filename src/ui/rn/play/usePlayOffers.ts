import { useEffect } from 'react'
import { Platform } from 'react-native'
import { useIsFocused } from 'expo-router'
import { useShallow } from 'zustand/react/shallow'
import { nameOfferDue } from '@/core/nameOffer'
import { reminderOfferDue } from '@/core/reminderOffer'
import { openWhenQuiet } from '@/ui/rn/promptGate'
import { useNav } from '@/ui/state/nav'
import { useSettings } from '@/ui/state/settings'

/**
 * Play's two quiet offers, never while anything else is open: now and then,
 * while reminders are off, a reminder (core/reminderOffer); on a later visit,
 * their first name (core/nameOffer), never on the night the reminder was
 * offered, and less and less often after "Not now".
 */
export function usePlayOffers(now: Date, sheetOpen: boolean): void {
  const playFocused = useIsFocused()
  const anySheetOpen = useNav((s) => s.checkIn || s.mixOpen || s.reminderOffer || s.nameOffer || s.paywall !== null) || sheetOpen
  const reminderOfferState = useSettings(
    useShallow((s) => ({
      reminders: s.reminders,
      onboarded: s.onboarded,
      onboardedNight: s.onboardedNight,
      lastOfferAt: s.reminderOfferAt,
      declines: s.reminderOfferDeclines,
      playedOnce: Object.values(s.plays).some((n) => (n ?? 0) > 0),
    })),
  )
  const offerDue = Platform.OS !== 'web' && reminderOfferDue(reminderOfferState, now)
  useEffect(() => {
    if (!playFocused || anySheetOpen || !offerDue) return
    return openWhenQuiet(() => {
      useSettings.getState().set({ reminderOfferAt: Date.now() })
      useNav.getState().setReminderOffer(true)
    }, 1500)
  }, [playFocused, anySheetOpen, offerDue])

  const nameOfferState = useSettings(
    useShallow((s) => ({
      userName: s.userName,
      onboarded: s.onboarded,
      onboardedNight: s.onboardedNight,
      lastOfferAt: s.nameOfferAt,
      declines: s.nameOfferDeclines,
      reminderOfferAt: s.reminderOfferAt,
    })),
  )
  const nameDue = !offerDue && nameOfferDue(nameOfferState, now)
  useEffect(() => {
    if (!playFocused || anySheetOpen || !nameDue) return
    return openWhenQuiet(() => {
      useSettings.getState().set({ nameOfferAt: Date.now() })
      useNav.getState().setNameOffer(true)
    }, 1500)
  }, [playFocused, anySheetOpen, nameDue])
}
