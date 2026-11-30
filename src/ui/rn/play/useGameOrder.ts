import { useMemo } from 'react'
import { gameOfTheNight, placeGames, playOrder } from '@/core/games/arrange'
import { nightKey } from '@/core/night'
import { profileIntent } from '@/core/profile'
import { useSettings } from '@/ui/state/settings'

export function useGameOrder(now: Date, unlocked: boolean) {
  const plays = useSettings((s) => s.plays)
  const pinned = useSettings((s) => s.pinnedGames)
  const profile = useSettings((s) => s.profile)
  const answered = useSettings((s) => s.checkInAnsweredNight)
  const intent = useSettings((s) => s.tonightIntent)
  const { placed, pageCount, livePins } = useMemo(() => {
    const { order, pins } = playOrder(plays, pinned, unlocked)
    const placed = placeGames(order)
    return { placed, pageCount: (placed.at(-1)?.page ?? 0) + 1, livePins: pins }
  }, [plays, pinned, unlocked])
  const recommendation = gameOfTheNight(answered === nightKey(now) ? intent : null, profile ? profileIntent(profile) : null, plays, unlocked)
  return { placed, pageCount, livePins, recommendation }
}
