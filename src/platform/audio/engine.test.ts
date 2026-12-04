import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SCHEDULE } from '@/core/night'
import { computeDescent } from '@/core/sound/arc'
import { BANDS, LAYERS, PRESETS, presetById, SILENT_MIX, type Mix } from '@/core/sound/catalog'
import type { CueName } from '@/core/sound/engine'
import { HARMONIC_KEYS, harmonicKeyMeta } from '@/core/sound/harmonics'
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

interface ConnectionRecord {
  target: unknown
  output?: number
  input?: number
}

class MockAudioNode {
  connections: ConnectionRecord[] = []
  disconnected = false

  connect(target: unknown, output?: number, input?: number) {
    this.connections.push({ target, output, input })
    return target
  }

  disconnect() {
    this.disconnected = true
  }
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

class MockChannelMergerNode extends MockAudioNode {
  readonly numberOfInputs: number
  constructor(numberOfInputs = 6) {
    super()
    this.numberOfInputs = numberOfInputs
  }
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
  started = false
  startedLoopEnd = 0
  startedOffset = 0
  stopped = false
  onended: (() => void) | null = null

  start(_when?: number, offset = 0) {
    this.started = true
    this.startedLoopEnd = this.loopEnd
    this.startedOffset = offset
  }

  stop() {
    this.stopped = true
    this.onended?.()
  }
}

class MockOscillatorNode extends MockAudioNode {
  type: 'sine' | 'square' | 'sawtooth' | 'triangle' | 'custom' = 'sine'
  frequency = new MockAudioParam(440)
  started = false
  stopped = false
  periodicWave: unknown = null
  onended: (() => void) | null = null
  /** When a stop in the future will end it (fired by `endDue`). */
  endsAt: number | null = null
  clock: () => number = () => 0

  setPeriodicWave(wave: unknown) {
    this.periodicWave = wave
  }

  start() {
    this.started = true
  }

  stop(when?: number) {
    this.stopped = true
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
  allowResume?: boolean
  includeChannelMerger?: boolean
  includeCompressor?: boolean
  sampleRate?: number
}

class MockAudioContext implements AudioContextLike {
  state: AudioContextStateLike
  currentTime = 1
  sampleRate: number
  destination = new MockAudioNode()

  gains: MockGainNode[] = []
  filters: MockBiquadFilterNode[] = []
  compressors: MockDynamicsCompressorNode[] = []
  shapers: MockWaveShaperNode[] = []
  delays: MockDelayNode[] = []
  panners: MockStereoPannerNode[] = []
  mergers: MockChannelMergerNode[] = []
  sources: MockBufferSourceNode[] = []
  oscillators: MockOscillatorNode[] = []
  buffers: MockAudioBuffer[] = []

  resumeCalls = 0
  suspendCalls = 0

  private readonly allowResume: boolean
  createChannelMerger?: (numberOfInputs?: number) => MockChannelMergerNode
  createDynamicsCompressor?: () => MockDynamicsCompressorNode

  constructor(opts: MockContextOptions = {}) {
    this.state = opts.initialState ?? 'suspended'
    this.allowResume = opts.allowResume ?? true
    this.sampleRate = opts.sampleRate ?? 8000

    if (opts.includeChannelMerger ?? true) {
      this.createChannelMerger = (numberOfInputs = 2) => {
        const node = new MockChannelMergerNode(numberOfInputs)
        this.mergers.push(node)
        return node
      }
    }

    if (opts.includeCompressor ?? true) {
      this.createDynamicsCompressor = () => {
        const node = new MockDynamicsCompressorNode()
        this.compressors.push(node)
        return node
      }
    }
  }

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

  createWaveShaper() {
    const node = new MockWaveShaperNode()
    this.shapers.push(node)
    return node
  }

  createDelay() {
    const node = new MockDelayNode()
    this.delays.push(node)
    return node
  }

  createStereoPanner() {
    const node = new MockStereoPannerNode()
    this.panners.push(node)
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
    if (this.allowResume) this.state = 'running'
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

describe('createNeuroSoundEngine — headless & restricted fallbacks', () => {
  it('never throws when AudioContext is unavailable or constructor throws', () => {
    const nullEngine = createNeuroSoundEngine({ createContext: () => null })
    expect(nullEngine.isRunning).toBe(false)
    expect(() => nullEngine.setMix(PRESETS[0]!.mix, 1)).not.toThrow()
    expect(() => nullEngine.cue('tap', 0.8)).not.toThrow()
    expect(() => nullEngine.stop(0.5)).not.toThrow()

    const throwEngine = createNeuroSoundEngine({
      createContext: () => {
        throw new Error('AudioSessionDenied')
      },
    })
    expect(() => throwEngine.setMix(PRESETS[0]!.mix, 0.5)).not.toThrow()
    expect(throwEngine.isRunning).toBe(false)
  })
})

describe('createNeuroSoundEngine — lifecycle, soft-clipper & native compatibility', () => {
  it('uses WaveShaper soft-clipper when DynamicsCompressor is absent (react-native-audio-api mode)', async () => {
    const { engine, contexts } = makeTestEngine({
      initialState: 'running',
      includeCompressor: false,
    })

    engine.setMix(PRESETS[0]!.mix, 0.5)
    const ctx = contexts[0]!
    expect(ctx.compressors).toHaveLength(0)
    expect(ctx.shapers).toHaveLength(1)
    expect(ctx.shapers[0]!.curve).toBeInstanceOf(Float32Array)
    expect(ctx.shapers[0]!.oversample).toBe('none')
    expect(ctx.shapers[0]!.connections.some((c) => c.target === ctx.destination)).toBe(true)

    engine.stop(0)
  })

  it('manages running state, stop fade teardown, and mid-fade restart cleanly', () => {
    const { engine, contexts } = makeTestEngine({ initialState: 'suspended' })
    expect(contexts).toHaveLength(0)

    engine.setMaster(0.75, 0.3)
    engine.setMix(PRESETS[0]!.mix, 0.8)
    const ctx = contexts[0]!
    expect(ctx.resumeCalls).toBe(1)
    expect(ctx.state).toBe('running')

    expect(engine.isRunning).toBe(true)

    // Mid-fade restart cancels stop teardown
    engine.stop(1.0)
    expect(engine.isRunning).toBe(false)
    vi.advanceTimersByTime(400)
    engine.setMix(PRESETS[1]!.mix, 0.5)
    expect(engine.isRunning).toBe(true)
    vi.advanceTimersByTime(1000)
    expect(ctx.suspendCalls).toBe(0)

    // Clean stop with hideNotification suspends context and releases all ambient nodes
    engine.stop(0.2, { hideNotification: true })
    vi.advanceTimersByTime(400)
    expect(ctx.suspendCalls).toBe(1)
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
    engine.setMix(PRESETS[0]!.mix, 1.4)
    engine.stop(1.4)
    await vi.advanceTimersByTimeAsync(2000)
    expect(ctx.state).toBe('suspended')

    if (restart) engine.setMix(PRESETS[1]!.mix)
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

    engine.setMix(PRESETS[0]!.mix)
    engine.stop(0)
    await vi.advanceTimersByTimeAsync(0)
    engine.setMix(PRESETS[1]!.mix)
    suspension.resolve()
    await vi.advanceTimersByTimeAsync(0)

    expect(engine.isRunning).toBe(true)
    expect(ctx.state).toBe('running')
  })

  it('treats SILENT_MIX as stopping ambient sound', () => {
    const { engine, contexts } = makeTestEngine({ initialState: 'running' })
    engine.setMix(PRESETS[0]!.mix, 0.2)
    expect(engine.isRunning).toBe(true)

    engine.setMix(SILENT_MIX, 0.2)
    expect(engine.isRunning).toBe(false)
    vi.advanceTimersByTime(400)
    expect(contexts[0]!.sources.every((s) => s.stopped)).toBe(true)
  })

  it('resumes the last audible mix on remote Play after the mix was turned all the way down', () => {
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
    const audible = PRESETS[0]!.mix
    engine.setMix(audible, 0.2)
    expect(remote!.isPlaying()).toBe(true)

    engine.setMix(SILENT_MIX, 0.2)
    vi.advanceTimersByTime(400)
    expect(remote!.isPlaying()).toBe(false)

    // A headphone tap used to be ignored here, forever.
    remote!.onPlay()
    expect(engine.isRunning).toBe(true)
    expect(resumed).toEqual([audible])
  })
})

describe('createNeuroSoundEngine — the sleep fade', () => {
  const sleepFadeGain = (ctx: MockAudioContext, end: number) =>
    ctx.gains.find((g) =>
      g.gain.calls.some((c) => c.method === 'linearRampToValueAtTime' && c.args[0] === 0 && Math.abs(c.args[1]! - end) < 1e-6),
    )!

  it('fades to silence on the audio clock at the deadline', () => {
    const { engine, contexts } = makeTestEngine({ initialState: 'running' })
    engine.setMix(PRESETS[0]!.mix, 0.2)
    engine.scheduleSleepFade!(60, 12)
    const ctx = contexts[0]!
    expect(sleepFadeGain(ctx, ctx.currentTime + 60)).toBeDefined()
  })

  // The deadline stops everything from the audio thread, even if JS timers sleep.
  it('stops, suspends and says so when the fade reaches its end', async () => {
    const idle = vi.fn()
    const expired = vi.fn()
    const ctxs: MockAudioContext[] = []
    const engine = createNeuroSoundEngine({
      createContext: () => {
        const c = new MockAudioContext({ initialState: 'running' })
        ctxs.push(c)
        return c
      },
      hooks: { onIdle: idle },
    })
    engine.onExpired?.(expired)
    engine.setMix(PRESETS[0]!.mix, 0.2)
    engine.scheduleSleepFade!(60, 12)
    const ctx = ctxs[0]!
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
    engine.setMix(PRESETS[0]!.mix, 0.2)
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
    engine.setMix(PRESETS[0]!.mix, 0.2)
    engine.scheduleSleepFade!(20, 12)
    const ctx = contexts[0]!
    const fade = sleepFadeGain(ctx, ctx.currentTime + 20)
    ctx.currentTime += 15
    const before = fade.gain.calls.length
    engine.setMix(PRESETS[1]!.mix, 0.25)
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
    engine.setMix(PRESETS[0]!.mix, 0.2)
    remote!.onInterruption({ phase: 'began' })
    expect(engine.isRunning).toBe(false)
    remote!.onInterruption({ phase: 'ended', shouldResume: true })
    expect(engine.isRunning).toBe(false)
    expect(events).toEqual([{ phase: 'began' }, { phase: 'ended', shouldResume: true }])
  })
})

describe('createNeuroSoundEngine — background-safe layers, harmonic pad & AM descent', () => {
  it('synthesises all 7 layers + 4-voice harmonic pad + 0.1 Hz breath + AM LFO with zero JS timers', () => {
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

    // Verify zero JS timer spawns when advancing time (100% CoreAudio background-safe!)
    const sourcesBefore = ctx.sources.length
    vi.advanceTimersByTime(4000)
    expect(ctx.sources.length).toBe(sourcesBefore)

    // Apply live Iso-descent update during Unplug -> shifts AM rate and master warmth filter cleanly
    const unplugStart = new Date(2026, 10, 24, 22, 30, 0)
    const deepSnapshot = computeDescent({
      schedule: DEFAULT_SCHEDULE,
      now: new Date(unplugStart.getTime() + 27 * 60_000),
      session: { startedAt: unplugStart.getTime(), minutes: 30, presetId: 'theta-rain' },
      preset: presetById('theta-rain')!,
      depth: 'deep',
    })
    engine.setDescent?.(deepSnapshot, 2.0)
    expect(
      ctx.filters.some((f) =>
        f.frequency.calls.some((c) => c.method === 'linearRampToValueAtTime' && c.args[0] === deepSnapshot.masterCutoffHz),
      ),
    ).toBe(true)

    // Stop cleans up every layer source and pad/binaural oscillator (leaving only persistent graph bus breath LFO)
    engine.stop(0.2)
    vi.advanceTimersByTime(400)
    expect(ctx.sources.every((s) => s.stopped)).toBe(true)
  })

  it('compensates buffer sampleRate and sets loopEnd before start() for react-native-audio-api native 48 kHz playback', () => {
    const { engine, contexts } = makeTestEngine({
      initialState: 'running',
      sampleRate: 48000,
      compensateBufferSampleRate: true,
    })

    engine.setMix(
      {
        layers: { rain: 0.6, waves: 0.6, fire: 0.6, wind: 0.6 },
        padGain: 0,
        band: null,
        bandGain: 0,
        carrier: 146.83,
      },
      0.1,
    )

    const ctx = contexts[0]!
    expect(ctx.sources.length).toBeGreaterThanOrEqual(10)

    // Every looping source MUST set loopEnd === buffer.duration BEFORE start() so native never clamps offsets to 0
    for (const src of ctx.sources) {
      expect(src.loop).toBe(true)
      expect(src.buffer).not.toBeNull()
      expect(src.startedLoopEnd).toBeCloseTo(src.buffer!.duration, 5)
    }

    // Verify exact buffer.sampleRate / 48000 playbackRate scaling on native:
    // - 24 kHz rain srcA (1.0 * 24000 / 48000 = 0.5)
    // - 16 kHz waves mainSurf (0.87 * 16000 / 48000 = 0.29)
    // - 8 kHz wind srcB (0.853 * 8000 / 48000 = 0.14217)
    // - 8 kHz fire bedSrc (1.0 * 8000 / 48000 = 0.16667)
    const rates = ctx.sources.map((s) => s.playbackRate.value)
    expect(rates.some((r) => Math.abs(r - 0.5) < 1e-4)).toBe(true)
    expect(rates.some((r) => Math.abs(r - 0.87 / 3) < 1e-4)).toBe(true)
    expect(rates.some((r) => Math.abs(r - 0.853 / 6) < 1e-4)).toBe(true)
    expect(rates.some((r) => Math.abs(r - 1 / 6) < 1e-4)).toBe(true)

    // Verify native CoreAudio sleep-timer fade-out schedules exact setValueAtTime + linearRampToValueAtTime
    // on sleepFadeGain (immune to iOS JS timer throttling while phone is locked!)
    engine.scheduleSleepFade?.(900, 12)
    const fadeGain = ctx.gains.find((g) =>
      g.gain.calls.some(
        (c) => c.method === 'linearRampToValueAtTime' && c.args[0] === 0 && Math.abs(c.args[1]! - (ctx.currentTime + 900)) < 1e-4,
      ),
    )
    expect(fadeGain).toBeDefined()
    expect(
      fadeGain!.gain.calls.some(
        (c) => c.method === 'setValueAtTime' && c.args[0] === 1 && Math.abs(c.args[1]! - (ctx.currentTime + 888)) < 1e-4,
      ),
    ).toBe(true)

    engine.cancelSleepFade?.()
    expect(fadeGain!.gain.calls.some((c) => c.method === 'cancelAndHoldAtTime')).toBe(true)
    expect(
      fadeGain!.gain.calls.some((c) => c.method === 'linearRampToValueAtTime' && c.args[0] === 1),
    ).toBe(true)

    engine.stop(0)
  })

  it('crossfades to a new chord on a sound switch instead of bending the old one', () => {
    const { engine, contexts } = makeTestEngine({ initialState: 'running' })
    const a = PRESETS.find((p) => p.id === 'theta-rain')!
    const b = PRESETS.find((p) => p.harmonicKey !== a.harmonicKey)!
    engine.setMix(a.mix, 0.5)
    const ctx = contexts[0]!
    const before = new Set(ctx.oscillators)
    engine.setMix(b.mix, 0.5)
    // The old chord's pitches never slide (that was the "bueee").
    const chordHz = harmonicKeyMeta(a.harmonicKey).padHz
    // Chord voices carry the timbre's periodic wave (binaural carriers are plain sines).
    const voices = [...before].filter(
      (o) => o.periodicWave !== null && chordHz.some((hz) => Math.abs(o.frequency.value - hz) < hz * 0.01),
    )
    expect(voices.length).toBeGreaterThan(0)
    for (const osc of voices) {
      expect(osc.frequency.calls.some((c) => c.method === 'linearRampToValueAtTime')).toBe(false)
    }
    // A fresh chord was built for the new sound.
    expect(ctx.oscillators.length).toBeGreaterThan(before.size)
    engine.stop(0)
  })

  it('routes stereo binaural oscillators strictly to L/R via ChannelMerger', () => {
    const { engine, contexts } = makeTestEngine({ initialState: 'running', includeChannelMerger: true })

    for (const band of BANDS) {
      engine.setMix({ layers: {}, padGain: 0, band: band.id, bandGain: 0.4, carrier: 160 }, 0.3)
      const ctx = contexts[0]!
      // A new band crossfades to a fresh pair: check the newest one.
      const merger = ctx.mergers[ctx.mergers.length - 1]!
      const wiredLeft = ctx.oscillators.find((o) =>
        o.connections.some((c) => c.target === merger && c.input === 0),
      )
      const wiredRight = ctx.oscillators.find((o) =>
        o.connections.some((c) => c.target === merger && c.input === 1),
      )
      expect(wiredLeft).toBeDefined()
      expect(wiredRight).toBeDefined()
      expect(wiredLeft!.frequency.value).toBe(160)
      expect(wiredRight!.frequency.value).toBeCloseTo(160 + band.hz, 1)
    }

    engine.stop(0)
  })
})

describe('createNeuroSoundEngine — game sounds kept ready', () => {
  it('stays awake through the window so a late tap plays at once, then sleeps when it ends', async () => {
    // Without the window the engine naps 4 s after waking, and this tap would wait for the audio session.
    const ctx = new MockAudioContext()
    const engine = createNeuroSoundEngine({ createContext: () => ctx })
    engine.keepCuesReady?.(30)
    await vi.advanceTimersByTimeAsync(0)
    expect(ctx.state).toBe('running')

    await vi.advanceTimersByTimeAsync(20_000)
    expect(ctx.state).toBe('running')
    const before = ctx.oscillators.length
    engine.cue('tap', 0.8)
    expect(ctx.oscillators.length).toBeGreaterThan(before)

    // Bounded: the window ends at 30 s and the engine sleeps.
    await vi.advanceTimersByTimeAsync(10_100)
    expect(ctx.state).toBe('suspended')
  })

  it('holds through the end of a sound inside the window, and lets go when told', async () => {
    const ctx = new MockAudioContext()
    const engine = createNeuroSoundEngine({ createContext: () => ctx })
    engine.keepCuesReady?.(600)
    engine.setMix(PRESETS[0]!.mix, 1)
    await vi.advanceTimersByTimeAsync(0)
    engine.stop(1)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(ctx.state).toBe('running')

    engine.keepCuesReady?.(0)
    await vi.advanceTimersByTimeAsync(4100)
    expect(ctx.state).toBe('suspended')
  })

  it('does not stay awake for game sounds that are turned off', async () => {
    const ctx = new MockAudioContext()
    const engine = createNeuroSoundEngine({ createContext: () => ctx })
    engine.keepCuesReady?.(600)
    await vi.advanceTimersByTimeAsync(0)
    engine.setCuesEnabled(false)
    await vi.advanceTimersByTimeAsync(0)
    expect(ctx.state).toBe('suspended')
  })
})

describe('createNeuroSoundEngine — scale-quantized harmonic game cues', () => {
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

  it('plays cues quantized strictly into the active harmonic key with stereo delay bloom', () => {
    const { engine, contexts } = makeTestEngine({ initialState: 'running' })
    engine.setHarmonicKey?.('f-lydian')
    engine.cue('tap', 0.9)
    const ctx = contexts[0]!

    const fLydianSet = new Set(HARMONIC_KEYS['f-lydian'].scaleHz)
    const names: CueName[] = ['tap', 'place', 'clear', 'chime', 'undo']
    for (const name of names) {
      // Let the previous cue's voices finish first.
      ctx.currentTime += 5
      for (const o of ctx.oscillators) o.endDue()
      const before = ctx.oscillators.length
      engine.cue(name, 0.9)
      const added = ctx.oscillators.slice(before)
      expect(added.length).toBeGreaterThan(0)
      // Fundamental cue oscillators (sine) start strictly on F Lydian scale notes!
      const fundamentals = added.filter((o) => o.type === 'sine')
      expect(fundamentals.length).toBeGreaterThan(0)
      for (const osc of fundamentals) {
        const startFreq = osc.frequency.calls.find((c) => c.method === 'setValueAtTime')?.args[0]
        expect(fLydianSet.has(startFreq!)).toBe(true)
      }
    }

    // Two stereo bloom buses: game cues, and the ambient motif (which sits behind the ambient gate)
    expect(contexts[0]!.delays.length).toBe(4)

    // Muting cues prevents any new oscillators
    engine.setCuesEnabled(false)
    const beforeMuted = contexts[0]!.oscillators.length
    engine.cue('chime', 1)
    expect(contexts[0]!.oscillators.length).toBe(beforeMuted)
  })
})

describe('createNeuroSoundEngine — edits', () => {
  // A fader drag re-sent every layer, the pad and the pulse a dozen times a second.
  it('a fader moving changes only its own layer', () => {
    const { engine, contexts } = makeTestEngine({ initialState: 'running' })
    const base = PRESETS[0]!.mix
    engine.setMix(base, 0.2)
    const ctx = contexts[0]!
    const before = ctx.gains.map((g) => g.gain.calls.length)
    const oscBefore = ctx.oscillators.length
    const [firstLayer] = Object.keys(base.layers) as (keyof typeof base.layers)[]
    engine.setMix({ ...base, layers: { ...base.layers, [firstLayer!]: (base.layers[firstLayer!] ?? 0) * 0.5 } }, 0.25)
    const touched = ctx.gains.filter((g, i) => g.gain.calls.length > (before[i] ?? 0)).length
    expect(touched).toBeLessThanOrEqual(2)
    expect(ctx.oscillators.length).toBe(oscBefore)
  })

  // The Composer lagged: every fader step re-sent the lock screen's Now Playing card
  // and asked the audio session to start again, a native round trip each time.
  it('a fader drag neither re-sends Now Playing nor wakes the audio session again', () => {
    const nowPlaying = vi.fn()
    const prepare = vi.fn()
    const hooks = { onNowPlayingUpdate: nowPlaying, onPrepareSession: prepare }
    const { engine, contexts } = makeTestEngine({ initialState: 'running', hooks })
    const base = PRESETS[0]!.mix
    engine.setMix(base, 0.2)
    const ctx = contexts[0]!
    const shown = nowPlaying.mock.calls.length
    const prepared = prepare.mock.calls.length
    const resumed = ctx.resumeCalls
    const [layer] = Object.keys(base.layers) as (keyof typeof base.layers)[]
    for (let i = 1; i <= 12; i++) engine.setMix({ ...base, layers: { ...base.layers, [layer!]: i / 20 } }, 0.25)
    expect(nowPlaying.mock.calls.length).toBe(shown)
    expect(prepare.mock.calls.length).toBe(prepared)
    expect(ctx.resumeCalls).toBe(resumed)
  })

  it('an edit still wakes a context that was stopped under it', () => {
    const { engine, contexts } = makeTestEngine({ initialState: 'running' })
    const base = PRESETS[0]!.mix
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
    engine.setMix(PRESETS[0]!.mix, 0.2)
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
