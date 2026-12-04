import { describe, expect, it } from 'vitest'
import { FREE_GAMES } from '../access'
import { PAGE_COLUMNS, PAGE_ROWS, placeGames, playOrder } from './arrange'
import { GAMES_BY_INTENT, type NightIntent } from './catalog'
import { GAMES } from './catalog'

describe('Play order', () => {
  it('updates from play counts immediately and keeps pins above the most-played games', () => {
    const first = playOrder({ nine: 2, drift: 1 }, ['pond'], true)
    const next = playOrder({ nine: 2, drift: 3 }, ['pond'], true)
    expect(first.order.slice(0, 3)).toEqual(['pond', 'nine', 'drift'])
    expect(next.order.slice(0, 3)).toEqual(['pond', 'drift', 'nine'])
    expect(new Set(next.order)).toEqual(new Set(GAMES.map(({ id }) => id)))
  })

  // Onboarding's answers used to change nothing on Play; before any plays, the order is their first guess.
  it('starts from the flagships and their answers, and lets play counts take over', () => {
    expect(playOrder({}, [], true, 'focus').order.slice(0, 3)).toEqual(['kumiko', 'lanterns', 'nine'])
    expect(playOrder({}, [], true, 'light').order.slice(0, 3)).toEqual(['kumiko', 'lanterns', 'settle'])
    expect(playOrder({ rally: 2 }, [], true, 'focus').order[0]).toBe('rally')
    // Free tier: what they can play comes first, still in the order their answers suggest.
    expect(playOrder({}, [], false, 'light').order.slice(0, 3)).toEqual(['kumiko', 'settle', 'pond'])
  })

  it('keeps every game, once, whatever the answers', () => {
    const all = GAMES.map(({ id }) => id).sort()
    for (const intent of [...(Object.keys(GAMES_BY_INTENT) as NightIntent[]), null]) {
      expect([...playOrder({}, [], true, intent).order].sort()).toEqual(all)
    }
  })

  it('shows playable games ahead of locked games and ignores locked or repeated pins', () => {
    const { order, pins } = playOrder({ nine: 30, settle: 1 }, ['nine', 'kumiko', 'kumiko'], false)
    expect(pins).toEqual(['kumiko'])
    expect(new Set(order.slice(0, FREE_GAMES.length))).toEqual(new Set(FREE_GAMES))
  })

  it('keeps all games reachable in reading order, one tile per spot on every page', () => {
    const { order } = playOrder({}, [], true)
    const placed = placeGames(order)
    expect(placed.map(({ id }) => id)).toEqual(order)
    const spots = placed.map(({ page, row, col }) => `${page}:${row}:${col}`)
    expect(new Set(spots).size).toBe(spots.length)
    // Reading order: left to right, then down, then the next page.
    const rank = placed.map(({ page, row, col }) => (page * PAGE_ROWS + row) * PAGE_COLUMNS + col)
    expect(rank).toEqual([...rank].sort((a, b) => a - b))
    expect(placed.every(({ row, col }) => row < PAGE_ROWS && col < PAGE_COLUMNS)).toBe(true)
  })
})
