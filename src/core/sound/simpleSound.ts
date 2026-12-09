import { PRESETS, presetById, type LayerId, type Mix, type SoundIconId } from './catalog'

/**
 * Onboarding's sound, made in a few taps instead of the Composer. The sound
 * itself comes from their answers: the preset Inverna matched them is the
 * base, with its kind of hum, its chords or piano, its pulse and its key.
 * What they choose is only how much: each sound of nature off or low, medium
 * or high, then how much hum under it and how much music. The details (which
 * noise, which chords, the pulse) stay the Composer's. Pure: no React, no audio.
 */

export const NATURE = ['rain', 'waves', 'fire', 'wind'] as const
export type NatureId = (typeof NATURE)[number]
/** 0 is off; 1–3 is low, medium, high. */
export type Level = 0 | 1 | 2 | 3

export interface SimpleSound {
  nature: Record<NatureId, Level>
  /** How much of the base's hum (its noise layers) is under it. */
  hum: Level
  /** How much of the base's music (its chords, and its piano if it has one). */
  music: Level
}

/** A sound of nature's gain at each level (off, low, medium, high). */
const LEVEL_GAIN = [0, 0.3, 0.5, 0.7] as const
/** The hum all together at each level, shared out as the base shares it. */
const HUM_GAIN = [0, 0.1, 0.18, 0.28] as const
/** The chords' gain at each level. */
const MUSIC_GAIN = [0, 0.4, 0.55, 0.7] as const
const NOISE: readonly LayerId[] = ['brown', 'pink', 'white']

/** The base: the matched preset's mix (rain if the id is unknown). */
export function baseMix(presetId: string): Mix {
  return presetById(presetId)?.mix ?? PRESETS[0]!.mix
}

/** What leads: the loudest sound of nature (the first of a tie), or null with none on. */
export function leading(s: SimpleSound): NatureId | null {
  let best: NatureId | null = null
  for (const id of NATURE) if (s.nature[id] > 0 && (best === null || s.nature[id] > s.nature[best])) best = id
  return best
}

/** The loudest after the lead, or null. */
function second(s: SimpleSound, lead: NatureId | null): NatureId | null {
  let best: NatureId | null = null
  for (const id of NATURE) if (id !== lead && s.nature[id] > 0 && (best === null || s.nature[id] > s.nature[best])) best = id
  return best
}

export function hasNature(s: SimpleSound): boolean {
  return leading(s) !== null
}

export function isSilentSound(s: SimpleSound): boolean {
  return !hasNature(s) && s.hum === 0 && s.music === 0
}

/** The base's hum as shares of one: its own noise colours, or a soft pink hum if it has none. */
function humShares(base: Mix): Partial<Record<LayerId, number>> {
  const total = NOISE.reduce((sum, id) => sum + (base.layers[id] ?? 0), 0)
  if (total < 0.02) return { pink: 1 }
  return Object.fromEntries(NOISE.filter((id) => (base.layers[id] ?? 0) > 0).map((id) => [id, (base.layers[id] ?? 0) / total]))
}

/** Their sound: the base's pulse, key and kind of hum and music, at the amounts they chose. */
export function simpleMix(base: Mix, s: SimpleSound): Mix {
  const layers: Partial<Record<LayerId, number>> = {}
  for (const id of NATURE) if (s.nature[id] > 0) layers[id] = LEVEL_GAIN[s.nature[id]]
  if (s.hum > 0) for (const [id, share] of Object.entries(humShares(base))) layers[id as LayerId] = Math.round(HUM_GAIN[s.hum] * share! * 1000) / 1000
  return {
    ...base,
    layers,
    padGain: MUSIC_GAIN[s.music],
    classicalMotif: s.music > 0 ? (base.classicalMotif ?? null) : null,
  }
}

/** The level nearest a gain on a scale. */
function nearest(scale: readonly number[], gain: number): Level {
  if (gain < scale[1]! / 2) return 0
  let best = 1
  for (let l = 2; l < scale.length; l++) if (Math.abs(scale[l]! - gain) < Math.abs(scale[best]! - gain)) best = l
  return best as Level
}

/** Where they start: the base said in these few choices, with all four sounds of nature on. */
export function simpleFromBase(base: Mix): SimpleSound {
  // All four on, so they hear the whole sound and take away what they don't like: what the matched
  // sound has at its own level (louder), the rest low.
  const nature = Object.fromEntries(NATURE.map((n) => [n, Math.max(1, nearest(LEVEL_GAIN, base.layers[n] ?? 0))])) as Record<NatureId, Level>
  const hum = nearest(HUM_GAIN, NOISE.reduce((sum, id) => sum + (base.layers[id] ?? 0), 0))
  const music = nearest(MUSIC_GAIN, base.padGain ?? 0)
  return { nature, hum, music }
}

/** The same choices. */
export function sameSound(a: SimpleSound, b: SimpleSound): boolean {
  return a.hum === b.hum && a.music === b.music && NATURE.every((n) => a.nature[n] === b.nature[n])
}

/* ------------------------------------------------------------------ name */

/** The second word: where the sound that leads would be heard. */
const PLACES: Record<NatureId | 'hum' | 'music', readonly string[]> = {
  rain: ['window', 'porch', 'garden', 'attic', 'cottage', 'lane'],
  waves: ['harbour', 'shore', 'bay', 'pier', 'cove', 'coast'],
  fire: ['hearth', 'cabin', 'lodge', 'study', 'fireside', 'embers'],
  wind: ['ridge', 'pines', 'valley', 'meadow', 'hills', 'field'],
  hum: ['drift', 'cloud', 'night', 'haze', 'dusk', 'dream'],
  music: ['keys', 'waltz', 'lullaby', 'prelude', 'song', 'notes'],
}

/**
 * The first word: what's with it. A second sound of nature says itself;
 * otherwise the music, the hum, or how full it is. Words of the night that
 * sit well before any of the places ("Moonlit porch", "Midnight harbour").
 */
const MOODS: Record<NatureId | 'deep' | 'soft' | 'chords' | 'piano' | 'light' | 'full', readonly string[]> = {
  rain: ['rainy', 'misty', 'grey'],
  waves: ['salt', 'tidal', 'sea'],
  fire: ['warm', 'amber', 'glowing'],
  wind: ['windy', 'breezy', 'wild'],
  deep: ['deep', 'slow', 'velvet'],
  soft: ['soft', 'hushed', 'sleepy'],
  chords: ['golden', 'mellow', 'dreamy'],
  piano: ['moonlit', 'starlit', 'gentle'],
  light: ['calm', 'sleepy', 'still'],
  full: ['midnight', 'late', 'long'],
}

/** Built-in sounds' names are theirs alone. */
const TAKEN = new Set(PRESETS.map((p) => p.name.toLowerCase()))

/** Small and stable: the same choices always give the same name. */
function hash(s: SimpleSound): number {
  let h = 7
  for (const id of NATURE) h = (h * 31 + s.nature[id]) % 1_000_003
  h = (h * 31 + s.hum) % 1_000_003
  h = (h * 31 + s.music) % 1_000_003
  return h
}

/**
 * A two-word name for what they made, like "Salt harbour" or "Warm window":
 * where it would be heard (from what leads) and what's with it. The same
 * choices on the same base always give the same name; it never repeats a
 * built-in sound's name or a word.
 */
export function simpleSoundName(base: Mix, s: SimpleSound): string {
  const lead = leading(s)
  const other = second(s, lead)
  const h = hash(s)
  const placeList = PLACES[lead ?? (s.music > 0 && s.hum === 0 ? 'music' : 'hum')]
  const total = NATURE.reduce((sum, n) => sum + s.nature[n], 0)
  const humIsDeep = (humShares(base).brown ?? 0) >= 0.5
  const moodList =
    other !== null
      ? MOODS[other]
      : s.music > 0
        ? MOODS[base.classicalMotif ? 'piano' : 'chords']
        : s.hum > 0
          ? MOODS[humIsDeep ? 'deep' : 'soft']
          : MOODS[total >= 3 ? 'full' : 'light']
  for (let k = 0; k < placeList.length * moodList.length; k++) {
    const place = placeList[(h + k) % placeList.length]!
    const mood = moodList[(Math.floor(h / placeList.length) + k) % moodList.length]!
    const name = `${mood[0]!.toUpperCase()}${mood.slice(1)} ${place}`
    if (mood !== place && !TAKEN.has(name.toLowerCase())) return name
  }
  return 'My night'
}

/** Icons that fit each part of a sound (all from CUSTOM_ICONS, so they can be changed later like any other). */
const NATURE_ICONS: Record<NatureId, readonly SoundIconId[]> = {
  rain: ['rain', 'cloud-moon'],
  waves: ['waves', 'shell'],
  fire: ['fire', 'heart'],
  wind: ['wind', 'leaf', 'trees', 'mountain'],
}
const HUM_ICONS: readonly SoundIconId[] = ['moon', 'bed', 'feather']
const CHORD_ICONS: readonly SoundIconId[] = ['star', 'moon']

/**
 * The icons that fit a sound: those of every part at its loudest (two sounds
 * at the same level both count: a tie used to go to rain, as it's listed
 * first), and the piano, chords or noise when they're as loud as that.
 * Nothing at all: the moon.
 */
export function simpleSoundIcons(base: Mix, s: SimpleSound): SoundIconId[] {
  const top = Math.max(...NATURE.map((id) => s.nature[id]), s.hum, s.music)
  if (top === 0) return ['moon']
  const out: SoundIconId[] = []
  for (const id of NATURE) if (s.nature[id] === top) out.push(...NATURE_ICONS[id])
  if (s.music === top) out.push(...(base.classicalMotif ? (['piano'] as const) : CHORD_ICONS))
  if (s.hum === top) out.push(...HUM_ICONS)
  return [...new Set(out)]
}

/**
 * Its icon: one of the icons that fit it (simpleSoundIcons), picked by
 * `seed` (onboarding uses the time they arrived), so the same sound doesn't
 * always get the same icon, and one person's sound keeps the one it got.
 */
export function simpleSoundIcon(base: Mix, s: SimpleSound, seed = 0): SoundIconId {
  const icons = simpleSoundIcons(base, s)
  // A small integer hash (mulberry-style mix) of the seed: neighbouring seeds land far apart.
  let h = Math.floor(Math.abs(seed)) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0
  h = (h ^ (h >>> 16)) >>> 0
  return icons[h % icons.length]!
}
