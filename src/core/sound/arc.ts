import { clamp01, lerp, smoothstep } from '../math'
import { sessionProgress, type Session } from '../session'
import { bandHz, type BandId, type Preset } from './catalog'

/**
 * Neuroacoustic Iso-Descent model: drives amplitude-modulated (AM) phase-locking,
 * subtle binaural reinforcement, 0.1 Hz cardiorespiratory breath pacing, and
 * warm low-pass filtering during a wind down.
 */
export type DescentPhaseId = 'unwind' | 'drift' | 'still'
export type ModulationDepth = 'off' | 'subtle' | 'deep'

export interface DescentSnapshot {
  /** 0 (awake) -> 1 (bedtime / deep sleep). */
  progress: number
  phase: DescentPhaseId
  /** Live phase-locked AM & binaural modulation rate in Hz (smoothly descends). */
  modHz: number
  /** Amplitude modulation depth (0..0.34), works on both speakers and headphones. */
  amDepth: number
  /** Subtle stereo binaural gain multiplier (0..1) scaled by modulationDepth. */
  binauralScale: number
  /** Cardiorespiratory resonance breath swell rate in Hz (~0.10 Hz = 10s cycle). */
  breathHz: number
  /** Breath swell modulation depth (0..0.35). */
  breathDepth: number
  /** Master warm low-pass filter cutoff in Hz (progressively melts highs). */
  masterCutoffHz: number
  /** Harmonic pad low-pass warmth cutoff in Hz. */
  padCutoffHz: number
  /** Shared game-cue stereo bloom filter cutoff in Hz (warms down with bedtime). */
  cueBloomCutoffHz: number
  /** Slow stereo rocking LFO frequency in Hz. */
  spatialHz: number
  /** 0..1 darkening applied to interactive game cues. */
  cueDarkness: number
  /** User-selected modulation intensity. */
  depth: ModulationDepth
  /** Whether descent is actively tracking a wind down (or explicit override). */
  autoActive: boolean
}

/** Piecewise smooth interpolation through [unwindHz, driftHz, stillHz]. */
function interpolateTriplet(range: readonly [number, number, number], p: number): number {
  const t = clamp01(p)
  if (t <= 0.5) return lerp(range[0], range[1], smoothstep(t * 2))
  return lerp(range[1], range[2], smoothstep((t - 0.5) * 2))
}

function depthMultiplier(depth: ModulationDepth): number {
  if (depth === 'off') return 0
  if (depth === 'subtle') return 0.6
  return 1
}

function phaseForProgress(p: number): DescentPhaseId {
  if (p < 0.42) return 'unwind'
  if (p < 0.76) return 'drift'
  return 'still'
}

export interface ComputeDescentOptions {
  now: Date
  session?: Session | null
  preset?: Preset | null
  depth: ModulationDepth
  /** Optional explicit override 0..1 (useful for testing or previewing). */
  overrideProgress?: number
  /** The pulse the sound was made with; outside a wind down it plays at this band's rate. */
  band?: BandId | null
}

const DEFAULT_DESCENT_RANGE: readonly [number, number, number] = [7.8, 5.0, 2.4]

/** Computes the complete live psychoacoustic parameter state for the current instant. */
export function computeDescent(opts: ComputeDescentOptions): DescentSnapshot {
  const { now, session, preset, depth, overrideProgress, band } = opts
  const range = preset?.descentRange ?? DEFAULT_DESCENT_RANGE
  const sessP = session ? sessionProgress(session, now.getTime()) : null

  let progress: number
  let autoActive = false

  if (typeof overrideProgress === 'number') {
    progress = clamp01(overrideProgress)
    autoActive = true
  } else if (sessP !== null) {
    progress = clamp01(0.2 + sessP * 0.8)
    autoActive = true
  } else {
    progress = 0.5
    autoActive = false
  }

  const t = smoothstep(progress)
  const ownHz = !autoActive && band ? bandHz(band) : null
  const modHz = ownHz ?? Math.round(interpolateTriplet(range, progress) * 10) / 10
  const mult = depthMultiplier(depth)

  return {
    progress,
    phase: phaseForProgress(progress),
    modHz,
    amDepth: Number((lerp(0.20, 0.34, t) * mult).toFixed(3)),
    binauralScale: mult,
    breathHz: Number(lerp(0.105, 0.088, t).toFixed(3)),
    breathDepth: Number(lerp(0.16, 0.32, t).toFixed(3)),
    masterCutoffHz: Math.round(lerp(3200, 680, t)),
    padCutoffHz: Math.round(lerp(1220, 390, t)),
    cueBloomCutoffHz: Math.round(lerp(1580, 620, t)),
    spatialHz: Number(lerp(0.085, 0.052, t).toFixed(3)),
    cueDarkness: Number(t.toFixed(3)),
    depth,
    autoActive,
  }
}

/**
 * The pulse rate actually playing for a sound with this band: the slow-down's
 * rate while it runs, else the band's own; null when the pulse is off.
 */
export function pulseRate(band: BandId | null | undefined, descent: DescentSnapshot): number | null {
  if (!band || descent.depth === 'off') return null
  return descent.autoActive ? descent.modHz : bandHz(band)
}
