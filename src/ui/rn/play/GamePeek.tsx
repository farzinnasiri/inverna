import { StyleSheet, Text, View } from 'react-native'
import { ChevronLeft, ChevronRight, Lock, Pin, PinOff, Play } from 'lucide-react-native'
import { gameMeta, type GameId } from '@/core/games/catalog'
import { latestBest, formatBestCompact } from '@/core/highscores'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { play as copy } from '@/ui/copy'
import { Button } from '@/ui/rn/controls'
import { GameGlyph } from '@/ui/rn/GameGlyph'
import { GlassSurface } from '@/ui/rn/Glass'
import { useHighScores } from '@/ui/state/highscores'
import { useSettings } from '@/ui/state/settings'

/**
 * The peek card: the game's board picture large on glass, what kind of game it
 * is and what it asks of you, the two lines that explain it, and what you've
 * done in it. Play, and pinning it to the first page (or taking it off).
 */
export function GamePeek({
  id,
  locked = false,
  pinned,
  pinsFull,
  canMoveEarlier,
  canMoveLater,
  onMovePin,
  onPlay,
  onPin,
}: {
  id: GameId
  locked?: boolean
  pinned: boolean
  pinsFull: boolean
  canMoveEarlier: boolean
  canMoveLater: boolean
  onMovePin: (direction: -1 | 1) => void
  onPlay: () => void
  onPin: () => void
}) {
  const { color } = useTokenColors()
  const meta = gameMeta(id)
  const plays = useSettings((s) => s.plays[id] ?? 0)
  const table = useHighScores((s) => s.table)
  const best = id !== 'pond' && id !== 'kumiko' ? formatBestCompact(id, latestBest(table, id)) : null
  const facts = [best ? copy.peekBest(best) : null, plays > 0 ? copy.peekPlays(plays) : copy.peekNew].filter(
    (f): f is string => Boolean(f),
  )
  const canPin = !locked && (pinned || !pinsFull)

  return (
    <View style={styles.peek}>
      <View style={styles.peekHead}>
        <GlassSurface variant="card" radius={22} style={styles.peekArt}>
          <GameGlyph id={id} size={52} />
        </GlassSurface>
        <View style={styles.peekTitles}>
          <Text style={[styles.peekKind, { color: color.accent }]}>{meta.classic}</Text>
          <Text style={[styles.peekName, { color: color.ink }]}>{meta.name}</Text>
          <Text style={[styles.peekEffect, { color: color.ink3 }]}>{meta.effect}</Text>
        </View>
      </View>

      <Text style={[styles.peekGoal, { color: color.ink }]}>{meta.line}</Text>
      <Text style={[styles.peekLine, { color: color.ink2 }]}>{meta.howTo[0]}</Text>

      <View style={styles.peekFacts}>
        {facts.map((f) => (
          <View key={f} style={[styles.peekFact, { borderColor: color.line }]}>
            <Text style={[styles.peekFactText, { color: color.ink2 }]}>{f}</Text>
          </View>
        ))}
      </View>

      <View style={styles.peekActions}>
        <Button variant={locked ? 'upgrade' : 'primary'} block onPress={onPlay}>
          {locked ? (
            <Lock size={15} strokeWidth={2} color="#FFFFFF" />
          ) : (
            <Play size={15} strokeWidth={2} color={color.accentInk} fill={color.accentInk} />
          )}
          <Text style={[styles.peekPlay, { color: locked ? '#FFFFFF' : color.accentInk }]}>
            {locked ? 'Unlock Inverna' : copy.peekPlay}
          </Text>
        </Button>
        {!locked ? (
          <Button variant="quiet" block onPress={onPin} disabled={!canPin}>
            {pinned ? (
              <PinOff size={15} strokeWidth={1.8} color={color.ink} />
            ) : (
              <Pin size={15} strokeWidth={1.8} color={canPin ? color.ink : color.ink3} />
            )}
            <Text style={[styles.peekPin, { color: canPin ? color.ink : color.ink3 }]}>
              {pinned ? copy.unpin : pinsFull ? copy.pinsFull : copy.pin}
            </Text>
          </Button>
        ) : null}
        {pinned && (canMoveEarlier || canMoveLater) ? (
          <View style={styles.pinOrder}>
            <View style={styles.pinOrderAction}>
              <Button variant="ghost" size="sm" block disabled={!canMoveEarlier} onPress={() => onMovePin(-1)}>
                <ChevronLeft size={15} color={canMoveEarlier ? color.ink2 : color.ink3} />
                {copy.movePinEarlier}
              </Button>
            </View>
            <View style={styles.pinOrderAction}>
              <Button variant="ghost" size="sm" block disabled={!canMoveLater} onPress={() => onMovePin(1)}>
                {copy.movePinLater}
                <ChevronRight size={15} color={canMoveLater ? color.ink2 : color.ink3} />
              </Button>
            </View>
          </View>
        ) : null}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  peek: {
    gap: 12,
    paddingTop: 2,
  },
  peekHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginBottom: 4,
  },
  peekArt: {
    width: 84,
    height: 84,
    alignItems: 'center',
    justifyContent: 'center',
  },
  peekTitles: {
    flex: 1,
    gap: 1,
  },
  peekKind: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.9,
    textTransform: 'uppercase',
  },
  peekName: {
    fontSize: 30,
    fontWeight: '600',
    letterSpacing: -0.7,
  },
  peekEffect: {
    fontSize: 14,
    fontWeight: '500',
  },
  peekGoal: {
    fontSize: 17,
    lineHeight: 24,
    fontWeight: '500',
  },
  peekLine: {
    fontSize: 15,
    lineHeight: 22,
  },
  peekFacts: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2,
    marginBottom: 8,
  },
  peekFact: {
    borderWidth: 1,
    borderRadius: 99,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  peekFactText: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  peekActions: {
    gap: 8,
  },
  pinOrder: { flexDirection: 'row', gap: 8 },
  pinOrderAction: { flex: 1 },
  peekPlay: {
    fontSize: 16,
    fontWeight: '600',
  },
  peekPin: {
    fontSize: 15,
    fontWeight: '500',
  },
})
