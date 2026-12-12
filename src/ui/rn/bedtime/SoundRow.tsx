import { Pressable, StyleSheet, View } from 'react-native'
import { Pause, Play } from 'lucide-react-native'
import { paletteFamily, resolveBackdrop, SCENE_PALETTES } from '@/core/backdrop/scenes'
import { presetById, type SoundIconId } from '@/core/sound/catalog'
import { bedtimeSheet as copy } from '@/ui/copy'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { Text } from '@/ui/rn/Text'
import { useSettings } from '@/ui/state/settings'
import { useSound } from '@/ui/state/sound'
import { GlassSurface } from '../Glass'
import { SoundGlyph } from '../SoundGlyph'
import { rgbaOf } from './rgba'

interface SoundInfo {
  name: string
  icon: SoundIconId
  ink: string
  why: string
  /** A few words: what's in it. */
  hint: string
  own: boolean
}

export function soundInfo(id: string): SoundInfo {
  const preset = presetById(id)
  if (preset) {
    return { name: preset.name, icon: preset.icon, ink: SCENE_PALETTES[preset.scene].caustic, why: copy.why[id] ?? preset.hint, hint: preset.hint, own: false }
  }
  const mine = useSettings.getState().customSounds.find((s) => s.id === id)
  const mix = mine?.mix ?? null
  return {
    name: mine?.name ?? 'Your sound',
    icon: mine?.icon ?? 'mix',
    ink: SCENE_PALETTES[paletteFamily(resolveBackdrop(null, mix))].caustic,
    why: copy.ownWhy,
    hint: mine?.hint || copy.ownWhy,
    own: true,
  }
}

/**
 * One of the three sounds, as a row: its icon, its name and why it suits
 * them, and a word on the right only where there's something to say (it's
 * playing, it's the best for now, it's theirs).
 */
export function SoundRow({
  id,
  picked,
  best,
  onPress,
  onPlay,
}: {
  id: string
  picked: boolean
  best: boolean
  onPress: () => void
  onPlay: () => void
}) {
  const { color } = useTokenColors()
  const info = soundInfo(id)
  const playing = useSound((s) => s.playing && (s.presetId === id || s.mixMeta?.id === id))
  const tag = playing ? copy.playingTag : best ? copy.bestTag : null
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: picked }}
      accessibilityLabel={`${info.name}${tag ? `, ${tag}` : ''}. ${info.why}`}
      style={({ pressed }) => [{ transform: [{ scale: pressed ? 0.98 : 1 }] }]}
    >
      <GlassSurface
        variant="card"
        radius={18}
        tint={picked ? rgbaOf(info.ink, 0.18) : undefined}
        interactive
        style={[styles.row, picked ? { borderColor: rgbaOf(info.ink, 0.55) } : null]}
      >
        <View style={[styles.rowIcon, { backgroundColor: rgbaOf(info.ink, picked ? 0.22 : 0.1) }]}>
          <SoundGlyph icon={info.icon} size={17} color={picked ? info.ink : color.ink2} />
        </View>
        <View style={styles.rowWords}>
          <View style={styles.rowTop}>
            <Text style={[styles.rowName, { color: color.ink }]} numberOfLines={1}>
              {info.name}
            </Text>
            {tag ? (
              <Text style={[styles.rowTag, { color: info.ink, borderColor: rgbaOf(info.ink, 0.4) }]} numberOfLines={1}>
                {tag}
              </Text>
            ) : null}
          </View>
          {/* Cut in the middle, never shrunk: their own sound's list of parts can run long. */}
          <Text style={[styles.rowWhy, { color: color.ink3 }]} numberOfLines={1} adjustsFontSizeToFit={false} ellipsizeMode="middle">
            {info.hint}
          </Text>
        </View>
        {/* Its own button at the row's end, centred: the words keep their place, only a little narrower. */}
        <Pressable
          onPress={onPlay}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={`${playing ? copy.pauseSound : copy.playSound} ${info.name}`}
          style={({ pressed }) => [
            styles.rowPlay,
            { backgroundColor: rgbaOf(info.ink, playing ? 0.24 : 0.12), borderColor: rgbaOf(info.ink, playing ? 0.5 : 0.28) },
            pressed ? { transform: [{ scale: 0.92 }] } : null,
          ]}
        >
          {playing ? (
            <Pause size={15} strokeWidth={2.2} color={info.ink} fill={info.ink} />
          ) : (
            <Play size={15} strokeWidth={2.2} color={info.ink} fill={info.ink} style={{ marginLeft: 2 }} />
          )}
        </Pressable>
      </GlassSurface>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 54,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  rowIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowWords: {
    flex: 1,
    gap: 2,
  },
  rowPlay: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rowName: {
    flexShrink: 1,
    fontSize: 15.5,
    lineHeight: 20,
    fontWeight: '600',
  },
  rowTag: {
    marginLeft: 'auto',
    fontSize: 11.5,
    fontWeight: '600',
    borderWidth: 1,
    borderRadius: 10,
    overflow: 'hidden',
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  rowWhy: {
    fontSize: 13,
    lineHeight: 17,
  },
})
