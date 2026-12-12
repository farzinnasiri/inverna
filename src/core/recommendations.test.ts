import { describe, expect, it } from 'vitest'
import { FREE_GAMES } from './access'
import { PAGE_COLUMNS, PAGE_ROWS, placeGames, playOrder } from './games/arrange'
import { FLAGSHIPS, GAMES } from './games/catalog'
import { EMPTY_PROFILE, profileDifficulty, profileIntent, soundOrder } from './profile'
import { PRESETS } from './sound/catalog'
import { SOUND_PAGE_SIZE, SOUND_PIN_LIMIT, soundPages } from './sound/soundPages'

describe('onboarding profile', () => {
  it('maps mind and habits to intent, difficulty, and sound order without dropping any preset', () => {
    expect(profileIntent({ ...EMPTY_PROFILE, mind: 0.85 })).toBe('focus')
    expect(profileIntent({ ...EMPTY_PROFILE, mind: 0.2 })).toBe('melt')
    expect(profileDifficulty({ ...EMPTY_PROFILE, habits: ['games'] })).toBe('medium')
    expect(profileDifficulty({ ...EMPTY_PROFILE, mind: 0.2, habits: ['audio'] })).toBe('easy')

    const nature = soundOrder({ ...EMPTY_PROFILE, liked: { nature: 1, music: -1 } })
    const music = soundOrder({ ...EMPTY_PROFILE, liked: { nature: -1, music: 1 } })
    for (const order of [nature, music]) {
      expect([...order].sort()).toEqual(PRESETS.map(p => p.id).sort())
    }
    expect(nature.indexOf('hearth')).toBeLessThan(nature.indexOf('nocturne'))
    expect(music.indexOf('hearth')).toBeGreaterThan(music.indexOf('nocturne'))
  })
})

describe('Play & Sounds arrangement', () => {
  it('orders Play games by pins, play counts, onboarding guess, and free-first when locked', () => {
    const fresh = playOrder({}, [], true, 'focus').order
    expect(fresh.slice(0, FLAGSHIPS.length)).toEqual(FLAGSHIPS)

    const pinned = playOrder({ settle: 9, dim: 3 }, ['hue', 'dim'], true, null)
    expect(pinned.order.slice(0, 3)).toEqual(['hue', 'dim', 'settle'])

    // Free users see free games first; pins on locked games are hidden until unlocked.
    const free = playOrder({ hue: 20, settle: 1 }, ['hue', 'pond'], false, null)
    expect(free.pins).toEqual(['pond'])
    expect(free.order.slice(0, FREE_GAMES.length).sort()).toEqual([...FREE_GAMES].sort())

    const placed = placeGames(fresh)
    expect(placed.map(slot => slot.id).sort()).toEqual(GAMES.map(game => game.id).sort())
    const occupied = new Set(placed.map(({ page, row, col }) => `${page}/${row}/${col}`))
    expect(occupied.size).toBe(placed.length)
    expect(placed.every(({ row, col }) => row >= 0 && row < PAGE_ROWS && col >= 0 && col < PAGE_COLUMNS)).toBe(true)
    expect(placed[PAGE_ROWS * PAGE_COLUMNS]).toMatchObject({ page: 1, row: 0, col: 0 })
  })

  it('moves valid pins to the front without dropping or duplicating sounds across pages', () => {
    const items = Array.from({ length: SOUND_PAGE_SIZE * 2 + 1 }, (_, i) => ({ id: `s${i}` }))
    const pins = items.slice(-SOUND_PIN_LIMIT).reverse()
    const pages = soundPages(items, ['gone', pins[0]!.id, ...pins.map(p => p.id), items[1]!.id])
    expect(pages[0]!.slice(0, pins.length)).toEqual(pins)
    expect(pages.every(page => page.length <= SOUND_PAGE_SIZE)).toBe(true)
    expect(pages.flat()).toEqual([...pins, ...items.slice(0, -pins.length)])
  })
})
