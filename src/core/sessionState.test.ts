import { describe, expect, it } from 'vitest'
import {
  cameStraightBack,
  decodeSession,
  descentOf,
  fadesToDark,
  landingOf,
  MORE_MIN,
  NAP_ASK_MS,
  napAlarmAt,
  playTimeUp,
  sessionFromV1,
  sessionFromV2,
  sessionReducer,
  SESSION_START,
  type Phase,
  type SessionEvent,
  type SessionState,
} from './sessionState'

const MIN = 60_000
const t = (d: string) => new Date(d).getTime()
const run = (from: SessionState, ...events: SessionEvent[]) => events.reduce(sessionReducer, from)

/** 3 PM: ten minutes of a game, then a twenty-minute nap. */
const three = t('2026-12-05T15:00:00')
const toNap = run(SESSION_START, { type: 'beforeNap', now: three, minutes: 10, nap: 20 })
const due = run(toNap, { type: 'tick', now: three + 10 * MIN })
const at = (min: number, sec = 0) => three + min * MIN + sec * 1000

describe('getting ready for bed', () => {
  const ten = t('2026-12-05T22:00:00')
  const ready = run(SESSION_START, { type: 'windDown', now: ten, minutes: 30 })

  it('goes dark at its end, not when someone happens to look', () => {
    expect(run(ready, { type: 'tick', now: ten + 30 * MIN - 1 })).toBe(ready)
    const night = { kind: 'asleep', at: ten + 30 * MIN }
    expect(run(ready, { type: 'tick', now: ten + 30 * MIN })).toEqual({ phase: night, sleptAt: ten + 30 * MIN })
    // The phone slept through it: the same answer two hours later.
    expect(run(ready, { type: 'tick', now: ten + 150 * MIN }).phase).toEqual(night)
  })

  it('found the next morning, it was last night: no dark left up, and good morning is due', () => {
    const seven = t('2026-12-06T07:00:00')
    const found = run(ready, { type: 'tick', now: seven })
    expect(found).toEqual({ phase: { kind: 'awake' }, sleptAt: ten + 30 * MIN })
    expect(run(found, { type: 'open', now: seven }).phase).toEqual({ kind: 'morning' })
  })

  // The phone's clock moved back a day left a wind down that would dim the screen for a day.
  it('ends if the clock is moved back to before it began', () => {
    expect(run(ready, { type: 'tick', now: ten - 60 * MIN }).phase).toEqual({ kind: 'awake' })
  })

  it('never asks whether it is time for a nap', () => {
    for (let m = 30; m < 60; m++) expect(run(ready, { type: 'tick', now: ten + m * MIN }).phase.kind).toBe('asleep')
  })

  it('is the only curve that ends in the dark by itself', () => {
    expect(fadesToDark(ready.phase)).not.toBeNull()
    expect(fadesToDark(run(ready, { type: 'game', now: ten + MIN }).phase)).toBeNull()
    expect(fadesToDark(toNap.phase)).toBeNull()
  })
})

// The bug this is for: getting ready went dark in the middle of the game they'd started it with.
describe('a game while getting ready for bed', () => {
  const ten = t('2026-12-05T22:00:00')
  const ready = run(SESSION_START, { type: 'windDown', now: ten, minutes: 15 })
  const playing = run(ready, { type: 'game', now: ten + MIN })

  it('goes on as the play timer, with the same time, and never goes dark by itself', () => {
    expect(playing.phase).toEqual({ kind: 'playTimer', startedAt: ten, minutes: 15 })
    for (const m of [15, 30, 90]) expect(run(playing, { type: 'tick', now: ten + m * MIN }).phase.kind).toBe('playTimer')
  })

  it('lets the moon ask once the time is up, and not before', () => {
    expect(playTimeUp(playing.phase, ten + 15 * MIN - 1)).toBe(false)
    expect(playTimeUp(playing.phase, ten + 15 * MIN)).toBe(true)
  })

  it('goes dark when they say so, and that is the night’s sleep start', () => {
    const slept = run(playing, { type: 'sleep', now: ten + 20 * MIN, at: ten + 20 * MIN })
    expect(slept).toEqual({ phase: { kind: 'asleep', at: ten + 20 * MIN }, sleptAt: ten + 20 * MIN })
  })

  it('is over by the next day, however long it was left', () => {
    expect(run(playing, { type: 'tick', now: t('2026-12-06T09:00:00') }).phase.kind).toBe('awake')
  })
})

describe('the play timer', () => {
  const ten = t('2026-12-05T22:00:00')
  const timer = run(SESSION_START, { type: 'playTimer', now: ten, minutes: 20 })

  it('changed while it runs, keeps easing from where it is: the light never jumps back to the start', () => {
    const changed = run(timer, { type: 'playTimer', now: ten + 10 * MIN, minutes: 30 })
    expect(changed.phase).toEqual({ kind: 'playTimer', startedAt: ten, minutes: 40 })
    expect(descentOf(changed.phase)?.startedAt).toBe(ten)
  })

  it('changes a nap’s time to play when it’s before a nap, and never starts a night then', () => {
    const changed = run(toNap, { type: 'playTimer', now: at(4), minutes: 15 })
    expect(changed.phase).toMatchObject({ kind: 'beforeNap', startedAt: three, minutes: 19, nap: { minutes: 20 } })
  })

  it('can’t be set over the dark', () => {
    const night = run(SESSION_START, { type: 'sleep', now: ten, at: ten })
    expect(run(night, { type: 'playTimer', now: ten + MIN, minutes: 20 })).toBe(night)
    const nap = run(due, { type: 'nap', now: at(11), at: at(11), minutes: 20 })
    expect(run(nap, { type: 'playTimer', now: at(12), minutes: 20 })).toBe(nap)
  })

  it('up in the night, it’s being up: a quick one still undoes the night’s start', () => {
    const night = run(SESSION_START, { type: 'sleep', now: ten, at: ten })
    const up = run(night, { type: 'up', now: ten + 2 * MIN })
    const playing = run(up, { type: 'playTimer', now: ten + 3 * MIN, minutes: 10 })
    expect(playing).toEqual({ phase: { kind: 'playTimer', startedAt: ten + 3 * MIN, minutes: 10 }, sleptAt: null })
  })
})

describe('playing before a nap', () => {
  it('asks when the time is up, and only once it is', () => {
    expect(run(toNap, { type: 'tick', now: at(9, 59) })).toBe(toNap)
    expect(due.phase).toMatchObject({ kind: 'napDue', nap: { minutes: 20, extended: false } })
    expect(run(due, { type: 'tick', now: at(10, 30) })).toBe(due)
  })

  // A nap must never look like the night.
  it('ends as a nap however it ends, and never begins a night', () => {
    const now = run(due, { type: 'nap', now: at(10, 5), at: at(10, 5), minutes: 20 })
    const byItself = run(due, { type: 'tick', now: at(10) + NAP_ASK_MS })
    for (const s of [now, byItself]) {
      expect(s.phase).toMatchObject({ kind: 'napping', minutes: 20 })
      expect(s.sleptAt).toBeNull()
      expect(run(s, { type: 'open', now: at(200) }).phase.kind).not.toBe('morning')
    }
  })

  it('gives five more minutes once, and then asks again', () => {
    const more = run(due, { type: 'more', now: at(10, 20) })
    expect(more.phase).toMatchObject({ kind: 'beforeNap', startedAt: three, nap: { minutes: 20, extended: true } })
    expect(run(more, { type: 'tick', now: at(10 + MORE_MIN, 19) })).toBe(more)
    const again = run(more, { type: 'tick', now: at(10 + MORE_MIN, 20) })
    expect(again.phase.kind).toBe('napDue')
    // Tapping it twice, or again the second time, changes nothing.
    expect(run(again, { type: 'more', now: at(15, 30) })).toBe(again)
    expect(run(more, { type: 'more', now: at(10, 21) })).toBe(more)
  })

  it('left alone, begins a minute after it asked, however late the app notices', () => {
    const napAt = at(10) + NAP_ASK_MS
    expect(run(due, { type: 'tick', now: napAt - 1 })).toBe(due)
    const nap = { kind: 'napping', at: napAt, minutes: 20, alarm: true }
    expect(run(due, { type: 'tick', now: napAt }).phase).toEqual(nap)
    // Inverna left in the middle of the game, opened again while the nap would be on.
    expect(run(toNap, { type: 'tick', now: at(25) }).phase).toEqual(nap)
    // Opened hours later: there was no nap.
    expect(run(toNap, { type: 'tick', now: at(180) })).toEqual(SESSION_START)
  })

  it('keeps the nap past 6 PM', () => {
    const late = t('2026-12-05T17:55:00')
    const s = run(SESSION_START, { type: 'beforeNap', now: late, minutes: 10, nap: 20 }, { type: 'tick', now: late + 12 * MIN })
    expect(s.phase.kind).toBe('napping')
  })

  it('keeps the night they woke from', () => {
    const slept = t('2026-12-05T01:00:00')
    const s = run({ ...SESSION_START, sleptAt: slept }, { type: 'beforeNap', now: three, minutes: 10, nap: 20 }, { type: 'tick', now: at(12) })
    expect(s.sleptAt).toBe(slept)
  })

  it('is off when they stop it, or start getting ready for bed instead', () => {
    expect(run(toNap, { type: 'awake', now: at(5) })).toEqual(SESSION_START)
    const bed = run(toNap, { type: 'windDown', now: at(5), minutes: 30 })
    expect(run(bed, { type: 'tick', now: at(35) }).phase.kind).toBe('asleep')
  })
})

describe('the nap’s alarm', () => {
  it('rings when the nap would end, and moves with it', () => {
    // Before it begins: when it would end if it began by itself.
    expect(napAlarmAt(toNap.phase, at(1))).toBe(at(10) + NAP_ASK_MS + 20 * MIN)
    const nap = run(due, { type: 'nap', now: at(10, 30), at: at(10, 30), minutes: 20 })
    expect(napAlarmAt(nap.phase, at(11))).toBe(at(30, 30))
    const more = run(due, { type: 'more', now: at(10, 20) })
    expect(napAlarmAt(more.phase, at(11))).toBe(at(10, 20) + MORE_MIN * MIN + NAP_ASK_MS + 20 * MIN)
  })

  it('turned off, stays off for that nap, through being asked and the nap itself', () => {
    const off = run(toNap, { type: 'alarmOff' })
    const nap = run(off, { type: 'tick', now: at(10) }, { type: 'nap', now: at(11), at: at(11), minutes: 20 })
    expect(napAlarmAt(nap.phase, at(12))).toBeNull()
    expect(napAlarmAt(run(nap, { type: 'up', now: at(13) }, { type: 'back', now: at(14) }).phase, at(14))).toBeNull()
  })

  it('is never for the night, and never in the past', () => {
    const night = run(SESSION_START, { type: 'windDown', now: three, minutes: 10 })
    expect(napAlarmAt(night.phase, at(1))).toBeNull()
    const nap = run(SESSION_START, { type: 'nap', now: three, at: three, minutes: 20 })
    expect(napAlarmAt(nap.phase, at(20))).toBeNull()
  })
})

describe('the dark, and back', () => {
  const eleven = t('2026-12-04T23:10:00')
  const night = run(SESSION_START, { type: 'sleep', now: eleven, at: eleven })

  it('at 3 AM lands on Sounds and the night still began at 11; at 7 it is good morning', () => {
    const threeAm = t('2026-12-05T03:00:00')
    expect(landingOf(night, threeAm)).toBe('sounds')
    const back = run(night, { type: 'open', now: threeAm }, { type: 'awake', now: threeAm }, { type: 'sleep', now: threeAm, at: threeAm })
    expect(back.sleptAt).toBe(eleven)

    const seven = t('2026-12-05T07:00:00')
    expect(landingOf(back, seven)).toBe('play')
    const morning = run(back, { type: 'open', now: seven })
    expect(morning).toEqual({ phase: { kind: 'morning' }, sleptAt: eleven })
    const greeted = run(morning, { type: 'awake', now: seven })
    expect(greeted).toEqual(SESSION_START)
    expect(run(greeted, { type: 'open', now: seven + MIN })).toBe(greeted)
  })

  it('straight back, it never happened; up first, it is when they got up that counts', () => {
    const five = eleven + 5 * MIN
    expect(cameStraightBack(night.phase, five)).toBe(true)
    expect(run(night, { type: 'awake', now: five }).sleptAt).toBeNull()
    const up = run(night, { type: 'up', now: five })
    expect(run(up, { type: 'awake', now: eleven + 60 * MIN }).sleptAt).toBeNull()
    expect(run(night, { type: 'awake', now: eleven + 60 * MIN }).sleptAt).toBe(eleven)
  })

  it('up and back is the same dark', () => {
    const up = run(night, { type: 'up', now: eleven + 5 * MIN })
    expect(up.phase.kind).toBe('up')
    expect(run(up, { type: 'back', now: eleven + 9 * MIN })).toEqual(night)
    // Long past it, there is no dark to go back to.
    expect(run(up, { type: 'back', now: eleven + 20 * 60 * MIN }).phase.kind).toBe('awake')
  })

  it('a nap is over by the evening, with no good morning', () => {
    const one = t('2026-12-06T13:00:00')
    const nap = run(SESSION_START, { type: 'nap', now: one, at: one, minutes: 20 })
    expect(landingOf(nap, one + 4 * 60 * MIN)).toBe('play')
    expect(run(nap, { type: 'open', now: one + 13 * 60 * MIN }).phase.kind).toBe('awake')
  })

  it('up from a nap and back is the same nap, alarm and all', () => {
    const one = t('2026-12-06T13:00:00')
    const nap = run(SESSION_START, { type: 'nap', now: one, at: one, minutes: 20 })
    const up = run(nap, { type: 'up', now: one + 5 * MIN })
    expect(up.phase.kind).toBe('napUp')
    expect(run(up, { type: 'back', now: one + 6 * MIN })).toEqual(nap)
  })

  // Good morning used to be able to wipe out something they'd just started.
  it('good morning never takes the place of something they started since', () => {
    const six = t('2026-12-05T06:30:00')
    for (const start of [
      { type: 'beforeNap', now: six, minutes: 10, nap: 20 },
      { type: 'playTimer', now: six, minutes: 10 },
      { type: 'nap', now: six, at: six, minutes: 20 },
    ] as const) {
      const s = run({ ...SESSION_START, sleptAt: eleven }, start)
      expect(run(s, { type: 'open', now: six + MIN })).toBe(s)
    }
  })
})

describe('what was kept on the phone', () => {
  const ten = t('2026-12-05T22:00:00')

  it('carries over each phase saved before the night and the nap were apart', () => {
    const v2 = (phase: unknown) => decodeSession(sessionFromV2({ phase, sleptAt: null }), ten + MIN).phase
    expect(v2({ kind: 'ready', startedAt: ten, minutes: 30, nap: null })).toEqual({ kind: 'windDown', startedAt: ten, minutes: 30 })
    expect(v2({ kind: 'ready', startedAt: ten, minutes: 10, nap: { minutes: 20, extended: false } })).toEqual({
      kind: 'beforeNap',
      startedAt: ten,
      minutes: 10,
      nap: { minutes: 20, extended: false, alarm: true },
    })
    expect(v2({ kind: 'due', startedAt: ten, minutes: 10, nap: { minutes: 20, extended: true } })?.kind).toBe('napDue')
    expect(v2({ kind: 'asleep', rest: 'bed', at: ten })).toEqual({ kind: 'asleep', at: ten })
    expect(v2({ kind: 'asleep', rest: 'nap', at: ten })).toMatchObject({ kind: 'napping', at: ten })
    expect(v2({ kind: 'up', rest: 'nap', at: ten, upAt: ten })).toMatchObject({ kind: 'napUp', at: ten, upAt: ten })
  })

  it('carries a night over from build 9', () => {
    const saved = sessionFromV1({ ended: true, endedAt: ten, sleptAt: ten })
    expect(decodeSession(saved, ten + MIN)).toEqual({ phase: { kind: 'asleep', at: ten }, sleptAt: ten })
  })

  it('treats anything damaged, or a dark from another night, as awake', () => {
    const awake: Phase = { kind: 'awake' }
    for (const phase of [{ kind: 'windDown', startedAt: ten, minutes: -1 }, { kind: 'napDue', startedAt: ten, minutes: 5 }, { kind: 'ready' }, null, 'asleep'])
      expect(decodeSession({ phase, sleptAt: null }, ten).phase).toEqual(awake)
    expect(decodeSession({ phase: { kind: 'asleep', at: ten }, sleptAt: ten }, ten + 24 * 60 * MIN).phase).toEqual(awake)
    expect(decodeSession('nonsense', ten)).toEqual(SESSION_START)
  })
})

// A tap that lands twice, a sheet closing late, a timer firing after the fact: none may break it.
describe('any event in any phase', () => {
  const night = run(SESSION_START, { type: 'sleep', now: at(0), at: at(0) })
  const nap = run(SESSION_START, { type: 'nap', now: at(0), at: at(0), minutes: 20 })
  const states: SessionState[] = [
    SESSION_START,
    toNap,
    due,
    run(SESSION_START, { type: 'windDown', now: three, minutes: 30 }),
    run(SESSION_START, { type: 'playTimer', now: three, minutes: 30 }),
    night,
    run(night, { type: 'up', now: at(1) }),
    nap,
    run(nap, { type: 'up', now: at(1) }),
    { phase: { kind: 'morning' }, sleptAt: at(-600) },
  ]
  const events: SessionEvent[] = [
    { type: 'windDown', now: at(11), minutes: 0 },
    { type: 'playTimer', now: at(11), minutes: Number.NaN },
    { type: 'beforeNap', now: at(11), minutes: 10, nap: Number.NaN },
    { type: 'nap', now: at(11), at: at(11), minutes: 0 },
    { type: 'game', now: at(11) },
    { type: 'more', now: at(11) },
    { type: 'alarmOff' },
    { type: 'tick', now: at(11) },
    { type: 'up', now: at(11) },
    { type: 'back', now: at(11) },
    { type: 'open', now: at(11) },
    { type: 'awake', now: at(11) },
    { type: 'reset' },
  ]
  it('gives a phase that can end, and doing it twice is doing it once', () => {
    for (const state of states)
      for (const event of events) {
        const once = sessionReducer(state, event)
        expect(sessionReducer(once, event)).toEqual(once)
        const curve = descentOf(once.phase)
        if (curve) expect(curve.minutes).toBeGreaterThan(0)
        // Night and nap never mix: a nap's phase never carries a night's sleep start forward as its own.
        if (once.phase.kind === 'napping') expect(once.sleptAt).toBe(state.sleptAt)
      }
  })
})
