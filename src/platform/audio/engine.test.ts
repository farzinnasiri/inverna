import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computeDescent } from '@/core/sound/arc'
import { LAYERS, presetById, SILENT_MIX, type Mix } from '@/core/sound/catalog'
import { harmonicKeyMeta } from '@/core/sound/harmonics'
import { NOISE_BUFFER_SECONDS } from './buffers'
import { createNeuroSoundEngine, type NeuroEngineHooks } from './index'
import type { AudioContextLike, AudioContextStateLike, BiquadFilterTypeLike } from './types'

interface ParamCall {
  method: string
  args: number[]
}

class MockAudioParam {
  value: number
  calls: ParamCall[] = []

  constructor(initial = 0) {
    this.value = initial
  }

  setValueAtTime(value: number, startTime: number) {
    this.value = value
    this.calls.push({ method: 'setValueAtTime', args: [value, startTime] })
    return this
  }

  linearRampToValueAtTime(value: number, endTime: number) {
    this.value = value
    this.calls.push({ method: 'linearRampToValueAtTime', args: [value, endTime] })
    return this
  }

  exponentialRampToValueAtTime(value: number, endTime: number) {
    this.value = value
    this.calls.push({ method: 'exponentialRampToValueAtTime', args: [value, endTime] })
    return this
  }

  cancelScheduledValues(cancelTime: number) {
    this.calls.push({ method: 'cancelScheduledValues', args: [cancelTime] })
    return this
  }

  cancelAndHoldAtTime(cancelTime: number) {
    this.calls.push({ method: 'cancelAndHoldAtTime', args: [cancelTime] })
    return this
  }
}

class MockAudioNode {
  connect(target: unknown) { return target }
  disconnect() {}
}

class MockGainNode extends MockAudioNode {
  gain = new MockAudioParam(1)
  channelCount = 2
  channelCountMode = 'max'
}

class MockBiquadFilterNode extends MockAudioNode {
  type: BiquadFilterTypeLike = 'lowpass'
  frequency = new MockAudioParam(350)
  Q = new MockAudioParam(1)
  gain = new MockAudioParam(0)
}

class MockDynamicsCompressorNode extends MockAudioNode {
  threshold = new MockAudioParam(-24)
  knee = new MockAudioParam(30)
  ratio = new MockAudioParam(12)
  attack = new MockAudioParam(0.003)
  release = new MockAudioParam(0.25)
}

class MockWaveShaperNode extends MockAudioNode {
  curve: Float32Array | null = null
  oversample: 'none' | '2x' | '4x' = 'none'
}

class MockDelayNode extends MockAudioNode {
  delayTime = new MockAudioParam(0)
}

class MockStereoPannerNode extends MockAudioNode {
  pan = new MockAudioParam(0)
}

class MockAudioBuffer {
  readonly numberOfChannels: number
  readonly length: number
  readonly sampleRate: number
  readonly duration: number
  private channels: Float32Array[]

  constructor(numberOfChannels: number, length: number, sampleRate: number) {
    this.numberOfChannels = numberOfChannels
    this.length = length
    this.sampleRate = sampleRate
    this.duration = length / sampleRate
    this.channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length))
  }

  getChannelData(channel: number): Float32Array {
    return this.channels[channel]!
  }
}

class MockBufferSourceNode extends MockAudioNode {
  buffer: MockAudioBuffer | null = null
  loop = false
  loopStart = 0
  loopEnd = 0
  playbackRate = new MockAudioParam(1)
  startedLoopEnd = 0
  stopped = false
  onended: (() => void) | null = null

  start() {
    this.startedLoopEnd = this.loopEnd
  }

  stop() {
    this.stopped = true
    this.onended?.()
  }
}

class MockOscillatorNode extends MockAudioNode {
  type: 'sine' | 'square' | 'sawtooth' | 'triangle' | 'custom' = 'sine'
  frequency = new MockAudioParam(440)
  periodicWave: unknown = null
  onended: (() => void) | null = null
  /** When a stop in the future will end it (fired by `endDue`). */
  endsAt: number | null = null
  clock: () => number = () => 0

  setPeriodicWave(wave: unknown) {
    this.periodicWave = wave
  }

  start() {}

  stop(when?: number) {
    if (when !== undefined && when > this.clock()) {
      this.endsAt = when
      return
    }
    this.onended?.()
  }

  /** The audio clock reached this node's stop time. */
  endDue() {
    if (this.endsAt !== null && this.endsAt <= this.clock()) {
      this.endsAt = null
      this.onended?.()
    }
  }
}

interface MockContextOptions {
  initialState?: AudioContextStateLike
  sampleRate?: number
}

class MockAudioContext implements AudioContextLike {
  state: AudioContextStateLike
  currentTime = 1
  sampleRate: number
  destination = new MockAudioNode()

  gains: MockGainNode[] = []
  filters: MockBiquadFilterNode[] = []
  sources: MockBufferSourceNode[] = []
  oscillators: MockOscillatorNode[] = []
  buffers: MockAudioBuffer[] = []

  resumeCalls = 0
  suspendCalls = 0

  constructor(opts: MockContextOptions = {}) {
    this.state = opts.initialState ?? 'suspended'
    this.sampleRate = opts.sampleRate ?? 8000
  }

  createChannelMerger() { return new MockAudioNode() }
  createDynamicsCompressor() { return new MockDynamicsCompressorNode() }
  createWaveShaper() { return new MockWaveShaperNode() }
  createDelay() { return new MockDelayNode() }
  createStereoPanner() { return new MockStereoPannerNode() }

  createGain() {
    const node = new MockGainNode()
    this.gains.push(node)
    return node
  }

  createBiquadFilter() {
    const node = new MockBiquadFilterNode()
    this.filters.push(node)
    return node
  }

  createBuffer(channels: number, length: number, sampleRate: number) {
    const buf = new MockAudioBuffer(channels, length, sampleRate)
    this.buffers.push(buf)
    return buf
  }

  createBufferSource() {
    const node = new MockBufferSourceNode()
    this.sources.push(node)
    return node
  }

  createOscillator() {
    const node = new MockOscillatorNode()
    node.clock = () => this.currentTime
    this.oscillators.push(node)
    return node
  }

  createPeriodicWave(real: Float32Array, imag: Float32Array) {
    return { real, imag }
  }

  async resume() {
    this.resumeCalls += 1
    this.state = 'running'
  }

  async suspend() {
    this.suspendCalls += 1
    this.state = 'suspended'
  }
}

function makeTestEngine(opts: MockContextOptions & { compensateBufferSampleRate?: boolean; hooks?: NeuroEngineHooks } = {}) {
  const contexts: MockAudioContext[] = []
  const engine = createNeuroSoundEngine({
    compensateBufferSampleRate: opts.compensateBufferSampleRate,
    hooks: opts.hooks,
    createContext: () => {
      const ctx = new MockAudioContext(opts)
      contexts.push(ctx)
      return ctx
    },
  })
  return { engine, contexts }
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

// Lifecycle tests only need an audible signal. Generate full stereo textures
// in the layer tests, not on every pause, interruption or timer change.
const chord: Mix = { ...SILENT_MIX, padGain: 0.5, harmonicKey: 'd-dorian' }
const nextChord: Mix = { ...chord, harmonicKey: 'f-lydian' }
const noise: Mix = { ...SILENT_MIX, layers: { pink: 0.4 } }

describe('createNeuroSoundEngine — headless & restricted fallbacks', () => {
  it('never throws when AudioContext is unavailable or constructor throws', () => {
    const nullEngine = createNeuroSoundEngine({ createContext: () => null })
    expect(nullEngine.isRunning).toBe(false)
    expect(() => nullEngine.setMix(chord, 1)).not.toThrow()
    expect(() => nullEngine.cue('tap', 0.8)).not.toThrow()
    expect(() => nullEngine.stop(0.5)).not.toThrow()

    const throwEngine = createNeuroSoundEngine({
      createContext: () => {
        throw new Error('AudioSessionDenied')
      },
    })
    expect(() => throwEngine.setMix(chord, 0.5)).not.toThrow()
    expect(throwEngine.isRunning).toBe(false)
  })
})

describe('createNeuroSoundEngine — lifecycle, races & remote controls', () => {
  it('manages running state, stop fade teardown, and mid-fade restart cleanly', () => {
    const { engine, contexts } = makeTestEngine({ initialState: 'suspended' })
    expect(contexts).toHaveLength(0)

    engine.setMaster(0.75, 0.3)
    engine.setMix(noise, 0.8)
    const ctx = contexts[0]!
    expect(ctx.resumeCalls).toBe(1)
    expect(ctx.state).toBe('running')

    expect(engine.isRunning).toBe(true)

    // Mid-fade restart cancels stop teardown
    engine.stop(1.0)
    expect(engine.isRunning).toBe(false)
    vi.advanceTimersByTime(400)
    engine.setMix(noise, 0.5)
    expect(engine.isRunning).toBe(true)
    vi.advanceTimersByTime(1000)
    expect(ctx.suspendCalls).toBe(0)

    // Clean stop with hideNotification suspends context and releases all ambient nodes
    engine.stop(0.2, { hideNotification: true })
    vi.advanceTimersByTime(400)
    expect(ctx.suspendCalls).toBe(1)
    expect(ctx.sources.length).toBeGreaterThan(0)
    expect(ctx.sources.every((s) => s.stopped)).toBe(true)
  })

  it.each([false, true])('a late audio session leaves the context stopped unless Play was pressed again (%s)', async (restart) => {
    const ctx = new MockAudioContext()
    const activation = Promise.withResolvers<void>()
    let active = false
    const idle = vi.fn(() => { active = false })
    const prepare = vi.fn(async () => { active = true }).mockImplementationOnce(async () => {
      await activation.promise
      active = true
    })
    const engine = createNeuroSoundEngine({
      createContext: () => ctx,
      hooks: { onPrepareSession: prepare, onIdle: idle },
    })
    engine.setMix(chord, 1.4)
    engine.stop(1.4)
    await vi.advanceTimersByTimeAsync(2000)
    expect(ctx.state).toBe('suspended')

    if (restart) engine.setMix(nextChord)
    idle.mockClear()
    activation.resolve()
    await vi.advanceTimersByTimeAsync(0)

    expect(engine.isRunning).toBe(restart)
    expect(ctx.state).toBe(restart ? 'running' : 'suspended')
    expect(active).toBe(restart)
    expect(idle).toHaveBeenCalledTimes(restart ? 0 : 1)
  })

  it('restarts playback if the previous suspension finishes after Play', async () => {
    const ctx = new MockAudioContext()
    const suspension = Promise.withResolvers<void>()
    const suspend = ctx.suspend.bind(ctx)
    vi.spyOn(ctx, 'suspend').mockImplementationOnce(async () => {
      await suspension.promise
      await suspend()
    })
    const engine = createNeuroSoundEngine({ createContext: () => ctx })

    engine.setMix(chord)
    engine.stop(0)
    await vi.advanceTimersByTimeAsync(0)
    engine.setMix(nextChord)
    suspension.resolve()
    await vi.advanceTimersByTimeAsync(0)

    expect(engine.isRunning).toBe(true)
    expect(ctx.state).toBe('running')
  })

  it('resumes the last audible mix on remote Play after SILENT_MIX stopped ambient sound', () => {
    let remote: { onPause: () => void; onPlay: () => void; isPlaying: () => boolean } | null = null
    const resumed: Mix[] = []
    const engine = createNeuroSoundEngine({
      createContext: () => new MockAudioContext({ initialState: 'running' }),
      hooks: {
        bindRemoteControls: (handlers) => {
          remote = handlers
          return () => {}
        },
      },
    })
    engine.onExternalPlay?.((mix) => resumed.push(mix))
    engine.setMix(chord, 0.2)
    expect(remote!.isPlaying()).toBe(true)

    engine.setMix(SILENT_MIX, 0.2)
    vi.advanceTimersByTime(400)
    expect(remote!.isPlaying()).toBe(false)

    // A headphone tap used to be ignored here, forever.
    remote!.onPlay()
    expect(engine.isRunning).toBe(true)
    expect(resumed).toEqual([chord])
  })
})

describe('createNeuroSoundEngine — the sleep fade', () => {
  const sleepFadeGain = (ctx: MockAudioContext, end: number) =>
    ctx.gains.find((g) =>
      g.gain.calls.some((c) => c.method === 'linearRampToValueAtTime' && c.args[0] === 0 && Math.abs(c.args[1]! - end) < 1e-6),
    )!

  // The deadline stops everything from the audio thread, even if JS timers sleep.
  it('fades to silence on the audio clock, stops, suspends and notifies at expiry', async () => {
    const idle = vi.fn()
    const expired = vi.fn()
    const { engine, contexts } = makeTestEngine({ initialState: 'running', hooks: { onIdle: idle } })
    engine.onExpired?.(expired)
    engine.setMix(chord, 0.2)
    engine.scheduleSleepFade!(60, 12)
    const ctx = contexts[0]!
    ctx.currentTime += 60
    for (const o of ctx.oscillators) o.endDue()
    expect(engine.isRunning).toBe(false)
    expect(ctx.suspendCalls).toBe(1)
    await vi.advanceTimersByTimeAsync(0)
    expect(idle).toHaveBeenCalledTimes(1)
    expect(expired).toHaveBeenCalledTimes(1)
  })

  it('a cancelled or moved deadline never stops the sound', () => {
    const expired = vi.fn()
    const { engine, contexts } = makeTestEngine({ initialState: 'running' })
    engine.onExpired?.(expired)
    engine.setMix(chord, 0.2)
    engine.scheduleSleepFade!(60, 12)
    const ctx = contexts[0]!
    const first = ctx.oscillators.find((o) => o.endsAt !== null && Math.abs(o.endsAt - (ctx.currentTime + 60)) < 1e-6)!
    const fire = first.onended
    engine.scheduleSleepFade!(600, 12)
    ctx.currentTime += 60
    fire?.()
    first.endDue()
    expect(engine.isRunning).toBe(true)
    engine.cancelSleepFade!()
    ctx.currentTime += 600
    for (const o of ctx.oscillators) o.endDue()
    expect(engine.isRunning).toBe(true)
    expect(expired).not.toHaveBeenCalled()
  })

  // An edit during the last 12 s used to swell the sound back to full.
  it('editing the mix during the fade keeps fading', () => {
    const { engine, contexts } = makeTestEngine({ initialState: 'running' })
    engine.setMix(chord, 0.2)
    engine.scheduleSleepFade!(20, 12)
    const ctx = contexts[0]!
    const fade = sleepFadeGain(ctx, ctx.currentTime + 20)
    ctx.currentTime += 15
    const before = fade.gain.calls.length
    engine.setMix(nextChord, 0.25)
    const after = fade.gain.calls.slice(before)
    expect(after.some((c) => c.method === 'linearRampToValueAtTime' && c.args[0] === 1)).toBe(false)
  })
})

describe('createNeuroSoundEngine — interruptions', () => {
  it('goes quiet when a call starts and waits to be told to play again', () => {
    let remote: Parameters<NonNullable<NeuroEngineHooks['bindRemoteControls']>>[0] | null = null
    const events: unknown[] = []
    const engine = createNeuroSoundEngine({
      createContext: () => new MockAudioContext({ initialState: 'running' }),
      hooks: {
        bindRemoteControls: (handlers) => {
          remote = handlers
          return () => {}
        },
      },
    })
    engine.onInterruption?.((e) => events.push(e))
    engine.setMix(chord, 0.2)
    remote!.onInterruption({ phase: 'began' })
    expect(engine.isRunning).toBe(false)
    remote!.onInterruption({ phase: 'ended', shouldResume: true })
    expect(engine.isRunning).toBe(false)
    expect(events).toEqual([{ phase: 'began' }, { phase: 'ended', shouldResume: true }])
  })
})

describe('createNeuroSoundEngine — background-safe layers, harmonic pad & AM descent', () => {
  it('loops audible stereo textures, keeps breath and pulse on the audio clock and follows the wind down', () => {
    const { engine, contexts } = makeTestEngine({ initialState: 'running', sampleRate: 8000 })

    const allMix: Mix = {
      layers: Object.fromEntries(LAYERS.map((l) => [l.id, 0.5])),
      padGain: 0.6,
      harmonicKey: 'd-dorian',
      band: 'theta',
      bandGain: 0.45,
      carrier: 146.83,
      breathPacing: true,
      spatialMotion: 0.4,
    }

    engine.setMix(allMix, 0.5)
    const ctx = contexts[0]!

    // Every texture buffer is stereo, long enough to loop, audible, and wide (left and right differ).
    expect(ctx.buffers.length).toBeGreaterThan(0)
    for (const buf of ctx.buffers) {
      expect(buf.numberOfChannels).toBe(2)
      expect(buf.length).toBeGreaterThanOrEqual(NOISE_BUFFER_SECONDS * ctx.sampleRate)
      const ch0 = buf.getChannelData(0)
      const ch1 = buf.getChannelData(1)
      let maxAbs = 0
      let differs = false
      for (let i = 0; i < ch0.length; i++) {
        maxAbs = Math.max(maxAbs, Math.abs(ch0[i]!))
        if (ch0[i] !== ch1[i]) differs = true
      }
      expect(maxAbs).toBeGreaterThan(0.05)
      expect(maxAbs).toBeLessThanOrEqual(1)
      expect(differs).toBe(true)
    }

    // Verify 0.1 Hz cardiorespiratory breath LFO and 5 Hz Theta AM LFO are native OscillatorNodes
    const oscFreqs = ctx.oscillators.map((o) => o.frequency.value)
    expect(oscFreqs.some((f) => Math.abs(f - 0.1) < 0.015)).toBe(true)
    expect(oscFreqs.some((f) => Math.abs(f - 5.0) < 0.1)).toBe(true)

    // A native loop must have its end set before start or iOS clamps its offset to zero.
    for (const src of ctx.sources) {
      expect(src.loop).toBe(true)
      expect(src.startedLoopEnd).toBeCloseTo(src.buffer!.duration, 5)
    }
    const sourcesBefore = ctx.sources.length
    vi.advanceTimersByTime(4000)
    expect(ctx.sources).toHaveLength(sourcesBefore)

    // Apply live Iso-descent update during a wind down -> shifts AM rate and master warmth filter cleanly
    const unplugStart = new Date(2026, 10, 24, 22, 30, 0)
    const deepSnapshot = computeDescent({
      now: new Date(unplugStart.getTime() + 27 * 60_000),
      session: { startedAt: unplugStart.getTime(), minutes: 30 },
      preset: presetById('theta-rain')!,
      depth: 'deep',
    })
    engine.setDescent?.(deepSnapshot, 2.0)
    expect(
      ctx.filters.some((f) =>
        f.frequency.calls.some((c) => c.method === 'linearRampToValueAtTime' && c.args[0] === deepSnapshot.masterCutoffHz),
      ),
    ).toBe(true)

    engine.stop(0.2)
    vi.advanceTimersByTime(400)
    expect(ctx.sources.length).toBeGreaterThan(0)
    expect(ctx.sources.every((s) => s.stopped)).toBe(true)
  })

  it('plays a lower-rate noise buffer at its original duration on a 48 kHz iPhone', () => {
    const { engine, contexts } = makeTestEngine({
      initialState: 'running',
      sampleRate: 48000,
      compensateBufferSampleRate: true,
    })
    engine.setMix(noise, 0.1)
    const ctx = contexts[0]!
    const src = ctx.sources[0]!
    const buffer = src.buffer!
    expect(buffer.sampleRate).toBeLessThan(ctx.sampleRate)
    // Native consumes playbackRate buffer frames per output frame.
    expect(buffer.length / src.playbackRate.value / ctx.sampleRate).toBeCloseTo(buffer.duration)
    engine.stop(0)
  })

  it('crossfades to a new chord on a sound switch instead of bending the old one', () => {
    const { engine, contexts } = makeTestEngine({ initialState: 'running' })
    engine.setMix(chord, 0.5)
    const ctx = contexts[0]!
    const before = new Set(ctx.oscillators)
    const playsChord = (o: MockOscillatorNode, mix: Mix) =>
      o.periodicWave !== null && harmonicKeyMeta(mix.harmonicKey!).padHz.some(hz => Math.abs(o.frequency.value - hz) < hz * 0.01)
    const voices = [...before].filter(o => playsChord(o, chord))
    expect(voices.length).toBeGreaterThan(0)
    const pitches = voices.map(o => o.frequency.value)

    engine.setMix(nextChord, 0.5)
    expect(voices.map(o => o.frequency.value)).toEqual(pitches)
    // Let the old chord fade, but retire it even if JS goes to sleep.
    for (const voice of voices) {
      expect(voice.endsAt ?? 0, 'old voice needs a scheduled stop after the fade').toBeGreaterThan(ctx.currentTime)
    }
    expect(ctx.oscillators.some(o => !before.has(o) && playsChord(o, nextChord))).toBe(true)
    engine.stop(0)
  })
})

describe('createNeuroSoundEngine — game sounds & activation', () => {
  it('stays awake through the keepCuesReady window, releases early when told, and sleeps when cues are muted', async () => {
    const ctx = new MockAudioContext()
    const engine = createNeuroSoundEngine({ createContext: () => ctx })
    engine.keepCuesReady?.(30)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(ctx.state).toBe('running')
    await vi.advanceTimersByTimeAsync(10_100)
    expect(ctx.state).toBe('suspended')

    engine.keepCuesReady?.(600)
    await vi.advanceTimersByTimeAsync(0)
    expect(ctx.state).toBe('running')
    engine.setCuesEnabled(false)
    await vi.advanceTimersByTimeAsync(0)
    expect(ctx.state).toBe('suspended')
    const beforeMuted = ctx.oscillators.length
    engine.cue('chime', 1)
    expect(ctx.oscillators.length).toBe(beforeMuted)
  })

  it('plays a standalone chord when native activation has to finish before the context can resume', async () => {
    const ctx = new MockAudioContext()
    const activation = Promise.withResolvers<void>()
    vi.spyOn(ctx, 'resume').mockRejectedValueOnce(new Error('Audio session inactive'))
    const prepare = vi.fn(() => activation.promise)
    const engine = createNeuroSoundEngine({ createContext: () => ctx, hooks: { onPrepareSession: prepare } })

    engine.cue('chime', 0.85)
    const before = ctx.oscillators.length
    expect(prepare).toHaveBeenCalledWith('cues')
    activation.resolve()
    await vi.advanceTimersByTimeAsync(0)
    expect(engine.isRunning).toBe(false)
    expect(ctx.oscillators.length).toBeGreaterThan(before)
    await vi.advanceTimersByTimeAsync(4100)
    expect(ctx.state).toBe('suspended')
  })
})

describe('createNeuroSoundEngine — edits', () => {
  // A drag used to re-send every layer and wake the audio session on every step.
  it('moves the chosen fader without rescheduling other layers or refreshing the lock screen', () => {
    const nowPlaying = vi.fn()
    const prepare = vi.fn()
    const hooks = { onNowPlayingUpdate: nowPlaying, onPrepareSession: prepare }
    const { engine, contexts } = makeTestEngine({ initialState: 'running', hooks })
    const mix = (pink: number, brown: number): Mix => ({ ...chord, layers: { pink, brown } })
    engine.setMix(mix(0.6, 0.5), 0.2)
    const ctx = contexts[0]!
    // Identify the brown layer by moving it once, independent of graph layout.
    const levels = () => ctx.gains.map(({ gain }) => gain.value)
    const initial = levels()
    engine.setMix(mix(0.6, 0.3), 0.25)
    const brown = ctx.gains.filter(({ gain }, i) => gain.value < (initial[i] ?? 0))
    expect(brown.length).toBeGreaterThan(0)
    const brownCalls = () => brown.map(({ gain }) => gain.calls.length)
    const scheduled = brownCalls()
    const before = levels()
    const voices = ctx.oscillators.length
    const resumed = ctx.resumeCalls
    nowPlaying.mockClear()
    prepare.mockClear()
    for (const level of [0.5, 0.4, 0.3]) engine.setMix(mix(level, 0.3), 0.25)

    expect(levels().some((value, i) => value < (before[i] ?? 0))).toBe(true)
    expect(brownCalls()).toEqual(scheduled)
    expect(ctx.oscillators).toHaveLength(voices)
    expect(nowPlaying).not.toHaveBeenCalled()
    expect(prepare).not.toHaveBeenCalled()
    expect(ctx.resumeCalls).toBe(resumed)
  })

  it('an edit still wakes a context that was stopped under it', () => {
    const { engine, contexts } = makeTestEngine({ initialState: 'running' })
    const base = chord
    engine.setMix(base, 0.2)
    const ctx = contexts[0]!
    ctx.state = 'suspended'
    const resumed = ctx.resumeCalls
    engine.setMix({ ...base, padGain: (base.padGain ?? 0) + 0.1 }, 0.25)
    expect(ctx.resumeCalls).toBeGreaterThan(resumed)
  })
})

describe('createNeuroSoundEngine — muffled', () => {
  // Onboarding's way in sinks under the water: the rain must sound muffled there,
  // and come back exactly as it was, or every sound after onboarding stays dull.
  it('cuts the highs deeply when muffled and returns to the night’s own tilt after', () => {
    const { engine, contexts } = makeTestEngine({ initialState: 'running' })
    engine.setMix(chord, 0.2)
    const shelf = contexts[0]!.filters.find((f) => f.type === 'highshelf')!
    const before = { hz: shelf.frequency.value, db: shelf.gain.value }
    engine.setMuffle?.(1, 1)
    expect(shelf.gain.value).toBeLessThan(-20)
    expect(shelf.frequency.value).toBeLessThan(600)
    engine.setMuffle?.(0, 1)
    expect(shelf.gain.value).toBeCloseTo(before.db, 5)
    expect(shelf.frequency.value).toBeCloseTo(before.hz, 5)
  })
})
