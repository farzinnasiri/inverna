import { router } from 'expo-router'
import { canPlayGame } from '@/core/access'
import { gameMeta, type GameId } from '@/core/games/catalog'
import { useNav } from '@/ui/state/nav'
import { useSettings } from '@/ui/state/settings'
import { isAppUnlocked } from '@/ui/state/unlock'

/** A second tap this soon is the same tap: it doesn't open a second game on top of the first. */
const SAME_TAP_MS = 700
let lastLaunchAt = 0

/**
 * Open a game, from wherever it was tapped: its tile on Play, its card, or
 * the bedtime sheet. Counts as a play. A locked one opens Inverna Premium
 * instead.
 */
export function launchGame(id: GameId): void {
  if (!canPlayGame(id, isAppUnlocked())) {
    useNav.getState().openPaywall('game', gameMeta(id).name)
    return
  }
  const now = Date.now()
  if (now - lastLaunchAt < SAME_TAP_MS) return
  lastLaunchAt = now
  const st = useSettings.getState()
  st.set({ lastGame: id, plays: { ...st.plays, [id]: (st.plays[id] ?? 0) + 1 } })
  router.push(`/game/${id}`)
}
