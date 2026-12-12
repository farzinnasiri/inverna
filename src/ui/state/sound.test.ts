import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PRESETS, SILENT_MIX, type Mix } from '@/core/sound/catalog'

const engine = vi.hoisted(() => {
  const calls: { name: string; args: unknown[] }[] = []
  const running = { on: false }
  const pause: (() => void)[] = []
  const play: ((mix: unknown) => void)[] = []
  const interruption: ((event: unknown) => void)[] = []
  const rec = (name: string) => (...args: unknown[]) => { calls.push({ name, args }) }
  return {
    calls,
    pause,
    play,
    interruption,
    sound: {
      prepare: rec('prepare'),
      reset: rec('reset'),
      onInterruption: (fn: (event: unknown) => void) => { interruption.push(fn); return () => {} },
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
      cue: rec('cue'),
      setCuesEnabled: rec('setCuesEnabled'),
      keepCuesReady: rec('keepCuesReady'),
      setNowPlayingMeta: rec('setNowPlayingMeta'),
      onExternalPause: (fn: () => void) => { pause.push(fn); return () => {} },
      onExternalPlay: (fn: (mix: unknown) => void) => { play.push(fn); return () => {} },
      get isRunning() { return running.on },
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
    get currentState() { return appState.current },
    addEventListener: (_: string, fn: (next: string) => void) => { appState.listeners.push(fn); return { remove: () => {} } },
  },
}))
vi.mock('@/platform', () => ({ sound: engine.sound, haptics: { play: () => {} }, bootPlatform: () => {}, skipPaywall: false, canPreviewFreeTier: false }))

const { CUES_READY_AFTER_OPEN_S, CUES_READY_ONBOARDING_S, PLAYS_PAST_LIGHTS_OUT_MIN, UNTIL_LIGHTS_OUT, useSound } = await import('./sound')
const { useSettings } = await import('./settings')
const { useSession } = await import('./session')
const { useUnlock } = await import('./unlock')

const RAIN: Mix = { ...SILENT_MIX, layers: { rain: 0.6 } }
const preset = PRESETS[0]!
const last = (name: string) => [...engine.calls].reverse().find((c) => c.name === name)
const interrupt = (event: unknown) => { for (const fn of engine.interruption) fn(event) }

beforeEach(() => {
  vi.useRealTimers()
  useSettings.setState(useSettings.getInitialState(), true)
  useSettings.setState({ sleepTimer: 30 })
  useSound.getState().stop(0)
  useSound.setState({ presetId: null, mix: null, mixMeta: null, preview: false })
  useSession.getState().send({ type: 'reset' })
  useUnlock.setState({ status: 'unlocked' })
  engine.calls.length = 0
})

describe('sound store: playback, timer & deadline ownership', () => {
  it('starts a preset with the audio-clock fade armed, treats silence as stopped, and stays stopped if engine fails', () => {
    const before = Date.now()
    useSound.getState().playPreset(preset.id)
    expect(useSound.getState()).toMatchObject({ playing: true, presetId: preset.id })
    expect(useSound.getState().stopAt).toBeGreaterThanOrEqual(before + 30 * 60_000)
    expect(last('scheduleSleepFade')?.args[0]).toBe(30 * 60)

    // Turning all layers to silence stops playback and cancels fade.
    useSound.getState().updateMix(SILENT_MIX)
    expect(useSound.getState()).toMatchObject({ playing: false, stopAt: null })
    expect(last('cancelSleepFade')).toBeDefined()

    // Failed engine start leaves store stopped.
    useSound.getState().playMix(SILENT_MIX)
    expect(useSound.getState().playing).toBe(false)
  })

  it('keeps editing a mix separate from the deadline and preserves saved sound lock-screen identity', () => {
    useSettings.setState({ customSounds: [{ id: 'mine-1', name: 'My Rain', hint: 'Soft', icon: 'rain', mix: RAIN, createdAt: 1 }] })
    useSound.getState().playMix(RAIN, 30, { id: 'mine-1', title: 'My Rain', hint: 'Soft', icon: 'rain' })
    expect(last('setNowPlayingMeta')?.args[0]).toMatchObject({ title: 'My Rain', icon: 'rain' })
    const stopAt = useSound.getState().stopAt
    engine.calls.length = 0

    useSound.getState().updateMix({ ...RAIN, layers: { rain: 0.4, fire: 0.2 } })
    expect(useSound.getState().stopAt).toBe(stopAt)
    expect(useSound.getState().mixMeta).toMatchObject({ id: 'mine-1', title: 'My Rain', icon: 'rain' })
    expect(engine.calls.some((c) => c.name === 'scheduleSleepFade' || c.name === 'cancelSleepFade')).toBe(false)
    expect(last('setNowPlayingMeta')?.args[0]).toMatchObject({ title: 'My Rain', icon: 'rain' })
  })

  it('owns sleepTimer persistence and re-arms UNTIL_LIGHTS_OUT when bedtime moves', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 10, 2, 22, 0) })
    useSettings.getState().setSchedule({ bedtime: '23:00', rangeMinutes: 60 })
    useSound.getState().playPreset(preset.id, 30)

    useSound.getState().setTimer(UNTIL_LIGHTS_OUT)
    expect(useSettings.getState().sleepTimer).toBe(UNTIL_LIGHTS_OUT)
    // 23:00 + 60m = midnight
    expect(useSound.getState().stopAt).toBe(new Date(2026, 10, 3, 0, 0).getTime())

    // Moving tonight's bedtime to 00:30 pushes the live deadline to 01:30 automatically.
    useSettings.getState().set({ tonightBedtime: { night: '2026-11-02', bedtime: '00:30' } })
    expect(useSound.getState().stopAt).toBe(new Date(2026, 10, 3, 1, 30).getTime())
  })

  it('clamps free users to UNTIL_LIGHTS_OUT, keeps All night across wind-down, and applies lightsOut +30m', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 10, 2, 22, 0) })
    useSettings.getState().setSchedule({ bedtime: '23:00', rangeMinutes: 60 })
    useUnlock.setState({ status: 'locked' })

    useSound.getState().playPreset(preset.id, 30)
    expect(useSound.getState().stopAt).toBe(new Date(2026, 10, 3, 0, 0).getTime())

    // Starting a wind down overrides timer to end + 30m, except All night (0).
    useUnlock.setState({ status: 'unlocked' })
    useSession.getState().send({ type: 'windDown', now: Date.now(), minutes: 15 })
    expect(useSound.getState().stopAt).toBe(Date.now() + (15 + PLAYS_PAST_LIGHTS_OUT_MIN) * 60_000)

    useSound.getState().setTimer(0)
    expect(useSound.getState().stopAt).toBeNull()
    useSound.getState().lightsOut(Date.now())
    expect(useSound.getState().stopAt).toBeNull()
  })

  it('handles audio interruptions without losing the deadline, and stops if the deadline passed mid-call', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1_000_000 })
    useSound.getState().playPreset(preset.id, 30)
    const originalStop = useSound.getState().stopAt!

    interrupt({ phase: 'began' })
    expect(useSound.getState()).toMatchObject({ playing: false, interrupted: true, stopAt: originalStop })

    // Short call ends with shouldResume: true -> resumes with remaining deadline.
    vi.setSystemTime(1_000_000 + 5 * 60_000)
    interrupt({ phase: 'ended', shouldResume: true })
    expect(useSound.getState()).toMatchObject({ playing: true, interrupted: false, stopAt: originalStop })

    // Another interruption whose deadline passes while paused -> stops cleanly on end.
    interrupt({ phase: 'began' })
    vi.setSystemTime(originalStop + 1000)
    interrupt({ phase: 'ended', shouldResume: true })
    expect(useSound.getState()).toMatchObject({ playing: false, interrupted: false, stopAt: null })
    expect(last('stop')?.args).toEqual([0, { hideNotification: true }])
  })

  it('guards lock-screen resume against tour previews and locked sounds, and fades paid sounds on downgrade', () => {
    const paid = PRESETS.find((p) => p.id === 'hearth')!
    useUnlock.setState({ status: 'locked' })
    // Tour preview may play any preset, but lock-screen Play must refuse to resume it.
    useSound.getState().playPreset(paid.id, 0, { preview: true, level: 0.4 })
    expect(useSound.getState()).toMatchObject({ playing: true, preview: true })
    expect(last('setAmbientLevel')?.args[0]).toBe(0.4)
    engine.pause.forEach((fn) => fn())
    engine.play.forEach((fn) => fn(paid.mix))
    expect(useSound.getState().playing).toBe(false)
    expect(last('stop')?.args).toEqual([0, { hideNotification: true }])

    // Paid sound playing when access drops fades out over 3s; free presets & first custom sound stay.
    useUnlock.setState({ status: 'unlocked' })
    useSound.getState().playPreset(paid.id, 30)
    useUnlock.setState({ status: 'locked' })
    expect(useSound.getState().playing).toBe(false)
    expect(last('stop')?.args[0]).toBe(3)
  })

  it('keeps game cues awake in foreground for the requested window and sleeps immediately in background', () => {
    vi.useFakeTimers()
    appState.current = 'active'
    engine.calls.length = 0

    useSound.getState().keepCuesReady(CUES_READY_ONBOARDING_S)
    expect(last('keepCuesReady')?.args[0]).toBeCloseTo(CUES_READY_ONBOARDING_S, 0)

    appState.change('background')
    expect(last('keepCuesReady')?.args).toEqual([0, true])

    appState.change('active')
    expect(last('keepCuesReady')?.args[0]).toBeGreaterThan(CUES_READY_AFTER_OPEN_S)
    vi.useRealTimers()
  })
})
