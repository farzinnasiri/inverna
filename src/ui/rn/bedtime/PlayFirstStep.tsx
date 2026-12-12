import { Pressable, StyleSheet, View } from 'react-native'
import { Play } from 'lucide-react-native'
import { gameMeta, type GameId } from '@/core/games/catalog'
import type { GameSuggestion } from '@/core/games/suggest'
import { playFirst as copy } from '@/ui/copy'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { Text } from '@/ui/rn/Text'
import { GameGlyph } from '../GameGlyph'
import { GlassSurface } from '../Glass'

/**
 * "Want to play something first?": a game or three, each with the reason it's
 * there. A tap on one starts it, with a play timer already chosen (the moon's
 * ring in the game). Not playing is the sheet's Skip.
 */
export function PlayFirstStep({ games, onPlay }: { games: readonly GameSuggestion[]; onPlay: (id: GameId) => void }) {
  const { color } = useTokenColors()
  return (
    <View style={styles.step}>
      <View style={styles.cards}>
        {games.map(({ id, why }) => {
          const { name } = gameMeta(id)
          return (
            <Pressable
              key={id}
              onPress={() => onPlay(id)}
              accessibilityRole="button"
              accessibilityLabel={`${name}. ${copy.why[why]}`}
              accessibilityHint={copy.playHint}
              style={({ pressed }) => [styles.press, { transform: [{ scale: pressed ? 0.98 : 1 }] }]}
            >
              <GlassSurface variant="card" radius={20} interactive style={styles.card}>
                <GameGlyph id={id} size={44} />
                <View style={styles.words}>
                  <Text style={[styles.name, { color: color.ink }]} numberOfLines={1}>
                    {name}
                  </Text>
                  <Text style={[styles.why, { color: color.ink2 }]}>{copy.why[why]}</Text>
                </View>
                <View style={[styles.play, { borderColor: color.lineStrong }]}>
                  <Play size={15} strokeWidth={2.2} color={color.ink} fill={color.ink} style={styles.playIcon} />
                </View>
              </GlassSurface>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  step: {
    flex: 1,
    gap: 10,
  },
  cards: {
    flex: 1,
    gap: 10,
  },
  press: {
    flex: 1,
    minHeight: 76,
    maxHeight: 124,
  },
  card: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  words: {
    flex: 1,
    gap: 3,
  },
  name: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
  },
  why: {
    fontSize: 14.5,
    lineHeight: 19,
  },
  play: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playIcon: {
    marginLeft: 2,
  },
})
