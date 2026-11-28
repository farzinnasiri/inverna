import { describe, expect, it } from 'vitest'
import { VERIFIED_CRESTS, type KumikoBand } from '@/core/games/kumiko/engine'
import { latticePath, ROOM_LATTICE, SEAL_CLEAR, sealSize, sealSpot } from './loomGeometry'

const CELL = 70

function crestBand(id: string): KumikoBand {
  const crest = VERIFIED_CRESTS.find((c) => c.id === id)!
  return {
    id: 1,
    worldRowBase: 0,
    tall: crest.tall,
    tone: crest.tone,
    tiles: crest.tiles.map((t) => ({
      r: t.r,
      c: t.c,
      kind: t.kind,
      baseMask: t.kind === 'twin' ? 15 : t.mask,
      canonicalMask: t.mask,
      canonicalParity: t.parity ?? 0,
      turns: 0,
    })),
    solved: true,
    crestId: crest.id,
    crestName: crest.name,
    crestKanji: crest.kanji,
    crestDiscovered: true,
    sockets: [],
    anchors: [],
    room: 0,
    roomLength: 1,
    roomStep: 1,
  }
}

describe('Kumiko loom geometry', () => {
  it('gives every crest a room lattice', () => {
    for (const crest of VERIFIED_CRESTS) {
      expect(latticePath(ROOM_LATTICE[crest.id] ?? null, { x0: 0, x1: 400, y0: 0, y1: 300 }, CELL)).not.toBe('')
    }
  })

  it('presses every crest seal in clear space, off the lines and inside the panel', () => {
    for (const crest of VERIFIED_CRESTS) {
      const chars = [...crest.kanji].length
      const spot = sealSpot(crestBand(crest.id), CELL, 0, chars)
      const { w, h } = sealSize(chars, CELL, spot.scale)
      expect(spot.clear, crest.id).toBeGreaterThanOrEqual(CELL * SEAL_CLEAR)
      expect(spot.y - h / 2, crest.id).toBeGreaterThan(0)
      expect(spot.y + h / 2, crest.id).toBeLessThan(crest.tall * CELL)
      expect(spot.x - w / 2, crest.id).toBeGreaterThan(0)
    }
  })
})
