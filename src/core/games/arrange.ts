import { canPlayGame } from '../access'
import { GAMES, GAMES_BY_INTENT, type GameId, type NightIntent } from './catalog'

type Plays = Partial<Record<GameId, number>>

export function gameOfTheNight(tonight: NightIntent | null, usual: NightIntent | null, plays: Plays, unlocked: boolean): GameId | undefined {
  const games = GAMES_BY_INTENT[tonight ?? usual ?? 'melt'].filter((id) => canPlayGame(id, unlocked))
  // A check-in takes precedence. Otherwise a well-established favourite can lead if it fits.
  if (!tonight && usual && Object.values(plays).reduce((total, count) => total + count, 0) >= 10) {
    let favourite: GameId | undefined
    let best = 2
    for (const id of games.slice(0, 6)) {
      const count = plays[id] ?? 0
      if (count > best) {
        best = count
        favourite = id
      }
    }
    if (favourite) return favourite
  }
  return games[0]
}

export const PAGE_COLUMNS = 3
const PAGE_SIZE = 1 + 2 * PAGE_COLUMNS
export const PIN_LIMIT = 5

export interface PageSlot {
  page: number
  row: number
  col: number
  wide: boolean
}

export function playOrder(plays: Plays, pinned: readonly GameId[], unlocked: boolean) {
  const playable = (id: GameId) => canPlayGame(id, unlocked)
  const pins = [...new Set(pinned)].filter(playable).slice(0, PIN_LIMIT)
  const rest = GAMES.map(({ id }) => id).filter((id) => !pins.includes(id))
  rest.sort((a, b) => Number(playable(b)) - Number(playable(a)) || (plays[b] ?? 0) - (plays[a] ?? 0))
  return { order: [...pins, ...rest], pins }
}

export function placeGames(order: readonly GameId[]): (PageSlot & { id: GameId })[] {
  return order.map((id, index) => {
    const slot = index % PAGE_SIZE
    const wide = slot === 0
    return {
      id,
      page: Math.floor(index / PAGE_SIZE),
      wide,
      row: wide ? 0 : 1 + Math.floor((slot - 1) / PAGE_COLUMNS),
      col: wide ? 0 : (slot - 1) % PAGE_COLUMNS,
    }
  })
}
