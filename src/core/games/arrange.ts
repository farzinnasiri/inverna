import { canPlayGame } from '../access'
import { FLAGSHIPS, GAMES, GAMES_BY_INTENT, type GameId, type NightIntent } from './catalog'

type Plays = Partial<Record<GameId, number>>

/** Every page is the same grid of equal tiles: nothing to win a bigger spot, so no rule for who gets it. */
export const PAGE_COLUMNS = 3
export const PAGE_ROWS = 3
const PAGE_SIZE = PAGE_ROWS * PAGE_COLUMNS
export const PIN_LIMIT = 5

export interface PageSlot {
  page: number
  row: number
  col: number
}

/**
 * The first guess, before they've played: the flagships, then the game that
 * fits what onboarding learned best, then the rest in that fit. Never shown
 * as a suggestion; it's only where the order starts.
 */
export function firstGuess(intent: NightIntent | null): GameId[] {
  const fit = GAMES_BY_INTENT[intent ?? 'melt']
  const known = new Set(GAMES.map(({ id }) => id))
  return [...FLAGSHIPS, ...fit.filter((id) => !FLAGSHIPS.includes(id))].filter((id) => known.has(id))
}

/**
 * Play's order: pins, then games they can play, most played first. Ties (at
 * first, every game) keep the first guess's order, so play counts take over
 * from onboarding one game at a time.
 */
export function playOrder(plays: Plays, pinned: readonly GameId[], unlocked: boolean, intent: NightIntent | null = null) {
  const playable = (id: GameId) => canPlayGame(id, unlocked)
  const pins = [...new Set(pinned)].filter(playable).slice(0, PIN_LIMIT)
  const guess = firstGuess(intent)
  const rank = (id: GameId) => {
    const i = guess.indexOf(id)
    return i < 0 ? guess.length : i
  }
  const rest = GAMES.map(({ id }) => id).filter((id) => !pins.includes(id))
  rest.sort((a, b) => Number(playable(b)) - Number(playable(a)) || (plays[b] ?? 0) - (plays[a] ?? 0) || rank(a) - rank(b))
  return { order: [...pins, ...rest], pins }
}

export function placeGames(order: readonly GameId[]): (PageSlot & { id: GameId })[] {
  return order.map((id, index) => {
    const slot = index % PAGE_SIZE
    return { id, page: Math.floor(index / PAGE_SIZE), row: Math.floor(slot / PAGE_COLUMNS), col: slot % PAGE_COLUMNS }
  })
}
