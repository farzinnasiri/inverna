import { describe, expect, it } from 'vitest'
import { HINT_NIGHTS, hintDue, hintShown, hintUsed, isHintState } from './hints'

describe('hints', () => {
  it('comes once a night, on three nights at most, so it never nags', () => {
    let s = hintShown(undefined, 'n1')
    expect(hintDue(s, 'n1')).toBe(false)
    expect(hintDue(s, 'n2')).toBe(true)
    for (let i = 2; i <= HINT_NIGHTS; i++) s = hintShown(s, `n${i}`)
    expect(hintDue(s, 'n9')).toBe(false)
  })

  it('stops for good once they use the control', () => {
    expect(hintDue(hintUsed(undefined), 'n1')).toBe(false)
    expect(hintDue(undefined, 'n1')).toBe(true)
  })

  it('reads back only a well-formed state', () => {
    expect(isHintState({ nights: ['a'], used: false })).toBe(true)
    expect(isHintState({ nights: [1], used: false })).toBe(false)
  })
})
