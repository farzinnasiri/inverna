import type { LayerId } from '@/core/sound/catalog'
import type { NoiseBufferBank, NoiseKind } from './buffers'
import { BUTTERWORTH_Q_DB, clamp, connectChain, rampParam, safeDisconnect, safeStopAll, setParam } from './params'
import type {
  AudioBufferLike,
  AudioBufferSourceNodeLike,
  AudioContextLike,
  AudioNodeLike,
  BiquadFilterNodeLike,
  BiquadFilterTypeLike,
  GainNodeLike,
  OscillatorNodeLike,
} from './types'

export interface AmbientLayer {
  readonly id: LayerId
  setGain(gain: number, fadeSeconds: number): void
  dispose(): void
}

/**
 * Perceptual loudness balancing per layer — calibrated against real acoustic field
 * recordings while running 100% natively on the C++ audio thread.
 */
const LAYER_SCALE: Record<LayerId, number> = {
  white: 0.14,
  pink: 0.28,
  brown: 0.54,
  rain: 0.305,
  waves: 0.53,
  fire: 0.9,
  wind: 0.56,
}

/**
 * Creates a seamlessly looping source with two critical `react-native-audio-api@1.0.1`
 * C++ fixes:
 * 1. Sets `src.loopStart = 0` and `src.loopEnd = buffer.duration` BEFORE `start()`,
 *    because native `AudioBufferSourceNode::start()` clamps `offset` to `loopEnd_`
 *    (which defaults to `0`), otherwise collapsing every secondary offset to 0.
 * 2. When `compensateBufferRate` is true (native only — browsers already scale by
 *    `buffer.sampleRate / ctx.sampleRate`), multiplies `playbackRate` by
 *    `buffer.sampleRate / ctx.sampleRate` because native `SingleBufferProcessor`
 *    steps `position_ += rate` in buffer frames per output frame!
 */
function createLoopingSource(
  ctx: AudioContextLike,
  buffer: AudioBufferLike,
  offsetSeconds = 0,
  playbackRate = 1.0,
  compensateBufferRate = false,
): AudioBufferSourceNodeLike {
  const src = ctx.createBufferSource()
  src.buffer = buffer
  src.loop = true
  src.loopStart = 0
  src.loopEnd = buffer.duration
  const srRatio =
    compensateBufferRate && ctx.sampleRate > 0 && buffer.sampleRate > 0
      ? buffer.sampleRate / ctx.sampleRate
      : 1
  const effectiveRate = playbackRate * srRatio
  if (effectiveRate !== 1.0 && src.playbackRate) {
    setParam(src.playbackRate, effectiveRate)
  }
  const safeOffset = buffer.duration > 0 ? offsetSeconds % buffer.duration : 0
  src.start(ctx.currentTime, safeOffset)
  return src
}

function createFilter(
  ctx: AudioContextLike,
  type: BiquadFilterTypeLike,
  frequency: number,
  q = type === 'lowpass' || type === 'highpass' ? BUTTERWORTH_Q_DB : 0.7,
  gain = 0,
): BiquadFilterNodeLike {
  const filter = ctx.createBiquadFilter()
  filter.type = type
  setParam(filter.frequency, frequency)
  setParam(filter.Q, q)
  if (gain !== 0) setParam(filter.gain, gain)
  return filter
}

function createLfo(ctx: AudioContextLike, frequencyHz: number, phaseRadians = 0): OscillatorNodeLike {
  const osc = ctx.createOscillator()
  setParam(osc.frequency, frequencyHz)
  if (phaseRadians !== 0 && typeof ctx.createPeriodicWave === 'function' && typeof osc.setPeriodicWave === 'function') {
    // Web Audio PeriodicWave uses a*cos(wt) + b*sin(wt); sin(wt + phi) = sin(phi)*cos(wt) + cos(phi)*sin(wt)
    const real = new Float32Array([0, Math.sin(phaseRadians)])
    const imag = new Float32Array([0, Math.cos(phaseRadians)])
    try {
      osc.setPeriodicWave(ctx.createPeriodicWave(real, imag))
    } catch {
      osc.type = 'sine'
    }
  } else {
    osc.type = 'sine'
  }
  osc.start(ctx.currentTime)
  return osc
}

/**
 * Attaches slow golden-ratio gain breathing to two incommensurate-rate loop copies
 * so individual transients/swells rise and recede organically over minutes with zero
 * audible loop repetition and zero JS timers.
 */
function attachSlowDriftMod(
  ctx: AudioContextLike,
  gainNode: GainNodeLike,
  baseGain: number,
  depth: number,
  rateHz: number,
  phaseRadians = 0,
): { lfo: OscillatorNodeLike; modGain: GainNodeLike } {
  setParam(gainNode.gain, baseGain)
  const lfo = createLfo(ctx, rateHz, phaseRadians)
  const modGain = ctx.createGain()
  setParam(modGain.gain, depth)
  lfo.connect(modGain)
  modGain.connect(gainNode.gain)
  return { lfo, modGain }
}

/**
 * Complementary drift for two decorrelated loop copies: gA = base + depth*L(t), gB = base - depth*L(t)
 * from ONE LFO. Summed power is 2*base^2 + 2*depth^2*L^2, so the level moves only
 * 10*log10(1 + depth^2/base^2) dB peak-to-peak while the dominant copy keeps changing.
 */
function attachComplementaryDrift(
  ctx: AudioContextLike,
  gainA: GainNodeLike,
  gainB: GainNodeLike,
  base: number,
  depth: number,
  rateHz: number,
): { lfo: OscillatorNodeLike; modA: GainNodeLike; modB: GainNodeLike } {
  setParam(gainA.gain, base)
  setParam(gainB.gain, base)
  const lfo = createLfo(ctx, rateHz)
  const modA = ctx.createGain()
  const modB = ctx.createGain()
  setParam(modA.gain, depth)
  setParam(modB.gain, -depth)
  lfo.connect(modA)
  lfo.connect(modB)
  modA.connect(gainA.gain)
  modB.connect(gainB.gain)
  return { lfo, modA, modB }
}

function makeLayerHandle(
  ctx: AudioContextLike,
  id: LayerId,
  outputGain: GainNodeLike,
  cleanup: () => void,
): AmbientLayer {
  let disposed = false
  return {
    id,
    setGain(gain, fadeSeconds) {
      if (disposed) return
      const target = clamp(gain, 0, 1) * LAYER_SCALE[id]
      rampParam(outputGain.gain, target, fadeSeconds, ctx.currentTime)
    },
    dispose() {
      if (disposed) return
      disposed = true
      cleanup()
      safeDisconnect(outputGain)
    },
  }
}

type FilterSpec = readonly [BiquadFilterType, number, number, number?]

const SIMPLE_NOISE: Record<'white' | 'pink' | 'brown', { kind: NoiseKind; filters: readonly FilterSpec[] }> = {
  white: { kind: 'white', filters: [['lowpass', 3800, BUTTERWORTH_Q_DB]] },
  pink: { kind: 'pink', filters: [['lowshelf', 240, 0.7, 2.5], ['lowpass', 2600, BUTTERWORTH_Q_DB]] },
  brown: { kind: 'brown', filters: [['highpass', 32, BUTTERWORTH_Q_DB], ['lowpass', 260, BUTTERWORTH_Q_DB]] },
}

function createSimpleNoiseLayer(
  ctx: AudioContextLike,
  bank: NoiseBufferBank,
  id: 'white' | 'pink' | 'brown',
  destination: AudioNodeLike,
  compensateBufferRate: boolean,
): AmbientLayer {
  const spec = SIMPLE_NOISE[id]
  const output = ctx.createGain()
  setParam(output.gain, 0)
  const src = createLoopingSource(ctx, bank.get(spec.kind), 0, 1.0, compensateBufferRate)
  const filters = spec.filters.map(([type, freq, q, gain]) => createFilter(ctx, type, freq, q, gain))
  connectChain(src, ...filters, output, destination)
  return makeLayerHandle(ctx, id, output, () => {
    safeStopAll(src)
    safeDisconnect(src, ...filters)
  })
}

/**
 * Physically modeled nocturnal rainfall (Pass 3):
 * - Dual incommensurate-rate curtain loops (1.0 & 0.9173) with complementary LFO crossfade
 * - Dedicated 17 s near-drop loop so crisp close droplets never repeat on the 8 s curtain
 */
function createRainLayer(
  ctx: AudioContextLike,
  bank: NoiseBufferBank,
  destination: AudioNodeLike,
  compensateBufferRate: boolean,
): AmbientLayer {
  const output = ctx.createGain()
  setParam(output.gain, 0)
  output.connect(destination)

  const rainBuffer = bank.get('rain-patter')
  const srcA = createLoopingSource(ctx, rainBuffer, 0, 1.0, compensateBufferRate)
  const srcB = createLoopingSource(ctx, rainBuffer, 3.47, 0.9173, compensateBufferRate)
  const gainA = ctx.createGain()
  const gainB = ctx.createGain()
  const drift = attachComplementaryDrift(ctx, gainA, gainB, 0.56, 0.2, 0.0229)

  const nearSrc = createLoopingSource(ctx, bank.get('rain-near'), 0, 1.0, compensateBufferRate)
  const nearGain = ctx.createGain()
  setParam(nearGain.gain, 0.95)

  const hp = createFilter(ctx, 'highpass', 260, BUTTERWORTH_Q_DB)
  const body = createFilter(ctx, 'peaking', 1350, 0.8, 1.5)
  const airShelf = createFilter(ctx, 'highshelf', 7500, 0.7, -2.0)

  connectChain(srcA, gainA, hp)
  connectChain(srcB, gainB, hp)
  connectChain(nearSrc, nearGain, hp, body, airShelf, output)

  return makeLayerHandle(ctx, 'rain', output, () => {
    safeStopAll(srcA, srcB, nearSrc, drift.lfo)
    safeDisconnect(srcA, srcB, nearSrc, gainA, gainB, nearGain, drift.lfo, drift.modA, drift.modB, hp, body, airShelf)
  })
}

/** Physically modeled nocturnal ocean coastline (Pass 2). */
function createWavesLayer(
  ctx: AudioContextLike,
  bank: NoiseBufferBank,
  destination: AudioNodeLike,
  compensateBufferRate: boolean,
): AmbientLayer {
  const output = ctx.createGain()
  setParam(output.gain, 0)
  output.connect(destination)

  const surfBuffer = bank.get('waves-surf')
  const mainSurf = createLoopingSource(ctx, surfBuffer, 0, 0.87, compensateBufferRate)
  const mainHp = createFilter(ctx, 'highpass', 120, BUTTERWORTH_Q_DB)
  const mainGain = ctx.createGain()

  const farSurf = createLoopingSource(ctx, surfBuffer, 5.7, 0.783, compensateBufferRate)
  const farHp = createFilter(ctx, 'highpass', 120, BUTTERWORTH_Q_DB)
  const farLp = createFilter(ctx, 'lowpass', 3600, BUTTERWORTH_Q_DB)
  const farGain = ctx.createGain()
  const drift = attachComplementaryDrift(ctx, mainGain, farGain, 0.55, 0.35, 0.024)

  connectChain(mainSurf, mainHp, mainGain, output)
  connectChain(farSurf, farHp, farLp, farGain, output)

  return makeLayerHandle(ctx, 'waves', output, () => {
    safeStopAll(mainSurf, farSurf, drift.lfo)
    safeDisconnect(mainSurf, mainHp, mainGain, farSurf, farHp, farLp, farGain, drift.lfo, drift.modA, drift.modB)
  })
}

/** Physically modeled cozy hearth fireplace (Pass 2). */
function createFireLayer(
  ctx: AudioContextLike,
  bank: NoiseBufferBank,
  destination: AudioNodeLike,
  compensateBufferRate: boolean,
): AmbientLayer {
  const output = ctx.createGain()
  setParam(output.gain, 0)
  output.connect(destination)

  const crackleBuffer = bank.get('fire-crackle')
  const srcA = createLoopingSource(ctx, crackleBuffer, 0, 1.0, compensateBufferRate)
  const srcB = createLoopingSource(ctx, crackleBuffer, 4.73, 0.8909, compensateBufferRate)
  const gainA = ctx.createGain()
  const gainB = ctx.createGain()
  const drift = attachComplementaryDrift(ctx, gainA, gainB, 0.61, 0.22, 0.023)

  const bedSrc = createLoopingSource(ctx, bank.get('fire-bed'), 0, 1.0, compensateBufferRate)
  const bedGain = ctx.createGain()
  setParam(bedGain.gain, 0.08)

  const hp = createFilter(ctx, 'highpass', 100, BUTTERWORTH_Q_DB)
  const midDip = createFilter(ctx, 'peaking', 760, 0.9, -3.5)

  connectChain(srcA, gainA, hp)
  connectChain(srcB, gainB, hp)
  connectChain(bedSrc, bedGain, hp, midDip, output)

  return makeLayerHandle(ctx, 'fire', output, () => {
    safeStopAll(srcA, srcB, bedSrc, drift.lfo)
    safeDisconnect(srcA, srcB, bedSrc, gainA, gainB, bedGain, drift.lfo, drift.modA, drift.modB, hp, midDip)
  })
}

/** Physically modeled twilight wind through pines (Pass 2). */
function createWindLayer(
  ctx: AudioContextLike,
  bank: NoiseBufferBank,
  destination: AudioNodeLike,
  compensateBufferRate: boolean,
): AmbientLayer {
  const output = ctx.createGain()
  setParam(output.gain, 0)
  output.connect(destination)

  const windBuffer = bank.get('wind-gust')
  const srcA = createLoopingSource(ctx, windBuffer, 0, 1.0, compensateBufferRate)
  const srcB = createLoopingSource(ctx, windBuffer, 5.9, 0.853, compensateBufferRate)
  const gainA = ctx.createGain()
  const gainB = ctx.createGain()
  const driftA = attachSlowDriftMod(ctx, gainA, 0.64, 0.22, 0.019, 0)
  const driftB = attachSlowDriftMod(ctx, gainB, 0.50, 0.22, 0.031, Math.PI)

  const hp = createFilter(ctx, 'highpass', 42, BUTTERWORTH_Q_DB)
  const lowBody = createFilter(ctx, 'peaking', 185, 0.85, 2.0)
  const midTrim = createFilter(ctx, 'peaking', 1000, 0.9, -2.0)
  const airCeiling = createFilter(ctx, 'lowpass', 2500, BUTTERWORTH_Q_DB)

  connectChain(srcA, gainA, hp)
  connectChain(srcB, gainB, hp, lowBody, midTrim, airCeiling, output)

  return makeLayerHandle(ctx, 'wind', output, () => {
    safeStopAll(srcA, srcB, driftA.lfo, driftB.lfo)
    safeDisconnect(srcA, srcB, gainA, gainB, driftA.lfo, driftA.modGain, driftB.lfo, driftB.modGain, hp, lowBody, midTrim, airCeiling)
  })
}

export function createAmbientLayer(
  ctx: AudioContextLike,
  bank: NoiseBufferBank,
  id: LayerId,
  destination: AudioNodeLike,
  compensateBufferRate = false,
): AmbientLayer {
  if (id === 'white' || id === 'pink' || id === 'brown') {
    return createSimpleNoiseLayer(ctx, bank, id, destination, compensateBufferRate)
  }
  switch (id) {
    case 'rain':
      return createRainLayer(ctx, bank, destination, compensateBufferRate)
    case 'waves':
      return createWavesLayer(ctx, bank, destination, compensateBufferRate)
    case 'fire':
      return createFireLayer(ctx, bank, destination, compensateBufferRate)
    case 'wind':
      return createWindLayer(ctx, bank, destination, compensateBufferRate)
  }
}
