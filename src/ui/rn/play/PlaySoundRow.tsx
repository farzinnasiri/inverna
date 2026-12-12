/**
 * Play's sound row, under the games where the thumb is: what's playing (tap to
 * open Sounds, hold to switch), play or pause, and the sound timer.
 */
import { Pressable, StyleSheet, View } from 'react-native'
import { useRouter } from 'expo-router'
import { Pause, Play } from 'lucide-react-native'
import { play as copy } from '@/ui/copy'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { GlassSurface } from '@/ui/rn/Glass'
import { holdPrompts } from '@/ui/rn/promptGate'
import { SoundGlyph } from '@/ui/rn/SoundGlyph'
import { SoundSwitchMenu } from '@/ui/rn/SoundSwitchMenu'
import { Text } from '@/ui/rn/Text'
import { TIMER_BUTTON_H, TimerButton } from '@/ui/rn/TimerButton'
import { useAmbientToggle } from '@/ui/state/sound'

export const SOUND_ROW_H = TIMER_BUTTON_H
/** How far the sound pill's words follow the text size: the pill doesn't grow. */
const SOUND_ROW_MAX_SCALE = 1.25

export function PlaySoundRow({ arrived, onTimer }: { arrived: boolean; onTimer: () => void }) {
  const router = useRouter()
  const { color } = useTokenColors()
  const ambient = useAmbientToggle()
  // iOS can skip glass made while it fades in, and never makes it again: after
  // onboarding's slow arrival the pill and play button are made anew, at full opacity.
  const glassKey = arrived ? 'arrived' : 'arriving'
  return (
    <View style={styles.row}>
      {/* A tap opens Sounds; a hold opens the sounds right here, to switch without going there. */}
      <SoundSwitchMenu
        fill
        shape="capsule"
        style={styles.slot}
        onPress={() => {
          holdPrompts(4000)
          router.push('/sounds')
        }}
        accessibilityLabel={ambient.name}
        accessibilityHint={copy.soundOpenHint}
      >
        {/* No scale on press: scaling iOS glass makes it resample and flicker. */}
        <GlassSurface key={glassKey} variant="pill" radius={SOUND_ROW_H / 2} accent={ambient.playing} style={[styles.slot, styles.pill]}>
          <View style={styles.open}>
            <View style={[styles.icon, { backgroundColor: ambient.playing ? color.accentWash : 'rgba(255,255,255,0.06)' }]}>
              <SoundGlyph icon={ambient.icon} size={16} color={ambient.playing ? color.accent : color.ink2} />
            </View>
            {/* A pill of fixed height: its words stop at 1.25× (like the time wheel's digits), and give a little to fit. */}
            <Text
              style={[styles.name, { color: color.ink }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
              maxFontSizeMultiplier={SOUND_ROW_MAX_SCALE}
            >
              {ambient.name}
            </Text>
          </View>
        </GlassSurface>
      </SoundSwitchMenu>
      <Pressable
        onPress={() => {
          holdPrompts(4000)
          ambient.toggle()
        }}
        accessibilityRole="button"
        accessibilityLabel={ambient.playing ? `Pause ${ambient.name}` : `Play ${ambient.name}`}
        style={({ pressed }) => [{ opacity: pressed ? 0.7 : 1 }]}
      >
        <GlassSurface key={glassKey} variant="pill" radius={SOUND_ROW_H / 2} interactive style={styles.round}>
          {ambient.playing ? (
            <Pause size={17} strokeWidth={2} color={color.ink} fill={color.ink} />
          ) : (
            <Play size={17} strokeWidth={2} color={color.ink} fill={color.ink} style={styles.playNudge} />
          )}
        </GlassSurface>
      </Pressable>
      <TimerButton
        onPress={() => {
          holdPrompts(4000)
          onTimer()
        }}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  row: {
    alignSelf: 'stretch',
    height: SOUND_ROW_H,
    flexDirection: 'row',
    gap: 10,
  },
  slot: {
    flex: 1,
  },
  pill: {
    height: SOUND_ROW_H,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 8,
  },
  open: {
    flex: 1,
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingRight: 16,
  },
  icon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  /** The play triangle sits a touch right of centre so it looks centred. */
  playNudge: {
    marginLeft: 2,
  },
  round: {
    width: SOUND_ROW_H,
    height: SOUND_ROW_H,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
