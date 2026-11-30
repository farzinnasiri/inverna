import { useEffect, useMemo } from 'react'
import { canPlayGame } from '@/core/access'
import { arrangeGames, PIN_LIMIT, placeGames, playOrder, tonightPicks } from '@/core/games/arrange'
import { GAMES, type GameId } from '@/core/games/catalog'
import { nightKey } from '@/core/night'
import { profileIntent } from '@/core/profile'
import { useSettings } from '@/ui/state/settings'

/**
 * The games on Play: their order, where each sits, which are marked for
 * tonight, and which pins are honoured.
 *
 * The night's order is set once a night, so games never move by themselves
 * while someone is using Play (a game opened counts as a play, which changes
 * favourites). Only their own pins move things, and only when they pin.
 */
export function useGameOrder(now: Date, unlocked: boolean) {
  const onboarded = useSettings((s) => s.onboarded)
  const profile = useSettings((s) => s.profile)
  const plays = useSettings((s) => s.plays)
  const playLayout = useSettings((s) => s.playLayout)
  const pinned = useSettings((s) => s.pinnedGames)
  const checkInAnsweredNight = useSettings((s) => s.checkInAnsweredNight)
  const tonightIntent = useSettings((s) => s.tonightIntent)
  const setSettings = useSettings((s) => s.set)
  const usual = profile ? profileIntent(profile) : null
  const night = nightKey(now)
  const layoutFresh =
    playLayout !== null &&
    playLayout.night === night &&
    playLayout.usual === usual &&
    playLayout.unlocked === unlocked &&
    playLayout.order.length === GAMES.length &&
    Array.isArray(playLayout.picks)
  const layout = useMemo(() => {
    if (layoutFresh) return playLayout
    return {
      night,
      usual,
      unlocked,
      order: arrangeGames({ usual, plays, unlocked }),
      picks: tonightPicks({ tonight: null, usual, plays, unlocked }),
    }
    // A fresh layout ignores later plays on purpose: that's what keeps it still.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutFresh, playLayout, night, usual, unlocked])
  useEffect(() => {
    if (!layoutFresh && onboarded) setSettings({ playLayout: layout })
  }, [layoutFresh, layout, onboarded, setSettings])
  const tonightPlan = checkInAnsweredNight === night ? tonightIntent : null
  const picks = useMemo(
    () => new Set<GameId>(tonightPlan ? tonightPicks({ tonight: tonightPlan, usual, plays: {}, unlocked }) : layout.picks),
    [tonightPlan, usual, layout, unlocked],
  )
  const order = useMemo(() => playOrder(layout.order, pinned, unlocked), [layout, pinned, unlocked])
  const placed = useMemo(() => placeGames(order), [order])
  const pageCount = placed.reduce((n, p) => Math.max(n, p.page + 1), 1)
  /** The pins actually honoured (playable, on the first page), in order. */
  const livePins = useMemo(() => {
    const honoured = pinned.filter((id, i) => pinned.indexOf(id) === i && order.includes(id) && canPlayGame(id, unlocked))
    return order.slice(0, Math.min(PIN_LIMIT, honoured.length))
  }, [order, pinned, unlocked])
  return { order, placed, pageCount, picks, livePins }
}
