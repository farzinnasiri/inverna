import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { eveningState } from '@/core/evening'
import { DEFAULT_SCHEDULE } from '@/core/night'
import { kv, NAMESPACE, STORAGE_KEYS, writeJSON } from '@/core/storage'

const platformMock = vi.hoisted(() => ({
  clearReminders: vi.fn(async () => true),
  clearAlarms: vi.fn(async () => {}),
  sound: {
    prepare: vi.fn(),
    reset: vi.fn(),
    setMix: vi.fn(),
    setDescent: vi.fn(),
    setHarmonicKey: vi.fn(),
    setMaster: vi.fn(),
    setAmbientLevel: vi.fn(),
    scheduleSleepFade: vi.fn(),
    cancelSleepFade: vi.fn(),
    stop: vi.fn(),
    keepCuesReady: vi.fn(),
    setNowPlayingMeta: vi.fn(),
    get isRunning() { return false },
  },
}))

vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  StyleSheet: { create: <T,>(s: T) => s, absoluteFill: {} },
  View: 'View',
  AppState: { currentState: 'active', addEventListener: () => ({ remove: () => {} }) },
}))
vi.mock('@/ui/rn/hooks', () => ({
  useAppActive: () => true,
}))
vi.mock('@/platform', () => ({
  bootPlatform: () => {},
  canPreviewFreeTier: true,
  skipPaywall: true,
  sound: platformMock.sound,
  haptics: { play: () => {} },
  notifications: { clearReminders: platformMock.clearReminders },
  alarms: { clear: platformMock.clearAlarms },
  store: { owned: async () => true, product: async () => ({ displayPrice: '$6.99', familyShareable: false }), buy: async () => 'bought', restore: async () => true, redeemCode: async () => true, subscribe: () => () => {} },
}))

const { eraseAllData, useEraseEpoch } = await import('./eraseAll')
const { useHighScores } = await import('./highscores')
const { useHints } = await import('./hints')
const { easeLightPreview, useLightPreview } = await import('./lightPreview')
const { useNav } = await import('./nav')
const { useSession } = await import('./session')
const { useSettings } = await import('./settings')
const { useSound } = await import('./sound')
const { useUnlock } = await import('./unlock')
const { useOnboardingOverlay } = await import('@/ui/rn/arrival')
const { computeNightFilter } = await import('@/ui/rn/NightFilterOverlay')
const { heroFor } = await import('@/ui/rn/play/hero')
const { holdPrompts, openWhenQuiet, promptsHeld, whileAsking } = await import('@/ui/rn/promptGate')

beforeEach(() => {
  vi.useFakeTimers()
  platformMock.clearReminders.mockClear()
  platformMock.clearAlarms.mockClear()
  platformMock.sound.reset.mockClear()
})
afterEach(() => vi.useRealTimers())

describe('eraseAllData (Hard Rule #10)', () => {
  it('wipes all stores, game saves, timers, light preview, and delivered notifications and alarms in safe order', async () => {
    useSettings.setState({ onboarded: true, userName: 'Ada', plays: { settle: 9 } })
    useSound.getState().setVolume(0.25) // leaves a 400ms debounced volume save timer pending
    useSession.getState().goodnight()
    useHighScores.getState().record('settle', 40)
    useNav.getState().openPaywall('settings')
    useHints.setState({ active: 'windDown' })
    easeLightPreview({ warmth: 0.7, dim: 0.3, ownership: 1 }, 1000)
    writeJSON(STORAGE_KEYS.game('settle'), { state: { score: 99 } })
    useUnlock.getState().setDevPreviewFree(false)
    const epochBefore = useEraseEpoch.getState().epoch

    await eraseAllData()
    // Advance past the old 400ms debounced volume timer and 1000ms light ease to prove both were cancelled.
    vi.advanceTimersByTime(1500)

    expect(useSettings.getState()).toMatchObject({ onboarded: false, userName: '', plays: {}, volume: 0.85 })
    expect(useSession.getState()).toMatchObject({ session: null, ended: false, sleptAt: null, morning: false })
    expect(useHighScores.getState().table).toEqual({})
    expect(useNav.getState().paywall).toBeNull()
    expect(useHints.getState().active).toBeNull()
    expect(useLightPreview.getState()).toMatchObject({ warmth: 0, dim: 0, ownership: 0 })
    expect(kv().getItem(NAMESPACE + STORAGE_KEYS.game('settle'))).toBeNull()
    expect(platformMock.clearReminders).toHaveBeenCalledWith({ delivered: true })
    // Alarms ring even with the app closed: erasing everything must take them off the phone too.
    expect(platformMock.clearAlarms).toHaveBeenCalled()
    expect(useUnlock.getState().devPreviewFree).toBe(true)
    expect(useEraseEpoch.getState().epoch).toBe(epochBefore + 1)
    expect(useOnboardingOverlay.getState().phase).toBe('active')
  })
})

describe('NightFilterOverlay light composition', () => {
  it('forces adaptive on free tier, caps wind-down dimming at user calibration, and blends onboarding preview', () => {
    const night = new Date(2026, 10, 4, 23, 30).getTime()
    const sched = { ...DEFAULT_SCHEDULE, bedtime: '23:00' }

    // Free user with adaptive=false still gets adaptive night light, not manual override.
    const freeNight = computeNightFilter({
      unlocked: false,
      adaptive: false,
      warmth: 0,
      brightness: 1,
      calibrations: [],
      displayBrightness: null,
      schedule: sched,
      session: null,
      now: night,
      preview: { warmth: 0, dim: 0, ownership: 0 },
    })
    expect(freeNight.warmth).toBeGreaterThan(0.5)

    // Wind down never dims past user's calibrated dim ceiling.
    const calDim = 0.08
    const winding = computeNightFilter({
      unlocked: true,
      adaptive: true,
      warmth: 0,
      brightness: 1,
      calibrations: [{ warmth: 0.4, dim: calDim, display: null, at: 1 }],
      displayBrightness: null,
      schedule: sched,
      session: { startedAt: night - 14 * 60_000, minutes: 15 },
      now: night,
      preview: { warmth: 0, dim: 0, ownership: 0 },
    })
    expect(winding.dimOpacity).toBeLessThanOrEqual(calDim * 0.85 + 0.002)

    // Onboarding preview with ownership=1 overrides completely.
    const previewed = computeNightFilter({
      unlocked: true,
      adaptive: true,
      warmth: 0,
      brightness: 1,
      calibrations: [],
      displayBrightness: null,
      schedule: sched,
      session: null,
      now: night,
      preview: { warmth: 0.2, dim: 0.1, ownership: 1 },
    })
    expect(previewed.warmth).toBe(0.2)
    expect(previewed.dimOpacity).toBe(0.085)
  })
})

describe('Play hero copy & promptGate', () => {
  it('renders coherent hero states across evening, sleptTonight, movedTonight, and bedtimeDefault', () => {
    const sched = { ...DEFAULT_SCHEDULE, bedtime: '23:00', rangeMinutes: 60 }
    const near = new Date(2026, 10, 4, 22, 20)
    const early = new Date(2026, 10, 4, 19, 0)
    const asleep = new Date(2026, 10, 4, 23, 30)

    expect(heroFor({ evening: eveningState(sched, near), now: near, name: '', sleptTonight: false, movedTonight: false, bedtimeDefault: false }).big).toBe('40')
    expect(heroFor({ evening: eveningState(sched, asleep), now: asleep, name: '', sleptTonight: true, movedTonight: false, bedtimeDefault: false }).big).toBe('Rest well')
    expect(heroFor({ evening: eveningState(sched, early), now: early, name: '', sleptTonight: false, movedTonight: false, bedtimeDefault: true }).sub).toContain('for now')
    expect(heroFor({ evening: eveningState(sched, early), now: early, name: '', sleptTonight: false, movedTonight: true, bedtimeDefault: false }).sub).toMatch(/tonight/i)

    // Getting ready counts down to the dark (not to bed): what it's doing, then when, then a minute's warning.
    const startedAt = asleep.getTime()
    const ready = { startedAt, endsAt: startedAt + 15 * 60_000, dimming: true, slowing: true }
    const at = (min: number) => {
      const now = new Date(startedAt + min * 60_000)
      return heroFor({ evening: eveningState(sched, now), now, name: '', sleptTonight: false, movedTonight: false, bedtimeDefault: false, ready })
    }
    expect(at(0)).toMatchObject({ big: '15', sub: 'Dimming the screen and slowing the sound' })
    expect(at(5)).toMatchObject({ big: '10', sub: 'The screen goes dark at 11:45 PM' })
    expect(at(14.5)).toMatchObject({ big: '1', sub: 'The screen goes dark in a minute' })
  })

  it('releases holdHeroPhrase after Onboarding unmounts and cancels stale timers on re-entry', () => {
    useOnboardingOverlay.getState().beginHandoff(true)
    useOnboardingOverlay.getState().finishHandoff(2250)
    expect(useOnboardingOverlay.getState()).toMatchObject({ phase: 'idle', holdHeroPhrase: true })

    useOnboardingOverlay.getState().beginOnboarding()
    useOnboardingOverlay.getState().beginHandoff(true)
    vi.advanceTimersByTime(2300)
    expect(useOnboardingOverlay.getState().holdHeroPhrase).toBe(true)

    useOnboardingOverlay.getState().finishHandoff(2250)
    vi.advanceTimersByTime(2250)
    expect(useOnboardingOverlay.getState().holdHeroPhrase).toBe(false)
  })

  it('defers openWhenQuiet while prompts are held or an OS permission dialog is open, and respects cancel', async () => {
    const fired = vi.fn()
    holdPrompts(1000)
    expect(promptsHeld()).toBe(true)
    openWhenQuiet(fired, 100)
    vi.advanceTimersByTime(500)
    expect(fired).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1300)
    expect(fired).toHaveBeenCalledTimes(1)

    const fired2 = vi.fn()
    let release!: () => void
    const asking = whileAsking(() => new Promise<void>((r) => { release = r }))
    const cancel2 = openWhenQuiet(fired2, 50)
    vi.advanceTimersByTime(500)
    expect(fired2).not.toHaveBeenCalled()
    cancel2()
    release()
    await asking
    vi.advanceTimersByTime(1000)
    expect(fired2).not.toHaveBeenCalled()
  })
})
