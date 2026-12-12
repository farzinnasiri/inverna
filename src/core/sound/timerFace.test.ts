import { describe, expect, it } from 'vitest'
import { UNTIL_LIGHTS_OUT } from '../night'
import { timerFace } from './timerFace'

const NOW = new Date(2026, 11, 11, 23, 0).getTime()
const MIN = 60_000
const face = (o: Partial<Parameters<typeof timerFace>[0]>) =>
  timerFace({ choice: 0, playing: false, stopAt: null, now: NOW, resolve: () => 135, ...o })

describe('timerFace', () => {
  it('shows a timer set with nothing playing, so setting one is never silent', () => {
    expect(face({ choice: 30 })).toEqual({ kind: 'minutes', minutes: 30 })
    expect(face({ choice: UNTIL_LIGHTS_OUT })).toEqual({ kind: 'clock', at: NOW + 135 * MIN })
  })

  it('counts down the real deadline while playing, not the choice a wind down overrode', () => {
    expect(face({ choice: 15, playing: true, stopAt: NOW + 45 * MIN })).toEqual({ kind: 'minutes', minutes: 45 })
    expect(face({ choice: 15, playing: true, stopAt: NOW + 20_000 })).toEqual({ kind: 'minutes', minutes: 1 })
    expect(face({ choice: 30, playing: true, stopAt: NOW + 200 * MIN })).toEqual({ kind: 'clock', at: NOW + 200 * MIN })
  })

  it('says nothing when the sound plays all night', () => {
    expect(face({ choice: 0 })).toBeNull()
    expect(face({ choice: 0, playing: true })).toBeNull()
  })
})
