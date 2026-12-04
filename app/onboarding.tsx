import { useEffect } from 'react'
import { Redirect } from 'expo-router'
import { useOnboardingOverlay } from '@/ui/rn/arrival'
import { useSettings } from '@/ui/state/settings'

/**
 * Onboarding now lives as a layer over Play (app/_layout.tsx) so its final
 * line ("See you tonight") hands off in place while Play builds around it.
 * Any route visit to /onboarding activates the overlay and redirects to Play.
 */
export default function OnboardingScreen() {
  useEffect(() => {
    if (!useSettings.getState().onboarded) {
      useOnboardingOverlay.getState().beginOnboarding()
    }
  }, [])
  return <Redirect href="/" />
}
