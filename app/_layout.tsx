import '@/platform/boot'
import { useEffect } from 'react'
import { AppState, Platform, StyleSheet, View } from 'react-native'
import { router, Stack, usePathname } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context'
import { applyTokens } from '@/design/tokens'
import { notifications, skipPaywall, sound, store } from '@/platform'
import { NightCheckIn } from '@/ui/rn/NightCheckIn'
import { PaywallSheet } from '@/ui/rn/Paywall'
import { DeviceInsetsProvider } from '@/ui/rn/insets'
import { NameOfferSheet } from '@/ui/rn/NameOfferSheet'
import { ReminderOfferSheet } from '@/ui/rn/ReminderOfferSheet'
import { LightCalibrator } from '@/ui/rn/LightCalibrator'
import { Spotlight } from '@/ui/rn/Spotlight'
import { NightFilterOverlay, NightFilterProvider } from '@/ui/rn/NightFilterOverlay'
import { LaunchVeil } from '@/ui/rn/LaunchVeil'
import { Onboarding } from '@/ui/rn/Onboarding'
import { useOnboardingOverlay } from '@/ui/rn/arrival'
import { useReminderPlanner } from '@/ui/rn/reminders'
import { SessionCurtain } from '@/ui/rn/SessionCurtain'
import { noteNightUsedNow } from '@/ui/rn/reviewPrompt'
import { useSession } from '@/ui/state/session'
import { useSettings } from '@/ui/state/settings'
import { useSound } from '@/ui/state/sound'
import { useUnlock } from '@/ui/state/unlock'

// Initialize design tokens synchronously before first render.
applyTokens({ warmth: 0, force: true })

/** When to ask StoreKit again after launch, if it couldn't be reached. */
const UNLOCK_RETRY_MS = [4_000, 15_000, 45_000]

export default function RootLayout() {
  useReminderPlanner()

  // Ask StoreKit whether Inverna Premium is owned at launch, on every foreground
  // resume (an Ask-to-Buy approval, a purchase on another device), and when
  // StoreKit sends a transaction update. Only launch can take it away (a
  // refund, Family Sharing ending): see `status` in src/ui/state/unlock.ts.
  useEffect(() => {
    const check = async () => {
      await useUnlock.getState().check()
      const { status, unreachable } = useUnlock.getState()
      return status === 'unlocked' && !unreachable
    }
    const unsubStore = skipPaywall ? undefined : store.subscribe(check)
    noteNightUsedNow()
    // If StoreKit couldn't be reached at launch (offline, slow to start), ask
    // again quietly a few times; a plain "not bought" is confirmed once.
    let tries = 0
    let retry: ReturnType<typeof setTimeout> | undefined
    const followUp = () => {
      const { status, unreachable } = useUnlock.getState()
      if (skipPaywall || status === 'unlocked' || tries >= UNLOCK_RETRY_MS.length) return
      if (!unreachable && tries > 0) return
      retry = setTimeout(() => {
        tries += 1
        void useUnlock.getState().check().then(followUp)
      }, UNLOCK_RETRY_MS[tries])
    }
    void check().then(followUp)
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return
      noteNightUsedNow()
      void useUnlock.getState().check()
    })
    return () => {
      clearTimeout(retry)
      unsubStore?.()
      sub.remove()
    }
  }, [])

  // A tapped wind-down reminder opens Play. The check-in is never opened for
  // them; it's there when they ask for it ("Help me pick a sound").
  useEffect(
    () =>
      notifications.onReminderOpened(() => {
        try {
          router.navigate('/')
        } catch {
          /* navigation not ready; Play is the first screen anyway */
        }
      }),
    [],
  )

  const session = useSession((s) => s.session)
  const sessionActive = useSession((s) => Boolean(s.session && !s.ended))
  const soundPresetId = useSound((s) => s.presetId)
  const syncDescent = useSound((s) => s.syncDescent)

  const schedule = useSettings((s) => s.schedule)
  const tonightBedtime = useSettings((s) => s.tonightBedtime)
  const unplugLightsOut = useSettings((s) => s.unplugLightsOut)
  const modulationDepth = useSettings((s) => s.modulationDepth)
  const savedPreset = useSettings((s) => s.sessionPreset)
  const sfx = useSettings((s) => s.sfx)
  const onboarded = useSettings((s) => s.onboarded)
  const overlayPhase = useOnboardingOverlay((s) => s.phase)

  // Ensure the onboarding overlay stays active whenever `onboarded` is false (first run or Erase all data).
  useEffect(() => {
    if (!onboarded && overlayPhase === 'idle') {
      useOnboardingOverlay.getState().beginOnboarding()
    }
  }, [onboarded, overlayPhase])

  // Keep game cues toggle mirrored to the audio engine.
  useEffect(() => {
    sound.setCuesEnabled(sfx)
  }, [sfx])

  // Drive the live 60-minute neuroacoustic Iso-descent arc & harmonic cue key.
  useEffect(() => {
    syncDescent(new Date(), 1.2)
    const id = setInterval(() => {
      syncDescent(new Date(), 4.0)
    }, 15_000)
    return () => clearInterval(id)
  }, [schedule, tonightBedtime, unplugLightsOut, modulationDepth, session, soundPresetId, savedPreset, syncDescent])

  // Keep the screen awake only while a game is being played during a wind down
  // (a long think over a board shouldn't lock it). Anywhere else the phone's own
  // Auto-Lock decides: set down on the dresser during a wind down, it goes dark
  // like any phone, and the sound and lights out carry on without the screen
  // (the fade runs on the audio clock; a lights out passed while locked is
  // caught up on return). A playing sound never holds it either.
  const pathname = usePathname()
  const inGame = pathname.startsWith('/game')
  useEffect(() => {
    if (Platform.OS === 'web') return
    if (sessionActive && inGame) {
      void activateKeepAwakeAsync('inverna-session').catch(() => {})
    } else {
      void deactivateKeepAwake('inverna-session').catch(() => {})
    }
  }, [sessionActive, inGame])

  // Register PWA service worker on web production builds.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !('serviceWorker' in navigator)) return
    if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') return
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  }, [])

  return (
    <GestureHandlerRootView style={styles.root}>
      {/* Real insets from the first frame, so no screen lays out once with zero insets. */}
      <SafeAreaProvider initialMetrics={initialWindowMetrics}>
        <DeviceInsetsProvider>
          <NightFilterProvider>
            <StatusBar style="light" />
            <View style={styles.root}>
              <Stack
                screenOptions={{
                  headerShown: false,
                  contentStyle: { backgroundColor: '#000000' },
                  animation: 'fade',
                }}
              >
                <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                <Stack.Screen name="onboarding" options={{ headerShown: false, gestureEnabled: false, animation: 'fade' }} />
                <Stack.Screen
                  name="game/[id]"
                  options={{
                    headerShown: false,
                    gestureEnabled: false,
                    // The game itself steps in (GameShell scales it toward you); the route just fades.
                    animation: 'fade',
                    animationDuration: 260,
                  }}
                />
              </Stack>

              {!onboarded || overlayPhase !== 'idle' ? <Onboarding /> : null}

              <NightCheckIn />
              <ReminderOfferSheet />
              <NameOfferSheet />
              <PaywallSheet />
              <SessionCurtain />
              <LightCalibrator />
              <Spotlight />
              <NightFilterOverlay />
              <LaunchVeil />
            </View>
          </NightFilterProvider>
        </DeviceInsetsProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000000',
  },
})
