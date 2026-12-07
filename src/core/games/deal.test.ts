import { describe, expect, it } from 'vitest'
import { createCascade } from './cascade/engine'
import { createChime } from './chime/engine'
import { createDim } from './dim/engine'
import { createDrift } from './drift/engine'
import { createHue } from './hue/engine'
import { createKindle } from './kindle/engine'
import { createKumiko } from './kumiko/engine'
import { createLanterns } from './lanterns/engine'
import { createNine } from './nine/engine'
import { createPond } from './pond/engine'
import { createRally } from './rally/engine'
import { createSettle } from './settle/engine'
import { createThread } from './thread/engine'
import { createWeave } from './weave/engine'

/**
 * Every game (all 14) deals deterministically from its seed alone.
 */
const DEALS: [string, (seed: number) => unknown][] = [
  ['cascade', (seed) => createCascade({ seed, calm: 0.2 })],
  ['chime', (seed) => createChime({ seed, calm: 0.2 })],
  ['dim', (seed) => createDim({ seed, calm: 0.2 })],
  ['drift', (seed) => createDrift({ seed, calm: 0.2 })],
  ['hue', (seed) => createHue({ seed, calm: 0.2 })],
  ['kindle', (seed) => createKindle({ seed, calm: 0.2 })],
  ['kumiko', (seed) => createKumiko({ seed, calm: 0.2 })],
  ['lanterns', (seed) => createLanterns({ seed, windDown: 0.2 })],
  ['nine', (seed) => createNine({ seed, calm: 0.2 })],
  ['pond', (seed) => createPond({ seed, calm: 0.2, aspect: 1.6 })],
  ['rally', (seed) => createRally({ seed, calm: 0.2 })],
  ['settle', (seed) => createSettle({ seed, calm: 0.2 })],
  ['thread', (seed) => createThread({ seed, calm: 0.2 })],
  ['weave', (seed) => createWeave({ seed, calm: 0.2 })],
]

describe('dealing from a seed (all 14 games)', () => {
  it('same seed deals identical board and another seed deals another', () => {
    for (const [game, deal] of DEALS) {
      expect(deal(12345), game).toEqual(deal(12345))
      expect(deal(12345), game).not.toEqual(deal(54321))
    }
  })
})
