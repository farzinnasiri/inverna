/**
 * The order of the games on Play, and which ones Inverna suggests tonight.
 *
 * The order is set once a night (Play keeps it until the next one) so tiles
 * never move while someone is using the app:
 * 1. Their favourite, once they've played enough to tell, goes first.
 * 2. Underneath, the order for their usual intent (from onboarding).
 * Pins go on top of that (`playOrder`).
 *
 * Tonight's check-in doesn't move anything. It picks two games that Play
 * marks in place (`tonightPicks`).
 *
 * Pure: no React, no time.
 */
import { canPlayGame } from '../access'
import { GAMES, GAMES_BY_INTENT, type GameId, type NightIntent } from './catalog'

/** Plays in total before favourites count, and plays of one game before it can be one. */
export const LEARN_AFTER_PLAYS = 10
export const FAVOURITE_MIN_PLAYS = 3

/** Their favourites, most played first; empty until they've played enough to tell. */
export function favourites(plays: Partial<Record<GameId, number>>): GameId[] {
  const total = Object.values(plays).reduce((a, b) => a + (b ?? 0), 0)
  if (total < LEARN_AFTER_PLAYS) return []
  return (Object.entries(plays) as [GameId, number][])
    .filter(([, n]) => n >= FAVOURITE_MIN_PLAYS)
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => id)
}

/** The night's order: their favourite they can play first, then the usual intent's order. */
export function arrangeGames({
  usual,
  plays,
  unlocked = true,
}: {
  /** From onboarding; null if skipped. */
  usual: NightIntent | null
  plays: Partial<Record<GameId, number>>
  unlocked?: boolean
}): GameId[] {
  const known = new Set(GAMES.map((g) => g.id))
  const order = GAMES_BY_INTENT[usual ?? 'melt'].filter((id) => known.has(id))
  const fav = favourites(plays).find((id) => canPlayGame(id, unlocked) && order.includes(id))
  return fav ? [fav, ...order.filter((id) => id !== fav)] : [...order]
}

/** How many games Play marks for tonight. */
export const PICKS = 2

/**
 * The games to suggest tonight: the first ones for tonight's check-in, or,
 * before (or without) a check-in, for their usual intent, with their
 * favourite first. Empty when Inverna knows nothing yet, so nothing is marked
 * for no reason.
 */
export function tonightPicks({
  tonight,
  usual,
  plays,
  unlocked = true,
}: {
  tonight: NightIntent | null
  usual: NightIntent | null
  plays: Partial<Record<GameId, number>>
  unlocked?: boolean
}): GameId[] {
  const intent = tonight ?? usual
  if (!intent) return []
  const forIntent = GAMES_BY_INTENT[intent].filter((id) => canPlayGame(id, unlocked))
  // Tonight's answer decides alone; on a usual night their favourite leads if it suits the intent.
  const fav = tonight
    ? []
    : favourites(plays)
        .filter((id) => canPlayGame(id, unlocked) && forIntent.slice(0, 6).includes(id))
        .slice(0, 1)
  return [...fav, ...forIntent.filter((id) => !fav.includes(id))].slice(0, PICKS)
}

/* ------------------------------------------------------------- the pages */

/**
 * Play shows the games on pages you swipe sideways, like Sounds. A page is
 * two columns and three rows; a game in a row of its own takes both columns
 * (the wide tile). The first game on every page is wide.
 */
export const PAGE_SIZE = 5
/** Pinned games fill the first page, so there can be as many as it holds. */
export const PIN_LIMIT = PAGE_SIZE
const PAGE_ROWS = 3

export interface PageSlot {
  page: number
  row: number
  col: 0 | 1
  wide: boolean
}

/**
 * The order on Play: pinned games first (in the order they were put), then the
 * night's order. On the free tier the playable games come next and the locked
 * ones after, so the first page shows every free game and a couple of locked
 * ones, which is how people learn there's more.
 */
export function playOrder(base: readonly GameId[], pinned: readonly GameId[], unlocked: boolean): GameId[] {
  const playable = (id: GameId) => canPlayGame(id, unlocked)
  const pins = pinned.filter((id, i) => base.includes(id) && playable(id) && pinned.indexOf(id) === i).slice(0, PIN_LIMIT)
  const rest = base.filter((id) => !pins.includes(id))
  return unlocked ? [...pins, ...rest] : [...pins, ...rest.filter(playable), ...rest.filter((id) => !playable(id))]
}

/** How many games go on each page: full pages of five, then the rest (14 → 5, 5, 4). */
export function pageSizes(total: number): number[] {
  const sizes: number[] = []
  for (let left = total; left > 0; left -= PAGE_SIZE) sizes.push(Math.min(PAGE_SIZE, left))
  return sizes
}

/**
 * Where each of `n` games sits on one page. Six cells, so `6 - n` rows hold a
 * single wide game: the top row first, then the bottom, then the middle
 * (5 → wide, pair, pair; 4 → wide, pair, wide).
 */
export function pageSlots(n: number): Omit<PageSlot, 'page'>[] {
  const count = Math.max(0, Math.min(PAGE_ROWS * 2, n))
  const wideRows = new Set([0, 2, 1].slice(0, Math.max(0, PAGE_ROWS * 2 - count)))
  const out: Omit<PageSlot, 'page'>[] = []
  for (let row = 0; row < PAGE_ROWS && out.length < count; row++) {
    if (wideRows.has(row)) out.push({ row, col: 0, wide: true })
    else {
      out.push({ row, col: 0, wide: false })
      if (out.length < count) out.push({ row, col: 1, wide: false })
    }
  }
  return out
}

/** Every game's place, page by page, in Play's order. */
export function placeGames(order: readonly GameId[]): (PageSlot & { id: GameId })[] {
  const out: (PageSlot & { id: GameId })[] = []
  let start = 0
  pageSizes(order.length).forEach((size, page) => {
    pageSlots(size).forEach((slot, i) => out.push({ id: order[start + i]!, page, ...slot }))
    start += size
  })
  return out
}
