/**
 * Hand-authored Japanese Kumiko crests woven into the endless tapestry.
 *
 * Each crest is a compact 2–4 row geometric composition on the 5-column grid,
 * guaranteed port-closed in its canonical orientation. Crests containing `twin`
 * crossover tiles (shippō joinery) support multi-way closure: any closed loop
 * resolves calmly, while closing the canonical crest geometry unlocks the
 * crest's kanji seal, antique brass sweep and harmonic discovery chime.
 *
 * Pure TypeScript: no React, no DOM, no randomness.
 */
import { PORT_E, PORT_N, PORT_S, PORT_W, type DuskTone, type TileKind } from './types'

export interface CrestTileSpec {
  r: number
  c: number
  kind: TileKind
  mask: number
  /** Canonical parity for `twin` tiles (0 = N↔E & S↔W, 1 = E↔S & W↔N). */
  parity?: 0 | 1
}

export interface CrestPattern {
  id: string
  name: string
  kanji: string
  tall: number
  tone: DuskTone
  /** True when twin-arc or symmetric tiles permit multiple valid closed topologies. */
  multiway: boolean
  tiles: readonly CrestTileSpec[]
}

const N = PORT_N
const E = PORT_E
const S = PORT_S
const W = PORT_W

const NE = N | E
const ES = E | S
const SW = S | W
const WN = W | N
const NS = N | S
const EW = E | W
const ALL = N | E | S | W

const a = (r: number, c: number, mask: number): CrestTileSpec => ({ r, c, kind: 'arc', mask })
const m = (r: number, c: number, mask: number): CrestTileSpec => ({ r, c, kind: 'miter', mask })
const tw = (r: number, c: number, parity: 0 | 1): CrestTileSpec => ({ r, c, kind: 'twin', mask: ALL, parity })

const crest = (
  id: string,
  name: string,
  kanji: string,
  tall: number,
  tone: DuskTone,
  multiway: boolean,
  tiles: readonly CrestTileSpec[],
): CrestPattern => ({ id, name, kanji, tall, tone, multiway, tiles })

export const VERIFIED_CRESTS: readonly CrestPattern[] = [
  crest('hishi', 'Hishi diamond', '菱', 3, 'ochre', true, [
    m(0, 1, ES), m(0, 2, SW),
    m(1, 0, ES), tw(1, 1, 0), tw(1, 2, 1), m(1, 3, SW),
    m(2, 0, NE), m(2, 1, EW | N), m(2, 2, EW | N), m(2, 3, WN),
  ]),
  crest('shippo', 'Seven treasures', '七宝', 3, 'straw', true, [
    a(0, 1, ES), a(0, 2, SW),
    a(1, 1, NE), tw(1, 2, 1), a(1, 3, SW),
    a(2, 2, NE), a(2, 3, WN),
  ]),
  crest('torii', 'Torii gate', '鳥居', 3, 'clay', false, [
    m(0, 0, ES), a(0, 1, EW), a(0, 2, EW), a(0, 3, EW), m(0, 4, SW),
    a(1, 0, NE), m(1, 1, SW), a(1, 3, ES), a(1, 4, WN),
    a(2, 1, NE), a(2, 2, EW), a(2, 3, WN),
  ]),
  crest('chochin', 'Paper lantern', '提灯', 4, 'ochre', false, [
    m(0, 1, ES), a(0, 2, EW), m(0, 3, SW),
    a(1, 1, NS), a(1, 3, NS),
    a(2, 1, NS), a(2, 3, NS),
    a(3, 1, NE), a(3, 2, EW), a(3, 3, WN),
  ]),
  crest('asanoha', 'Hemp star', '麻の葉', 3, 'sage', true, [
    m(0, 1, ES), m(0, 2, EW | S), m(0, 3, SW),
    m(1, 1, NE | S), tw(1, 2, 0), m(1, 3, WN | S),
    m(2, 1, NE), m(2, 2, EW | N), m(2, 3, WN),
  ]),
  crest('seigaiha', 'Quiet wave', '青海波', 3, 'bone', true, [
    a(0, 0, ES), a(0, 1, SW), a(0, 3, ES), a(0, 4, SW),
    a(1, 0, NE), tw(1, 1, 0), a(1, 2, EW), tw(1, 3, 1), a(1, 4, WN),
    a(2, 1, NE), a(2, 2, EW), a(2, 3, WN),
  ]),
  crest('kikko', 'Tortoise shell', '亀甲', 3, 'stone', true, [
    m(0, 0, ES), m(0, 1, EW), m(0, 2, SW),
    m(1, 0, NE), m(1, 1, EW), tw(1, 2, 0), m(1, 3, EW), m(1, 4, SW),
    m(2, 2, NE), m(2, 3, EW), m(2, 4, WN),
  ]),
  crest('tsuki', 'Crescent moon', '三日月', 3, 'straw', false, [
    a(0, 1, ES), a(0, 2, EW), a(0, 3, SW),
    a(1, 1, NS), a(1, 2, ES), a(1, 3, WN),
    a(2, 1, NE), a(2, 2, WN),
  ]),
  crest('kagome', 'Woven basket', '籠目', 3, 'rosewood', true, [
    m(0, 0, ES), m(0, 1, SW), m(0, 3, ES), m(0, 4, SW),
    m(1, 0, NE), tw(1, 1, 1), m(1, 2, EW), tw(1, 3, 0), m(1, 4, WN),
    m(2, 1, NE), m(2, 2, EW), m(2, 3, WN),
  ]),
  crest('tsuru', 'Folded crane', '鶴', 3, 'bone', false, [
    m(0, 0, ES), m(0, 1, EW), m(0, 2, SW),
    m(1, 0, NE), m(1, 1, SW), a(1, 2, NS), m(1, 3, ES), m(1, 4, SW),
    m(2, 1, NE), m(2, 2, EW | N), m(2, 3, EW | N), m(2, 4, WN),
  ]),
  crest('yagura', 'Watchtower', '櫓', 4, 'clay', true, [
    m(0, 1, ES), m(0, 2, EW | S), m(0, 3, SW),
    a(1, 1, NE | S), tw(1, 2, 0), a(1, 3, WN | S),
    a(2, 1, NE | S), tw(2, 2, 1), a(2, 3, WN | S),
    m(3, 1, NE), m(3, 2, EW | N), m(3, 3, WN),
  ]),
  crest('uroko', 'Evening scales', '鱗', 3, 'sage', false, [
    m(0, 0, ES), m(0, 1, SW), m(0, 2, ES), m(0, 3, SW),
    m(1, 0, NE), m(1, 1, WN), m(1, 2, NE | S), m(1, 3, WN | S),
    m(2, 2, NE), m(2, 3, WN),
  ]),
]

export function crestById(id: string | null): CrestPattern | null {
  if (!id) return null
  return VERIFIED_CRESTS.find((c) => c.id === id) ?? null
}
