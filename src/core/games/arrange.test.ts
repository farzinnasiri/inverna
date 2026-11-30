import { describe, expect, it } from 'vitest'
import { canPlayGame, FREE_GAMES } from '../access'
import { arrangeGames, favourites, PICKS, pageSizes, pageSlots, placeGames, playOrder, tonightPicks } from './arrange'
import { GAMES, GAMES_BY_INTENT } from './catalog'

describe('arranging the games on Play', () => {
  it('orders by the usual intent with no favourite, every game once', () => {
    const order = arrangeGames({ usual: 'focus', plays: {} })
    expect(order[0]).toBe('nine')
    expect(new Set(order).size).toBe(GAMES.length)
  })

  it('waits for enough plays before calling anything a favourite', () => {
    expect(favourites({ weave: 4 })).toEqual([])
    expect(favourites({ weave: 6, rally: 3, pond: 1 })).toEqual(['weave', 'rally'])
  })

  it('puts the favourite first', () => {
    const order = arrangeGames({ usual: 'melt', plays: { weave: 6, rally: 4 } })
    expect(order[0]).toBe('weave')
    expect(new Set(order).size).toBe(GAMES.length)
  })

  it('on the free tier, puts their favourite free game first, not a locked one', () => {
    const order = arrangeGames({ usual: 'melt', plays: { weave: 12, settle: 7 }, unlocked: false })
    expect(canPlayGame('weave', false)).toBe(false)
    expect(order[0]).toBe('settle')
  })

  it('keeps every free game ahead of the locked ones on the free tier', () => {
    for (const usual of ['melt', 'focus', 'light', null] as const) {
      const order = playOrder(arrangeGames({ usual, plays: { weave: 12, rally: 8 }, unlocked: false }), [], false)
      expect(new Set(order.slice(0, FREE_GAMES.length))).toEqual(new Set(FREE_GAMES))
      expect(new Set(order).size).toBe(GAMES.length)
    }
  })
})

describe("tonight's picks", () => {
  it('marks nothing when Inverna knows nothing', () => {
    expect(tonightPicks({ tonight: null, usual: null, plays: {} })).toEqual([])
  })

  it("follows tonight's check-in over the usual intent", () => {
    expect(tonightPicks({ tonight: 'light', usual: 'melt', plays: {} })).toEqual(GAMES_BY_INTENT.light.slice(0, PICKS))
  })

  it('puts a fitting favourite first on a usual night', () => {
    const picks = tonightPicks({ tonight: null, usual: 'melt', plays: { lanterns: 8, chime: 4 } })
    expect(picks[0]).toBe('lanterns')
    expect(new Set(picks).size).toBe(PICKS)
  })

  it("ignores a favourite that doesn't suit the intent", () => {
    const picks = tonightPicks({ tonight: null, usual: 'melt', plays: { rally: 12 } })
    expect(picks).toEqual(GAMES_BY_INTENT.melt.slice(0, PICKS))
  })

  it('only recommends playable free games on the free tier', () => {
    for (const intent of ['melt', 'focus', 'light'] as const) {
      const picks = tonightPicks({ tonight: intent, usual: null, plays: { lanterns: 10 }, unlocked: false })
      expect(picks).toHaveLength(PICKS)
      for (const id of picks) expect(FREE_GAMES).toContain(id)
    }
  })
})

describe('the pages on Play', () => {
  const base = arrangeGames({ usual: 'melt', plays: {} })

  it('fits all 14 games on three pages: five, five, four', () => {
    expect(pageSizes(14)).toEqual([5, 5, 4])
    const placed = placeGames(base)
    expect(new Set(placed.map((p) => p.id)).size).toBe(14)
    expect(placed.filter((p) => p.page === 2)).toHaveLength(4)
  })

  it('makes the first game on every page wide, and a page of four wide at top and bottom', () => {
    expect(pageSlots(5).map((s) => s.wide)).toEqual([true, false, false, false, false])
    expect(pageSlots(4).map((s) => [s.row, s.wide])).toEqual([[0, true], [1, false], [1, false], [2, true]])
    expect(pageSlots(6).every((s) => !s.wide)).toBe(true)
  })

  it('puts pinned games first, in the order they were pinned, then the night order', () => {
    const order = playOrder(base, ['rally', 'hue'], true)
    expect(order.slice(0, 2)).toEqual(['rally', 'hue'])
    expect(order).toHaveLength(14)
    expect(new Set(order).size).toBe(14)
  })

  it('ignores pins it cannot honour: locked, unknown, repeated, or past the first page', () => {
    expect(playOrder(base, ['rally', 'kumiko'], false)[0]).toBe('kumiko')
    expect(playOrder(base, ['hue', 'hue'], true).filter((id) => id === 'hue')).toHaveLength(1)
    const many = playOrder(base, ['rally', 'hue', 'nine', 'dim', 'weave', 'chime'], true)
    expect(many.slice(0, 5)).toEqual(['rally', 'hue', 'nine', 'dim', 'weave'])
  })

  it('shows every free game and two locked ones on the first page of the free tier', () => {
    const free = arrangeGames({ usual: 'focus', plays: {}, unlocked: false })
    const first = placeGames(playOrder(free, [], false)).filter((p) => p.page === 0)
    expect(first).toHaveLength(5)
    expect(first.filter((p) => canPlayGame(p.id, false))).toHaveLength(3)
    expect(first.slice(0, 3).every((p) => canPlayGame(p.id, false))).toBe(true)
  })
})
