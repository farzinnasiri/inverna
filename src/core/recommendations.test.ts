import { describe, expect, it } from 'vitest'
import { FREE_GAMES } from './access'
import { placeGames, playOrder } from './games/arrange'
import { GAMES, type GameId } from './games/catalog'
import { EMPTY_PROFILE, profileDifficulty, profileIntent, soundOrder } from './profile'
import { PRESETS } from './sound/catalog'
import { livePins, SOUND_PAGE_SIZE, SOUND_PIN_LIMIT, soundPages } from './sound/soundPages'
import { DAY_ANSWERS, NOW_ANSWERS, planTonight } from './tonight'

describe('onboarding profile & evening check-in', () => {
  it('maps mind and habits to intent, difficulty, and sound order without dropping any preset', () => {
    expect(profileIntent({ ...EMPTY_PROFILE, mind: 0.85 })).toBe('focus')
    expect(profileIntent({ ...EMPTY_PROFILE, mind: 0.2 })).toBe('melt')
    expect(profileDifficulty({ ...EMPTY_PROFILE, habits: ['games'] })).toBe('medium')
    expect(profileDifficulty({ ...EMPTY_PROFILE, mind: 0.2, habits: ['audio'] })).toBe('easy')

    const ordered = soundOrder({ ...EMPTY_PROFILE, mind: 0.8, liked: { nature: 1, music: -1 } })
    expect(ordered).toHaveLength(PRESETS.length)
    expect(['hearth', 'low-tide', 'still-horizon', 'mist-pine', 'midnight-cove']).toContain(ordered[0])
    expect(['nocturne', 'ink-reverie', 'adagio-dusk', 'amber-study']).toContain(ordered.at(-1))
  })

  it('produces two distinct valid presets for every check-in answer pair', () => {
    const ids = new Set(PRESETS.map((p) => p.id))
    for (const day of DAY_ANSWERS) {
      for (const now of NOW_ANSWERS) {
        const plan = planTonight(day, now)
        expect(ids.has(plan.sounds[0])).toBe(true)
        expect(ids.has(plan.sounds[1])).toBe(true)
        expect(plan.sounds[0]).not.toBe(plan.sounds[1])
      }
    }
    expect(planTonight('stressful', 'overthinking').intent).toBe('focus')
    expect(planTonight('calm', 'sleepy').intent).toBe('melt')
  })
})

describe('Play & Sounds arrangement', () => {
  it('orders Play games by pins, play counts, onboarding guess, and free-first when locked', () => {
    const fresh = playOrder({}, [], true, 'focus').order
    expect(fresh).toHaveLength(GAMES.length)
    expect(fresh.slice(0, 2)).toEqual(['kumiko', 'lanterns'])

    const pinned = playOrder({ settle: 9, dim: 3 }, ['hue', 'dim'], true, null)
    expect(pinned.order.slice(0, 3)).toEqual(['hue', 'dim', 'settle'])

    // Free users see free games first; pins on locked games are hidden until unlocked.
    const free = playOrder({ hue: 20, settle: 1 }, ['hue', 'pond'], false, null)
    expect(free.pins).toEqual(['pond'])
    expect(free.order.slice(0, FREE_GAMES.length).every((id: GameId) => FREE_GAMES.includes(id))).toBe(true)

    const placed = placeGames(fresh)
    expect(placed).toHaveLength(GAMES.length)
    expect(placed[0]).toMatchObject({ page: 0, row: 0, col: 0 })
    expect(placed[9]).toMatchObject({ page: 1, row: 0, col: 0 })
  })

  it('paginates Sounds in 6-item pages with deduplicated, capped pins on page 0', () => {
    const items = Array.from({ length: 13 }, (_, i) => ({ id: `s${i}` }))
    const pages = soundPages(items, ['s10', 's10', 'missing', 's2', 's4', 's6', 's8'])
    expect(pages.map((p) => p.length)).toEqual([SOUND_PAGE_SIZE, SOUND_PAGE_SIZE, 1])
    expect(pages[0]!.slice(0, SOUND_PIN_LIMIT).map((x) => x.id)).toEqual(['s10', 's2', 's4', 's6'])
    expect(livePins(['s1', 's1', 'gone', 's2'], ['s1', 's2'])).toEqual(['s1', 's2'])
  })
})
