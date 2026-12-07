import { DEFAULT_HARMONIC_KEY, HARMONIC_KEYS, type HarmonicKeyId } from './harmonics'

/**
 * Sound catalogue: pure data. Every sound in Inverna is synthesised in real time
 * on-device (zero audio files, zero cloud), combining shaped 1/f noise beds,
 * multi-voice harmonic pads, generative nocturnal classical piano/strings,
 * phase-locked AM modulation, asymmetric 0.1 Hz breath swells, and scale-locked cues.
 */
export type LayerId = 'rain' | 'waves' | 'fire' | 'wind' | 'brown' | 'pink' | 'white'

export type BandId = 'delta' | 'theta' | 'alpha' | 'gamma'
export type SleepBandId = 'delta' | 'theta' | 'alpha'
export type SoundSceneId = 'rain' | 'classical' | 'fire' | 'waves' | 'delta' | 'wind' | 'reverie'
export type ClassicalMotifStyle = 'nocturne' | 'adagio' | 'reverie'
/** The presets' icons. */
export type PresetIconId =
  | 'rain'
  | 'piano'
  | 'fire'
  | 'waves'
  | 'moon'
  | 'wind'
  | 'feather'
  | 'disc'
  | 'orbit'
  | 'book'
  | 'trees'
  | 'compass'

/** Extra icons for sounds people make. */
export type ExtraIconId = 'leaf' | 'mountain' | 'snow' | 'cloud-moon' | 'star' | 'heart' | 'shell' | 'bed'

/**
 * Every sound's icon, the same in the app, on the Sounds tab, on the lock
 * screen and in the Dynamic Island (each has its own artwork, drawn from the
 * same shapes by scripts/tab-sound-icons.cjs). `mix` is Your mix, a sound
 * made in the Composer and not saved: always the Composer's own icon, never a
 * guess from what's in it.
 */
export type SoundIconId = PresetIconId | ExtraIconId | 'mix'

/** The icons offered when saving a sound of your own. */
export const CUSTOM_ICONS: readonly SoundIconId[] = [
  'moon',
  'cloud-moon',
  'star',
  'rain',
  'waves',
  'shell',
  'wind',
  'snow',
  'fire',
  'trees',
  'leaf',
  'mountain',
  'feather',
  'piano',
  'heart',
  'bed',
]

/** A sound someone made in the Mix studio and saved. Kept on the device. */
export interface CustomSound {
  id: string
  name: string
  /** Optional few words under the name. */
  hint: string
  icon: SoundIconId
  mix: Mix
  createdAt: number
}

export function isCustomSound(v: unknown): v is CustomSound {
  if (typeof v !== 'object' || v === null) return false
  const c = v as Record<string, unknown>
  return (
    typeof c.id === 'string' &&
    typeof c.name === 'string' &&
    typeof c.hint === 'string' &&
    CUSTOM_ICONS.includes(c.icon as SoundIconId) &&
    isMix(c.mix) &&
    num(c.createdAt)
  )
}

export interface LayerMeta {
  id: LayerId
  name: string
  short: string
  hint: string
}

export interface BandMeta {
  id: SleepBandId
  name: string
  /** Target modulation frequency in Hz. */
  hz: number
  hint: string
}

export const LAYERS: readonly LayerMeta[] = [
  { id: 'rain', name: 'Rain', short: 'Rain', hint: 'Steady rain on a roof' },
  { id: 'waves', name: 'Waves', short: 'Waves', hint: 'Slow surf, long breaths' },
  { id: 'fire', name: 'Hearth', short: 'Fire', hint: 'Low fire, warm embers' },
  { id: 'wind', name: 'Wind', short: 'Wind', hint: 'Soft night wind' },
  { id: 'brown', name: 'Brown noise', short: 'Brown', hint: 'Deep, soft rumble' },
  { id: 'pink', name: 'Pink noise', short: 'Pink', hint: 'Soft, warm hush' },
  { id: 'white', name: 'White noise', short: 'White', hint: 'Soft, even static' },
]

export const BANDS: readonly BandMeta[] = [
  { id: 'delta', name: 'Delta', hz: 2, hint: 'Slowest pulse, for deep sleep' },
  { id: 'theta', name: 'Theta', hz: 5, hint: 'Slow pulse, for drifting off' },
  { id: 'alpha', name: 'Alpha', hz: 8.5, hint: 'Gentle pulse, for relaxing' },
]

/** A band's pulse rate in Hz (0 if unknown). */
export function bandHz(band: BandId): number {
  return BANDS.find((b) => b.id === band)?.hz ?? 0
}

export function normalizeBand(band: BandId | null | undefined): SleepBandId | null {
  if (band === 'delta' || band === 'theta' || band === 'alpha') return band
  return null
}

export interface Mix {
  /** Gain per texture/noise layer, 0..1. Missing = off. */
  layers: Partial<Record<LayerId, number>>
  /** Multi-voice harmonic pad gain, 0..1 (synthesised in `harmonicKey`). */
  padGain?: number
  /** Musical scale locking harmonic pad, carrier tone, and game cues. */
  harmonicKey?: HarmonicKeyId
  /** Optional generative classical felt-piano / chamber motif layer. */
  classicalMotif?: ClassicalMotifStyle | null
  /** Base modulation band (drives speaker-safe AM + headphone binaural). */
  band: BandId | null
  /** Gain/presence of neural modulation & binaural pair, 0..1. */
  bandGain: number
  /** Carrier tone in Hz (left ear; right = carrier + modHz). */
  carrier: number
  /** Subtle asymmetric 0.1 Hz breath-paced filter/gain swell. */
  breathPacing?: boolean
  /** Slow stereo rocking width 0..1 for the harmonic field. */
  spatialMotion?: number
}

const LAYER_IDS: readonly string[] = ['rain', 'waves', 'fire', 'wind', 'brown', 'pink', 'white'] satisfies LayerId[]
const BAND_IDS: readonly string[] = ['delta', 'theta', 'alpha', 'gamma'] satisfies BandId[]
const MOTIFS: readonly string[] = ['nocturne', 'adagio', 'reverie'] satisfies ClassicalMotifStyle[]
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v)

/** A saved mix the sound engine can play as it is. */
export function isMix(v: unknown): v is Mix {
  if (typeof v !== 'object' || v === null) return false
  const m = v as Record<string, unknown>
  const layers = m.layers
  if (typeof layers !== 'object' || layers === null || Array.isArray(layers)) return false
  for (const [id, gain] of Object.entries(layers)) if (!LAYER_IDS.includes(id) || !num(gain)) return false
  return (
    (m.band === null || BAND_IDS.includes(m.band as string)) &&
    num(m.bandGain) &&
    num(m.carrier) &&
    (m.padGain === undefined || num(m.padGain)) &&
    (m.harmonicKey === undefined || (typeof m.harmonicKey === 'string' && Object.hasOwn(HARMONIC_KEYS, m.harmonicKey))) &&
    (m.classicalMotif === undefined || m.classicalMotif === null || MOTIFS.includes(m.classicalMotif as string)) &&
    (m.breathPacing === undefined || typeof m.breathPacing === 'boolean') &&
    (m.spatialMotion === undefined || num(m.spatialMotion))
  )
}

export const SILENT_MIX: Mix = {
  layers: {},
  padGain: 0,
  harmonicKey: DEFAULT_HARMONIC_KEY,
  classicalMotif: null,
  band: null,
  bandGain: 0.35,
  carrier: 146.83,
  breathPacing: false,
  spatialMotion: 0,
}

export interface Preset {
  id: string
  name: string
  /** Consistent, evocative sensory subtitle (never technical jargon, never truncates). */
  hint: string
  /** Page index in the horizontal Sounds browser: 0 = Core Night (6), 1 = Reverie (6). */
  page: 0 | 1
  /** Visual backdrop & Dynamic Island artwork family. */
  scene: SoundSceneId
  /** Bespoke icon for cards & onboarding. */
  icon: SoundIconId
  /** Musical scale for pad, classical motifs & game cues. */
  harmonicKey: HarmonicKeyId
  /** 60-minute Iso-descent modulation targets in Hz: [Unwind, Drift, Still]. */
  descentRange: readonly [number, number, number]
  mix: Mix
}

export const DEFAULT_PRESET_ID = 'theta-rain'

export const PRESET_PAGES = [
  { id: 0 as const, label: 'Night' },
  { id: 1 as const, label: 'Reverie' },
] as const

const preset = (
  id: string,
  name: string,
  hint: string,
  page: 0 | 1,
  scene: SoundSceneId,
  icon: PresetIconId,
  harmonicKey: HarmonicKeyId,
  descentRange: readonly [number, number, number],
  layers: Partial<Record<LayerId, number>>,
  padGain: number,
  band: BandId,
  bandGain: number,
  carrier: number,
  spatialMotion: number,
  classicalMotif: Mix['classicalMotif'] = null,
): Preset => ({
  id,
  name,
  hint,
  page,
  scene,
  icon,
  harmonicKey,
  descentRange,
  mix: { layers, padGain, harmonicKey, classicalMotif, band, bandGain, carrier, breathPacing: true, spatialMotion },
})

export const PRESETS: readonly Preset[] = [
  // Page 0: Core Night
  preset('theta-rain', 'Theta rain', 'Rain & quiet chords', 0, 'rain', 'rain', 'd-dorian', [7.6, 5.0, 2.4], { rain: 0.56, pink: 0.16 }, 0.64, 'theta', 0.46, 146.83, 0.36),
  preset('nocturne', 'Nocturne', 'Slow piano & strings', 0, 'classical', 'piano', 'e-min-classical', [7.4, 4.8, 2.4], { pink: 0.14, rain: 0.14 }, 0.58, 'theta', 0.36, 164.81, 0.32, 'nocturne'),
  preset('hearth', 'Hearth & drift', 'Low fire & warm cello', 0, 'fire', 'fire', 'f-lydian', [6.8, 4.5, 2.2], { fire: 0.76, brown: 0.06 }, 0.54, 'theta', 0.4, 174.61, 0.26),
  preset('low-tide', 'Lunar tide', 'Surf & glass chimes', 0, 'waves', 'waves', 'c-maj9', [8.4, 5.2, 2.6], { waves: 0.68, wind: 0.15 }, 0.58, 'alpha', 0.42, 130.81, 0.46),
  preset('deep-drift', 'Deep delta', 'Dark hum & slow pulse', 0, 'delta', 'moon', 'g-min9', [4.6, 2.5, 1.5], { brown: 0.54, pink: 0.22 }, 0.6, 'delta', 0.52, 146.83, 0.5),
  preset('still-horizon', 'Still horizon', 'Night wind & soft harp', 0, 'wind', 'wind', 'a-min9', [8.0, 5.0, 2.4], { wind: 0.64, pink: 0.1 }, 0.62, 'theta', 0.38, 164.81, 0.44),
  // Page 1: Reverie & Dusk
  preset('ink-reverie', 'Ink reverie', 'Rain & gentle keys', 1, 'reverie', 'feather', 'd-dorian', [9.0, 6.2, 3.0], { rain: 0.3, pink: 0.18 }, 0.62, 'alpha', 0.44, 146.83, 0.42, 'reverie'),
  preset('adagio-dusk', 'Adagio dusk', 'Chamber strings & hush', 1, 'classical', 'disc', 'f-lydian', [7.0, 4.6, 2.2], { pink: 0.16, wind: 0.12 }, 0.7, 'theta', 0.36, 174.61, 0.38, 'adagio'),
  preset('starfield', 'Starfield', 'Deep hum & slow orbit', 1, 'delta', 'orbit', 'g-min9', [5.0, 2.8, 1.6], { brown: 0.44, wind: 0.18 }, 0.68, 'delta', 0.48, 146.83, 0.56),
  preset('amber-study', 'Amber study', 'Hearth & muted keys', 1, 'fire', 'book', 'e-min-classical', [8.4, 5.6, 2.8], { fire: 0.56, brown: 0.08 }, 0.48, 'alpha', 0.34, 164.81, 0.28, 'nocturne'),
  preset('mist-pine', 'Mist & pine', 'Forest air & soft rain', 1, 'wind', 'trees', 'a-min9', [7.6, 4.8, 2.4], { wind: 0.48, rain: 0.38 }, 0.46, 'theta', 0.36, 164.81, 0.4),
  preset('midnight-cove', 'Midnight cove', 'Deep tide & dark surf', 1, 'waves', 'compass', 'c-maj9', [5.4, 3.0, 1.7], { waves: 0.62, brown: 0.16 }, 0.52, 'delta', 0.44, 130.81, 0.48),
]

export function presetById(id: string | null | undefined): Preset | undefined {
  if (!id) return undefined
  return PRESETS.find((p) => p.id === id)
}

export function isSilent(mix: Mix): boolean {
  const hasPad = (mix.padGain ?? 0) > 0.005
  const hasBand = Boolean(normalizeBand(mix.band)) && mix.bandGain > 0.005
  const hasLayer = Object.values(mix.layers).some((g) => (g ?? 0) > 0.005)
  const hasClassical = Boolean(mix.classicalMotif)
  return !hasPad && !hasBand && !hasLayer && !hasClassical
}
