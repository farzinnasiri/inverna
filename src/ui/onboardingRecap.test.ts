import { describe, expect, it } from 'vitest'
import { DEFAULT_SCHEDULE } from '@/core/night'
import { EMPTY_PROFILE } from '@/core/profile'
import { composeRecap, mindStageOf } from './onboardingRecap'

const schedule = { ...DEFAULT_SCHEDULE, bedtime: '23:00', rangeMinutes: 60 }

describe('composeRecap', () => {
  it('says each answer back, then that Inverna will use them', () => {
    const r = composeRecap({ ...EMPTY_PROFILE, mind: 0.9, habits: ['x_news', 'reading'] }, schedule)
    expect(r.lines.map((l) => l.text)).toEqual([
      'You fall asleep around 11:30 PM.',
      'By then, your mind is very busy.',
      'In bed, you usually read the news or read a book.',
    ])
    expect(r.closing).toBe('All set. Let’s begin.')
  })

  it('lists three habits the way a person would, and leaves out "Something else"', () => {
    const r = composeRecap({ ...EMPTY_PROFILE, habits: ['short_video', 'audio', 'games', 'other'] }, schedule)
    expect(r.lines[2]!.text).toBe('In bed, you usually watch videos, listen to something or play games.')
  })

  it('has its own line when none of the habits fit', () => {
    expect(composeRecap({ ...EMPTY_PROFILE, habits: [] }, schedule).lines[2]!.text).toBe('In bed, you have your own way of winding down.')
    expect(composeRecap({ ...EMPTY_PROFILE, habits: ['other'] }, schedule).lines[2]!.text).toBe('In bed, you have your own way of winding down.')
  })

  it('says the dials back only when they set them, each from its own page, and leads on to their sound', () => {
    const none = composeRecap(EMPTY_PROFILE, schedule)
    expect(none.lines).toHaveLength(3)
    expect(none.closing).toBe('All set. Let’s begin.')
    const both = composeRecap(EMPTY_PROFILE, schedule, { light: { warmthStep: 5, brightnessStep: 0 }, soundNext: true })
    expect(both.lines.slice(3)).toEqual([{ text: 'You like your screen very warm and as dark as it goes.', page: 'warmth' }])
    // Their sound is shown on the next page, not listed here.
    expect(both.closing).toBe('And one more thing.')
    expect(both.button).toBe('Show me')
    // One dial set, the other skipped: only what they set is said, from its own page.
    expect(composeRecap(EMPTY_PROFILE, schedule, { light: { warmthStep: 3, brightnessStep: null } }).lines[3]).toEqual({
      text: 'You like your screen warm.',
      page: 'warmth',
    })
    expect(composeRecap(EMPTY_PROFILE, schedule, { light: { warmthStep: null, brightnessStep: 2 } }).lines[3]).toEqual({
      text: 'You like your screen dim.',
      page: 'brightness',
    })
  })

  it('matches the mind question’s own stages', () => {
    expect(mindStageOf(0)).toBe('Quiet')
    expect(mindStageOf(0.3)).toBe('A little busy')
    expect(mindStageOf(1)).toBe('Very busy')
  })
})
