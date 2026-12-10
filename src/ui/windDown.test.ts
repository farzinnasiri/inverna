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
const setNap = vi.hoisted(() => vi.fn(async (at: Date | null) => (at ? 'set' : 'off')))
vi.mock('@/platform', () => ({
  alarms: { kind: 'alarm', setNap, clearWake: async () => {} },
  sound: engine.sound,
  haptics: { play: () => {} },
  bootPlatform: () => {},
  skipPaywall: false,
  canPreviewFreeTier: false,
}))

const { backToSleep, dismissGoodnight, endWindDown, goToSleep, isSleepTime, lightsOut, sleepOrNap, startWindDown, takeANap } =
  await import('./windDown')
const { useSession } = await import('./state/session')
const { saveCustomSound, useSettings } = await import('./state/settings')
const { PLAYS_PAST_LIGHTS_OUT_MIN, useSound } = await import('./state/sound')
const { useUnlock } = await import('./state/unlock')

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
})
afterEach(() => vi.useRealTimers())

describe('windDown orchestration', () => {
  it('startWindDown starts tonight’s sound with end+30m deadline, marks hint used, and sets unplugLightsOut', () => {
    vi.setSystemTime(new Date(2026, 10, 4, 22, 0))
    const mine = saveCustomSound({ name: 'My Rain', hint: '', icon: 'rain', mix: RAIN }, null, true)!
    useSettings.setState({ sessionPreset: mine.id, sleepTimer: 30 })

    startWindDown(20)
    expect(useSession.getState().session?.minutes).toBe(20)
    expect(useSettings.getState().unplugLightsOut).toEqual({ night: '2026-11-04', bedtime: '22:20' })
    expect(useSettings.getState().hints.windDown?.used).toBe(true)
    expect(useSound.getState()).toMatchObject({
      playing: true,
      mixMeta: expect.objectContaining({ id: mine.id, title: 'My Rain' }),
      stopAt: Date.now() + (20 + PLAYS_PAST_LIGHTS_OUT_MIN) * 60_000,
    })

    // Stopping early fades sound and clears unplugLightsOut.
    endWindDown()
    expect(useSession.getState().session).toBeNull()
    expect(useSound.getState().playing).toBe(false)
    expect(useSettings.getState().unplugLightsOut).toBeNull()
  })

  it('goToSleep vs takeANap: evening records lights out and rolls back cleanly on quick dismiss; nap records nothing', () => {
    // Daytime nap -> Goodnight + 30m sound, nothing recorded.
    vi.setSystemTime(new Date(2026, 10, 4, 14, 0))
    expect(isSleepTime()).toBe(false)
    sleepOrNap()
    expect(useSession.getState()).toMatchObject({ ended: true, nap: true, sleptAt: null })
    expect(useSettings.getState().lastLightsOutNight).toBeNull()
    expect(useSettings.getState().sleepSignals).toHaveLength(0)
    // A nap's sound plays for the nap (their last length, 20 minutes at first), then fades.
    expect(useSound.getState().stopAt).toBe(Date.now() + 20 * 60_000)

    dismissGoodnight()
    expect(useSession.getState().ended).toBe(false)

    // Evening goToSleep -> records night & unplugLightsOut.
    vi.setSystemTime(new Date(2026, 10, 4, 23, 0))
    expect(isSleepTime()).toBe(true)
    goToSleep()
    expect(useSettings.getState()).toMatchObject({
      lastLightsOutNight: '2026-11-04',
      unplugLightsOut: { night: '2026-11-04', bedtime: '23:00' },
    })
    expect(useSession.getState()).toMatchObject({ ended: true, nap: false })

    // Quick tap back (<20 min) rolls back both session.sleptAt AND settings.lastLightsOutNight/unplugLightsOut.
    vi.setSystemTime(new Date(2026, 10, 4, 23, 5))
    dismissGoodnight()
    expect(useSession.getState()).toMatchObject({ ended: false, sleptAt: null })
    expect(useSettings.getState()).toMatchObject({ lastLightsOutNight: null, unplugLightsOut: null })

    // Going to sleep for real (>20 min) preserves sleptAt and lastLightsOutNight on dismiss.
    vi.setSystemTime(new Date(2026, 10, 4, 23, 15))
    goToSleep()
    vi.setSystemTime(new Date(2026, 10, 5, 2, 0))
    dismissGoodnight()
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
    useSession.getState().lift(Date.now())
    expect(useSession.getState()).toMatchObject({ ended: false, lifted: true, sleptAt: firstLightsOut })
    expect(useSettings.getState().lastLightsOutNight).toBe('2026-11-04')

    // Back to sleep (the moon in a game says the same): Goodnight again, no second lights out recorded.
    vi.setSystemTime(new Date(2026, 10, 4, 23, 10))
    goToSleep()
    expect(useSession.getState()).toMatchObject({ ended: true, lifted: false, endedAt: firstLightsOut, sleptAt: firstLightsOut })
    expect(useSettings.getState().sleepSignals).toHaveLength(signals)
    expect(useSettings.getState().unplugLightsOut).toEqual({ night: '2026-11-04', bedtime: '23:00' })
    expect(useSound.getState().stopAt).toBe(Date.now() + PLAYS_PAST_LIGHTS_OUT_MIN * 60_000)

    // Leaving the app while lifted brings Goodnight back the same way.
    useSession.getState().lift(Date.now())
    useSession.getState().resume()
    expect(useSession.getState()).toMatchObject({ ended: true, lifted: false })
  })

  it('up for a moment, then awake for good: a quick one still undoes tonight’s lights out; a nap keeps its time', () => {
    useSettings.setState({ sessionPreset: PRESETS[0]!.id })
    vi.setSystemTime(new Date(2026, 10, 4, 23, 0))
    goToSleep()
    vi.setSystemTime(new Date(2026, 10, 4, 23, 5))
    useSession.getState().lift(Date.now())
    // Their sound ran out half an hour later with the app open: it counts from when they got up.
    vi.setSystemTime(new Date(2026, 10, 4, 23, 30))
    dismissGoodnight()
    expect(useSession.getState()).toMatchObject({ ended: false, lifted: false, sleptAt: null })
    expect(useSettings.getState()).toMatchObject({ lastLightsOutNight: null, unplugLightsOut: null })

    // Starting over from a lifted Goodnight ends it the same way.
    vi.setSystemTime(new Date(2026, 10, 4, 23, 40))
    goToSleep()
    vi.setSystemTime(new Date(2026, 10, 4, 23, 42))
    useSession.getState().lift(Date.now())
    startWindDown(15)
    expect(useSession.getState()).toMatchObject({ lifted: false, sleptAt: null })
    expect(useSession.getState().session?.minutes).toBe(15)
    endWindDown()

    // A nap: back to it keeps the nap's own end.
    vi.setSystemTime(new Date(2026, 10, 5, 14, 0))
    takeANap(30)
    const napEnd = useSound.getState().stopAt
    vi.setSystemTime(new Date(2026, 10, 5, 14, 10))
    useSession.getState().lift(Date.now())
    backToSleep()
    expect(useSession.getState()).toMatchObject({ ended: true, nap: true, lifted: false })
    expect(useSound.getState().stopAt).toBe(napEnd)
  })

  it('catches up a stale lights out from last night into Good morning without showing stale Goodnight', () => {
    useSettings.setState({ sessionPreset: PRESETS[0]!.id })
    vi.setSystemTime(new Date(2026, 10, 5, 7, 30))
    lightsOut(new Date(2026, 10, 4, 23, 30))
    expect(useSession.getState().ended).toBe(false)
    expect(useSession.getState().wake(Date.now())).toBe('play')
    expect(useSession.getState().morning).toBe(true)
  })

  it('a nap plays the chosen sound for its length and remembers it; nothing of the evening changes', () => {
    vi.setSystemTime(new Date(2026, 10, 4, 15, 0))
    takeANap(45, 'low-tide')
    expect(useSession.getState().nap).toBe(true)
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
