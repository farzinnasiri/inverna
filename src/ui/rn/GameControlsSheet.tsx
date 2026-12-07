import { Pressable, StyleSheet, View } from 'react-native'
import { Text } from '@/ui/rn/Text'
import { Pause, Play, Volume2, VolumeX } from 'lucide-react-native'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { useAmbientToggle, useSound } from '@/ui/state/sound'
import { PillSlider, Sheet } from './controls'
import { GlassSurface } from './Glass'
import { LightControls } from './LightControls'
import { SoundGlyph } from './SoundGlyph'

export function GameControlsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { color } = useTokenColors()
  return (
    <Sheet
      open={open}
      onClose={onClose}
      label="Sound & light"
      compact
      header={
        <Text accessibilityRole="header" style={[styles.title, { color: color.ink }]}>
          Sound & light
        </Text>
      }
    >
      {open ? <GameControlsBody /> : null}
    </Sheet>
  )
}

function GameControlsBody() {
  const { color } = useTokenColors()
  const volume = useSound((s) => s.volume)
  const setVolume = useSound((s) => s.setVolume)
  const ambient = useAmbientToggle()

  return (
    <View style={styles.body}>
      <GlassSurface variant="card" radius={18} accent={ambient.playing} style={styles.soundCard}>
        <Pressable
          onPress={ambient.toggle}
          accessibilityRole="button"
          accessibilityLabel={ambient.playing ? `Pause ${ambient.name}` : `Play ${ambient.name}`}
          style={({ pressed }) => [styles.soundRow, { opacity: pressed ? 0.8 : 1 }]}
        >
          <View
            style={[
              styles.soundIconWrap,
              {
                backgroundColor: ambient.playing ? color.accentWash : color.surface2,
                borderColor: ambient.playing ? 'rgba(194, 161, 95, 0.34)' : color.line,
              },
            ]}
          >
            <SoundGlyph icon={ambient.icon} size={17} color={ambient.playing ? color.accent : color.ink2} />
          </View>
          <View style={styles.soundMeta}>
            <Text style={[styles.soundName, { color: color.ink }]} numberOfLines={1}>
              {ambient.name}
            </Text>
            <Text style={[styles.soundState, { color: ambient.playing ? color.accent : color.ink3 }]}>
              {ambient.playing ? 'Playing' : 'Paused'}
            </Text>
          </View>
          <GlassSurface variant="pill" radius={19} accent={ambient.playing} style={styles.playBtn}>
            {ambient.playing ? (
              <Pause size={15} strokeWidth={2} color={color.accent} fill={color.accent} />
            ) : (
              <Play size={15} strokeWidth={2} color={color.ink} fill={color.ink} style={styles.playOffset} />
            )}
          </GlassSurface>
        </Pressable>
      </GlassSurface>

      <PillSlider
        title="Volume"
        value={volume}
        onChange={setVolume}
        valueLabel={(v) => `${Math.round(v * 100)}%`}
        left={<VolumeX size={16} color={color.ink3} />}
        right={<Volume2 size={17} color={color.ink} />}
      />

      <LightControls inGame />
    </View>
  )
}

const styles = StyleSheet.create({
  title: {
    fontSize: 20,
    fontWeight: '600',
    letterSpacing: -0.3,
    marginBottom: 14,
  },
  body: {
    gap: 16,
  },
  soundCard: {
    overflow: 'hidden',
  },
  soundRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  soundIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 12,
    borderCurve: 'continuous',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  soundMeta: {
    flex: 1,
    gap: 1,
  },
  soundName: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  soundState: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  playBtn: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playOffset: {
    marginLeft: 1.5,
  },
})
