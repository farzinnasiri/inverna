import { StyleSheet, View } from 'react-native'
import { Text } from '@/ui/rn/Text'
import { GripHorizontal, Lock, Pin, PinOff, Play } from 'lucide-react-native'
import { gameMeta, type GameId } from '@/core/games/catalog'
import { describeBest, latestBest } from '@/core/highscores'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { play as copy } from '@/ui/copy'
import { Button } from '@/ui/rn/controls'
import { GameGlyph } from '@/ui/rn/GameGlyph'
import { GlassSurface } from '@/ui/rn/Glass'
import { UPGRADE_INK } from '@/ui/rn/Paywall'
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
  pinLocked = false,
  pinsFull,
  canReorder,
  onReorder,
  onPlay,
  onPin,
}: {
  id: GameId
  locked?: boolean
  pinned: boolean
  /** Free plan: pinning is Premium (the button says so, and opens it). */
  pinLocked?: boolean
  pinsFull: boolean
  /** Two or more pins: offer to drag them into order. */
  canReorder: boolean
  onReorder: () => void
  onPlay: () => void
  onPin: () => void
}) {
  const { color } = useTokenColors()
  const meta = gameMeta(id)
  const plays = useSettings((s) => s.plays[id] ?? 0)
  const table = useHighScores((s) => s.table)
  const bestValue = id !== 'pond' && id !== 'kumiko' ? latestBest(table, id) : null
  const facts = [bestValue !== null ? describeBest(id, bestValue) : null, plays > 0 ? copy.peekPlays(plays) : copy.peekNew].filter((f): f is string => Boolean(f))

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
            <Play size={15} strokeWidth={2} color={color.ink} fill={color.ink} />
          )}
          <Text style={[styles.peekPlay, { color: locked ? '#FFFFFF' : color.ink }]}>
            {locked ? 'Inverna Premium' : copy.peekPlay}
          </Text>
        </Button>
        {!locked ? (
          <PinButton pinned={pinned} pinLocked={pinLocked} pinsFull={pinsFull} label={copy.pin} onPress={onPin} />
        ) : null}
        {pinned && canReorder ? (
          <Button variant="quiet" size="sm" block onPress={onReorder}>
            <GripHorizontal size={15} color={color.ink2} />
            {copy.reorder}
          </Button>
        ) : null}
      </View>
    </View>
  )
}

/** Pin / Unpin, in a game's card. */
export function PinButton({
  pinned,
  pinLocked,
  pinsFull,
  label,
  onPress,
}: {
  pinned: boolean
  pinLocked: boolean
  pinsFull: boolean
  label: string
  onPress: () => void
}) {
  const { color } = useTokenColors()
  const enabled = pinned || pinLocked || !pinsFull
  return (
    <Button variant="quiet" block onPress={onPress} disabled={!enabled}>
      {pinned ? (
        <PinOff size={15} strokeWidth={1.8} color={color.ink} />
      ) : pinLocked ? (
        <Lock size={14} strokeWidth={1.9} color={UPGRADE_INK} />
      ) : (
        <Pin size={15} strokeWidth={1.8} color={enabled ? color.ink : color.ink3} />
      )}
      <Text style={[styles.pinLabel, { color: enabled ? color.ink : color.ink3 }]}>
        {pinned ? copy.unpin : pinsFull && !pinLocked ? copy.pinsFull : label}
      </Text>
    </Button>
  )
}

const styles = StyleSheet.create({
  pinLabel: {
    fontSize: 15,
    fontWeight: '500',
  },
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
  peekPlay: {
    fontSize: 16,
    fontWeight: '600',
  },
})
