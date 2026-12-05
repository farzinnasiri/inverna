import { useEffect, useRef, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { Text } from '@/ui/rn/Text'
import Animated, { FadeIn, FadeOut, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { X } from 'lucide-react-native'
import { ADAPTIVE_NIGHT, BRIGHTNESS_STEPS, nearestStep, nightLevel, WARMTH_STEPS, withCalibration } from '@/core/night'
import { onboarding as onboardingCopy, settingsCopy } from '@/ui/copy'
import { feel } from '@/ui/feel'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { easeLightPreview, releaseLightPreview, useLightPreview } from '@/ui/state/lightPreview'
import { useNav } from '@/ui/state/nav'
import { useSettings } from '@/ui/state/settings'
import { AmbientBackdrop } from './AmbientBackdrop'
import { useCoverScreen } from './ambientClock'
import { Button } from './controls'
import { readDisplayBrightness } from './displayBrightness'
import { useReducedMotion, useResponsiveLayout } from './hooks'
import { DialWords, LightDial, type DialKind } from './LightDial'
import { EASE_OUT } from './motion'

/**
 * Settings → Recalibrate: the night light's two dials over the whole screen,
 * one after the other, the same as in onboarding. It starts where their night is now for a room as
 * light as this one, the screen takes on what they turn, and keeping it sets
 * their night for this kind of room (a dark room and a lit room each keep
 * their own: core/night `withCalibration`). Under the night filter, so the
 * warmth is the real warmth. The brightness dial is shown on a neutral screen
 * (at its brightest, their night's amber made the page look yellow-red); the
 * warmth comes in with the warmth dial.
 */
export function LightCalibrator() {
  const open = useNav((s) => s.calibrating)
  const [mounted, setMounted] = useState(open)
  const shown = useSharedValue(0)
  const reduced = useReducedMotion()

  useEffect(() => {
    if (open) setMounted(true)
    shown.set(withTiming(open ? 1 : 0, { duration: reduced ? 0 : open ? 420 : 320, easing: EASE_OUT, reduceMotion: ReduceMotion.System }))
    if (open) return
    const t = setTimeout(() => setMounted(false), reduced ? 0 : 340)
    return () => clearTimeout(t)
  }, [open, shown, reduced])

  const style = useAnimatedStyle(() => ({ opacity: shown.get() }))
  if (!mounted) return null
  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.root, style]} pointerEvents={open ? 'auto' : 'none'}>
      {/* Its own still night behind it, not the settings: the screen is what they're judging. */}
      <AmbientBackdrop still dim={0.8} />
      {/* Stays while it fades out, so the dials go with it instead of vanishing first. */}
      <Calibrate reduced={reduced} />
    </Animated.View>
  )
}

function Calibrate({ reduced }: { reduced: boolean }) {
  const { color } = useTokenColors()
  const { width, height, insets, sideMargin } = useResponsiveLayout()
  const close = () => useNav.getState().setCalibrating(false)
  useCoverScreen(true)

  const [steps, setSteps] = useState<{ warmth: number; brightness: number } | null>(null)
  /** One dial at a time: brightness, then warmth. */
  const [part, setPart] = useState<DialKind>('brightness')
  const display = useRef<number | null>(null)

  // Where their night is now, for this room: the dials start there, and the screen shows it.
  useEffect(() => {
    let live = true
    void readDisplayBrightness().then((b) => {
      if (!live) return
      display.current = b
      const night = nightLevel(useSettings.getState().lightCalibrations, b) ?? ADAPTIVE_NIGHT
      const start = { warmth: nearestStep(WARMTH_STEPS, night.warmth), brightness: nearestStep(BRIGHTNESS_STEPS, night.dim) }
      setSteps(start)
      // Brightness first, on a neutral screen (as in onboarding): the warmth comes in with its own dial.
      useLightPreview.getState().set(0, BRIGHTNESS_STEPS[start.brightness]!, 0)
      easeLightPreview({ warmth: 0, dim: BRIGHTNESS_STEPS[start.brightness]!, ownership: 1 }, 700)
    })
    return () => {
      live = false
    }
  }, [])

  const turn = (step: number) =>
    setSteps((cur) => {
      if (!cur) return cur
      const next = { ...cur, [part]: step }
      const warmth = part === 'warmth' ? WARMTH_STEPS[next.warmth]! : 0
      easeLightPreview({ warmth, dim: BRIGHTNESS_STEPS[next.brightness]!, ownership: 1 }, 260)
      return next
    })

  const released = useRef(false)
  const leave = () => {
    released.current = true
    releaseLightPreview(900)
    close()
  }
  // Gone some other way (Erase, a relaunch of the tab): the screen light is never left held.
  useEffect(
    () => () => {
      if (!released.current) releaseLightPreview(300)
    },
    [],
  )
  const keep = () => {
    if (!steps) return
    if (part === 'brightness') {
      feel('tick')
      setPart('warmth')
      easeLightPreview({ warmth: WARMTH_STEPS[steps.warmth]!, dim: BRIGHTNESS_STEPS[steps.brightness]!, ownership: 1 }, 700)
      return
    }
    feel('commit')
    const { lightCalibrations, set } = useSettings.getState()
    set({
      lightCalibrations: withCalibration(lightCalibrations, {
        warmth: WARMTH_STEPS[steps.warmth]!,
        dim: BRIGHTNESS_STEPS[steps.brightness]!,
        display: display.current,
        at: Date.now(),
      }),
    })
    leave()
  }

  const dial = Math.round(Math.min(300, width - 2 * (sideMargin + 12), height * 0.42))
  const copy = onboardingCopy[part]
  return (
    <View style={[styles.page, { paddingTop: insets.top + 8, paddingBottom: Math.max(insets.bottom, 16) + 8, paddingHorizontal: sideMargin + 4 }]}>
      <View style={styles.top}>
        <Pressable onPress={leave} hitSlop={10} accessibilityRole="button" accessibilityLabel={settingsCopy.close} style={styles.close}>
          <X size={20} strokeWidth={1.8} color={color.ink2} />
        </Pressable>
      </View>
      <Animated.View
        key={part}
        style={styles.part}
        entering={reduced ? undefined : FadeIn.delay(220).duration(420)}
        exiting={reduced ? undefined : FadeOut.duration(210)}
      >
        <Text style={[styles.title, { color: color.ink }]} accessibilityRole="header">
          {copy.title}
        </Text>
        <View style={styles.body}>
          {steps ? <DialWords text={part === 'warmth' ? onboardingCopy.warmth.steps[steps.warmth]! : onboardingCopy.brightness.steps[steps.brightness]!} reduced={reduced} /> : null}
          <View style={styles.gap} />
          {steps ? (
            <LightDial
              kind={part}
              size={dial}
              step={steps[part]}
              reduced={reduced}
              label={copy.label}
              stepLabels={copy.steps}
              onChange={turn}
            />
          ) : null}
        </View>
      </Animated.View>
      <Button variant="primary" block onPress={keep} disabled={!steps}>
        {copy.button}
      </Button>
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    backgroundColor: '#000000',
    zIndex: 90,
  },
  page: {
    flex: 1,
  },
  top: {
    height: 44,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  close: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    marginTop: 12,
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '600',
    letterSpacing: -0.4,
    textAlign: 'center',
  },
  gap: {
    height: 26,
  },
  part: {
    flex: 1,
  },
  body: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
