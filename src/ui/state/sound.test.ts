import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PRESETS, SILENT_MIX, type Mix } from '@/core/sound/catalog'

// The store talks to the sound engine through `@/platform`; record what it asks for.
const engine = vi.hoisted(() => {
  const calls: { name: string; args: unknown[] }[] = []
  const running = { on: false }
  const pause: (() => void)[] = []
  const play: ((mix: unknown) => void)[] = []
  const interruption: ((event: unknown) => void)[] = []
  const rec =
    (name: string) =>
    (...args: unknown[]) => {
      calls.push({ name, args })
    }
  return {
    calls,
    pause,
    play,
    interruption,
    sound: {
      prepare: rec('prepare'),
      reset: rec('reset'),
      onInterruption: (fn: (event: unknown) => void) => {
        interruption.push(fn)
        return () => {}
      },
      setMix: (...args: unknown[]) => {
        calls.push({ name: 'setMix', args })
        const mix = args[0] as { layers: Record<string, number> }
        running.on = Object.values(mix.layers).some((g) => g > 0.001)
      },
      setDescent: rec('setDescent'),
      setHarmonicKey: rec('setHarmonicKey'),
      setMaster: rec('setMaster'),
      setAmbientLevel: rec('setAmbientLevel'),
      scheduleSleepFade: rec('scheduleSleepFade'),
      cancelSleepFade: rec('cancelSleepFade'),
      stop: (...args: unknown[]) => {
        calls.push({ name: 'stop', args })
        running.on = false
      },
      cue: rec('cue'),
      setCuesEnabled: rec('setCuesEnabled'),
      keepCuesReady: rec('keepCuesReady'),
      setNowPlayingMeta: rec('setNowPlayingMeta'),
      onExternalPause: (fn: () => void) => {
        pause.push(fn)
        return () => {}
      },
      onExternalPlay: (fn: (mix: unknown) => void) => {
        play.push(fn)
        return () => {}
      },
      get isRunning() {
        return running.on
      },
    },
  }
})

const appState = vi.hoisted(() => ({
  current: 'active' as string,
  listeners: [] as ((next: string) => void)[],
  change(next: string) {
    this.current = next
    for (const fn of this.listeners) fn(next)
  },
}))
vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  AppState: {
    get currentState() {
      return appState.current
    },
    addEventListener: (_: string, fn: (next: string) => void) => {
      appState.listeners.push(fn)
      return { remove: () => {} }
    },
  },
}))
vi.mock('@/platform', () => ({ sound: engine.sound, haptics: { play: () => {} }, bootPlatform: () => {}, skipPaywall: false, canPreviewFreeTier: false }))

const { CUES_READY_AFTER_OPEN_S, CUES_READY_ONBOARDING_S, PLAYS_PAST_LIGHTS_OUT_MIN, useSound } = await import('./sound')
const { saveCustomSound, useSettings } = await import('./settings')
const { useSession } = await import('./session')
const { useUnlock } = await import('./unlock')
const { startWindDown } = await import('../windDown')

const RAIN: Mix = { ...SILENT_MIX, layers: { rain: 0.6 } }
const preset = PRESETS[0]!
const last = (name: string) => [...engine.calls].reverse().find((c) => c.name === name)
const interrupt = (event: unknown) => {
  for (const fn of engine.interruption) fn(event)
}

beforeEach(() => {
  useSound.getState().stop(0)
  useSound.setState({ presetId: null, mix: null, mixMeta: null })
  useSettings.setState({ sleepTimer: 30 })
  useSession.setState({ session: null, ended: false })
  // Set timer lengths are Inverna Premium; most tests here are about how they run.
  useUnlock.setState({ status: 'unlocked' })
  engine.calls.length = 0
  vi.useRealTimers()
})

describe('sound store: start, edit, stop', () => {
  it('playing a preset starts it with the sleep timer armed on the audio clock', () => {
    const before = Date.now()
    useSound.getState().playPreset(preset.id)
    const st = useSound.getState()
    expect(st.playing).toBe(true)
    expect(st.presetId).toBe(preset.id)
    expect(st.stopAt).toBeGreaterThanOrEqual(before + 30 * 60_000)
    expect(last('scheduleSleepFade')?.args[0]).toBe(30 * 60)
    expect(last('setMix')?.args[0]).toEqual(preset.mix)
  })

  it('a free user\'s set length fades at the end of the sleep time instead', () => {
    useUnlock.setState({ status: 'locked' })
    useSettings.setState({ schedule: { ...useSettings.getState().schedule, bedtime: '23:00', rangeMinutes: 60 } })
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 10, 2, 22, 0) })
    useSound.getState().playPreset(preset.id, 30)
    // 10pm, sleep time 11 to midnight: fades at midnight, not at 10:30.
    expect(useSound.getState().stopAt).toBe(new Date(2026, 10, 3, 0, 0).getTime())
  })

  it('a timer of 0 plays all night', () => {
    useSound.getState().playPreset(preset.id, 0)
    expect(useSound.getState().stopAt).toBeNull()
    expect(last('cancelSleepFade')).toBeDefined()
  })

  it('playing a silent mix is stopped, not playing silence', () => {
    useSound.getState().playMix(SILENT_MIX)
    expect(useSound.getState().playing).toBe(false)
  })

  it('editing the mix while playing keeps the deadline', () => {
    useSound.getState().playMix(RAIN, undefined, { title: 'Mine', hint: 'Rain', icon: 'rain' })
    const stopAt = useSound.getState().stopAt
    useSound.getState().updateMix({ ...RAIN, layers: { rain: 0.3, waves: 0.4 } })
    const st = useSound.getState()
    expect(st.playing).toBe(true)
    expect(st.stopAt).toBe(stopAt)
    expect(st.mixMeta?.title).toBe('Mine')
    expect(engine.calls.filter((c) => c.name === 'scheduleSleepFade')).toHaveLength(1)
  })

  it('turning every layer down while playing stops the sound and the timer', () => {
    useSound.getState().playMix(RAIN)
    useSound.getState().updateMix(SILENT_MIX)
    expect(useSound.getState().playing).toBe(false)
    expect(useSound.getState().stopAt).toBeNull()
  })

  it('stop clears playing and the deadline', () => {
    useSound.getState().playPreset(preset.id)
    useSound.getState().stop()
    expect(useSound.getState()).toMatchObject({ playing: false, stopAt: null })
    expect(last('stop')).toBeDefined()
  })

  it('changing the timer while playing moves the deadline', () => {
    useSound.getState().playPreset(preset.id, 30)
    useSound.getState().setTimer(60)
    expect(useSound.getState().stopAt! - Date.now()).toBeGreaterThan(59 * 60_000)
    expect(last('scheduleSleepFade')?.args[0]).toBe(60 * 60)
  })
})

describe('sound store: the lock screen and interruptions', () => {
  it('a pause from outside the app stops the store', () => {
    useSound.getState().playPreset(preset.id)
    for (const fn of engine.pause) fn()
    expect(useSound.getState().playing).toBe(false)
  })

  it('a play from outside the app re-arms the timer', () => {
    useSound.getState().playPreset(preset.id)
    for (const fn of engine.pause) fn()
    for (const fn of engine.play) fn(preset.mix)
    expect(useSound.getState().playing).toBe(true)
    expect(useSound.getState().stopAt).not.toBeNull()
  })

  // A call keeps the deadline; afterwards the sound comes back with
  // what's left of the timer, not a fresh one.
  it('resuming after an interruption keeps the original deadline', () => {
    useSound.getState().playPreset(preset.id, 30)
    const stopAt = useSound.getState().stopAt!
    interrupt({ phase: 'began' })
    expect(useSound.getState()).toMatchObject({ playing: false, interrupted: true, stopAt })
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 10 * 60_000 })
    interrupt({ phase: 'ended', shouldResume: true })
    expect(useSound.getState()).toMatchObject({ playing: true, stopAt })
    expect(last('scheduleSleepFade')?.args[0]).toBeCloseTo((stopAt - Date.now()) / 1000, 0)
  })

  it("doesn't play again when the deadline passed during the interruption", () => {
    useSound.getState().playPreset(preset.id, 30)
    interrupt({ phase: 'began' })
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 31 * 60_000 })
    interrupt({ phase: 'ended', shouldResume: true })
    expect(useSound.getState().playing).toBe(false)
    expect(last('stop')?.args[1]).toEqual({ hideNotification: true })
  })

  it("doesn't play again when the sound was stopped during the interruption", () => {
    useSound.getState().playPreset(preset.id, 30)
    interrupt({ phase: 'began' })
    useSound.getState().stop()
    engine.calls.length = 0
    interrupt({ phase: 'ended', shouldResume: true })
    expect(useSound.getState().playing).toBe(false)
    expect(last('setMix')).toBeUndefined()
  })

  it("doesn't play again when the OS says not to", () => {
    useSound.getState().playPreset(preset.id, 30)
    interrupt({ phase: 'began' })
    interrupt({ phase: 'ended', shouldResume: false })
    expect(useSound.getState()).toMatchObject({ playing: false, interrupted: false, stopAt: null })
  })

  // SetTimer used to rename a saved sound to "Your mix" on the lock screen.
  it("changing the timer keeps a saved sound's name", () => {
    useSound.getState().playMix(RAIN, undefined, { title: 'Mine', hint: 'Rain', icon: 'rain' })
    useSound.getState().setTimer(60)
    expect((last('setNowPlayingMeta')?.args[0] as { title: string }).title).toBe('Mine')
  })

  // The lock screen guessed Your mix's icon from its loudest layer (a rain
  // icon for a rainy mix), so it changed as the faders moved and matched
  // nothing in the app; and a saved sound's own icon was swapped for the
  // "nearest" one that had artwork.
  it("shows Your mix with the Composer's icon, and a saved sound with the icon it was given", () => {
    const icon = () => (last('setNowPlayingMeta')?.args[0] as { icon: string }).icon
    useSound.getState().playMix(RAIN)
    expect(icon()).toBe('mix')
    useSound.getState().playMix(RAIN, undefined, { title: 'Mine', hint: '', icon: 'star' })
    expect(icon()).toBe('star')
  })
})

describe("sound store: when the engine can't start", () => {
  // No audio context meant "playing" with nothing heard.
  it('stays stopped', () => {
    const real = Object.getOwnPropertyDescriptor(engine.sound, 'isRunning')!
    Object.defineProperty(engine.sound, 'isRunning', { get: () => false, configurable: true })
    try {
      useSound.getState().playPreset(preset.id)
      expect(useSound.getState().playing).toBe(false)
    } finally {
      Object.defineProperty(engine.sound, 'isRunning', real)
    }
  })
})

describe('sound store: one deadline', () => {
  const PAST = PLAYS_PAST_LIGHTS_OUT_MIN * 60_000

  // A 3 PM nap counted as tonight's lights out: Play then treated tonight as already slept.
  it('a nap gets Goodnight and the half hour of sound, but is not tonight’s lights out', async () => {
    const { takeANap } = await import('../windDown')
    useSettings.setState({ sessionPreset: preset.id, lastLightsOut: null, lastLightsOutNight: null, sleepSignals: [] })
    const before = Date.now()
    takeANap()
    expect(useSession.getState().ended).toBe(true)
    expect(useSound.getState().playing).toBe(true)
    expect(useSound.getState().stopAt).toBeGreaterThanOrEqual(before + PAST)
    expect(useSettings.getState()).toMatchObject({ lastLightsOut: null, lastLightsOutNight: null, sleepSignals: [] })
  })

  it('a wind-down in progress overrides the timer: the sound plays on half an hour past lights out', () => {
    useSession.setState({ session: { startedAt: Date.now(), minutes: 20, presetId: null }, ended: false })
    useSound.getState().playPreset(preset.id, 60)
    const end = useSession.getState().session!.startedAt + 20 * 60_000
    expect(useSound.getState().stopAt).toBe(end + PAST)
  })

  it('starting a wind-down moves the deadline of what is playing', () => {
    useSound.getState().playPreset(preset.id, 15)
    useSession.getState().start(15, preset.id)
    expect(useSound.getState().stopAt).toBe(useSession.getState().session!.startedAt + 15 * 60_000 + PAST)
  })

  // Unplug promises the sound plays on past lights out; started in silence it used to stay silent.
  it("starting Unplug with nothing playing starts tonight's sound on Unplug's deadline", () => {
    useSettings.setState({ sessionPreset: preset.id, sleepTimer: 30 })
    startWindDown(20)
    const lightsOut = useSession.getState().session!.startedAt + 20 * 60_000
    expect(useSound.getState()).toMatchObject({ playing: true, presetId: preset.id, stopAt: lightsOut + PAST })
  })

  // The sound they kept in onboarding is tonight's sound, but getting ready
  // for bed started the default rain: only presets could be tonight's sound.
  it("starting Unplug with nothing playing starts their own sound when it's tonight's sound, on the free tier too", () => {
    useUnlock.setState({ status: 'locked' })
    useSettings.setState({ customSounds: [] })
    const mine = saveCustomSound({ mix: RAIN, name: 'Mine', hint: '', icon: 'rain' }, null, false, { fromOnboarding: true })!
    useSettings.setState({ sessionPreset: mine.id, sleepTimer: 30 })
    startWindDown(20)
    expect(useSound.getState()).toMatchObject({ playing: true, presetId: null, mix: RAIN, mixMeta: { id: mine.id, title: 'Mine' } })
  })

  // Unplug used to borrow tonight's bedtime: starting it overwrote a bedtime set by hand, and ending it erased it.
  it("starting and ending Unplug leaves tonight's bedtime as they set it", async () => {
    const { endWindDown } = await import('../windDown')
    const { nightKey } = await import('@/core/night')
    const mine = { night: nightKey(new Date()), bedtime: '23:45' }
    useSettings.setState({ tonightBedtime: mine, unplugLightsOut: null })
    startWindDown(20)
    expect(useSettings.getState().tonightBedtime).toEqual(mine)
    expect(useSettings.getState().unplugLightsOut).not.toBeNull()
    endWindDown()
    expect(useSettings.getState()).toMatchObject({ tonightBedtime: mine, unplugLightsOut: null })
  })

  it('starting Unplug leaves a sound that is already playing alone', () => {
    const other = PRESETS[1]!
    useSettings.setState({ sessionPreset: preset.id })
    useSound.getState().playPreset(other.id, 0)
    startWindDown(20)
    expect(useSound.getState()).toMatchObject({ playing: true, presetId: other.id, stopAt: null })
  })

  it('keeps "all night" all night through a wind-down', () => {
    useSound.getState().playPreset(preset.id, 0)
    useSession.getState().start(15, preset.id)
    expect(useSound.getState().stopAt).toBeNull()
  })

  it.each([0, 15])('keeps playback after Goodnight with timer choice %i and stops only at the sound deadline', (timer) => {
    useSession.getState().start(15, preset.id)
    useSound.getState().playPreset(preset.id, timer)
    const lightsOut = useSession.getState().session!.startedAt + 15 * 60_000
    const soundDeadline = timer === 0 ? null : lightsOut + PAST
    useSound.getState().syncSessionPlayback(lightsOut)
    useSession.getState().goodnight()
    useSound.getState().syncSessionPlayback(lightsOut + 60_000)
    expect(useSound.getState()).toMatchObject({ playing: true, stopAt: soundDeadline })
    expect(last('stop')).toBeUndefined()

    if (soundDeadline !== null) {
      useSound.getState().syncSessionPlayback(soundDeadline)
      expect(useSound.getState()).toMatchObject({ playing: false, stopAt: null })
      expect(last('stop')?.args[1]).toEqual({ hideNotification: true })
    }
  })

  // "Put my phone down" ends the wind-down so the screen can sleep; the sound
  // used to lose its fade then and play all night.
  it('putting a wind-down away keeps the moment the sound fades', () => {
    useSound.getState().playPreset(preset.id, 15)
    useSession.getState().start(15, preset.id)
    const fade = useSound.getState().stopAt
    useSession.getState().dismiss()
    expect(useSound.getState().stopAt).toBe(fade)
  })

  // "I'm going to sleep" is lights out now: the same rule as a wind down reaching it.
  it("going to sleep in silence starts tonight's sound, fading half an hour from now", async () => {
    const { goToSleep } = await import('../windDown')
    useSettings.setState({ sessionPreset: preset.id, sleepTimer: 90 })
    const before = Date.now()
    goToSleep()
    const { playing, presetId, stopAt } = useSound.getState()
    expect({ playing, presetId }).toEqual({ playing: true, presetId: preset.id })
    expect(stopAt! - before).toBeGreaterThanOrEqual(PAST)
    expect(stopAt! - Date.now()).toBeLessThanOrEqual(PAST)
  })

  // Mid wind down the sound used to keep the planned lights out's deadline (or play all night once dismissed).
  it('going to sleep while getting ready moves lights out to now: the sound fades half an hour from now', async () => {
    const { goToSleep } = await import('../windDown')
    useSound.getState().playPreset(preset.id, 15)
    useSession.getState().start(60, preset.id)
    goToSleep()
    expect(useSound.getState().stopAt! - Date.now()).toBeLessThanOrEqual(PAST)
    expect(useSound.getState().stopAt! - Date.now()).toBeGreaterThan(PAST - 5_000)
    // The wind down is over (so the screen may lock), and Goodnight shows.
    expect(useSession.getState()).toMatchObject({ session: null, ended: true })
  })

  it('going to sleep keeps "all night" all night', async () => {
    const { goToSleep } = await import('../windDown')
    useSound.getState().playPreset(preset.id, 0)
    goToSleep()
    expect(useSound.getState()).toMatchObject({ playing: true, stopAt: null })
  })

  // A wind down reaching lights out on its own goes through the same step.
  it('a wind down reaching lights out records it and shows Goodnight, with the sound half an hour past it', async () => {
    const { lightsOut } = await import('../windDown')
    useSettings.setState({ lastLightsOutNight: null })
    useSound.getState().playPreset(preset.id, 15)
    useSession.getState().start(15, preset.id)
    const end = useSession.getState().session!.startedAt + 15 * 60_000
    lightsOut(new Date(end))
    expect(useSound.getState().stopAt).toBe(end + PAST)
    expect(useSession.getState()).toMatchObject({ session: null, ended: true })
    expect(useSettings.getState().lastLightsOutNight).not.toBeNull()
  })

  // Erase all data leaves nothing to show or resume on the lock screen.
  it('reset forgets what was loaded', () => {
    useSettings.setState({ customSounds: [{ id: 'mine-1', name: 'Mine', hint: '', icon: 'rain', mix: RAIN, createdAt: 1 }] })
    useSound.getState().playMix(RAIN, undefined, { id: 'mine-1', title: 'Mine', hint: '', icon: 'rain' })
    expect(useSound.getState().playing).toBe(true)
    useSound.getState().reset()
    expect(useSound.getState()).toMatchObject({ playing: false, presetId: null, mix: null, mixMeta: null, stopAt: null })
    expect(last('reset')).toBeDefined()
  })
})

it('fades out a paid preset when access goes, and keeps it from being started again', async () => {
  const { useUnlock } = await import('./unlock')
  useUnlock.setState({ status: 'unlocked' })
  useSound.getState().playPreset('hearth')
  expect(useSound.getState().playing).toBe(true)
  useUnlock.setState({ status: 'locked' })
  // A slow fade, never a dead stop.
  expect(useSound.getState().playing).toBe(false)
  expect(last('stop')?.args[0]).toBe(3)
  useSound.getState().playPreset('hearth')
  expect(useSound.getState().playing).toBe(false)
})

it('leaves a free sound playing when access goes', async () => {
  const { useUnlock } = await import('./unlock')
  useUnlock.setState({ status: 'unlocked' })
  useSound.getState().playPreset('theta-rain')
  useUnlock.setState({ status: 'locked' })
  expect(useSound.getState()).toMatchObject({ playing: true, presetId: 'theta-rain' })
})

it("lets onboarding's tour preview a locked preset, and nothing else", async () => {
  const { useUnlock } = await import('./unlock')
  useUnlock.setState({ status: 'locked' })
  useSound.getState().playPreset('hearth')
  expect(useSound.getState().playing).toBe(false)
  useSound.getState().playPreset('hearth', 0, { preview: true })
  expect(useSound.getState()).toMatchObject({ playing: true, presetId: 'hearth' })
})

it('keeps the first saved sound playable after a downgrade and preserves the rest for restore', async () => {
  const { useUnlock } = await import('./unlock')
  const library = ['mine-first', 'mine-second'].map((id) => ({ id, name: id, hint: '', icon: 'rain' as const, mix: RAIN, createdAt: 1 }))
  useSettings.setState({ customSounds: library })
  const play = (id: string) => useSound.getState().playMix(RAIN, 0, { id, title: id, hint: '', icon: 'rain' })
  useUnlock.setState({ status: 'unlocked' })
  play('mine-second')
  expect(useSound.getState().playing).toBe(true)
  useUnlock.setState({ status: 'locked' })
  play('mine-second')
  expect(useSound.getState().playing).toBe(false)
  play('mine-first')
  expect(useSound.getState().playing).toBe(true)
  expect(useSettings.getState().customSounds).toEqual(library)
})

// The free tier keeps one sound: onboarding's, or with none saved, one made in the Composer. Never a second.
it('lets the free tier keep and edit one sound of its own, made in onboarding or the Composer', () => {
  useSettings.setState({ customSounds: [] })
  const fields = { mix: RAIN, name: 'First', hint: '', icon: 'rain' as const }
  const first = saveCustomSound(fields, null, false)!
  expect(first).not.toBeNull()
  expect(saveCustomSound(fields, null, false)).toBeNull()
  expect(saveCustomSound({ ...fields, name: 'Edited' }, first.id, false)?.id).toBe(first.id)
  expect(useSettings.getState().customSounds.map((sound) => sound.name)).toEqual(['Edited'])
  // Onboarding's sound always comes first, on any plan.
  useSettings.setState({ customSounds: [] })
  const made = saveCustomSound(fields, null, false, { fromOnboarding: true })!
  expect(useSettings.getState().customSounds[0]!.id).toBe(made.id)
  expect(saveCustomSound(fields, null, false)).toBeNull()
})

it('scales the tour rain on its own level, leaving saved volume and game sounds alone', () => {
  useSettings.setState({ volume: 0.8 })
  useSound.setState({ volume: 0.8 })
  useSound.getState().playPreset('theta-rain', 0, { fadeIn: 4, level: 0.14 })
  useSound.getState().setLevel(0.28, 3)
  expect(useSound.getState().volume).toBe(0.8)
  expect(useSettings.getState().volume).toBe(0.8)
  // Game sounds pass through the master, so it stays at their volume.
  expect(engine.calls.filter((c) => c.name === 'setMaster').at(-1)?.args).toEqual([0.8, 0.5])
  expect(engine.calls.filter((c) => c.name === 'setAmbientLevel').at(-1)?.args).toEqual([0.28, 3])
  // Back to their volume: the whole sound again.
  useSound.getState().setVolume(0.8, 4)
  expect(engine.calls.filter((c) => c.name === 'setAmbientLevel').at(-1)?.args).toEqual([1, 4])
})

it('only activates acoustic descent during Unplug, never passively before bedtime', () => {
  useSettings.setState({ schedule: { ...useSettings.getState().schedule, bedtime: '23:00', enabled: true } })
  const beforeBed = new Date(2026, 10, 24, 22, 40, 0)
  const resting = useSound.getState().syncDescent(beforeBed, 0.5)
  expect(resting.autoActive).toBe(false)

  useSession.setState({ session: { startedAt: beforeBed.getTime(), minutes: 20, presetId: preset.id }, ended: false })
  const unplugging = useSound.getState().syncDescent(new Date(beforeBed.getTime() + 10 * 60_000), 0.5)
  expect(unplugging.autoActive).toBe(true)
})

describe('sound store: game sounds kept ready', () => {
  const readyCalls = () => engine.calls.filter((c) => c.name === 'keepCuesReady').map((c) => c.args[0] as number)

  it('lets the engine sleep in the background, and keeps onboarding’s window when the app comes back', () => {
    // Without this a silent, awake engine would hold the phone's audio in the background.
    useSound.getState().keepCuesReady(CUES_READY_ONBOARDING_S)
    appState.change('background')
    expect(readyCalls().at(-1)).toBe(0)

    // Asked while away: nothing wakes until the app is back.
    const before = readyCalls().length
    useSound.getState().keepCuesReady(CUES_READY_ONBOARDING_S)
    expect(readyCalls().length).toBe(before)

    appState.change('active')
    expect(readyCalls().at(-1)).toBeGreaterThan(CUES_READY_ONBOARDING_S - 5)
  })

  it('lets go when onboarding closes, then coming back gives the short window after opening', () => {
    useSound.getState().keepCuesReady(CUES_READY_ONBOARDING_S)
    useSound.getState().keepCuesReady(0)
    expect(readyCalls().at(-1)).toBe(0)

    appState.change('background')
    appState.change('active')
    const last = readyCalls().at(-1)!
    expect(last).toBeGreaterThan(0)
    expect(last).toBeLessThanOrEqual(CUES_READY_AFTER_OPEN_S)
  })
})
