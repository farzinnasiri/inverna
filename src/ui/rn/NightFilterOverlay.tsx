import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Platform, StyleSheet, View } from 'react-native'
import { canUseManualLight } from '@/core/access'
import {
  adaptiveFilter,
  combineFilters,
  easeAdaptiveDimming,
  manualFilter,
  nightLevel,
  type LightCalibration,
  type NightFilter,
  type Schedule,
} from '@/core/night'
import { blendLightPreview } from '@/core/onboarding'
import { sessionLevels, type Session } from '@/core/session'
import { descentOf } from '@/core/sessionState'
import { applyTokens } from '@/design/tokens'
import { useLightPreview } from '@/ui/state/lightPreview'
import { useSession } from '@/ui/state/session'
import { useCurrentSchedule, useSettings } from '@/ui/state/settings'
import { useIsUnlocked } from '@/ui/state/unlock'
import { useAppActive } from './hooks'

export interface NightFilterMetrics {
  warmth: number
  dimOpacity: number
  base: NightFilter
}

const NightFilterContext = createContext<NightFilterMetrics>({ warmth: 0, dimOpacity: 0, base: { warmth: 0, dim: 0 } })

export function useNightFilterMetrics() {
  return useContext(NightFilterContext)
}

/** Pure light composition across adaptive/manual, calibrations, display brightness, wind down, and onboarding preview. */
export function computeNightFilter(input: {
  unlocked: boolean
  adaptive: boolean
  warmth: number
  brightness: number
  calibrations: readonly LightCalibration[]
  displayBrightness: number | null
  schedule: Schedule
  session: Session | null
  now: number
  preview: { warmth: number; dim: number; ownership: number }
}): NightFilterMetrics {
  const effectiveAdaptive = canUseManualLight(input.unlocked) ? input.adaptive : true
  const calibrated = nightLevel(input.calibrations, input.displayBrightness)
  const at = new Date(input.now)
  const base = !effectiveAdaptive
    ? manualFilter(input.warmth, input.brightness)
    : calibrated
      ? adaptiveFilter(input.schedule, at, calibrated)
      : easeAdaptiveDimming(adaptiveFilter(input.schedule, at), input.displayBrightness)
  const sessLevels = input.session ? sessionLevels(input.session, input.now) : null
  // A wind down never dims past the night they set: it's for the screen they said they can read.
  const sessFilter = sessLevels
    ? { warmth: sessLevels.warmth, dim: calibrated ? Math.min(sessLevels.dim, calibrated.dim) : sessLevels.dim }
    : { warmth: 0, dim: 0 }
  const combined = blendLightPreview(
    combineFilters(base, sessFilter),
    { warmth: input.preview.warmth, dim: input.preview.dim },
    input.preview.ownership,
  )
  // Pure black dim veil (0..60%): darkens cleanly without muddy yellow/brown tint.
  const dimOpacity = Math.min(0.6, Math.max(0, combined.dim * 0.85))
  const q = (v: number) => Math.round(v * 1000) / 1000
  return { warmth: q(combined.warmth), dimOpacity: q(dimOpacity), base: { warmth: q(base.warmth), dim: q(base.dim) } }
}

export function NightFilterProvider({ children }: { children: ReactNode }) {
  const unlocked = useIsUnlocked()
  const warmth = useSettings((s) => s.warmth)
  const brightness = useSettings((s) => s.brightness)
  const adaptive = useSettings((s) => s.adaptiveLight)
  const calibrations = useSettings((s) => s.lightCalibrations)
  const effectiveAdaptive = canUseManualLight(unlocked) ? adaptive : true
  const session = useSession((s) => descentOf(s.phase))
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
    void import('expo-brightness')
      .then(async ({ addBrightnessListener, getBrightnessAsync }) => {
        if (disposed) return
        let receivedEvent = false
        const subscription = addBrightnessListener(({ brightness: b }) => {
          receivedEvent = true
          if (!disposed) setDisplayBrightness(b)
        })
        unsubscribe = () => subscription.remove()
        const current = await getBrightnessAsync()
        if (!disposed && !receivedEvent) setDisplayBrightness(current)
      })
      .catch(() => {
        // Older dev clients may have been built before Expo Brightness was added.
      })
    return () => {
      disposed = true
      unsubscribe?.()
    }
  }, [appActive, effectiveAdaptive])

  const previewWarmth = useLightPreview((s) => s.warmth)
  const previewDim = useLightPreview((s) => s.dim)
  const previewOwnership = useLightPreview((s) => s.ownership)

  const metrics = computeNightFilter({
    unlocked,
    adaptive,
    warmth,
    brightness,
    calibrations,
    displayBrightness,
    schedule,
    session,
    now,
    preview: { warmth: previewWarmth, dim: previewDim, ownership: previewOwnership },
  })
  // Memoize on quantized scalars so 2-second ticks that don't visibly change light never re-render consumers.
  const value = useMemo(
    () => metrics,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [metrics.warmth, metrics.dimOpacity, metrics.base.warmth, metrics.base.dim],
  )

  // Re-colouring every text token re-renders most of the app, so it waits for
  // the warmth to settle (a slider being dragged); the warm layer below
  // follows the finger live, so the screen still warms as you drag.
  useEffect(() => {
    const id = setTimeout(() => applyTokens({ warmth: value.warmth }), 240)
    return () => clearTimeout(id)
  }, [value.warmth])

  return <NightFilterContext.Provider value={value}>{children}</NightFilterContext.Provider>
}

/** Multiply colour at full warmth: blue down to 55%, green to 77%, red untouched. */
const WARMEST = { r: 255, g: 196, b: 140 }

function warmVeilColor(warmth: number): string {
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
