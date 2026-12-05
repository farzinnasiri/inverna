import type { DescentSnapshot } from '@/core/sound/arc'
import { isSilent, LAYERS, type LayerId, type Mix } from '@/core/sound/catalog'
import type { CueName, InterruptionEvent, NowPlayingMeta, SoundEngine } from '@/core/sound/engine'
import { DEFAULT_HARMONIC_KEY, type HarmonicKeyId } from '@/core/sound/harmonics'
import { createBinauralController, type BinauralController } from './binaural'
import { createNoiseBufferBank, texturesFor, warmTextures, type NoiseBufferBank } from './buffers'
import { createClassicalMotifController, type ClassicalMotifController } from './classical'
import { createCueBloomBus, playHarmonicCue, type CueBloomBus } from './cues'
import { createAmbientLayer, type AmbientLayer } from './layers'
import { createAsymmetricBreathWave, createHarmonicPadController, type HarmonicPadController } from './pad'
import { clamp, noteRamp, paramNow, rampParam, safeDisconnect, safeStop, setParam } from './params'
import type {
  AudioContextLike,
  AudioNodeLike,
  BiquadFilterNodeLike,
  DynamicsCompressorNodeLike,
  GainNodeLike,
  OscillatorNodeLike,
  WaveShaperNodeLike,
} from './types'

export type NowPlayingState = 'playing' | 'paused' | 'stopped'

export interface NeuroEngineHooks {
  /**
   * Called right before audio starts (e.g., configure native AVAudioSession).
   * `cues`: only game sounds, which play alongside another app's music;
   * `ambient`: Inverna's own sound, which takes the audio over.
   */
  onPrepareSession?: (purpose: 'ambient' | 'cues') => Promise<void> | void
  /** Called when ambient sound plays, pauses, or fully stops (Lock Screen / Dynamic Island). */
  onNowPlayingUpdate?: (meta: NowPlayingMeta | null, state: NowPlayingState) => void
  /** Everything stopped and the graph is suspended: hand the audio back to the OS and other apps. */
  onIdle?: () => void
  /** Wire OS remote pause/play events back into the engine. */
  bindRemoteControls?: (handlers: {
    onPause: () => void
    onPlay: () => void
    /** The OS took the audio (`began`) or gave it back (`ended`). */
    onInterruption: (event: InterruptionEvent) => void
    /** True while ambient sound is playing (not paused or stopped). */
    isPlaying: () => boolean
  }) => () => void
}

export interface CreateNeuroSoundEngineOptions {
  createContext: () => AudioContextLike | null
  hooks?: NeuroEngineHooks
  /**
   * Compensate `AudioBufferSourceNode.playbackRate` by `buffer.sampleRate / ctx.sampleRate`.
   * Required on `react-native-audio-api@1.0.1` (whose C++ `SingleBufferProcessor` steps
   * in raw buffer frames per output frame), and false on Web Audio (browsers already resample).
   */
  compensateBufferSampleRate?: boolean
}

/** Muffled (`setMuffle(1)`): everything above this is cut by this much, as heard under water. */
const MUFFLED_HZ = 420
const MUFFLED_DB = -26

interface AudioGraph {
  ctx: AudioContextLike
  bank: NoiseBufferBank
  textureBus: GainNodeLike
  masterWarmthFilter: BiquadFilterNodeLike
  textureBreathVca: GainNodeLike
  textureBreathLfo: OscillatorNodeLike
  textureBreathDepth: GainNodeLike
  textureAmVca: GainNodeLike
  textureAmLfo: OscillatorNodeLike
  textureAmDepth: GainNodeLike
  ambientGateGain: GainNodeLike
  sleepFadeGain: GainNodeLike
  /** The sound's share of their volume (onboarding's rain building up); game sounds don't pass through it. */
  ambientLevelGain: GainNodeLike
  masterGain: GainNodeLike
  cueBloom: CueBloomBus
  motifBloom: CueBloomBus
  limiter: DynamicsCompressorNodeLike | null
  softClipper: WaveShaperNodeLike | null
  pad: HarmonicPadController
  binaural: BinauralController
  classical: ClassicalMotifController
}

const ALL_LAYER_IDS: readonly LayerId[] = LAYERS.map((layer) => layer.id)
const CUE_IDLE_MS = 4000

function createSoftTanhCurve(samples = 1024): Float32Array {
  const curve = new Float32Array(samples)
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1
    curve[i] = Math.tanh(x * 1.18) / Math.tanh(1.18)
  }
  return curve
}

/**
 * Unified Real-Time Neuroacoustic Synthesis Engine for Inverna.
 *
 * Powers Web (browser AudioContext) and Native iOS/Android (`react-native-audio-api`
 * C++ CoreAudio/Oboe) from a single zero-audio-file synthesis graph:
 * - Shaped 1/f natural texture layers (background-safe stereo buffers + C++ LFOs)
 * - 4-voice harmonic pad with live phase-locked AM modulation & 0.1 Hz breath swells
 * - Iso-descent master warmth filter & stereo binaural reinforcement
 * - Scale-quantized harmonic game instrument with shared warm stereo bloom
 */
export function createNeuroSoundEngine({
  createContext,
  hooks,
  compensateBufferSampleRate = false,
}: CreateNeuroSoundEngineOptions): SoundEngine {
  let graph: AudioGraph | null = null
  let running = false
  let playbackGeneration = 0
  let cuesEnabled = true
  // Until when game sounds stay ready to play at once (Date.now ms, 0 = off).
  // Waking a sleeping engine takes the audio session a moment, which a tap's
  // sound can't wait for. The sound store sets this (`keepCuesReady`).
  let cuesReadyUntil = 0
  let masterVolume = 0.85
  let ambientLevel = 1
  /** 0..1: the sound heard as if from under water (onboarding's way in). */
  let muffle = 0
  // Ramps on these two params are tracked here: the native `param.value` does
  // not follow automation, so ramping "from param.value" would jump.
  let idleSuspendTimer: ReturnType<typeof setTimeout> | null = null
  let suspension: Promise<unknown> | null = null
  let activeKey: HarmonicKeyId = DEFAULT_HARMONIC_KEY
  let lastMix: Mix | null = null
  /** The last mix that made sound, for remote Play after the mix was turned all the way down. */
  let lastAudibleMix: Mix | null = null
  let cueStep = 0
  let nowPlayingMeta: NowPlayingMeta | null = {
    title: 'Theta rain',
    subtitle: 'Soft rain & felt fifths',
    scene: 'rain',
  }

  let descent: DescentSnapshot = {
    progress: 0.5,
    phase: 'drift',
    phaseLabel: 'Drift',
    bandLabel: 'Theta',
    modHz: 5.0,
    amDepth: 0.13,
    binauralScale: 0.6,
    breathHz: 0.1,
    breathDepth: 0.22,
    masterCutoffHz: 2100,
    padCutoffHz: 820,
    cueBloomCutoffHz: 1120,
    spatialHz: 0.068,
    cueDarkness: 0.5,
    minutesToBed: null,
    depth: 'subtle',
    autoActive: false,
  }

  const activeLayers = new Map<LayerId, AmbientLayer>()
  const layerTeardownTimers = new Map<LayerId, ReturnType<typeof setTimeout>>()
  const externalPauseListeners = new Set<() => void>()
  const externalPlayListeners = new Set<(mix: Mix) => void>()
  const interruptionListeners = new Set<(event: InterruptionEvent) => void>()
  const expiredListeners = new Set<() => void>()
  /** A silent source that ends at the deadline; its `ended` event stops everything. */
  let expiry: { source: OscillatorNodeLike; mute: GainNodeLike } | null = null
  /** Bumped on every arm or cancel, so a stale `ended` does nothing. */
  let expiryGeneration = 0
  let stopTimer: ReturnType<typeof setTimeout> | null = null
  let remoteBound = false

  const clearStopTimer = () => {
    if (stopTimer !== null) {
      clearTimeout(stopTimer)
      stopTimer = null
    }
  }

  const clearLayerTimer = (id: LayerId) => {
    const timer = layerTeardownTimers.get(id)
    if (timer !== undefined) {
      clearTimeout(timer)
      layerTeardownTimers.delete(id)
    }
  }

  const disposeLayerNow = (id: LayerId) => {
    clearLayerTimer(id)
    const layer = activeLayers.get(id)
    if (!layer) return
    activeLayers.delete(id)
    layer.dispose()
  }

  const disposeAllAmbientNow = () => {
    clearStopTimer()
    for (const id of [...activeLayers.keys()]) {
      disposeLayerNow(id)
    }
    graph?.pad.dispose()
    graph?.binaural.dispose()
    graph?.classical.dispose()
  }

  const ensureRemoteControls = () => {
    if (remoteBound || !hooks?.bindRemoteControls) return
    remoteBound = true
    hooks.bindRemoteControls({
      onPause: () => {
        if (!running) return
        stopAmbient(0.6, false)
        for (const fn of externalPauseListeners) fn()
      },
      onPlay: () => {
        if (running || !lastAudibleMix) return
        const mix = lastAudibleMix
        applyMix(mix, 1.0)
        for (const fn of externalPlayListeners) fn(mix)
      },
      onInterruption: (event) => {
        // Quiet at once; whether to play again is the caller's decision, so
        // a deadline or a stop that happened meanwhile always wins.
        if (event.phase === 'began' && running) stopAmbient(0.3, false)
        for (const fn of interruptionListeners) fn(event)
      },
      isPlaying: () => running,
    })
  }

  const ensureGraph = (): AudioGraph | null => {
    if (graph) return graph
    let ctx: AudioContextLike | null = null
    try {
      ctx = createContext()
    } catch {
      return null
    }
    if (!ctx) return null

    try {
      const bank = createNoiseBufferBank(ctx)

      const textureBus = ctx.createGain()
      setParam(textureBus.gain, 1)

      // Master Iso-descent warmth high-shelf across natural texture layers:
      // smoothly tilts highs down (-0.5 -> -5.5 dB) as bedtime deepens without
      // brick-wall lowpassing crisp rain drops or fire crackles into mud!
      const initWarmth = warmthNow()
      const initWarmthGain = initWarmth.gain
      const masterWarmthFilter = ctx.createBiquadFilter()
      masterWarmthFilter.type = 'highshelf'
      setParam(masterWarmthFilter.frequency, initWarmth.hz)
      setParam(masterWarmthFilter.gain, initWarmthGain)

      // Gentle asymmetric 0.1 Hz (~4s rise / ~6s release) breath swell across the texture bed
      const textureBreathVca = ctx.createGain()
      setParam(textureBreathVca.gain, 0.94)

      const textureBreathLfo = ctx.createOscillator()
      const breathWave = createAsymmetricBreathWave(ctx)
      if (breathWave && typeof textureBreathLfo.setPeriodicWave === 'function') {
        try {
          textureBreathLfo.setPeriodicWave(breathWave)
        } catch {
          textureBreathLfo.type = 'sine'
        }
      } else {
        textureBreathLfo.type = 'sine'
      }
      setParam(textureBreathLfo.frequency, descent.breathHz)

      const textureBreathDepth = ctx.createGain()
      setParam(textureBreathDepth.gain, 0.06)

      textureBreathLfo.connect(textureBreathDepth)
      textureBreathDepth.connect(textureBreathVca.gain)
      textureBreathLfo.start(ctx.currentTime)

      // Subtle coupled phase-locked AM shimmer on textures (capped at <=3.2% so
      // rain & fire stay smooth and free of choppy flutter; Harmonic Pad carries full AM)
      const initTexAm = clamp(descent.amDepth * 0.09, 0, 0.032)
      const textureAmVca = ctx.createGain()
      setParam(textureAmVca.gain, 1 - initTexAm)

      const textureAmLfo = ctx.createOscillator()
      textureAmLfo.type = 'sine'
      setParam(textureAmLfo.frequency, clamp(descent.modHz, 0.5, 16))

      const textureAmDepth = ctx.createGain()
      setParam(textureAmDepth.gain, initTexAm)

      textureAmLfo.connect(textureAmDepth)
      textureAmDepth.connect(textureAmVca.gain)
      textureAmLfo.start(ctx.currentTime)

      const ambientGateGain = ctx.createGain()
      setParam(ambientGateGain.gain, 1)

      // Dedicated CoreAudio-scheduled sleep-timer fade node (runs on native audio thread
      // even when iOS suspends JS while the phone is locked!).
      const sleepFadeGain = ctx.createGain()
      setParam(sleepFadeGain.gain, 1)

      const ambientLevelGain = ctx.createGain()
      setParam(ambientLevelGain.gain, ambientLevel)

      const masterGain = ctx.createGain()
      setParam(masterGain.gain, masterVolume)

      // Anchor initial automation values on ParamRenderQueue so react-native-audio-api@1.0.1
      // never falls back to C++ defaultValue_ (1.0) on the first rampParam() call.
      const t0 = ctx.currentTime
      try {
        masterWarmthFilter.frequency.setValueAtTime(initWarmth.hz, t0)
        masterWarmthFilter.gain.setValueAtTime(initWarmthGain, t0)
        textureBreathVca.gain.setValueAtTime(0.94, t0)
        textureBreathDepth.gain.setValueAtTime(0.06, t0)
        textureAmVca.gain.setValueAtTime(1 - initTexAm, t0)
        textureAmDepth.gain.setValueAtTime(initTexAm, t0)
        ambientGateGain.gain.setValueAtTime(1, t0)
        sleepFadeGain.gain.setValueAtTime(1, t0)
        ambientLevelGain.gain.setValueAtTime(ambientLevel, t0)
        masterGain.gain.setValueAtTime(masterVolume, t0)
      } catch {
        /* mock fallback */
      }

      // Output protection: DynamicsCompressor on Web, latency-free tanh WaveShaper on native C++
      let limiter: DynamicsCompressorNodeLike | null = null
      let softClipper: WaveShaperNodeLike | null = null
      let busOutput: AudioNodeLike = ctx.destination

      if (typeof ctx.createDynamicsCompressor === 'function') {
        try {
          limiter = ctx.createDynamicsCompressor()
          setParam(limiter.threshold, -8)
          setParam(limiter.knee, 14)
          setParam(limiter.ratio, 8)
          setParam(limiter.attack, 0.006)
          setParam(limiter.release, 0.18)
          limiter.connect(ctx.destination)
          busOutput = limiter
        } catch {
          safeDisconnect(limiter)
          limiter = null
        }
      } else if (typeof ctx.createWaveShaper === 'function') {
        try {
          softClipper = ctx.createWaveShaper()
          softClipper.curve = createSoftTanhCurve()
          // Keep oversample 'none' on native C++: avoids r8brain 2x upsample/downsample
          // resampler latency & audio-thread CPU spikes during 120Hz games & locked sleep.
          softClipper.oversample = 'none'
          softClipper.connect(ctx.destination)
          busOutput = softClipper
        } catch {
          safeDisconnect(softClipper)
          softClipper = null
        }
      }

      // Route cueBloom through masterGain so volume & output protection cover game cues cleanly
      const cueBloom = createCueBloomBus(ctx, masterGain)

      textureBus.connect(masterWarmthFilter)
      masterWarmthFilter.connect(textureBreathVca)
      textureBreathVca.connect(textureAmVca)
      textureAmVca.connect(ambientGateGain)

      ambientGateGain.connect(sleepFadeGain)
      sleepFadeGain.connect(ambientLevelGain)
      ambientLevelGain.connect(masterGain)
      masterGain.connect(busOutput)

      const pad = createHarmonicPadController(ctx, ambientGateGain)
      pad.setDescent(
        {
          modHz: descent.modHz,
          amDepth: descent.amDepth,
          breathHz: descent.breathHz,
          breathDepth: descent.breathDepth,
          padCutoffHz: descent.padCutoffHz,
          spatialHz: descent.spatialHz,
        },
        0.05,
      )

      const binaural = createBinauralController(ctx, ambientGateGain)
      // The piano/strings motif is part of the ambient sound, not a game cue: its own
      // bloom feeds the ambient gate, so stopping and the sleep fade silence it too.
      const motifBloom = createCueBloomBus(ctx, ambientGateGain)
      const classical = createClassicalMotifController(ctx, motifBloom.input)

      graph = {
        ctx,
        bank,
        textureBus,
        masterWarmthFilter,
        textureBreathVca,
        textureBreathLfo,
        textureBreathDepth,
        textureAmVca,
        textureAmLfo,
        textureAmDepth,
        ambientGateGain,
        sleepFadeGain,
        ambientLevelGain,
        masterGain,
        cueBloom,
        motifBloom,
        limiter,
        softClipper,
        pad,
        binaural,
        classical,
      }
      return graph
    } catch {
      return null
    }
  }

  const resumeContext = async (ctx: AudioContextLike): Promise<boolean> => {
    if (ctx.state === 'running') return true
    if (ctx.state === 'closed') return false
    try {
      await ctx.resume()
      return ctx.state === 'running'
    } catch {
      return false
    }
  }

  /**
   * The texture bed's high shelf: a gentle tilt that deepens with the night,
   * and, muffled, a deep cut from low down, the rain heard from under water.
   */
  const warmthNow = () => {
    const hz = clamp(descent.masterCutoffHz, 520, 6500)
    const gain = -(0.5 + clamp(descent.progress, 0, 1) * 5.0)
    return { hz: hz + (MUFFLED_HZ - hz) * muffle, gain: gain + (MUFFLED_DB - gain) * muffle }
  }

  const applyDescentNodes = (g: AudioGraph, rampSeconds: number) => {
    const now = g.ctx.currentTime
    const ramp = Math.max(0.08, rampSeconds)
    const breathOn = lastMix?.breathPacing !== false

    const warmth = warmthNow()
    rampParam(g.masterWarmthFilter.frequency, warmth.hz, ramp, now)
    rampParam(g.masterWarmthFilter.gain, warmth.gain, ramp, now)
    rampParam(g.textureBreathLfo.frequency, clamp(descent.breathHz, 0.06, 0.2), ramp, now)

    const texBreathAmp = breathOn ? clamp(descent.breathDepth * 0.24, 0, 0.09) : 0
    rampParam(g.textureBreathVca.gain, 1 - texBreathAmp, ramp, now)
    rampParam(g.textureBreathDepth.gain, texBreathAmp, ramp, now)

    const texAmAmp = clamp(descent.amDepth * 0.09, 0, 0.032)
    rampParam(g.textureAmLfo.frequency, clamp(descent.modHz, 0.5, 16), ramp, now)
    rampParam(g.textureAmVca.gain, 1 - texAmAmp, ramp, now)
    rampParam(g.textureAmDepth.gain, texAmAmp, ramp, now)

    g.cueBloom.setWarmth(descent.cueBloomCutoffHz, ramp)
    g.motifBloom.setWarmth(descent.cueBloomCutoffHz, ramp)

    if (running && lastMix?.classicalMotif) {
      g.classical.update({
        style: lastMix.classicalMotif,
        keyId: lastMix.harmonicKey ?? activeKey,
        darkness: descent.cueDarkness,
      })
    }

    g.pad.setDescent(
      {
        modHz: descent.modHz,
        amDepth: descent.amDepth,
        breathHz: descent.breathHz,
        breathDepth: descent.breathDepth,
        padCutoffHz: descent.padCutoffHz,
        spatialHz: descent.spatialHz,
      },
      ramp,
    )

    if (running && lastMix && lastMix.band) {
      g.binaural.update({
        band: lastMix.band,
        bandGain: lastMix.bandGain,
        carrier: lastMix.carrier,
        fadeSeconds: ramp,
        overrideBeatHz: descent.autoActive ? descent.modHz : undefined,
        scale: descent.binauralScale,
      })
    }
  }

  const clearSleepFadeOnGraph = (g: AudioGraph, restoreRamp = 0.15) => {
    rampParam(g.sleepFadeGain.gain, 1, restoreRamp, g.ctx.currentTime)
  }

  const scheduleSleepFadeOnGraph = (g: AudioGraph, delaySeconds: number, fadeSeconds = 12) => {
    const safeDelay = Math.max(0.1, Number.isFinite(delaySeconds) ? delaySeconds : 0)
    const safeFade = Math.min(safeDelay, Math.max(0.5, Number.isFinite(fadeSeconds) ? fadeSeconds : 12))
    const now = g.ctx.currentTime
    const fadeStart = now + Math.max(0, safeDelay - safeFade)
    const fadeEnd = now + safeDelay
    const param = g.sleepFadeGain.gain

    try {
      if (typeof param.cancelAndHoldAtTime === 'function') {
        param.cancelAndHoldAtTime(now)
      } else {
        param.cancelScheduledValues(now)
      }
      const cur = paramNow(param, now)
      param.setValueAtTime(cur, now)
      if (cur < 0.999) {
        const recoverEnd = Math.min(fadeStart, now + 0.25)
        param.linearRampToValueAtTime(1, recoverEnd)
      }
      param.setValueAtTime(1, fadeStart)
      param.linearRampToValueAtTime(0, fadeEnd)
      // Back up to full (if it was down) until fadeStart, then down to silence
      // at fadeEnd. Both segments are recorded, so a stop during the recovery
      // starts from where the gain really is.
      const fade = { from: 1, to: 0, t0: fadeStart, t1: fadeEnd }
      noteRamp(
        param,
        cur < 0.999 ? { from: cur, to: 1, t0: now, t1: Math.min(fadeStart, now + 0.25), then: fade } : { ...fade, from: 1 },
      )
    } catch {
      /* fallback handled by JS SessionCurtain */
    }
    armExpiry(g, fadeEnd)
  }

  const clearExpiry = () => {
    expiryGeneration++
    if (!expiry) return
    expiry.source.onended = null
    safeStop(expiry.source)
    safeDisconnect(expiry.source)
    safeDisconnect(expiry.mute)
    expiry = null
  }

  const expire = (g: AudioGraph) => {
    stopAmbient(0, true)
    // Suspend now rather than on a timer: timers may be asleep.
    clearIdleSuspendTimer()
    void suspendIfIdle(g)
    for (const fn of expiredListeners) fn()
  }

  const armExpiry = (g: AudioGraph, endAt: number) => {
    clearExpiry()
    const generation = expiryGeneration
    try {
      const source = g.ctx.createOscillator()
      const mute = g.ctx.createGain()
      setParam(mute.gain, 0)
      source.connect(mute)
      mute.connect(g.ctx.destination)
      source.onended = () => {
        if (generation !== expiryGeneration) return
        source.onended = null
        safeDisconnect(source)
        safeDisconnect(mute)
        expiry = null
        expire(g)
      }
      source.start(g.ctx.currentTime)
      source.stop(endAt)
      expiry = { source, mute }
    } catch {
      /* JS still stops it when it next runs */
    }
  }

  const stopAmbient = (fadeSeconds = 1.5, hideNotification = false) => {
    playbackGeneration++
    running = false
    clearStopTimer()
    clearIdleSuspendTimer()
    clearExpiry()
    hooks?.onNowPlayingUpdate?.(nowPlayingMeta, hideNotification ? 'stopped' : 'paused')
    if (!graph) return

    const g = graph
    const safeFade = Math.max(0, Number.isFinite(fadeSeconds) ? fadeSeconds : 1.5)

    for (const id of activeLayers.keys()) clearLayerTimer(id)
    g.classical.stop()

    // Cancel any future sleepFadeGain ramp (keep its current value so fade-out stays click-free!)
    try {
      const now = g.ctx.currentTime
      const curSleep = paramNow(g.sleepFadeGain.gain, now)
      if (typeof g.sleepFadeGain.gain.cancelAndHoldAtTime === 'function') {
        g.sleepFadeGain.gain.cancelAndHoldAtTime(now)
      } else {
        g.sleepFadeGain.gain.cancelScheduledValues(now)
      }
      g.sleepFadeGain.gain.setValueAtTime(curSleep, now)
      noteRamp(g.sleepFadeGain.gain, { from: curSleep, to: curSleep, t0: now, t1: now })
    } catch {
      /* ignore */
    }

    if (safeFade <= 0.002) {
      rampParam(g.ambientGateGain.gain, 0, 0, g.ctx.currentTime)
      disposeAllAmbientNow()
      suspendWhenIdle(g, cuesReadyMs())
      return
    }

    rampParam(g.ambientGateGain.gain, 0, safeFade, g.ctx.currentTime)
    g.pad.stop(safeFade)
    g.binaural.stop(safeFade)

    stopTimer = setTimeout(() => {
      stopTimer = null
      if (running) return
      disposeAllAmbientNow()
      // Stopped means silent: suspend the whole graph so nothing (motif tails,
      // cue echoes, a stray voice) can keep sounding, and the CPU can rest.
      // Only game sounds kept ready (`keepCuesReady`) hold it awake a while.
      suspendWhenIdle(g, cuesReadyMs())
    }, Math.ceil(safeFade * 1000) + 120)
  }

  const clearIdleSuspendTimer = () => {
    if (idleSuspendTimer) clearTimeout(idleSuspendTimer)
    idleSuspendTimer = null
  }

  const isIdle = () => !running && stopTimer === null && idleSuspendTimer === null

  const suspendIfIdle = async (g: AudioGraph) => {
    if (!isIdle() || suspension) return
    try {
      if (g.ctx.state === 'running' && typeof g.ctx.suspend === 'function') {
        suspension = g.ctx.suspend()
        await suspension
      }
      if (isIdle() && g.ctx.state !== 'running') hooks?.onIdle?.()
    } catch {
      /* The context may have been closed by the platform. */
    } finally {
      suspension = null
    }
  }

  /** How much longer game sounds should stay ready (ms), if they're on. */
  const cuesReadyMs = () => (cuesEnabled ? Math.max(0, cuesReadyUntil - Date.now()) : 0)

  const suspendWhenIdle = (g: AudioGraph, delayMs: number) => {
    clearIdleSuspendTimer()
    idleSuspendTimer = setTimeout(() => {
      idleSuspendTimer = null
      void suspendIfIdle(g)
    }, delayMs)
  }

  const startAudio = async (g: AudioGraph, purpose: 'ambient' | 'cues', playCue?: () => void) => {
    const generation = playbackGeneration
    const stillWanted = () =>
      generation === playbackGeneration && (running || (purpose === 'cues' && idleSuspendTimer !== null))

    let prepared: Promise<void> | undefined
    try {
      const request = hooks?.onPrepareSession
      if (request) prepared = Promise.resolve(request(purpose)).catch(() => {})
    } catch {
      /* Attempt playback even when session preparation is unavailable. */
    }
    // Try in the initiating gesture for Web Audio, then retry after native session activation.
    const waitingForSuspend = suspension
    const started = await resumeContext(g.ctx)
    const readyImmediately = started && !waitingForSuspend && stillWanted()
    if (readyImmediately) playCue?.()
    else if (!stillWanted() && g.ctx.state === 'running') void suspendIfIdle(g)

    await prepared
    await waitingForSuspend?.catch(() => {})
    if (!stillWanted()) {
      if (prepared) await suspendIfIdle(g)
      return
    }
    const resumed = await resumeContext(g.ctx)
    if (!stillWanted()) await suspendIfIdle(g)
    else if (resumed && !readyImmediately) playCue?.()
    else if (!resumed && purpose === 'ambient' && prepared) {
      // The audio session was set up and the engine still wouldn't start (on
      // iOS, another app holding the audio, or a failed activation): say it's
      // stopped, so Sounds and the lock screen don't show a silent phone as playing.
      // (On the web a context waits for a tap instead, so only the native path gets here.)
      stopAmbient(0, false)
      for (const fn of externalPauseListeners) fn()
    }
  }

  const applyMix = (mix: Mix, fadeSeconds = 1.5) => {
    const safeFade = Math.max(0, Number.isFinite(fadeSeconds) ? fadeSeconds : 1.5)
    // A change while playing is an edit: it never touches the sleep fade.
    const starting = !running
    const prevMix = lastMix
    lastMix = mix
    if (!isSilent(mix)) lastAudibleMix = mix
    if (mix.harmonicKey) {
      activeKey = mix.harmonicKey
    }

    if (isSilent(mix)) {
      stopAmbient(safeFade)
      return
    }

    // An edit (a fader moving while it plays) is only a change of levels: a drag
    // sends a dozen a second, and each used to wake the audio session and send
    // the lock screen its Now Playing card again.
    const edit = !starting && prevMix !== null

    if (!edit) ensureRemoteControls()
    const g = ensureGraph()
    if (!g) return

    clearStopTimer()
    running = true
    clearIdleSuspendTimer()
    // Still woken if something stopped the context under it.
    if (!edit || g.ctx.state !== 'running') void startAudio(g, 'ambient')

    if (!edit) rampParam(g.ambientGateGain.gain, 1, Math.min(safeFade, 0.35), g.ctx.currentTime)
    // Starting again after a sleep timer faded out: bring the gain back up.
    if (starting && paramNow(g.sleepFadeGain.gain, g.ctx.currentTime) < 0.99) {
      clearSleepFadeOnGraph(g, Math.min(safeFade, 0.35))
    }

    for (const id of ALL_LAYER_IDS) {
      const gain = clamp(mix.layers[id] ?? 0, 0, 1)
      const existing = activeLayers.get(id)
      // An edit leaves layers whose fader didn't move alone.
      if (!starting && prevMix && existing && clamp(prevMix.layers[id] ?? 0, 0, 1) === gain) continue

      if (gain > 0.001) {
        clearLayerTimer(id)
        const layer =
          existing ?? createAmbientLayer(g.ctx, g.bank, id, g.textureBus, compensateBufferSampleRate)
        if (!existing) activeLayers.set(id, layer)
        layer.setGain(gain, safeFade)
      } else if (existing) {
        clearLayerTimer(id)
        existing.setGain(0, safeFade)
        if (safeFade <= 0.002) {
          disposeLayerNow(id)
        } else {
          const timer = setTimeout(() => {
            layerTeardownTimers.delete(id)
            disposeLayerNow(id)
          }, Math.ceil(safeFade * 1000) + 120)
          layerTeardownTimers.set(id, timer)
        }
      }
    }

    // An edit changes only what moved: every update queues events on the audio thread.
    const keyOf = (m: Mix) => m.harmonicKey ?? activeKey
    const padSame =
      edit &&
      keyOf(prevMix) === keyOf(mix) &&
      (prevMix.padGain ?? 0) === (mix.padGain ?? 0) &&
      (prevMix.breathPacing !== false) === (mix.breathPacing !== false) &&
      (prevMix.spatialMotion ?? 0.35) === (mix.spatialMotion ?? 0.35)
    if (!padSame) {
      g.pad.update({
        keyId: keyOf(mix),
        gain: mix.padGain ?? 0,
        breathPacing: mix.breathPacing !== false,
        spatialMotion: mix.spatialMotion ?? 0.35,
        fadeSeconds: safeFade,
      })
    }

    const pulseSame = edit && prevMix.band === mix.band && prevMix.bandGain === mix.bandGain && prevMix.carrier === mix.carrier
    if (!pulseSame) {
      g.binaural.update({
        band: mix.band,
        bandGain: mix.bandGain,
        carrier: mix.carrier,
        fadeSeconds: safeFade,
        overrideBeatHz: descent.autoActive ? descent.modHz : undefined,
        scale: descent.binauralScale,
      })
    }

    if (!edit || (prevMix.classicalMotif ?? null) !== (mix.classicalMotif ?? null) || keyOf(prevMix) !== keyOf(mix)) {
      g.classical.update({
        style: mix.classicalMotif ?? null,
        keyId: keyOf(mix),
        darkness: descent.cueDarkness,
      })
    }

    if (!edit) {
      g.bank.prewarm()
      applyDescentNodes(g, Math.min(safeFade, 0.8))
    }
    // An edit's title, if it changed, goes through setNowPlayingMeta, which only sends a change.
    if (!edit) hooks?.onNowPlayingUpdate?.(nowPlayingMeta, 'playing')
  }

  return {
    prepare(mix: Mix) {
      // Well after launch, so the first screens stay smooth.
      warmTextures(texturesFor(mix), 2000)
    },

    setMix(mix: Mix, fadeSeconds = 1.5) {
      applyMix(mix, fadeSeconds)
    },

    setDescent(snapshot: DescentSnapshot, rampSeconds = 3.0) {
      descent = snapshot
      if (graph) {
        applyDescentNodes(graph, rampSeconds)
      }
    },

    setHarmonicKey(keyId: HarmonicKeyId) {
      activeKey = keyId
    },

    setMuffle(amount: number, rampSeconds = 1.2) {
      muffle = clamp(Number.isFinite(amount) ? amount : 0, 0, 1)
      if (!graph) return
      const warmth = warmthNow()
      const now = graph.ctx.currentTime
      const ramp = Math.max(0.08, rampSeconds)
      rampParam(graph.masterWarmthFilter.frequency, warmth.hz, ramp, now)
      rampParam(graph.masterWarmthFilter.gain, warmth.gain, ramp, now)
    },

    setMaster(volume: number, rampSeconds = 0.2) {
      masterVolume = clamp(volume, 0, 1)
      if (!graph) return
      const safeRamp = Math.max(0, Number.isFinite(rampSeconds) ? rampSeconds : 0.2)
      rampParam(graph.masterGain.gain, masterVolume, safeRamp, graph.ctx.currentTime)
    },

    setAmbientLevel(level: number, rampSeconds = 2) {
      ambientLevel = clamp(Number.isFinite(level) ? level : 1, 0, 1)
      if (!graph) return
      const safeRamp = Math.max(0, Number.isFinite(rampSeconds) ? rampSeconds : 2)
      rampParam(graph.ambientLevelGain.gain, ambientLevel, safeRamp, graph.ctx.currentTime)
    },

    scheduleSleepFade(delaySeconds: number, fadeSeconds = 12) {
      const g = ensureGraph()
      if (!g) return
      if (!Number.isFinite(delaySeconds) || delaySeconds <= 0) {
        clearExpiry()
        clearSleepFadeOnGraph(g, 0.2)
        return
      }
      scheduleSleepFadeOnGraph(g, delaySeconds, fadeSeconds)
    },

    cancelSleepFade() {
      clearExpiry()
      if (!graph) return
      clearSleepFadeOnGraph(graph, 0.2)
    },

    onExpired(listener) {
      expiredListeners.add(listener)
      return () => {
        expiredListeners.delete(listener)
      }
    },

    stop(fadeSeconds = 1.5, opts?: { hideNotification?: boolean }) {
      stopAmbient(fadeSeconds, opts?.hideNotification ?? false)
    },

    cue(name: CueName, volume = 1) {
      if (!cuesEnabled) return
      const g = ensureGraph()
      if (!g) return

      const step = cueStep
      if (name === 'tap' || name === 'place' || name === 'clear' || name === 'drop') {
        cueStep = (cueStep + 1) % 24
      }

      const emit = () => {
        if (!cuesEnabled || g.ctx.state !== 'running') return
        try {
          // Over music the echo's repeats land on the music's next notes and
          // muddy it, so game sounds play dry then; on their own (and for
          // onboarding / exhale phrases) they keep the spacious stereo bloom.
          const bloom = !running || name === 'drop' || name === 'resolve' || name === 'exhale'
          const into = bloom ? g.cueBloom.input : g.masterGain
          playHarmonicCue(g.ctx, into, name, volume, activeKey, step, descent.cueDarkness, running)
        } catch {
          // Never throw from feedback cues.
        }
        // Cues with no ambient sound wake the graph briefly, then let it sleep again.
        if (!running) suspendWhenIdle(g, Math.max(CUE_IDLE_MS, cuesReadyMs()))
      }

      if (g.ctx.state === 'running' && !suspension) {
        emit()
        return
      }

      if (g.ctx.state !== 'closed') {
        if (!running) suspendWhenIdle(g, Math.max(CUE_IDLE_MS, cuesReadyMs()))
        void startAudio(g, running ? 'ambient' : 'cues', emit)
      }
    },

    setCuesEnabled(enabled: boolean) {
      cuesEnabled = Boolean(enabled)
      // Nothing to keep ready: a graph held awake only for game sounds sleeps now.
      if (!cuesEnabled && graph && !running && idleSuspendTimer !== null) suspendWhenIdle(graph, 0)
    },

    keepCuesReady(seconds: number, now = false) {
      cuesReadyUntil = Number.isFinite(seconds) && seconds > 0 ? Date.now() + seconds * 1000 : 0
      // Ambient sound keeps it awake anyway; when that stops, the stop honours the window.
      if (running || (!graph && cuesReadyUntil === 0)) return
      if (cuesReadyUntil === 0 || !cuesEnabled) {
        // Back to the usual short wait after the last game sound, or at once (leaving the app).
        if (graph && idleSuspendTimer !== null) suspendWhenIdle(graph, now ? 0 : CUE_IDLE_MS)
        return
      }
      const g = ensureGraph()
      if (!g || g.ctx.state === 'closed') return
      suspendWhenIdle(g, cuesReadyMs())
      if (g.ctx.state !== 'running' || suspension) void startAudio(g, 'cues')
    },

    setNowPlayingMeta(meta) {
      // A fader drag sends the same title many times a second: tell the lock screen only when it changes.
      const same =
        meta !== null &&
        nowPlayingMeta !== null &&
        meta.title === nowPlayingMeta.title &&
        meta.subtitle === nowPlayingMeta.subtitle &&
        meta.icon === nowPlayingMeta.icon &&
        meta.scene === nowPlayingMeta.scene
      nowPlayingMeta = meta
      if (running && !same) {
        hooks?.onNowPlayingUpdate?.(meta, 'playing')
      }
    },

    reset() {
      cuesReadyUntil = 0
      stopAmbient(0, true)
      lastMix = null
      lastAudibleMix = null
      nowPlayingMeta = null
    },

    onInterruption(listener) {
      interruptionListeners.add(listener)
      return () => {
        interruptionListeners.delete(listener)
      }
    },

    onExternalPause(listener) {
      externalPauseListeners.add(listener)
      return () => {
        externalPauseListeners.delete(listener)
      }
    },

    onExternalPlay(listener) {
      externalPlayListeners.add(listener)
      return () => {
        externalPlayListeners.delete(listener)
      }
    },

    get isRunning() {
      return running
    },
  }
}
