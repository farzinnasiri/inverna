import { useMemo } from 'react'
import { placeGames, playOrder } from '@/core/games/arrange'
import { nightKey } from '@/core/night'
import { profileIntent } from '@/core/profile'
import { useEraseEpoch } from '@/ui/state/eraseAll'
import { useSettings } from '@/ui/state/settings'

/**
 * The games on Play. Onboarding's answers make the first guess (playOrder);
 * then they're sorted by how often each is played, but with the
 * counts as they stood when the night began: opening a game counts as a play,
 * and coming back from it must never move the tiles. Only pins move things
 * straight away, because they're the person's own doing.
 */
export function useGameOrder(now: Date, unlocked: boolean) {
  const pinned = useSettings((s) => s.pinnedGames)
  const profile = useSettings((s) => s.profile)
  const intent = profile ? profileIntent(profile) : null
  const night = nightKey(now)
  const eraseEpoch = useEraseEpoch((s) => s.epoch)
  // Read once a night, not watched (see above); re-read immediately after Erase all data.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const plays = useMemo(() => useSettings.getState().plays, [night, eraseEpoch])
  const { placed, pageCount, livePins } = useMemo(() => {
    const { order, pins } = playOrder(plays, pinned, unlocked, intent)
    const placed = placeGames(order)
    return { placed, pageCount: (placed.at(-1)?.page ?? 0) + 1, livePins: pins }
  }, [plays, pinned, unlocked, intent])
  return { placed, pageCount, livePins }
}
