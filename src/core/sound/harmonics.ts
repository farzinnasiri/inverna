import { clamp01 } from '../math'
import type { CueName } from './engine'

/**
 * Curated nocturnal harmonic moods & scales.
 * Every soundscape locks its harmonic pad, binaural carrier, classical motifs,
 * and interactive game cues to the exact same musical scale so playing a puzzle
 * literally becomes playing the sleep soundtrack.
 */
export type HarmonicKeyId =
  | 'd-dorian'
  | 'e-min-classical'
  | 'f-lydian'
  | 'c-maj9'
  | 'g-min9'
  | 'a-min9'

export type CueTimbre = 'felt' | 'warm-bell' | 'glass' | 'velvet' | 'harp'

export interface HarmonicKeyMeta {
  id: HarmonicKeyId
  /** Technical musical scale name (kept for internal reference / subtle display). */
  label: string
  mood: string
  /** Primary harmonic anchor in Hz (also ideal binaural carrier). */
  rootHz: number
  /** 4-voice open voicing (root, fifth, seventh/third, ninth) for the ambient pad. */
  padHz: readonly [number, number, number, number]
  /** 6-note modal/pentatonic scale for generative game cues & classical motifs. */
  scaleHz: readonly [number, number, number, number, number, number]
  timbre: CueTimbre
}

export const DEFAULT_HARMONIC_KEY: HarmonicKeyId = 'd-dorian'

export const HARMONIC_KEYS: Record<HarmonicKeyId, HarmonicKeyMeta> = {
  'd-dorian': {
    id: 'd-dorian',
    label: 'D Dorian',
    mood: 'Contemplative rain warmth',
    rootHz: 146.83, // D3
    padHz: [146.83, 220.0, 261.63, 329.63], // D3, A3, C4, E4 (Dm9)
    scaleHz: [293.66, 349.23, 392.0, 440.0, 523.25, 587.33], // D4 F4 G4 A4 C5 D5
    timbre: 'felt',
  },
  'e-min-classical': {
    id: 'e-min-classical',
    label: 'E Minor',
    mood: 'Satie & Chopin twilight piano',
    rootHz: 164.81, // E3
    padHz: [164.81, 246.94, 293.66, 369.99], // E3, B3, D4, F#4 (Em9)
    scaleHz: [246.94, 293.66, 329.63, 369.99, 392.0, 493.88], // B3 D4 E4 F#4 G4 B4
    timbre: 'felt',
  },
  'f-lydian': {
    id: 'f-lydian',
    label: 'F Lydian',
    mood: 'Glowing hearth resonance',
    rootHz: 174.61, // F3
    padHz: [174.61, 261.63, 329.63, 392.0], // F3, C4, E4, G4 (Fmaj9)
    scaleHz: [349.23, 392.0, 440.0, 523.25, 587.33, 659.25], // F4 G4 A4 C5 D5 E5
    timbre: 'warm-bell',
  },
  'c-maj9': {
    id: 'c-maj9',
    label: 'C Major 9',
    mood: 'Open lunar horizon',
    rootHz: 130.81, // C3
    padHz: [130.81, 196.0, 246.94, 293.66], // C3, G3, B3, D4 (Cmaj9)
    scaleHz: [261.63, 293.66, 329.63, 392.0, 440.0, 493.88], // C4 D4 E4 G4 A4 B4
    timbre: 'glass',
  },
  'g-min9': {
    id: 'g-min9',
    label: 'G Minor 9',
    mood: 'Velvet deep-sleep floor',
    rootHz: 146.83, // D3
    padHz: [98.0, 146.83, 174.61, 220.0], // G2, D3, F3, A3 (Gm9)
    scaleHz: [196.0, 233.08, 261.63, 293.66, 349.23, 392.0], // G3 Bb3 C4 D4 F4 G4
    timbre: 'velvet',
  },
  'a-min9': {
    id: 'a-min9',
    label: 'A Minor 9',
    mood: 'Weightless twilight air',
    rootHz: 164.81, // E3
    padHz: [110.0, 164.81, 196.0, 246.94], // A2, E3, G3, B3 (Am9)
    scaleHz: [220.0, 261.63, 293.66, 329.63, 392.0, 440.0], // A3 C4 D4 E4 G4 A4
    timbre: 'harp',
  },
}

export function harmonicKeyMeta(id: HarmonicKeyId | null | undefined): HarmonicKeyMeta {
  if (id && Object.hasOwn(HARMONIC_KEYS, id)) return HARMONIC_KEYS[id]
  return HARMONIC_KEYS[DEFAULT_HARMONIC_KEY]
}

export interface QuantizedNote {
  freq: number
  endFreq?: number
  delay: number
  attack: number
  decay: number
  gain: number
  cutoff: number
  overtoneGain: number
  /** Gentle stereo placement -0.5..0.5 */
  pan: number
}

const MOTIF = [0, 2, 1, 3, 2, 4, 3, 5, 4, 2, 3, 1] as const
/** Opening tune during onboarding: rises gently in the rain's key before resolving home. */
const OPENING_TUNE = [0, 2, 3, 4] as const
/**
 * A move's sound (tap, place, clear, chime, undo, drop) is brighter than the
 * slow phrases (exhale, resolve): through a phone's speaker a soft tone
 * filtered near 1 kHz came out muffled, and a move has to be heard. Its
 * filter opens to about 2.2 kHz and closes to about 1.5 kHz at the darkest.
 */
const MOVE_BRIGHTNESS = 1.76
const MOVE_DARKENING = 0.32
const PHRASE_DARKENING = 0.44

/**
 * Game cues over a sound that's playing. The sound's own melody (the classical
 * motif) plays this same scale in this same octave, and a tap used to walk a
 * little tune of its own, so every move added a stray note against the music.
 * Over music, cues sit an octave above it and quieter, like chimes over the
 * room, and a plain turn ticks on the root or the fifth instead of a tune.
 */
const OVER_MUSIC_GAIN = 0.75
const TAP_OVER_MUSIC = [0, 3] as const

export function resolveGameNotes(
  cue: CueName,
  keyId: HarmonicKeyId = DEFAULT_HARMONIC_KEY,
  stepIndex = 0,
  darkness = 0,
  overMusic = false,
): QuantizedNote[] {
  const notes = gameNotes(cue, keyId, overMusic && cue === 'tap' ? TAP_OVER_MUSIC[Math.abs(Math.floor(stepIndex)) % 2]! : null, stepIndex, darkness)
  if (!overMusic || cue === 'exhale' || cue === 'drop' || cue === 'resolve') return notes
  return notes.map((n) => ({
    ...n,
    freq: n.freq * 2,
    ...(n.endFreq ? { endFreq: n.endFreq * 2 } : {}),
    gain: n.gain * OVER_MUSIC_GAIN,
  }))
}

function gameNotes(
  cue: CueName,
  keyId: HarmonicKeyId,
  fixedDegree: number | null,
  stepIndex: number,
  darkness: number,
): QuantizedNote[] {
  const key = harmonicKeyMeta(keyId)
  const scale = key.scaleHz
  const d = clamp01(darkness)
  const idx = Math.abs(Math.floor(stepIndex)) % MOTIF.length
  const deg = fixedDegree ?? MOTIF[idx]!

  const phrase = cue === 'exhale' || cue === 'resolve'
  const cutoffScale = phrase ? 1 - d * PHRASE_DARKENING : MOVE_BRIGHTNESS * (1 - d * MOVE_DARKENING)
  const velScale = 1 - d * 0.24
  const overtoneScale = (key.timbre === 'glass' ? 0.22 : key.timbre === 'velvet' ? 0.08 : 0.14) * (1 - d * 0.4)
  const panShift = ((deg - 2.5) / 5) * 0.42

  const note = (
    freq: number,
    delay: number,
    attack: number,
    decay: number,
    gain: number,
    cutoff: number,
    overtone: number,
    pan: number,
    endFreq?: number,
  ): QuantizedNote => ({
    freq,
    ...(endFreq !== undefined ? { endFreq } : {}),
    delay,
    attack,
    decay,
    gain: gain * velScale,
    cutoff: cutoff * cutoffScale,
    overtoneGain: overtoneScale * overtone,
    pan,
  })

  switch (cue) {
    case 'tap': {
      const f = scale[deg]!
      return [note(f, 0, 0.005 + d * 0.004, 0.11 + d * 0.03, 0.082, 1250, 1, panShift, f * 0.992)]
    }
    case 'place': {
      const rootIdx = deg % 4
      const fifthIdx = Math.min(5, rootIdx + 2)
      return [
        note(scale[rootIdx]!, 0, 0.007 + d * 0.004, 0.18 + d * 0.04, 0.098, 1280, 1.05, panShift * 0.7),
        note(scale[fifthIdx]!, 0.014, 0.008 + d * 0.004, 0.15, 0.042, 1180, 0.5, -panShift * 0.5),
      ]
    }
    case 'clear': {
      const base = deg % 3
      return [
        note(scale[base]!, 0, 0.007 + d * 0.003, 0.24, 0.092, 1450, 1, -0.18),
        note(scale[base + 2]!, 0.068, 0.008 + d * 0.003, 0.32, 0.102, 1580, 1.1, 0.18),
      ]
    }
    case 'chime':
      return [
        note(scale[0]!, 0, 0.012, 0.62, 0.095, 1550, 1, -0.22),
        note(scale[3]!, 0.115, 0.014, 0.78, 0.1, 1650, 1.1, 0.04),
        note(scale[5]!, 0.23, 0.016, 0.92, 0.068, 1500, 0.6, 0.24),
      ]
    case 'exhale':
      return [
        note(scale[0]! / 2, 0, 0.22, 2.8, 0.07, 820, 0.4, 0),
        ...[0, 2, 3, 5].map((r, n) =>
          note(scale[r]!, 0.06 + n * 0.13, 0.03 + n * 0.006, 1.9 + n * 0.25, 0.064 - n * 0.006, 1380 + n * 60, 0.9 - n * 0.1, (n % 2 === 0 ? -1 : 1) * (0.12 + n * 0.06)),
        ),
        note(scale[0]! * 2, 0.66, 0.05, 2.6, 0.032, 2200, 0.5, 0.05),
      ]
    case 'drop': {
      const tuneDeg = OPENING_TUNE[Math.abs(Math.floor(stepIndex)) % OPENING_TUNE.length]!
      const f = scale[tuneDeg]!
      return [
        note(f, 0, 0.014, 1.35, 0.088, 1320, 0.9, (tuneDeg - 2) * 0.1),
        note(f * 2, 0.055, 0.004, 0.28, 0.026, 2100, 0.4, -(tuneDeg - 2) * 0.12),
      ]
    }
    case 'resolve':
      return [
        note(scale[0]! / 2, 0, 0.08, 2.6, 0.068, 780, 0.35, 0),
        note(scale[5]!, 0.04, 0.014, 1.5, 0.064, 1480, 0.8, -0.16),
        note(scale[3]!, 0.18, 0.016, 1.8, 0.072, 1380, 0.7, 0.14),
        note(scale[0]!, 0.34, 0.018, 2.4, 0.086, 1240, 0.6, 0),
      ]
    case 'undo':
      return [
        note(scale[2]!, 0, 0.006, 0.11, 0.072, 1020, 0.7, 0.1),
        note(scale[0]!, 0.058, 0.006, 0.16, 0.078, 920, 0.6, -0.1),
      ]
  }
}
