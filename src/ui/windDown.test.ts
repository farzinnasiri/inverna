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
vi.mock('@/platform', () => ({
  sound: engine.sound,
  haptics: { play: () => {} },
  bootPlatform: () => {},
  skipPaywall: false,
  canPreviewFreeTier: false,
}))

const { dismissGoodnight, endWindDown, goToSleep, isSleepTime, lightsOut, nextWindDownLength, sleepOrNap, startWindDown, takeANap } =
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
    expect(useSound.getState().stopAt).toBe(Date.now() + PLAYS_PAST_LIGHTS_OUT_MIN * 60_000)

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

  it('catches up a stale lights out from last night into Good morning without showing stale Goodnight', () => {
    useSettings.setState({ sessionPreset: PRESETS[0]!.id })
    vi.setSystemTime(new Date(2026, 10, 5, 7, 30))
    lightsOut(new Date(2026, 10, 4, 23, 30))
    expect(useSession.getState().ended).toBe(false)
    expect(useSession.getState().wake(Date.now())).toBe('play')
    expect(useSession.getState().morning).toBe(true)
  })

  it('steps wind-down lengths cyclically and keeps takeANap isolated from evening state', () => {
    expect([15, 30, 45, 60].map(nextWindDownLength)).toEqual([30, 45, 60, 15])
    vi.setSystemTime(new Date(2026, 10, 4, 15, 0))
    takeANap()
    expect(useSession.getState().nap).toBe(true)
  })
})
