import type { CueName } from '@/core/sound/engine'
import { DEFAULT_HARMONIC_KEY, resolveGameNotes, type HarmonicKeyId, type QuantizedNote } from '@/core/sound/harmonics'
import { BUTTERWORTH_Q_DB, clamp, playTonalVoice, rampParam, safeDisconnect, setParam } from './params'
import type { AudioContextLike, AudioNodeLike, BiquadFilterNodeLike, GainNodeLike } from './types'

const MAX_ACTIVE_CUE_VOICES = 8
/**
 * Every note starts with its octave partial at least this loud, fading to the
 * note's own within ATTACK_PARTIAL_S: a clear start a phone speaker carries,
 * then the soft sine tail. Not a click (the attack is still 5 ms or more).
 */
const ATTACK_PARTIAL = 0.2
const ATTACK_PARTIAL_S = 0.035

let activeCueVoices = 0

/**
 * Shared warm stereo echo-bloom bus for interactive game notes.
 *
 * Uses a strictly cycle-free **feedforward** two-tap stereo bloom (`wetFilter -> delayL`
 * + `delayL -> damp -> delayR`, ZERO recursive feedback edges) so it is mathematically
 * impossible to self-oscillate, accumulate noise, or latch glitches across preset switches.
 */
export interface CueBloomBus {
  readonly input: GainNodeLike
  setWarmth(cutoffHz: number, rampSeconds: number): void
  dispose(): void
}

export function createCueBloomBus(ctx: AudioContextLike, destination: AudioNodeLike): CueBloomBus {
  const input = ctx.createGain()
  setParam(input.gain, 1)
  input.connect(destination)

  const extraNodes: AudioNodeLike[] = []
  let wetFilter: BiquadFilterNodeLike | null = null

  if (typeof ctx.createDelay === 'function') {
    try {
      const wetSend = ctx.createGain()
      setParam(wetSend.gain, 0.24)

      wetFilter = ctx.createBiquadFilter()
      wetFilter.type = 'lowpass'
      setParam(wetFilter.frequency, 1280)
      setParam(wetFilter.Q, BUTTERWORTH_Q_DB)
      try {
        wetFilter.frequency.setValueAtTime(1280, ctx.currentTime)
      } catch {
        /* mock fallback */
      }

      // Strictly feedforward stereo bloom: tap 1 (L, 185ms) feeds damped tap 2 (R, +265ms)
      const delayL = ctx.createDelay(1)
      setParam(delayL.delayTime, 0.185)

      const tap2Damp = ctx.createGain()
      setParam(tap2Damp.gain, 0.44)

      const delayR = ctx.createDelay(1)
      setParam(delayR.delayTime, 0.265)

      input.connect(wetSend)
      wetSend.connect(wetFilter)
      wetFilter.connect(delayL)
      delayL.connect(tap2Damp)
      tap2Damp.connect(delayR)

      if (typeof ctx.createStereoPanner === 'function') {
        const panL = ctx.createStereoPanner()
        setParam(panL.pan, -0.45)
        const panR = ctx.createStereoPanner()
        setParam(panR.pan, 0.45)
        delayL.connect(panL)
        delayR.connect(panR)
        panL.connect(destination)
        panR.connect(destination)
        extraNodes.push(panL, panR)
      } else {
        delayL.connect(destination)
        delayR.connect(destination)
      }

      extraNodes.push(wetSend, wetFilter, delayL, tap2Damp, delayR)
    } catch {
      // Dry path already connected cleanly.
    }
  }

  return {
    input,
    setWarmth(cutoffHz, rampSeconds) {
      if (!wetFilter) return
      rampParam(wetFilter.frequency, clamp(cutoffHz, 420, 2600), Math.max(0.08, rampSeconds), ctx.currentTime)
    },
    dispose() {
      safeDisconnect(input)
      for (const n of extraNodes) safeDisconnect(n)
    },
  }
}

function playQuantizedNote(
  ctx: AudioContextLike,
  destination: AudioNodeLike,
  note: QuantizedNote,
  vol: number,
): void {
  if (activeCueVoices >= MAX_ACTIVE_CUE_VOICES) return
  activeCueVoices += 1
  try {
    playTonalVoice(ctx, destination, {
      freq: note.freq,
      endFreq: note.endFreq,
      delay: note.delay,
      attack: note.attack,
      decay: note.decay,
      gain: note.gain * vol,
      cutoff: note.cutoff,
      overtone: note.overtoneGain,
      strikePartial: ATTACK_PARTIAL,
      strikeSeconds: ATTACK_PARTIAL_S,
      pan: note.pan,
      skipNearZeroPan: true,
      onCleanup: () => {
        activeCueVoices = Math.max(0, activeCueVoices - 1)
      },
    })
  } catch {
    activeCueVoices = Math.max(0, activeCueVoices - 1)
  }
}

export function playHarmonicCue(
  ctx: AudioContextLike,
  destination: AudioNodeLike,
  name: CueName,
  volume = 1,
  keyId: HarmonicKeyId = DEFAULT_HARMONIC_KEY,
  stepIndex = 0,
  darkness = 0,
  overMusic = false,
): void {
  const vol = clamp(volume, 0, 1)
  if (vol <= 0.001) return
  const notes = resolveGameNotes(name, keyId, stepIndex, darkness, overMusic)
  for (const note of notes) {
    playQuantizedNote(ctx, destination, note, vol)
  }
}
