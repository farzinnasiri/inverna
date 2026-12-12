import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PRESETS, SILENT_MIX, type Mix } from '@/core/sound/catalog'

const engine = vi.hoisted(() => {
  const running = { on: false }
  const calls: { name: string; args: unknown[] }[] = []
  const rec = (name: string) => (...args: unknown[]) => { calls.push({ name, args }) }
  return {
    calls,
    sound: {
      prepare: rec('prepare'),
      reset: rec('reset'),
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
      stop: (...args: unknown[]) => { calls.push({ name: 'stop', args }); running.on = false },
      setNowPlayingMeta: rec('setNowPlayingMeta'),
      keepCuesReady: rec('keepCuesReady'),
      get isRunning() { return running.on },
    },
  }
})

vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  AppState: { currentState: 'active', addEventListener: () => ({ remove: () => {} }) },
}))
const setNap = vi.hoisted(() => vi.fn(async (at: Date | null): Promise<'set' | 'off' | 'denied'> => (at ? 'set' : 'off')))
vi.mock('@/platform', () => ({
  alarms: { kind: 'alarm', setNap, clearWake: async () => {} },
  sound: engine.sound,
  haptics: { play: () => {} },
  bootPlatform: () => {},
  skipPaywall: false,
  canPreviewFreeTier: false,
}))

const {
  backToSleep,
  clearPlayTimer,
  endWindDown,
  gameOpened,
  fiveMoreMinutes,
  forgetAlarmAsked,
  goToSleep,
  isSleepTime,
  keepTime,
  lockedWhileUp,
  openedApp,
  playBeforeNap,
  sleepOrNap,
  startNap,
  startWindDown,
  takeANap,
  tapAwake,
  turnOffNapAlarm,
  wakeUp,
} = await import('./windDown')
const { useSession } = await import('./state/session')
const { saveCustomSound, useSettings } = await import('./state/settings')
const { PLAYS_PAST_LIGHTS_OUT_MIN, useSound } = await import('./state/sound')
const { useUnlock } = await import('./state/unlock')

const phase = () => useSession.getState().phase
const MIN = 60_000
const RAIN: Mix = { ...SILENT_MIX, layers: { rain: 0.6 } }

beforeEach(() => {
  vi.useFakeTimers()
  useSettings.setState(useSettings.getInitialState(), true)
  useSession.setState(useSession.getInitialState(), true)
  useUnlock.setState({ status: 'unlocked' })
  useSound.getState().stop(0)
  useSound.setState({ presetId: null, mix: null, mixMeta: null })
  engine.calls.length = 0
  setNap.mockClear()
  forgetAlarmAsked()
})
afterEach(() => vi.useRealTimers())

describe('windDown orchestration', () => {
  it('startWindDown starts tonight’s sound with end+30m deadline, marks hint used, and sets unplugLightsOut', () => {
    vi.setSystemTime(new Date(2026, 10, 4, 22, 0))
    const mine = saveCustomSound({ name: 'My Rain', hint: '', icon: 'rain', mix: RAIN }, null, true)!
    useSettings.setState({ sessionPreset: mine.id, sleepTimer: 30 })

    startWindDown(20)
    expect(phase()).toMatchObject({ kind: 'windDown', minutes: 20 })
    expect(useSettings.getState().unplugLightsOut).toEqual({ night: '2026-11-04', bedtime: '22:20' })
    expect(useSettings.getState().hints.windDown?.used).toBe(true)
    expect(useSound.getState()).toMatchObject({
      playing: true,
      mixMeta: expect.objectContaining({ id: mine.id, title: 'My Rain' }),
      stopAt: Date.now() + (20 + PLAYS_PAST_LIGHTS_OUT_MIN) * 60_000,
    })

    // Stopping early fades sound and clears unplugLightsOut.
    endWindDown()
    expect(phase().kind).toBe('awake')
    expect(useSound.getState().playing).toBe(false)
    expect(useSettings.getState().unplugLightsOut).toBeNull()
  })

  it('goToSleep vs takeANap: evening records lights out and rolls back cleanly on quick dismiss; nap records nothing', () => {
    // Daytime nap -> Goodnight + 30m sound, nothing recorded.
    vi.setSystemTime(new Date(2026, 10, 4, 14, 0))
    expect(isSleepTime()).toBe(false)
    sleepOrNap()
    expect(useSession.getState()).toMatchObject({ phase: { kind: 'napping' }, sleptAt: null })
    expect(useSettings.getState().lastLightsOutNight).toBeNull()
    expect(useSettings.getState().sleepSignals).toHaveLength(0)
    // A nap's sound plays for the nap (their last length, 20 minutes at first), then fades.
    expect(useSound.getState().stopAt).toBe(Date.now() + 20 * 60_000)

    wakeUp()
    expect(phase().kind).toBe('awake')

    // Evening goToSleep -> records night & unplugLightsOut.
    vi.setSystemTime(new Date(2026, 10, 4, 23, 0))
    expect(isSleepTime()).toBe(true)
    goToSleep()
    expect(useSettings.getState()).toMatchObject({
      lastLightsOutNight: '2026-11-04',
      unplugLightsOut: { night: '2026-11-04', bedtime: '23:00' },
    })
    expect(phase()).toMatchObject({ kind: 'asleep' })

    // Quick tap back (<20 min) rolls back both session.sleptAt AND settings.lastLightsOutNight/unplugLightsOut.
    vi.setSystemTime(new Date(2026, 10, 4, 23, 5))
    wakeUp()
    expect(useSession.getState()).toMatchObject({ phase: { kind: 'awake' }, sleptAt: null })
    expect(useSettings.getState()).toMatchObject({ lastLightsOutNight: null, unplugLightsOut: null })

    // Going to sleep for real (>20 min) preserves sleptAt and lastLightsOutNight on dismiss.
    vi.setSystemTime(new Date(2026, 10, 4, 23, 15))
    goToSleep()
    vi.setSystemTime(new Date(2026, 10, 5, 2, 0))
    wakeUp()
    expect(useSettings.getState().lastLightsOutNight).toBe('2026-11-04')
    expect(useSession.getState().sleptAt).toBe(new Date(2026, 10, 4, 23, 15).getTime())
  })

  it('up for a moment after lights out: the night is kept, Back to sleep is Goodnight again with a fresh half hour', () => {
    useSettings.setState({ sessionPreset: PRESETS[0]!.id, sleepTimer: 30 })
    vi.setSystemTime(new Date(2026, 10, 4, 23, 0))
    goToSleep()
    const firstLightsOut = new Date(2026, 10, 4, 23, 0).getTime()
    const signals = useSettings.getState().sleepSignals.length

    // Up five minutes later (something remembered): lifted, nothing undone.
    vi.setSystemTime(new Date(2026, 10, 4, 23, 5))
    tapAwake(true)
    expect(useSession.getState()).toMatchObject({ phase: { kind: 'up' }, sleptAt: firstLightsOut })
    expect(useSettings.getState().lastLightsOutNight).toBe('2026-11-04')

    // Back to sleep (the moon in a game says the same): Goodnight again, no second lights out recorded.
    vi.setSystemTime(new Date(2026, 10, 4, 23, 10))
    goToSleep()
    expect(useSession.getState()).toMatchObject({ phase: { kind: 'asleep', at: firstLightsOut }, sleptAt: firstLightsOut })
    expect(useSettings.getState().sleepSignals).toHaveLength(signals)
    expect(useSettings.getState().unplugLightsOut).toEqual({ night: '2026-11-04', bedtime: '23:00' })
    expect(useSound.getState().stopAt).toBe(Date.now() + PLAYS_PAST_LIGHTS_OUT_MIN * 60_000)

    // Leaving the app while lifted brings Goodnight back the same way.
    tapAwake(true)
    lockedWhileUp()
    expect(phase().kind).toBe('asleep')
  })

  it('up for a moment, then awake for good: a quick one still undoes tonight’s lights out; a nap keeps its time', () => {
    useSettings.setState({ sessionPreset: PRESETS[0]!.id })
    vi.setSystemTime(new Date(2026, 10, 4, 23, 0))
    goToSleep()
    vi.setSystemTime(new Date(2026, 10, 4, 23, 5))
    tapAwake(true)
    // Their sound ran out half an hour later with the app open: it counts from when they got up.
    vi.setSystemTime(new Date(2026, 10, 4, 23, 30))
    wakeUp()
    expect(useSession.getState()).toMatchObject({ phase: { kind: 'awake' }, sleptAt: null })
    expect(useSettings.getState()).toMatchObject({ lastLightsOutNight: null, unplugLightsOut: null })

    // Starting over from a lifted Goodnight ends it the same way.
    vi.setSystemTime(new Date(2026, 10, 4, 23, 40))
    goToSleep()
    vi.setSystemTime(new Date(2026, 10, 4, 23, 42))
    tapAwake(true)
    startWindDown(15)
    expect(useSession.getState()).toMatchObject({ phase: { kind: 'windDown', minutes: 15 }, sleptAt: null })
    endWindDown()

    // A nap: back to it keeps the nap's own end.
    vi.setSystemTime(new Date(2026, 10, 5, 14, 0))
    takeANap(30)
    const napEnd = useSound.getState().stopAt
    vi.setSystemTime(new Date(2026, 10, 5, 14, 10))
    tapAwake(true)
    backToSleep()
    expect(phase()).toMatchObject({ kind: 'napping' })
    expect(useSound.getState().stopAt).toBe(napEnd)
  })

  it('catches up a stale lights out from last night into Good morning without showing stale Goodnight', () => {
    useSettings.setState({ sessionPreset: PRESETS[0]!.id })
    vi.setSystemTime(new Date(2026, 10, 4, 23, 0))
    startWindDown(30)
    vi.setSystemTime(new Date(2026, 10, 5, 7, 30))
    keepTime()
    expect(phase().kind).toBe('awake')
    expect(useSettings.getState().sleepSignals.at(-1)).toMatchObject({ kind: 'lightsOut' })
    expect(openedApp()).toBe('play')
    expect(phase().kind).toBe('morning')
  })

  it('a nap plays the chosen sound for its length and remembers it; nothing of the evening changes', () => {
    vi.setSystemTime(new Date(2026, 10, 4, 15, 0))
    takeANap(45, 'low-tide')
    expect(phase()).toMatchObject({ kind: 'napping' })
    expect(useSettings.getState()).toMatchObject({ napMinutes: 45, sessionPreset: 'low-tide', unplugLightsOut: null, lastLightsOutNight: null })
    expect(useSound.getState()).toMatchObject({ playing: true, presetId: 'low-tide', stopAt: Date.now() + 45 * 60_000 })
  })

  it('getting ready plays the chosen sound, and a sound already playing follows the new deadline', () => {
    vi.setSystemTime(new Date(2026, 10, 4, 22, 35))
    useSound.getState().playPreset('theta-rain', 0)
    expect(useSound.getState().stopAt).toBeNull()
    useSettings.setState({ sleepTimer: -1 })
    useSound.setState({ timer: -1 })
    startWindDown(25, 'deep-drift')
    expect(useSound.getState()).toMatchObject({ presetId: 'deep-drift', stopAt: Date.now() + (25 + PLAYS_PAST_LIGHTS_OUT_MIN) * 60_000 })
    expect(useSettings.getState().sessionPreset).toBe('deep-drift')
  })

  it('a nap with its alarm on rings when it ends, and the time is kept so Play can turn it off', async () => {
    vi.setSystemTime(new Date(2026, 10, 4, 15, 0))
    useSettings.setState({ napAlarm: true })
    const end = Date.now() + 30 * 60_000
    takeANap(30, 'low-tide')
    await vi.waitFor(() => expect(useSettings.getState().napAlarmAt).toBe(end))
    expect(setNap).toHaveBeenCalledWith(new Date(end), expect.anything())
  })

  it('never sets a nap alarm without Premium, even with the switch left on', async () => {
    vi.setSystemTime(new Date(2026, 10, 4, 15, 0))
    useUnlock.setState({ status: 'locked' })
    useSettings.setState({ napAlarm: true })
    takeANap(30, 'low-tide')
    await Promise.resolve()
    expect(setNap).not.toHaveBeenCalledWith(expect.any(Date), expect.anything())
    expect(useSettings.getState().napAlarmAt).toBeNull()
  })

  it('a nap without an alarm takes away one left from an earlier nap', async () => {
    vi.setSystemTime(new Date(2026, 10, 4, 15, 0))
    useSettings.setState({ napAlarm: false, napAlarmAt: Date.now() + 10 * 60_000 })
    takeANap(20, 'low-tide')
    await vi.waitFor(() => expect(useSettings.getState().napAlarmAt).toBeNull())
    expect(setNap).toHaveBeenCalledWith(null, expect.anything())
  })
})

describe('playing before a nap', () => {
  const three = new Date(2026, 10, 4, 15, 0)
  /** Nothing about tonight may move because of a nap. */
  const tonightUntouched = () => {
    expect(useSettings.getState()).toMatchObject({ lastLightsOutNight: null, unplugLightsOut: null })
    expect(useSettings.getState().sleepSignals).toHaveLength(0)
    expect(useSession.getState().sleptAt).toBeNull()
  }
  const pass = (minutes: number, seconds = 0) => {
    vi.setSystemTime(Date.now() + minutes * MIN + seconds * 1000)
    keepTime()
  }

  beforeEach(() => {
    vi.setSystemTime(three)
    useSettings.setState({ napAlarm: true })
    playBeforeNap(10, 30, 'low-tide')
  })

  it('sets the sound and the alarm for the end of the nap at once, so they hold with the app closed', async () => {
    // Left alone, the nap begins a minute after it asks, and ends its length after that.
    const end = three.getTime() + 41 * MIN
    expect(useSound.getState()).toMatchObject({ playing: true, presetId: 'low-tide', stopAt: end })
    await vi.waitFor(() => expect(useSettings.getState().napAlarmAt).toBe(end))
    tonightUntouched()
  })

  it('the nap is as long as they chose, from when it really begins', async () => {
    pass(10)
    expect(phase().kind).toBe('napDue')
    vi.setSystemTime(Date.now() + 20_000)
    startNap()
    const end = Date.now() + 30 * MIN
    expect(phase()).toMatchObject({ kind: 'napping', at: Date.now() })
    expect(useSound.getState().stopAt).toBe(end)
    await vi.waitFor(() => expect(useSettings.getState().napAlarmAt).toBe(end))
    expect(setNap).toHaveBeenLastCalledWith(new Date(end), expect.anything())
    tonightUntouched()
  })

  it('five more minutes moves the sound and the alarm with it', async () => {
    pass(10, 20)
    fiveMoreMinutes()
    const end = Date.now() + 36 * MIN
    expect(phase().kind).toBe('beforeNap')
    expect(useSound.getState().stopAt).toBe(end)
    await vi.waitFor(() => expect(useSettings.getState().napAlarmAt).toBe(end))
  })

  it('with no answer it begins by itself, and leaves a sound they turned off alone', () => {
    useSound.getState().stop(0)
    pass(10)
    pass(1)
    expect(phase()).toMatchObject({ kind: 'napping' })
    expect(useSound.getState().playing).toBe(false)
    tonightUntouched()
  })

  it('tapping the moon is the nap, in the afternoon or past 6 PM', () => {
    goToSleep()
    expect(phase()).toMatchObject({ kind: 'napping' })
    wakeUp()

    vi.setSystemTime(new Date(2026, 10, 4, 17, 58))
    playBeforeNap(10, 30)
    pass(5)
    expect(isSleepTime()).toBe(true)
    sleepOrNap()
    expect(phase()).toMatchObject({ kind: 'napping' })
    tonightUntouched()
  })

  it('stopping it takes the sound and the alarm with it, even one still being set', async () => {
    endWindDown()
    expect(phase().kind).toBe('awake')
    expect(useSound.getState().playing).toBe(false)
    await vi.waitFor(() => expect(setNap).toHaveBeenLastCalledWith(null, expect.anything()))
    await Promise.resolve()
    expect(useSettings.getState().napAlarmAt).toBeNull()
  })

  it('getting ready for bed instead leaves no alarm behind', async () => {
    startWindDown(30)
    expect(useSound.getState().stopAt).toBe(Date.now() + (30 + PLAYS_PAST_LIGHTS_OUT_MIN) * MIN)
    await vi.waitFor(() => expect(setNap).toHaveBeenLastCalledWith(null, expect.anything()))
    expect(useSettings.getState().napAlarmAt).toBeNull()
  })

  it('taps that come late or twice change nothing', () => {
    pass(11)
    const asleep = phase()
    const stopAt = useSound.getState().stopAt
    vi.setSystemTime(Date.now() + 5_000)
    startNap()
    fiveMoreMinutes()
    goToSleep()
    endWindDown()
    backToSleep()
    expect(phase()).toBe(asleep)
    expect(useSound.getState().stopAt).toBe(stopAt)
  })
})

describe('going to sleep twice', () => {
  // A second sleep start would move the night's beginning and be learned as a second bedtime.
  it('records it once', () => {
    vi.setSystemTime(new Date(2026, 10, 4, 23, 0))
    goToSleep()
    const at = useSession.getState().sleptAt
    vi.setSystemTime(new Date(2026, 10, 4, 23, 0, 3))
    goToSleep()
    expect(useSession.getState().sleptAt).toBe(at)
    expect(useSettings.getState().sleepSignals).toHaveLength(1)
  })
})

// Getting ready used to go dark in the middle of the game they'd started it with.
describe('a game while getting ready for bed', () => {
  const ten = new Date(2026, 10, 4, 22, 0)
  beforeEach(() => {
    vi.setSystemTime(ten)
    useSettings.setState({ sessionPreset: PRESETS[0]!.id, sleepTimer: 30 })
    startWindDown(15)
  })

  it('goes on as the play timer: the dark never comes by itself, and nothing is recorded until they sleep', () => {
    const stopAt = useSound.getState().stopAt
    gameOpened()
    expect(phase()).toMatchObject({ kind: 'playTimer', startedAt: ten.getTime(), minutes: 15 })
    // The sound keeps the time it had: opening a game isn't a new start.
    expect(useSound.getState().stopAt).toBe(stopAt)
    vi.setSystemTime(ten.getTime() + 40 * MIN)
    keepTime()
    expect(phase().kind).toBe('playTimer')
    expect(useSettings.getState().sleepSignals).toHaveLength(0)
  })

  it('dozing off over it is the night’s sleep start, as of their last touch', () => {
    gameOpened()
    const lastTouch = new Date(ten.getTime() + 22 * MIN)
    vi.setSystemTime(ten.getTime() + 25 * MIN)
    sleepOrNap(lastTouch)
    expect(useSession.getState()).toMatchObject({ phase: { kind: 'asleep', at: lastTouch.getTime() }, sleptAt: lastTouch.getTime() })
    expect(useSettings.getState().sleepSignals.at(-1)).toMatchObject({ kind: 'lightsOut' })
  })

  it('"No timer" ends it, and leaves the sound playing', () => {
    gameOpened()
    clearPlayTimer()
    expect(phase().kind).toBe('awake')
    expect(useSound.getState().playing).toBe(true)
    expect(useSettings.getState().unplugLightsOut).toBeNull()
  })

})

describe('the play timer a game starts with', () => {
  /** Bedtime at midnight, every night. */
  const midnight = { bedtime: '00:00', rangeMinutes: 0, days: [0, 1, 2, 3, 4, 5, 6], enabled: true, leadMinutes: 60 }

  it('starts by itself near bedtime, with tonight’s default, and opening another game leaves it be', () => {
    useSettings.getState().setSchedule(midnight)
    vi.setSystemTime(new Date(2026, 10, 4, 23, 0))
    gameOpened()
    expect(phase()).toMatchObject({ kind: 'playTimer', minutes: 45 })
    const running = phase()
    vi.setSystemTime(new Date(2026, 10, 4, 23, 10))
    gameOpened()
    expect(phase()).toBe(running)
  })

  it('isn’t there in the daytime or early in the evening', () => {
    useSettings.getState().setSchedule(midnight)
    for (const at of [new Date(2026, 10, 4, 14, 0), new Date(2026, 10, 4, 19, 0)]) {
      vi.setSystemTime(at)
      gameOpened()
      expect(phase().kind).toBe('awake')
    }
  })

  // Turned off once, it would be a nag if every game turned it back on.
  it('turned off, doesn’t start by itself again that night, and does the next', () => {
    useSettings.getState().setSchedule(midnight)
    vi.setSystemTime(new Date(2026, 10, 4, 23, 0))
    gameOpened()
    clearPlayTimer()
    gameOpened()
    expect(phase().kind).toBe('awake')
    vi.setSystemTime(new Date(2026, 10, 5, 23, 0))
    gameOpened()
    expect(phase().kind).toBe('playTimer')
  })

  it('never starts over a nap that’s coming, or over the dark', () => {
    useSettings.getState().setSchedule(midnight)
    vi.setSystemTime(new Date(2026, 10, 4, 23, 0))
    playBeforeNap(10, 20)
    gameOpened()
    expect(phase().kind).toBe('beforeNap')
    goToSleep()
    gameOpened()
    expect(phase().kind).toBe('napping')
  })
})

describe('the nap alarm follows the nap', () => {
  const three = new Date(2026, 10, 4, 15, 0)
  beforeEach(() => {
    vi.setSystemTime(three)
    useSettings.setState({ napAlarm: true })
  })

  it('turned off on Play, it stays off for that nap, even as the nap begins', async () => {
    playBeforeNap(10, 20)
    await vi.waitFor(() => expect(useSettings.getState().napAlarmAt).not.toBeNull())
    turnOffNapAlarm()
    await vi.waitFor(() => expect(useSettings.getState().napAlarmAt).toBeNull())
    setNap.mockClear()
    vi.setSystemTime(three.getTime() + 10 * MIN)
    keepTime()
    startNap()
    expect(phase().kind).toBe('napping')
    await Promise.resolve()
    expect(setNap).not.toHaveBeenCalledWith(expect.any(Date), expect.anything())
  })

  it('a nap replaced by getting ready for bed leaves no alarm, and the clock never sets it again', async () => {
    playBeforeNap(10, 20)
    await vi.waitFor(() => expect(useSettings.getState().napAlarmAt).not.toBeNull())
    startWindDown(30)
    await vi.waitFor(() => expect(useSettings.getState().napAlarmAt).toBeNull())
    setNap.mockClear()
    for (let i = 0; i < 5; i++) {
      vi.setSystemTime(Date.now() + MIN)
      keepTime()
    }
    expect(setNap).not.toHaveBeenCalled()
  })

  // The clock checks the alarm every second: a phone that says no must not be asked again each time.
  it('is asked once, not every second, when the phone won’t set it', async () => {
    setNap.mockImplementation(async (at: Date | null) => (at ? 'denied' : 'off'))
    playBeforeNap(10, 20)
    for (let i = 0; i < 5; i++) {
      vi.setSystemTime(Date.now() + 1000)
      keepTime()
      await Promise.resolve()
    }
    expect(setNap.mock.calls.filter(([at]) => at !== null)).toHaveLength(1)
    expect(useSettings.getState().napAlarmAt).toBeNull()
    setNap.mockImplementation(async (at: Date | null) => (at ? 'set' : 'off'))
  })

  // Stopped before iOS had answered, the alarm was set anyway and rang for a nap that wasn't happening.
  it('is cancelled when the nap is stopped while the phone is still setting it', async () => {
    let answer!: () => void
    setNap.mockImplementationOnce(() => new Promise((resolve) => { answer = () => resolve('set') }))
    playBeforeNap(10, 20)
    expect(setNap).toHaveBeenLastCalledWith(expect.any(Date), expect.anything())
    endWindDown()
    answer()
    await vi.advanceTimersByTimeAsync(0)
    expect(phase().kind).toBe('awake')
    expect(setNap).toHaveBeenLastCalledWith(null, expect.anything())
    expect(useSettings.getState().napAlarmAt).toBeNull()
  })

  // Cancelling it the moment the nap ended silenced the alarm a second after it began to ring.
  it('is left to ring when its time comes while Inverna is open', async () => {
    takeANap(20)
    await vi.waitFor(() => expect(useSettings.getState().napAlarmAt).toBe(three.getTime() + 20 * MIN))
    setNap.mockClear()
    vi.setSystemTime(three.getTime() + 20 * MIN + 500)
    keepTime()
    expect(setNap).not.toHaveBeenCalled()
    expect(useSettings.getState().napAlarmAt).toBeNull()
  })

  /** Inverna closed and opened again: the same phone storage, with StoreKit still to answer. */
  async function reopen() {
    const { kv } = await import('@/core/storage')
    const disk = kv()
    vi.resetModules()
    const storage = await import('@/core/storage')
    storage.installKeyValueStore(disk)
    const fresh = await import('./windDown')
    return {
      ...fresh,
      unlock: (await import('./state/unlock')).useUnlock,
      settings: (await import('./state/settings')).useSettings,
      session: (await import('./state/session')).useSession,
    }
  }

  // Opening Inverna during a nap cancelled its alarm, because Premium isn't known for the first moments.
  it('stays set when Inverna is opened again during the nap, before StoreKit has answered or offline', async () => {
    takeANap(30)
    const end = three.getTime() + 30 * MIN
    await vi.waitFor(() => expect(useSettings.getState().napAlarmAt).toBe(end))
    setNap.mockClear()
    vi.setSystemTime(three.getTime() + 5 * MIN)
    for (const answer of ['unlocked', 'locked'] as const) {
      const app = await reopen()
      expect(app.session.getState().phase.kind).toBe('napping')
      expect(app.unlock.getState().status).toBe('checking')
      app.keepTime()
      app.openedApp()
      app.unlock.setState({ status: answer })
      app.keepTime()
      await vi.advanceTimersByTimeAsync(0)
      expect(setNap).not.toHaveBeenCalled()
      expect(app.settings.getState().napAlarmAt).toBe(end)
    }
  })

  it('that never reached the phone before Inverna closed is set as soon as Premium is known', async () => {
    takeANap(30)
    await vi.waitFor(() => expect(useSettings.getState().napAlarmAt).not.toBeNull())
    useSettings.getState().set({ napAlarmAt: null })
    setNap.mockClear()
    const app = await reopen()
    app.keepTime()
    expect(setNap).not.toHaveBeenCalled()
    app.unlock.setState({ status: 'unlocked' })
    await vi.advanceTimersByTimeAsync(0)
    expect(app.settings.getState().napAlarmAt).toBe(three.getTime() + 30 * MIN)
  })
})
