import { describe, expect, it } from 'vitest'
import { CUSTOM_ICONS, isMix, PRESETS } from './catalog'
import {
  baseMix,
  isSilentSound,
  NATURE,
  sameSound,
  simpleFromBase,
  simpleMix,
  simpleSoundIcon,
  simpleSoundIcons,
  simpleSoundName,
  type Level,
  type SimpleSound,
} from './simpleSound'

const quiet: SimpleSound = { nature: { rain: 0, waves: 0, fire: 0, wind: 0 }, hum: 0, music: 0 }
const make = (patch: Partial<SimpleSound['nature']>, hum: Level = 0, music: Level = 0): SimpleSound => ({
  nature: { ...quiet.nature, ...patch },
  hum,
  music,
})

/** Every choice the pages allow: 4^4 levels × hum × music. */
function everyChoice(): SimpleSound[] {
  const out: SimpleSound[] = []
  const levels: Level[] = [0, 1, 2, 3]
  for (const rain of levels)
    for (const waves of levels)
      for (const fire of levels)
        for (const wind of levels) for (const hum of levels) for (const music of levels) out.push({ nature: { rain, waves, fire, wind }, hum, music })
  return out
}

describe('onboarding sound', () => {
  it('every choice on every base makes a mix the engine can play and save', () => {
    const sample = everyChoice().filter((_, i) => i % 29 === 0)
    const icons = new Set<string>(CUSTOM_ICONS)
    for (const p of PRESETS) {
      for (const s of sample) {
        if (!isMix(simpleMix(p.mix, s))) throw new Error(`invalid mix for ${p.id}`)
        if (!icons.has(simpleSoundIcon(p.mix, s))) throw new Error(`invalid icon for ${p.id}`)
      }
    }
    expect(sample.length).toBeGreaterThan(100)
  })

  // The sound comes from their answers: the choices are only how much of each.
  it('keeps the matched sound’s pulse, key, kind of hum and music', () => {
    const deep = baseMix('deep-drift')
    const mix = simpleMix(deep, make({ waves: 2 }, 3, 2))
    expect(mix.band).toBe(deep.band)
    expect(mix.harmonicKey).toBe(deep.harmonicKey)
    expect(mix.carrier).toBe(deep.carrier)
    // Its brown and pink, in its own proportion.
    expect(mix.layers.brown! / mix.layers.pink!).toBeCloseTo(deep.layers.brown! / deep.layers.pink!, 1)
    // A base with piano keeps its piano while there's music, and drops it with none.
    const piano = baseMix('nocturne')
    expect(simpleMix(piano, make({ rain: 1 }, 0, 2)).classicalMotif).toBe('nocturne')
    expect(simpleMix(piano, make({ rain: 1 }, 0, 0)).classicalMotif).toBe(null)
    expect(simpleMix(piano, make({ rain: 1 }, 0, 0)).padGain).toBe(0)
    // More is louder.
    expect(simpleMix(deep, make({ rain: 1 }, 1)).layers.brown!).toBeLessThan(simpleMix(deep, make({ rain: 1 }, 3)).layers.brown!)
  })

  it('starts from the matched sound, close to it, with all four sounds of nature on', () => {
    for (const p of PRESETS) {
      const s = simpleFromBase(p.mix)
      expect(NATURE.every((n) => s.nature[n] > 0)).toBe(true)
      const mix = simpleMix(p.mix, s)
      for (const n of NATURE) expect(Math.abs((mix.layers[n] ?? 0) - (p.mix.layers[n] ?? 0))).toBeLessThan(0.32)
    }
    expect(simpleFromBase(baseMix('theta-rain'))).toEqual(make({ rain: 2, waves: 1, fire: 1, wind: 1 }, 2, 3))
    expect(sameSound(simpleFromBase(baseMix('hearth')), simpleFromBase(baseMix('hearth')))).toBe(true)
  })

  it('names every choice in two words, never a built-in sound’s name or a doubled word', () => {
    const taken = new Set(PRESETS.map((p) => p.name.toLowerCase()))
    const names = new Set<string>()
    const base = baseMix('theta-rain')
    for (const s of everyChoice()) {
      if (isSilentSound(s)) continue
      const name = simpleSoundName(base, s)
      const [a, b, ...rest] = name.split(' ')
      if (rest.length !== 0 || a?.toLowerCase() === b || taken.has(name.toLowerCase())) {
        throw new Error(`bad generated sound name: "${name}"`)
      }
      names.add(name)
    }
    // Enough names that two people's sounds rarely share one.
    expect(names.size).toBeGreaterThan(150)
  })

  it('gives the same choices the same name, and says what leads', () => {
    const base = baseMix('low-tide')
    const s = make({ waves: 3 }, 0, 2)
    expect(simpleSoundName(base, s)).toBe(simpleSoundName(base, { ...s, nature: { ...s.nature } }))
    expect(['harbour', 'shore', 'bay', 'pier', 'cove', 'coast']).toContain(simpleSoundName(base, s).split(' ')[1])
  })

  it('gives a sound one of the icons that fit it, by seed, not always rain', () => {
    const base = PRESETS[0]!.mix
    // A tie between rain and waves: both kinds of icon can come up.
    const tie = make({ rain: 2, waves: 2 })
    const fits = simpleSoundIcons(base, tie)
    expect(fits).toEqual(expect.arrayContaining(['rain', 'waves']))
    const seen = new Set(Array.from({ length: 40 }, (_, i) => simpleSoundIcon(base, tie, 1_765_000_000_000 + i * 997)))
    expect(seen.size).toBeGreaterThan(2)
    for (const icon of seen) expect(fits).toContain(icon)
    // The same seed, the same icon.
    expect(simpleSoundIcon(base, tie, 42)).toBe(simpleSoundIcon(base, tie, 42))
    // Fire alone never gets rain's icons; nothing at all is the moon.
    expect(simpleSoundIcons(base, make({ fire: 3, rain: 1 }))).toEqual(['fire', 'heart'])
    expect(simpleSoundIcons(base, quiet)).toEqual(['moon'])
  })
})
