import { describe, expect, it } from 'vitest'
import { FREE_GAMES } from '../access'
import { GAMES, type GameId } from './catalog'
import { suggestGames, type SuggestInput } from './suggest'

const someone: SuggestInput = { intent: 'melt', plays: {}, saved: null, unlocked: true, turn: 0, lateness: 'early' }
const allPlayed = Object.fromEntries(GAMES.map((g, i) => [g.id, i + 1])) as Record<GameId, number>

describe('a game before bed', () => {
  // A locked game here would be an ad in the middle of going to sleep.
  it('is never locked, and two on the free plan', () => {
    for (const intent of ['melt', 'focus', 'light'] as const)
      for (const saved of [null, 'kumiko', 'nine'] as const)
        for (let turn = 0; turn < 12; turn++) {
          const offered = suggestGames({ ...someone, intent, saved, turn, unlocked: false })
          expect(offered.every(({ id }) => FREE_GAMES.includes(id))).toBe(true)
          expect(offered.length).toBe(2)
        }
  })

  it('never offers the same game or gives the same reason twice', () => {
    for (const intent of ['melt', 'focus', 'light'] as const)
      for (const unlocked of [true, false])
        for (const plays of [{}, allPlayed, { settle: 4 }])
          for (const saved of [null, 'kumiko', 'hue'] as const)
            for (let turn = 0; turn < 12; turn++) {
              const offered = suggestGames({ ...someone, intent, unlocked, plays, saved, turn })
              expect(new Set(offered.map((o) => o.id)).size).toBe(offered.length)
              expect(new Set(offered.map((o) => o.why)).size).toBe(offered.length)
              expect(offered.length).toBeGreaterThan(0)
              expect(offered.length).toBeLessThanOrEqual(unlocked ? 3 : 2)
            }
  })

  it('only says what is true', () => {
    const played = suggestGames({ ...someone, plays: allPlayed, saved: null })
    expect(played.some((o) => o.why === 'untried')).toBe(false)
    expect(played.find((o) => o.why === 'favourite')?.id).toBe(GAMES.at(-1)!.id)
    // Two played just as much: neither is the most.
    expect(suggestGames({ ...someone, plays: { hue: 6, dim: 6 } }).some((o) => o.why === 'favourite')).toBe(false)
    // Opened once isn't a favourite.
    expect(suggestGames({ ...someone, plays: { hue: 1 } }).some((o) => o.why === 'favourite')).toBe(false)
    // Premium lapsed: the game they left is locked now.
    expect(suggestGames({ ...someone, saved: 'hue', unlocked: false }).some((o) => o.why === 'saved')).toBe(false)
  })

  it('puts no hard puzzle in front of someone who did not pick one up', () => {
    const hard: GameId[] = ['nine', 'weave', 'drift', 'dim']
    for (const intent of ['melt', 'focus', 'light'] as const)
      for (let turn = 0; turn < 12; turn++)
        expect(suggestGames({ ...someone, intent, turn }).some((o) => hard.includes(o.id))).toBe(false)
    expect(suggestGames({ ...someone, saved: 'nine' })).toContainEqual({ id: 'nine', why: 'saved' })
  })

  it('moves on from night to night, so it is not always the same game', () => {
    const firsts = new Set(Array.from({ length: 4 }, (_, turn) => suggestGames({ ...someone, turn })[0]!.id))
    expect(firsts.size).toBeGreaterThan(2)
  })
})

describe('how late it is', () => {
  const hard = ['nine', 'weave', 'drift', 'dim']
  // Something new at 2 AM is something to figure out, and the hard ones are hard work.
  it('late, offers only what’s easy to stop: nothing new, nothing hard, whatever they said', () => {
    for (const intent of ['melt', 'focus', 'light'] as const)
      for (const saved of [null, 'nine', 'hue'] as const)
        for (let turn = 0; turn < 8; turn++) {
          const offered = suggestGames({ ...someone, intent, saved, turn, lateness: 'late' })
          expect(offered.some((o) => o.why === 'untried')).toBe(false)
          expect(offered.some((o) => hard.includes(o.id))).toBe(false)
          expect(offered.some((o) => o.why === 'busy' || o.why === 'awake')).toBe(false)
          expect(offered.length).toBeGreaterThan(0)
        }
  })

  it('near bedtime, nothing new; early, something new is still on offer', () => {
    expect(suggestGames({ ...someone, lateness: 'near' }).some((o) => o.why === 'untried')).toBe(false)
    expect(suggestGames({ ...someone, lateness: 'early' }).some((o) => o.why === 'untried')).toBe(true)
  })
})
