import { useCallback, useEffect, useRef, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { Text } from '@/ui/rn/Text'
import { Flame, Lock, Moon, Snowflake, Sun } from 'lucide-react-native'
import { canUseManualLight } from '@/core/access'
import { brightnessForDim, manualFilter } from '@/core/night'
import { settingsCopy } from '@/ui/copy'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { useLightPreview } from '@/ui/state/lightPreview'
import { useNav } from '@/ui/state/nav'
import { useSettings } from '@/ui/state/settings'
import { useIsUnlocked } from '@/ui/state/unlock'
import { Button, PillSlider, Toggle } from './controls'
import { useNightFilterMetrics } from './NightFilterOverlay'
import { UPGRADE_INK } from './Paywall'

export function LightControls({ inGame = false }: { inGame?: boolean } = {}) {
  const { color } = useTokenColors()
  const unlocked = useIsUnlocked()
  const manualAllowed = canUseManualLight(unlocked)
  const adaptive = useSettings((s) => s.adaptiveLight)
  const effectiveAdaptive = manualAllowed ? adaptive : true
  const warmth = useSettings((s) => s.warmth)
  const brightness = useSettings((s) => s.brightness)
  const set = useSettings((s) => s.set)
  const { base } = useNightFilterMetrics()
  const calibrated = useSettings((s) => s.lightCalibrations.length > 0)

  const shownWarmth = effectiveAdaptive ? base.warmth : warmth
  const shownBrightness = effectiveAdaptive ? brightnessForDim(base.dim) : brightness

  // Live preview + debounced settings commit so dragging sliders never triggers 11Hz SQLite JSON writes.
  const [draft, setDraft] = useState<{ brightness?: number; warmth?: number } | null>(null)
  const pendingRef = useRef<{ brightness?: number; warmth?: number } | null>(null)
  const flushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const flushDraft = useCallback(() => {
    if (flushTimerRef.current) {
      clearTimeout(flushTimerRef.current)
      flushTimerRef.current = null
    }
    const patch = pendingRef.current
    if (!patch) return
    pendingRef.current = null
    set(patch)
    useLightPreview.getState().set(0, 0, 0)
    setDraft(null)
  }, [set])

  useEffect(() => flushDraft, [flushDraft])

  const previewManual = (patch: { brightness?: number; warmth?: number }) => {
    const next = { ...pendingRef.current, ...patch }
    pendingRef.current = next
    setDraft(next)
    const b = next.brightness ?? brightness
    const w = next.warmth ?? warmth
    const f = manualFilter(w, b)
    useLightPreview.getState().set(f.warmth, f.dim, 1)
    if (flushTimerRef.current) clearTimeout(flushTimerRef.current)
    flushTimerRef.current = setTimeout(flushDraft, 320)
  }

  const liveBrightness = draft?.brightness ?? shownBrightness
  const liveWarmth = draft?.warmth ?? shownWarmth

  const setAdaptive = (on: boolean) => {
    if (!on && !manualAllowed) {
      useNav.getState().openPaywall('manual-light')
      return
    }
    flushDraft()
    set(on ? { adaptiveLight: true } : { adaptiveLight: false, warmth: base.warmth, brightness: brightnessForDim(base.dim) })
  }

  const brightnessSlider = (
    <PillSlider
      title={settingsCopy.brightness}
      value={liveBrightness}
      onChange={(b) => previewManual({ brightness: b })}
      valueLabel={settingsCopy.brightnessStage}
      ticks={settingsCopy.brightnessSteps}
      disabled={effectiveAdaptive}
      fillColors={['rgba(255, 255, 255, 0.04)', 'rgba(255, 255, 255, 0.30)']}
      left={<Moon size={16} strokeWidth={1.65} color={color.ink3} />}
      right={<Sun size={17} strokeWidth={1.65} color={color.ink} />}
    />
  )

  return (
    <View style={styles.body}>
      <View style={styles.row}>
        <View style={styles.rowText}>
          <Text style={[styles.rowLabel, { color: color.ink }]}>{settingsCopy.adaptiveLabel}</Text>
          {!inGame && (
            <Text style={[styles.rowNote, { color: color.ink3 }]}>
              {manualAllowed ? settingsCopy.adaptiveNote : settingsCopy.manualLightLocked}
            </Text>
          )}
        </View>
        <Toggle label={settingsCopy.adaptiveLabel} checked={effectiveAdaptive} onChange={setAdaptive} />
      </View>
      {/* Adaptive follows what they set on the dial: here they set it again, in the light they're in. */}
      {effectiveAdaptive && !inGame && !calibrated ? (
        <View style={styles.lockLine}>
          <View style={[styles.dot, { backgroundColor: color.accent }]} />
          <Text style={[styles.rowNote, styles.statusNote, { color: color.accent }]}>{settingsCopy.uncalibrated}</Text>
        </View>
      ) : null}
      {effectiveAdaptive && !inGame ? (
        <Button
          variant="quiet"
          block
          onPress={() => useNav.getState().setCalibrating(true)}
          accessibilityLabel={`${calibrated ? settingsCopy.recalibrate : settingsCopy.calibrate}. ${settingsCopy.calibrateNote}`}
        >
          {calibrated ? settingsCopy.recalibrate : settingsCopy.calibrate}
        </Button>
      ) : null}
      {inGame ? (
        effectiveAdaptive ? null : (
          brightnessSlider
        )
      ) : (
        <Pressable
          disabled={manualAllowed}
          onPress={() => {
            useNav.getState().openPaywall('manual-light')
          }}
          accessibilityRole={manualAllowed ? undefined : 'button'}
          accessibilityLabel={manualAllowed ? undefined : 'Unlock manual brightness and warmth'}
          style={styles.sliders}
        >
          {!manualAllowed ? (
            <View style={styles.lockLine}>
              <Lock size={12} strokeWidth={1.9} color={UPGRADE_INK} />
              <Text style={[styles.rowNote, { color: UPGRADE_INK, marginTop: 0 }]}>Manual controls · Inverna Premium</Text>
            </View>
          ) : null}
          <View pointerEvents={manualAllowed ? 'auto' : 'none'} style={styles.sliders}>
            {brightnessSlider}
            <PillSlider
              title={settingsCopy.warmth}
              value={liveWarmth}
              onChange={(w) => previewManual({ warmth: w })}
              valueLabel={settingsCopy.warmthStage}
              ticks={settingsCopy.warmthSteps}
              disabled={effectiveAdaptive}
              fillColors={['rgba(150, 185, 255, 0.16)', 'rgba(255, 140, 50, 0.48)']}
              left={<Snowflake size={16} strokeWidth={1.65} color={color.ink3} />}
              right={<Flame size={17} strokeWidth={1.65} color={color.accent} />}
            />
          </View>
        </Pressable>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  body: {
    gap: 18,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  rowText: {
    flex: 1,
    flexShrink: 1,
  },
  rowLabel: {
    fontSize: 15,
    fontWeight: '500',
  },
  rowNote: {
    fontSize: 12.5,
    marginTop: 2,
  },
  sliders: {
    gap: 18,
  },
  lockLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: -8,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    alignSelf: 'flex-start',
    marginTop: 6,
  },
  statusNote: {
    flex: 1,
    marginTop: 0,
    lineHeight: 17,
  },
})
