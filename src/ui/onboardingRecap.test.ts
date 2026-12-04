import { describe, expect, it } from 'vitest'
import { DEFAULT_SCHEDULE } from '@/core/night'
import { EMPTY_PROFILE } from '@/core/profile'
import { composeRecap, mindStageOf } from './onboardingRecap'

const schedule = { ...DEFAULT_SCHEDULE, bedtime: '23:00', rangeMinutes: 60 }

describe('composeRecap', () => {
  it('says each answer back, then that Inverna will use them', () => {
    const r = composeRecap({ ...EMPTY_PROFILE, mind: 0.9, habits: ['x_news', 'reading'] }, schedule)
    expect(r.lines).toEqual([
      'You fall asleep around 11:30 PM.',
      'By then, your mind is very busy.',
      'In bed, you usually read the news or read a book.',
    ])
    expect(r.closing).toBe('All set. Let’s begin.')
  })

  it('lists three habits the way a person would, and leaves out "Something else"', () => {
    const r = composeRecap({ ...EMPTY_PROFILE, habits: ['short_video', 'audio', 'games', 'other'] }, schedule)
    expect(r.lines[2]).toBe('In bed, you usually watch videos, listen to something or play games.')
  })

  it('has its own line when none of the habits fit', () => {
    expect(composeRecap({ ...EMPTY_PROFILE, habits: [] }, schedule).lines[2]).toBe('In bed, you have your own way of winding down.')
    expect(composeRecap({ ...EMPTY_PROFILE, habits: ['other'] }, schedule).lines[2]).toBe('In bed, you have your own way of winding down.')
  })

  it('matches the mind question’s own stages', () => {
    expect(mindStageOf(0)).toBe('Quiet')
    expect(mindStageOf(0.3)).toBe('A little busy')
    expect(mindStageOf(1)).toBe('Very busy')
  })
})
