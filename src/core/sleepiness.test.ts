import { describe, expect, it } from 'vitest'
import { DEFAULT_SCHEDULE } from './night'
import {
  ASK_AGAIN_MS,
  ASK_AT,
  carriedPace,
  gameReading,
  leaveNight,
  MIN_MINUTES_HERE,
  MIN_MINUTES_PLAYING,
  nightStart,
  noteDrag,
  noteOutcome,
  noteTouch,
  OUTCOMES_START,
  PACE_START,
  paceScore,
  PROMPT_START,
  resumeNight,
  sleepiness,
  stepPrompt,
  type Pace,
  type SleepinessInput,
  type SleepPrompt,
} from './sleepiness'

// Bedtime 23:00, give or take: the range runs to midnight.
const schedule = { ...DEFAULT_SCHEDULE, enabled: true, bedtime: '23:00', rangeMinutes: 60, days: [0, 1, 2, 3, 4, 5, 6] }
const at = (h: number, m = 0) => new Date(2026, 11, h < 12 ? 4 : 3, h, m)
const quiet = (now: Date): SleepinessInput => ({
  now,
  schedule,
  windDown: null,
  feel: null,
  minutesPlaying: 5,
  pace: 0,
  soundMinutesLeft: null,
})

describe('how sleepy they seem', () => {
  // The light bug's lesson: nothing about sleep belongs on screen in the daytime.
  it('is nothing in the daytime, whatever else is true', () => {
    const everything = { ...quiet(at(11, 30)), windDown: 1, feel: { sleepy: 1, mind: 0 }, minutesPlaying: 60, pace: 1, soundMinutesLeft: 2 }
    expect(sleepiness(everything)).toBe(0)
  })

  // The old bedtime prompt asked once the sleep range was over; this has to keep doing that on its own.
  it('asks past the end of their sleep range on the clock alone, and not before bedtime', () => {
    expect(sleepiness(quiet(at(0, 10)))).toBeGreaterThanOrEqual(ASK_AT)
    expect(sleepiness(quiet(at(22, 30)))).toBeLessThan(ASK_AT)
    expect(sleepiness(quiet(at(23, 20)))).toBeLessThan(ASK_AT)
  })

  it('asks inside the range once the rest agrees: a wind down nearly over and a slowing pace', () => {
    expect(sleepiness({ ...quiet(at(23, 20)), windDown: 0.8, pace: 0.4 })).toBeGreaterThanOrEqual(ASK_AT)
  })

  it('holds back for someone who said they feel wide awake', () => {
    const base = { ...quiet(at(23, 30)), windDown: 0.6, pace: 0.4 }
    expect(sleepiness({ ...base, feel: { sleepy: 0, mind: 0.9 } })).toBeLessThan(sleepiness(base))
  })
})

describe('their pace', () => {
  const play = (gapsMs: number[], from: Pace = PACE_START, start = 0) => {
    let t = start
    let pace = noteTouch(from, t)
    for (const g of gapsMs) pace = noteTouch(pace, (t += g))
    return { pace, t }
  }

  it('counts slowing down against their own opening pace, not against anyone else’s', () => {
    const brisk = play([...Array(8).fill(500), ...Array(8).fill(1_500)])
    expect(paceScore(brisk.pace, brisk.t)).toBeGreaterThan(0.3)
    // Someone who always plays slowly isn't sleepy for it.
    const steady = play(Array(16).fill(1_500))
    expect(paceScore(steady.pace, steady.t)).toBe(0)
  })

  it('counts a long stillness, and not a short think', () => {
    const { pace, t } = play(Array(10).fill(600))
    expect(paceScore(pace, t + 10_000)).toBe(0)
    expect(paceScore(pace, t + 120_000)).toBe(1)
  })

  it('doesn’t take a finger moving the paddle for stillness', () => {
    let pace = noteTouch(PACE_START, 0)
    for (let t = 1_000; t <= 120_000; t += 1_000) pace = noteDrag(pace, t)
    expect(paceScore(pace, 120_000)).toBe(0)
  })

  it('takes a game’s own word over the touch pace, and still counts stillness', () => {
    const { pace, t } = play([...Array(8).fill(500), ...Array(8).fill(1_500)])
    expect(paceScore(pace, t, 0)).toBe(0)
    expect(paceScore(pace, t + 120_000, 0)).toBe(1)
  })
})

describe('what a game says', () => {
  const tries = (o: typeof OUTCOMES_START, slips: boolean[]) => slips.reduce(noteOutcome, o)
  const every = (n: number, of: number) => Array.from({ length: of }, (_, i) => i % n === 0)

  it('counts missing more than at the start, not missing a lot', () => {
    // 1 in 6 missed at first, then half: sleepy.
    const tiring = tries(OUTCOMES_START, [...every(10, 12), ...every(2, 12)])
    expect(gameReading(tiring, null)).toBeGreaterThan(0.7)
    // Someone who always misses half isn't sleepy for it.
    const steady = tries(OUTCOMES_START, every(2, 24))
    expect(gameReading(steady, null)).toBe(0)
  })

  it('says nothing until the game has said something', () => {
    expect(gameReading(OUTCOMES_START, null)).toBeUndefined()
    expect(gameReading(noteOutcome(OUTCOMES_START, false), null)).toBe(0)
    expect(gameReading(OUTCOMES_START, 0.7)).toBe(0.7)
  })
})

describe('the night, across games', () => {
  const minute = 60_000

  it('carries how sleepy they seemed into the next game, fading after a while', () => {
    const left = leaveNight(nightStart('n'), 0, 12, 0.8)
    expect(left.minutes).toBe(12)
    expect(carriedPace(left, 2 * minute)).toBe(0.8)
    expect(carriedPace(left, 20 * minute)).toBeLessThan(0.8)
    expect(carriedPace(left, 40 * minute)).toBe(0)
  })

  it('starts the minutes again after a long break, or a new night', () => {
    const left = leaveNight(nightStart('n'), 0, 12, 0)
    expect(resumeNight(left, 'n', 10 * minute).minutes).toBe(12)
    expect(resumeNight(left, 'n', 45 * minute).minutes).toBe(0)
    expect(resumeNight(left, 'next', minute).minutes).toBe(0)
  })
})

describe('the sleep prompt', () => {
  const check = (s: SleepPrompt, atMs: number, sleepy = 0.8, minutesPlaying = 10, minutesHere = 10) =>
    stepPrompt(s, { type: 'check', at: atMs, sleepiness: sleepy, minutesPlaying, minutesHere })
  const touches = (s: SleepPrompt, n: number, atMs: number) =>
    Array.from({ length: n }).reduce<SleepPrompt>((p) => stepPrompt(p, { type: 'touch', at: atMs }), s)

  it('never asks as a game opens, but counts the minutes played tonight in other games', () => {
    expect(check(PROMPT_START, 0, 0.9, MIN_MINUTES_PLAYING - 1).showing).toBe(false)
    expect(check(PROMPT_START, 0, 0.9, MIN_MINUTES_PLAYING).showing).toBe(true)
    // Twenty minutes in another game: a minute in this one is enough, and not less.
    expect(check(PROMPT_START, 0, 0.9, 20, MIN_MINUTES_HERE - 0.5).showing).toBe(false)
    expect(check(PROMPT_START, 0, 0.9, 20, MIN_MINUTES_HERE).showing).toBe(true)
  })

  it('takes leaving the game while it asks as a no', () => {
    const left = stepPrompt(check(PROMPT_START, 0), { type: 'leave', at: 1_000 })
    expect(left.showing).toBe(false)
    expect(check(left, 1_000 + ASK_AGAIN_MS - 1).showing).toBe(false)
  })

  it('folds back when they play on, and waits before asking again', () => {
    const shown = check(PROMPT_START, 0)
    expect(touches(shown, 3, 1_000).showing).toBe(true)
    const folded = touches(shown, 6, 1_000)
    expect(folded.showing).toBe(false)
    expect(check(folded, 1_000 + ASK_AGAIN_MS - 1).showing).toBe(false)
    expect(check(folded, 1_000 + ASK_AGAIN_MS).showing).toBe(true)
  })

  it('stops asking after three times in one night', () => {
    let s = PROMPT_START
    let t = 0
    for (let i = 0; i < 3; i++) {
      s = touches(check(s, t), 6, t)
      t += ASK_AGAIN_MS
    }
    expect(check(s, t).showing).toBe(false)
  })
})
