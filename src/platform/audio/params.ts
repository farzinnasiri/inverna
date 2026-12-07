import type { AudioContextLike, AudioNodeLike, AudioParamLike, GainNodeLike, OscillatorNodeLike } from './types'

/**
 * Small Web Audio helpers for click-free parameter ramping, shared tonal voices,
 * and defensive cleanup.
 */

/**
 * Web Audio & react-native-audio-api interpret BiquadFilterNode `Q` in dB for
 * `lowpass` and `highpass` (`g = 10^(Q/20)`), so true flat Butterworth (0.7071)
 * is `-3.01` dB (zero resonant peak).
 */
export const BUTTERWORTH_Q_DB = -3.01

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.max(min, Math.min(max, value))
}

/**
 * Smoothly ramps an AudioParam from its current value to `target` without clicks.
 *
 * CRITICAL for `react-native-audio-api@1.0.1` (`ParamRenderQueue.cpp`):
 * - Setting `param.value = x` does NOT push an event into `ParamRenderQueue`, so
 *   calling `linearRampToValueAtTime` without a preceding `setValueAtTime` falls back
 *   to C++ `defaultValue_` (e.g. `1.0` for GainNodes!) and `startTime = 0`.
 * - `cancelAndHoldAtTime(now)` does NOT insert a `SET_VALUE` anchor when the queue is
 *   empty or the previous ramp already ended, causing the next ramp to start at the
 *   old expired `endTime` (an instant jump/pop!).
 *
 * Always anchoring `setValueAtTime(currentVal, safeNow)` immediately before
 * `linearRampToValueAtTime` makes ramps click-free on BOTH Web Audio and native C++.
 */
/**
 * Where a param is heading, as linear segments we scheduled ourselves. The
 * native audio library's `param.value` can't be trusted for this (see
 * `setParam`), so the engine keeps the truth on the JavaScript side.
 * `then` chains a later segment (a sleep fade after its short recovery).
 */
export interface RampTrack {
  from: number
  to: number
  t0: number
  t1: number
  then?: RampTrack
}

export function trackedValue(track: RampTrack, now: number): number {
  if (track.then && now >= track.then.t0) return trackedValue(track.then, now)
  if (now >= track.t1) return track.to
  if (now <= track.t0) return track.from
  return track.from + ((track.to - track.from) * (now - track.t0)) / (track.t1 - track.t0)
}

/** The one place that writes `.value`; nothing reads it (see `AudioParamLike`). */
function writeValue(param: AudioParamLike, value: number): void {
  ;(param as AudioParamLike & { value: number }).value = value
}

/**
 * Every param's schedule, keyed by the param object so it is forgotten with
 * its node. Ramps start from here, never from a read of `param.value`.
 */
const lastRamp = new WeakMap<object, RampTrack>()

/**
 * A param nobody gave a value through `setParam`. That is a bug: the only
 * fallback would be reading `param.value`, which on native is the library
 * default for a fresh node and caused the start-of-sound burst. Tests and
 * development builds fail loudly; a release build uses `fallback` and warns.
 */
function untracked(fallback: number): number {
  const message = 'Audio param ramped without setParam(): give it a starting value first (see params.ts).'
  if (process.env.NODE_ENV !== 'production') throw new Error(message)
  console.warn(message)
  return fallback
}

/** Where a param really is now, for code that schedules by hand. */
export function paramNow(param: AudioParamLike, now: number): number {
  const known = lastRamp.get(param)
  return known ? trackedValue(known, now) : untracked(0)
}

/**
 * Give a param its starting value. Use this instead of `param.value = x`.
 *
 * On native (react-native-audio-api), `param.value = x` is applied on the
 * audio thread a moment later, and reading `param.value` straight back still
 * returns the library default: 1.0 for a gain, 440 Hz for an oscillator. A
 * ramp started from that read began every new sound at full volume with a
 * 440 Hz tone sliding down (the burst heard on every play and switch). This
 * records the value we meant, so `rampParam` starts from it, never from a read.
 */
export function setParam(param: AudioParamLike, value: number): void {
  const v = Number.isFinite(value) ? value : 0
  writeValue(param, v)
  lastRamp.set(param, { from: v, to: v, t0: 0, t1: 0 })
}

/** Record automation scheduled by hand (not through rampParam), so the next ramp starts from it. */
export function noteRamp(param: AudioParamLike, track: RampTrack): void {
  lastRamp.set(param, track)
}

/**
 * The fallback when scheduling throws: set the value outright, and record
 * that, so the next ramp starts where the param really is, not from a ramp
 * that never happened.
 */
function jumpTo(param: AudioParamLike, value: number, now: number): void {
  writeValue(param, value)
  lastRamp.set(param, { from: value, to: value, t0: now, t1: now })
}

export function cancelAutomation(param: AudioParamLike, now: number): void {
  if (typeof param.cancelAndHoldAtTime === 'function') param.cancelAndHoldAtTime(now)
  else param.cancelScheduledValues(now)
}

export function rampParam(param: AudioParamLike, target: number, rampSeconds: number, now: number, from?: number): void {
  const safeNow = Number.isFinite(now) ? Math.max(0, now) : 0
  const duration = Math.max(0, Number.isFinite(rampSeconds) ? rampSeconds : 0)
  const safeTarget = Number.isFinite(target) ? target : 0
  const known = lastRamp.get(param)
  const currentVal =
    from !== undefined && Number.isFinite(from)
      ? from
      : known
        ? trackedValue(known, safeNow)
        : untracked(safeTarget)
  lastRamp.set(param, { from: currentVal, to: safeTarget, t0: safeNow, t1: safeNow + (duration <= 0.002 ? 0 : duration) })

  try {
    cancelAutomation(param, safeNow)
  } catch {
    try {
      param.cancelScheduledValues(safeNow)
    } catch {
      jumpTo(param, safeTarget, safeNow)
      return
    }
  }

  if (duration <= 0.002) {
    try {
      param.setValueAtTime(safeTarget, safeNow)
    } catch {
      jumpTo(param, safeTarget, safeNow)
    }
    return
  }

  try {
    param.setValueAtTime(currentVal, safeNow)
    param.linearRampToValueAtTime(safeTarget, safeNow + duration)
  } catch {
    jumpTo(param, safeTarget, safeNow)
  }
}

export function safeStop(node: { stop: (when?: number) => void } | null | undefined, when?: number): void {
  if (!node) return
  try {
    node.stop(when)
  } catch {
    // Ignore already-stopped or never-started source nodes.
  }
}

export function safeStopAll(...nodes: ({ stop: (when?: number) => void } | null | undefined)[]): void {
  for (const n of nodes) safeStop(n)
}

export function safeDisconnect(...nodes: ({ disconnect: () => void } | null | undefined)[]): void {
  for (const node of nodes) {
    if (!node) continue
    try {
      node.disconnect()
    } catch {
      // Ignore already-disconnected nodes.
    }
  }
}

/** Connect audio nodes sequentially: `a -> b -> c -> ...`. */
export function connectChain(...nodes: AudioNodeLike[]): void {
  for (let i = 0; i < nodes.length - 1; i++) nodes[i]!.connect(nodes[i + 1]!)
}

export interface TonalVoiceSpec {
  freq: number
  endFreq?: number
  delay: number
  attack: number
  decay: number
  gain: number
  cutoff: number
  maxCutoff?: number
  overtone: number
  /** Optional initial strike boost for the 2x triangle partial (fades back to `overtone` over `strikeSeconds`). */
  strikePartial?: number
  strikeSeconds?: number
  pan: number
  panClamp?: number
  skipNearZeroPan?: boolean
  tailPad?: number
  cleanupPad?: number
  onCleanup?: () => void
}

/**
 * Shared one-shot tonal voice (used by both classical motifs and interactive game cues):
 * Butterworth LP filter -> linear-attack / exponential-decay envelope -> sine fundamental
 * + optional 2x triangle overtone -> optional stereo panner, with guaranteed `onended` +
 * fallback timeout node release.
 */
export function playTonalVoice(ctx: AudioContextLike, destination: AudioNodeLike, spec: TonalVoiceSpec): void {
  const start = ctx.currentTime + spec.delay
  const dur = spec.attack + spec.decay
  const stopAt = start + dur + (spec.tailPad ?? 0.04)

  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  setParam(filter.frequency, clamp(spec.cutoff, 320, spec.maxCutoff ?? 4200))
  setParam(filter.Q, BUTTERWORTH_Q_DB)

  const env = ctx.createGain()
  const peak = Math.max(0.0002, spec.gain)
  setParam(env.gain, 0.0001)
  env.gain.setValueAtTime(0.0001, start)
  env.gain.linearRampToValueAtTime(peak, start + spec.attack)
  env.gain.exponentialRampToValueAtTime(0.0001, start + dur)

  const fundamental = ctx.createOscillator()
  fundamental.type = 'sine'
  fundamental.frequency.setValueAtTime(spec.freq, start)
  if (spec.endFreq && spec.endFreq !== spec.freq) {
    fundamental.frequency.exponentialRampToValueAtTime(spec.endFreq, start + spec.attack + spec.decay * 0.7)
  }
  fundamental.connect(filter)

  let overtone: OscillatorNodeLike | null = null
  let overtoneGainNode: GainNodeLike | null = null
  if (spec.overtone > 0.005) {
    overtone = ctx.createOscillator()
    overtone.type = 'triangle'
    overtone.frequency.setValueAtTime(spec.freq * 2, start)
    overtoneGainNode = ctx.createGain()
    setParam(overtoneGainNode.gain, spec.overtone)
    if (spec.strikePartial && spec.strikePartial > spec.overtone && spec.strikeSeconds) {
      overtoneGainNode.gain.setValueAtTime(spec.strikePartial, start)
      overtoneGainNode.gain.exponentialRampToValueAtTime(spec.overtone, start + spec.attack + spec.strikeSeconds)
    }
    overtone.connect(overtoneGainNode)
    overtoneGainNode.connect(filter)
  }

  let panner: AudioNodeLike | null = null
  filter.connect(env)
  const usePan = typeof ctx.createStereoPanner === 'function' && (!spec.skipNearZeroPan || Math.abs(spec.pan) > 0.02)
  if (usePan) {
    try {
      const p = ctx.createStereoPanner!()
      const limit = spec.panClamp ?? 0.7
      setParam(p.pan, clamp(spec.pan, -limit, limit))
      env.connect(p)
      p.connect(destination)
      panner = p
    } catch {
      env.connect(destination)
    }
  } else {
    env.connect(destination)
  }

  let cleaned = false
  let fallbackTimer: ReturnType<typeof setTimeout> | null = null
  const cleanup = () => {
    if (cleaned) return
    cleaned = true
    spec.onCleanup?.()
    if (fallbackTimer !== null) {
      clearTimeout(fallbackTimer)
      fallbackTimer = null
    }
    // Clear `onended = null` so native AudioEventEmitter releases the C++ node from its registry.
    try {
      fundamental.onended = null
    } catch {
      /* ignore */
    }
    safeStop(fundamental)
    safeStop(overtone)
    safeDisconnect(fundamental)
    safeDisconnect(overtone)
    safeDisconnect(overtoneGainNode)
    safeDisconnect(filter)
    safeDisconnect(env)
    safeDisconnect(panner)
  }

  fundamental.onended = cleanup
  fallbackTimer = setTimeout(cleanup, Math.ceil((spec.delay + dur + (spec.cleanupPad ?? 0.35)) * 1000))

  fundamental.start(start)
  fundamental.stop(stopAt)
  if (overtone) {
    overtone.start(start)
    overtone.stop(stopAt)
  }
}
