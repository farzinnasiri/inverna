import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { Platform, StyleSheet, View } from 'react-native'
import { canUseManualLight } from '@/core/access'
import { adaptiveFilter, combineFilters, easeAdaptiveDimming, manualFilter, nightLevel, type NightFilter } from '@/core/night'
import { blendLightPreview } from '@/core/onboarding'
import { sessionLevels } from '@/core/session'
import { applyTokens } from '@/design/tokens'
import { useLightPreview } from '@/ui/state/lightPreview'
import { useSession } from '@/ui/state/session'
import { useCurrentSchedule, useSettings } from '@/ui/state/settings'
import { useIsUnlocked } from '@/ui/state/unlock'
import { useAppActive } from './hooks'

type NightFilterMetrics = { warmth: number; dimOpacity: number; base: NightFilter }
const NightFilterContext = createContext<NightFilterMetrics>({ warmth: 0, dimOpacity: 0, base: { warmth: 0, dim: 0 } })

export function useNightFilterMetrics() {
  return useContext(NightFilterContext)
}

export function NightFilterProvider({ children }: { children: ReactNode }) {
  const unlocked = useIsUnlocked()
  const warmth = useSettings((s) => s.warmth)
  const brightness = useSettings((s) => s.brightness)
  const adaptive = useSettings((s) => s.adaptiveLight)
  const calibrations = useSettings((s) => s.lightCalibrations)
  // Manual warmth & brightness require Inverna Premium; free tier always uses Adaptive.
  const effectiveAdaptive = canUseManualLight(unlocked) ? adaptive : true
  const session = useSession((s) => s.session)
  const [now, setNow] = useState(() => Date.now())
  const schedule = useCurrentSchedule(new Date(now))

  const appActive = useAppActive()
  const [displayBrightness, setDisplayBrightness] = useState<number | null>(null)

  useEffect(() => {
    if (!appActive || (!effectiveAdaptive && !session)) return
    setNow(Date.now())
    const id = setInterval(() => setNow(Date.now()), session ? 2000 : 30_000)
    return () => clearInterval(id)
  }, [session, effectiveAdaptive, appActive])

  useEffect(() => {
    if (Platform.OS !== 'ios' || !appActive || !effectiveAdaptive) return
    let disposed = false
    let unsubscribe: (() => void) | undefined
    void import('expo-brightness').then(async ({ addBrightnessListener, getBrightnessAsync }) => {
      if (disposed) return
      let receivedEvent = false
      const subscription = addBrightnessListener(({ brightness }) => {
        receivedEvent = true
        if (!disposed) setDisplayBrightness(brightness)
      })
      unsubscribe = () => subscription.remove()
      const current = await getBrightnessAsync()
      if (!disposed && !receivedEvent) setDisplayBrightness(current)
    }).catch(() => {
      // Older dev clients may have been built before Expo Brightness was added.
    })
    return () => {
      disposed = true
      unsubscribe?.()
    }
  }, [appActive, effectiveAdaptive])

  // Their own night (the dials) when they've set one, for the room they're in; else Inverna's, eased on a bright screen.
  const calibrated = nightLevel(calibrations, displayBrightness)
  const baseFilter = !effectiveAdaptive
    ? manualFilter(warmth, brightness)
    : calibrated
      ? adaptiveFilter(schedule, new Date(now), calibrated)
      : easeAdaptiveDimming(adaptiveFilter(schedule, new Date(now)), displayBrightness)
  const sessLevels = session ? sessionLevels(session, now) : null
  // A wind down never dims past the night they set: it's for the screen they said they can read.
  const sessFilter = sessLevels
    ? { warmth: sessLevels.warmth, dim: calibrated ? Math.min(sessLevels.dim, calibrated.dim) : sessLevels.dim }
    : { warmth: 0, dim: 0 }
  // Onboarding's evening light arc owns the screen light while active, then blends smoothly back.
  const previewWarmth = useLightPreview((s) => s.warmth)
  const previewDim = useLightPreview((s) => s.dim)
  const previewOwnership = useLightPreview((s) => s.ownership)
  const realFilter = combineFilters(baseFilter, sessFilter)
  const combined = blendLightPreview(realFilter, { warmth: previewWarmth, dim: previewDim }, previewOwnership)

  // Re-colouring every text token re-renders most of the app, so it waits for
  // the warmth to settle (a slider being dragged); the warm layer below
  // follows the finger live, so the screen still warms as you drag.
  useEffect(() => {
    const id = setTimeout(() => applyTokens({ warmth: combined.warmth }), 240)
    return () => clearTimeout(id)
  }, [combined.warmth])

  // Pure black dim veil (0..58%): darkens cleanly without muddy yellow/brown tint.
  const dimOpacity = Math.min(0.60, Math.max(0, combined.dim * 0.85))
  return (
    <NightFilterContext.Provider value={{ warmth: combined.warmth, dimOpacity, base: baseFilter }}>
      {children}
    </NightFilterContext.Provider>
  )
}

/** Multiply colour at full warmth: blue down to 55%, green to 77%, red untouched. */
const WARMEST = { r: 255, g: 196, b: 140 }

/** The warm layer's colour for a warmth (white multiplies to no change). */
export function warmVeilColor(warmth: number): string {
  const w = Math.min(1, Math.max(0, warmth))
  const mix = (to: number) => Math.round(255 + (to - 255) * w)
  return `rgb(${mix(WARMEST.r)}, ${mix(WARMEST.g)}, ${mix(WARMEST.b)})`
}

/**
 * The screen's night filter, over everything:
 * - warmth: a multiply layer that takes blue (and some green) out of every
 *   pixel, backdrop and glass included, the way Night Shift does. Blacks stay
 *   black, so nothing turns muddy.
 * - dimming: a black veil.
 *
 * `dimOnly` is for sheets, which sit in their own transparent window on iOS:
 * multiplying over transparent pixels would paint the whole window amber.
 * Their text still warms through the colour tokens.
 */
export function NightFilterOverlay({ dimOnly = false }: { dimOnly?: boolean }) {
  const { warmth, dimOpacity } = useNightFilterMetrics()
  return (
    <>
      {!dimOnly && warmth > 0.02 ? (
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, styles.layer, { backgroundColor: warmVeilColor(warmth), mixBlendMode: 'multiply' }]}
        />
      ) : null}
      {dimOpacity > 0.005 ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.layer, { backgroundColor: '#000000', opacity: dimOpacity }]} />
      ) : null}
    </>
  )
}

const styles = StyleSheet.create({
  layer: {
    zIndex: 999,
  },
})
