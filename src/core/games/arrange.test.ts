import { describe, expect, it } from 'vitest'
import { canPlayGame, FREE_GAMES } from '../access'
import { gameOfTheNight, placeGames, playOrder } from './arrange'
import { GAMES } from './catalog'

describe('Play order', () => {
  it('updates from play counts immediately and keeps pins above the most-played games', () => {
    const first = playOrder({ nine: 2, drift: 1 }, ['pond'], true)
    const next = playOrder({ nine: 2, drift: 3 }, ['pond'], true)
    expect(first.order.slice(0, 3)).toEqual(['pond', 'nine', 'drift'])
    expect(next.order.slice(0, 3)).toEqual(['pond', 'drift', 'nine'])
    expect(new Set(next.order)).toEqual(new Set(GAMES.map(({ id }) => id)))
  })

  it('shows playable games ahead of locked games and ignores locked or repeated pins', () => {
    const { order, pins } = playOrder({ nine: 30, settle: 1 }, ['nine', 'kumiko', 'kumiko'], false)
    expect(pins).toEqual(['kumiko'])
    expect(new Set(order.slice(0, FREE_GAMES.length))).toEqual(new Set(FREE_GAMES))
  })

  it('keeps all games reachable in reading order on two pages without overlap', () => {
    const { order } = playOrder({}, [], true)
    const placed = placeGames(order)
    expect(placed.map(({ id }) => id)).toEqual(order)
    for (const page of [0, 1]) {
      const tiles = placed.filter((tile) => tile.page === page)
      expect(tiles.map(({ row, col }) => [row, col])).toEqual([[0, 0], [1, 0], [1, 1], [1, 2], [2, 0], [2, 1], [2, 2]])
      expect(tiles.filter((tile) => tile.wide)).toEqual([tiles[0]])
    }
  })
})

describe('Game of the Night', () => {
  it('uses the check-in first and only recommends games the person can play', () => {
    expect(gameOfTheNight('focus', 'melt', {}, true)).toBe('nine')
    const freePick = gameOfTheNight('focus', 'melt', {}, false)
    expect(freePick && canPlayGame(freePick, false)).toBe(true)
  })

  it('can suggest a familiar game that fits, and has a default when nothing is known', () => {
    expect(gameOfTheNight(null, 'melt', { hue: 10 }, true)).toBe('hue')
    expect(gameOfTheNight(null, 'melt', { rally: 10 }, true)).toBe('kumiko')
    expect(gameOfTheNight(null, null, {}, false)).toBe('kumiko')
  })
})
