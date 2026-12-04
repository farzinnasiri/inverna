import { useCallback, useEffect, useRef, useState } from 'react'
import { Image, Platform, StyleSheet, View } from 'react-native'
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import * as SplashScreen from 'expo-splash-screen'
import { useSettings } from '@/ui/state/settings'

// Hold the native splash with zero native fade until our pixel-identical bitmap is painted underneath.
void SplashScreen.preventAutoHideAsync().catch(() => {})
if (Platform.OS !== 'web') {
  try {
    SplashScreen.setOptions({ fade: false })
  } catch {
    /* older native build */
  }
}

/** Exact same asset and point width as the native splash (app.config.ts, imageWidth: 120). */
const MARK = 120
const SPLASH_MARK = require('../../../assets/images/splash-mark.png') as number

/** Timestamp when the cold-start splash mark finishes sinking into black. */
let veilDoneAt = 0

/** Milliseconds remaining until the splash mark has finished sinking (0 on warm starts / Erase all). */
export function launchVeilRemainingMs(): number {
  return Math.max(0, veilDoneAt - Date.now())
}

/**
 * Cold-start handoff: paints the exact same splash-mark bitmap centered on true
 * black, hides the native splash only after the bitmap has loaded and rendered
 * (preventing any frame-1 SVG flash or double-fade glitch), then sinks gently
 * into black so onboarding or Play begins seamlessly.
 */
export function LaunchVeil() {
  const [gone, setGone] = useState(false)
  const veil = useSharedValue(1)
  const mark = useSharedValue(1)
  const startedRef = useRef(false)

  const beginHandoff = useCallback(() => {
    if (startedRef.current) return
    startedRef.current = true

    // Wait two frames so the bitmap is guaranteed composited before native splash hides.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        try {
          SplashScreen.hide()
        } catch {
          void SplashScreen.hideAsync().catch(() => {})
        }

        const firstRun = !useSettings.getState().onboarded
        const holdMs = firstRun ? 320 : 180
        const sinkMs = firstRun ? 560 : 400
        const veilDelay = firstRun ? holdMs + sinkMs : holdMs + 180
        const veilFade = firstRun ? 160 : 440
        veilDoneAt = Date.now() + holdMs + sinkMs

        const ease = { easing: Easing.bezier(0.23, 1, 0.32, 1), reduceMotion: ReduceMotion.System }
        mark.set(withDelay(holdMs, withTiming(0, { duration: sinkMs, ...ease })))
        veil.set(
          withDelay(
            veilDelay,
            withTiming(0, { duration: veilFade, ...ease }, (done) => {
              if (done) scheduleOnRN(setGone, true)
            }),
          ),
        )
      })
    })
  }, [mark, veil])

  // Safety fallback (e.g. web or cached bitmap whose onLoad fires early/late).
  useEffect(() => {
    const t = setTimeout(beginHandoff, 140)
    return () => clearTimeout(t)
  }, [beginHandoff])

  const veilStyle = useAnimatedStyle(() => ({ opacity: veil.get() }))
  const markStyle = useAnimatedStyle(() => ({
    opacity: mark.get(),
    transform: [{ scale: 0.92 + mark.get() * 0.08 }],
  }))

  if (gone) return null
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.veil, veilStyle]}>
      <View style={styles.center}>
        <Animated.View style={markStyle}>
          <Image
            source={SPLASH_MARK}
            style={styles.mark}
            resizeMode="contain"
            fadeDuration={0}
            onLoad={beginHandoff}
          />
        </Animated.View>
      </View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  veil: {
    backgroundColor: '#000000',
    zIndex: 100,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mark: {
    width: MARK,
    height: MARK,
  },
})
