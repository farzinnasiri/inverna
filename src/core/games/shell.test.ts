import { describe, expect, it } from 'vitest'
import { SHELL_START, shellPause, shellReducer, type ShellEvent, type ShellState } from './shell'

const run = (events: ShellEvent[], from: ShellState = SHELL_START) => events.reduce(shellReducer, from)

describe('game shell', () => {
  // Closing Help used to strand start-gated games behind a missing door.
  it('returns from Help to the door and resumes only when the player enters', () => {
    const door = run([{ type: 'open', sheet: 'help', paused: true }, { type: 'close' }])
    expect(door.sheet).toBe('door')
    const playing = shellReducer(door, { type: 'enter' })
    expect(playing.sheet).toBeNull()
    expect(shellPause(door, playing)).toBe(false)
  })

  it('closing a sheet opened during play goes back to play', () => {
    const playing = run([{ type: 'enter' }])
    const open = shellReducer(playing, { type: 'open', sheet: 'audio', paused: false })
    const closed = shellReducer(open, { type: 'close' })
    expect(closed.sheet).toBeNull()
    expect(shellPause(playing, open)).toBe(true)
    expect(shellPause(open, closed)).toBe(false)
  })

  it('closing a sheet opened from Pause goes back to Pause', () => {
    const playing = run([{ type: 'enter' }])
    const open = shellReducer(playing, { type: 'open', sheet: 'help', paused: true })
    const closed = shellReducer(open, { type: 'close' })
    expect(closed.sheet).toBeNull()
    expect(shellPause(open, closed)).toBeNull()
  })

  // A new game started from Pause used to open behind Pause again.
  it('New game from Pause plays at once', () => {
    const open = run([{ type: 'enter' }, { type: 'open', sheet: 'new', paused: true }])
    const started = shellReducer(open, { type: 'startOver' })
    expect(started.sheet).toBeNull()
    expect(shellPause(open, started)).toBe(false)
  })
})
