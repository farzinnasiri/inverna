import { useEffect, useRef, useState } from 'react'
import { StyleSheet } from 'react-native'
import Animated, { FadeIn, FadeOut, useSharedValue } from 'react-native-reanimated'
import { Volume1, Volume2 } from 'lucide-react-native'
import { phoneVolume } from '@/platform/volume'
import { onboarding as copy } from '@/ui/copy'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { Text } from '@/ui/rn/Text'
import { PillSlider } from './controls'
import { GlassSurface } from './Glass'

/** Under this, the rain is easy to miss: the line comes up. */
const LOW = 0.25
/** Here or over, it's enough: the line says so and goes. Kept low, for someone asleep beside them. */
const ENOUGH = 0.3
const GONE_AFTER_MS = 2500

/**
 * Onboarding's first rain, when the phone's volume is very low: one line
 * asking for it a little higher, and a slider that moves the phone's own
 * volume (the side buttons work too, and the slider follows). Asked once, as
 * the rain starts; never when the volume is fine, never on the web or a build
 * without the volume module. It asks for "a little", not loud: someone may be
 * asleep next to them. Once it's enough and left alone, it goes.
 */
export function VolumeNudge({ active, reduced }: { active: boolean; reduced: boolean }) {
  const { color } = useTokenColors()
  const [shown, setShown] = useState(false)
  const [done, setDone] = useState(false)
  const [volume, setVolume] = useState(0)
  const live = useSharedValue(0)
  const decided = useRef(false)

  // Checked once, when the rain starts.
  useEffect(() => {
    if (!active || !phoneVolume || decided.current) return
    decided.current = true
    const v = phoneVolume.get()
    if (v === null || v >= LOW) return
    setVolume(v)
    live.set(v)
    setShown(true)
  }, [active, live])

  const visible = shown && active && !done
  useEffect(() => {
    if (!visible || !phoneVolume) return
    const vol = phoneVolume
    const off = vol.watch((v) => {
      setVolume(v)
      live.set(v)
    })
    return () => {
      off()
      vol.release()
    }
  }, [visible, live])

  useEffect(() => {
    if (!visible || volume < ENOUGH) return
    const t = setTimeout(() => setDone(true), GONE_AFTER_MS)
    return () => clearTimeout(t)
  }, [visible, volume])

  if (!visible) return null
  const enough = volume >= ENOUGH
  return (
    <Animated.View entering={reduced ? undefined : FadeIn.duration(520)} exiting={reduced ? undefined : FadeOut.duration(420)}>
      <GlassSurface variant="card" radius={20} style={styles.card}>
        <Text style={[styles.line, { color: enough ? color.accent : color.ink }]} accessibilityLiveRegion="polite">
          {enough ? copy.volume.good : copy.volume.line}
        </Text>
        <PillSlider
          value={volume}
          liveValue={live}
          hideHeader
          label={copy.volume.label}
          valueLabel={(v) => `${Math.round(v * 100)}%`}
          onChange={(v) => {
            setVolume(v)
            phoneVolume?.set(v)
          }}
          left={<Volume1 size={16} strokeWidth={1.7} color={color.ink3} />}
          right={<Volume2 size={17} strokeWidth={1.7} color={color.ink} />}
        />
      </GlassSurface>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  card: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 10,
    gap: 10,
  },
  // Room for two lines either way, so the card doesn't shrink when it says it's enough.
  line: {
    minHeight: 40,
    textAlignVertical: 'center',
    fontSize: 14.5,
    lineHeight: 20,
    fontWeight: '500',
    textAlign: 'center',
  },
})
