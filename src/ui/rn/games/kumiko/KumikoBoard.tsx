/**
 * KumikoBoard: one continuous 5-column loom of panels, drawn on one Skia
 * canvas (KumikoLoom), with an invisible touch target over each piece you can
 * turn (also what VoiceOver and the keyboard reach).
 *
 * - Panels touch: a thread that leaves the top of one carries straight into the next.
 * - One camera rolls the whole cloth; finished panels stay in it and dim with age.
 * - The crest being woven shows its traditional shape as a faint outline, so
 *   the authored weave can be learned by eye.
 * - Each room (between crests) has the lattice of the crest that opened it, faint behind the weave.
 * - A closed crest is stamped with its seal, which stays on the cloth as the weave moves on.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { Easing, useSharedValue, withTiming } from 'react-native-reanimated'
import { activeMaskOf, analyzeBand, closedLoopPaths, KUMIKO_COLS, threadBelow, twinParityOf, type KumikoBand } from '@/core/games/kumiko/engine'
import { kumikoCopy } from '@/ui/copy'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { useStageBleed } from '@/ui/rn/GameShell'
import { useKeys } from '@/ui/rn/hooks'
import { KumikoLoom } from './KumikoLoom'
import type { LivePiece, LoomPanelData, RoomLattice } from './KumikoLoomCanvas'
import { KumikoSeals, type SealData } from './KumikoSeals'
import { latticeBleed, latticePath, lookOf, loomPalette, placePanel, roomLattice, sealSpot, strandPath, tileMasks, type PlacedStrand } from './loomGeometry'

const EASE_SILK = Easing.bezier(0.22, 1, 0.36, 1)
/** Pulling back and coming back in ease at both ends: a fast start reads as a jump. */
const EASE_ZOOM = Easing.inOut(Easing.cubic)
const ZOOM_OUT_MS = 900
const ZOOM_IN_MS = 1000
/** Finished panels, newest first. */
const HISTORY_OPACITIES = [0.62, 0.42, 0.28, 0.18, 0.1, 0.05] as const

/** Loom-world top pixel Y of a panel (newer panels sit higher). Panels touch, so threads run on. */
function panelTopY(band: KumikoBand, cell: number): number {
  return -(band.worldRowBase + band.tall) * cell
}

export interface KumikoBoardProps {
  activeBand: KumikoBand
  settledBand: KumikoBand
  upcomingBand: KumikoBand | null
  recentBands: readonly KumikoBand[]
  lastTurnTile: number | null
  sweepKey: number
  sweepingStrands: ReadonlySet<number>
  hintedTileIndex: number | null
  shojiColor: string
  calmness: number
  glideMs: number
  reduced: boolean
  enabled: boolean
  /** True during Tonight's weave rest finale: camera pulls back to reveal the whole tapestry. */
  showingCloth: boolean
  /** A room just finished: the camera pulls back to show that room's panels (by room number). */
  reviewRoom: number | null
  onTurn: (index: number) => void
}

export function KumikoBoard({
  activeBand,
  settledBand,
  upcomingBand,
  recentBands,
  lastTurnTile,
  sweepKey,
  sweepingStrands,
  hintedTileIndex,
  shojiColor,
  calmness,
  glideMs,
  reduced,
  enabled,
  showingCloth,
  reviewRoom,
  onTurn,
}: KumikoBoardProps) {
  // Pulled back to look at the cloth: all of tonight's, or one finished room's.
  const framing = showingCloth || reviewRoom !== null
  const inFrame = useCallback((b: KumikoBand) => showingCloth || b.room === reviewRoom, [showingCloth, reviewRoom])
  const tokens = useTokenColors()
  // The loom draws past the stage to the screen's edges; touch stays on the stage.
  const bleed = useStageBleed()
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [focus, setFocus] = useState<number | null>(null)

  const cell =
    size.w > 0 && size.h > 0 ? Math.floor(Math.min(70, (size.w - 28) / KUMIKO_COLS, (size.h - 24) / 7.8)) : 0
  const gridW = cell * KUMIKO_COLS
  const gridX = Math.floor((size.w - gridW) / 2)
  const palette = useMemo(() => loomPalette(tokens, shojiColor), [tokens, shojiColor])

  // --- Camera: the active panel sits a little above the middle; the cloth pulls back at rest.
  const activeTop = panelTopY(activeBand, cell)
  const restCamY = size.h * 0.48 - (activeTop + (activeBand.tall * cell) / 2)
  const clothTarget = useMemo(() => {
    if (!framing || cell <= 0) return { camY: restCamY, zoom: 1 }
    let minY = activeTop
    let maxY = activeTop + activeBand.tall * cell
    for (const b of recentBands) {
      if (!inFrame(b)) continue
      const t = panelTopY(b, cell)
      minY = Math.min(minY, t)
      maxY = Math.max(maxY, t + b.tall * cell)
    }
    const span = Math.max(cell * 4, maxY - minY)
    return { camY: size.h * 0.5 - (minY + maxY) / 2, zoom: Math.max(0.32, Math.min(0.82, (size.h * 0.72) / span)) }
  }, [framing, inFrame, cell, recentBands, activeBand.tall, activeTop, restCamY, size.h])

  const cameraY = useSharedValue(restCamY)
  const zoom = useSharedValue(1)
  const mounted = useRef(false)
  const wasFraming = useRef(framing)
  useEffect(() => {
    if (cell <= 0) return
    const y = framing ? clothTarget.camY : restCamY
    const z = framing ? clothTarget.zoom : 1
    const zooming = framing !== wasFraming.current
    wasFraming.current = framing
    if (!mounted.current || reduced) {
      mounted.current = true
      cameraY.set(y)
      zoom.set(z)
      return
    }
    const timing = zooming
      ? { duration: framing ? ZOOM_OUT_MS : ZOOM_IN_MS, easing: EASE_ZOOM }
      : { duration: glideMs, easing: EASE_SILK }
    cameraY.set(withTiming(y, timing))
    zoom.set(withTiming(z, timing))
  }, [cell, restCamY, framing, clothTarget, glideMs, reduced, cameraY, zoom])

  // --- The live panel: pieces turn with the active band; looks wait for the turn to seat (settledBand).
  const analysis = useMemo(() => analyzeBand(settledBand, lastTurnTile ?? undefined), [settledBand, lastTurnTile])
  const [hintCount, setHintCount] = useState(0)
  useEffect(() => {
    if (hintedTileIndex !== null) setHintCount((n) => n + 1)
  }, [hintedTileIndex])
  const live = useMemo<LivePiece[]>(() => {
    if (cell <= 0) return []
    let si = 0
    return activeBand.tiles.map((tile, i) => {
      const strands = tileMasks(tile).map((mask) => {
        const index = si++
        const strand = analysis.strands[index]
        const look = strand && settledBand.id === activeBand.id ? lookOf(strand) : 'loose'
        // A closing loop lights all at once, not piece by piece.
        const flashDelay = (strand && sweepingStrands.has(index) && strand.closed) || hintedTileIndex === i ? 0 : null
        return { d: strandPath(mask, tile.kind), look, flashDelay }
      })
      return {
        key: `${activeBand.id}:${tile.r}:${tile.c}`,
        x: (tile.c + 0.5) * cell,
        y: activeTop + (tile.r + 0.5) * cell,
        turns: tile.turns,
        strands,
      }
    })
  }, [activeBand, settledBand.id, analysis, sweepingStrands, hintedTileIndex, cell, activeTop])

  // --- Everything else: finished panels (dimming with age) and the next panel, veiled.
  const visibleHistory = useMemo(() => (framing ? recentBands : recentBands.slice(-6)), [framing, recentBands])
  const panels = useMemo<LoomPanelData[]>(() => {
    if (cell <= 0) return []
    const out: LoomPanelData[] = visibleHistory.map((band, idx) => {
      const age = visibleHistory.length - 1 - idx
      return {
        key: `h${band.id}`,
        // Older panels only come into view when pulling back: they fade in rather than pop.
        fadeIn: age >= 6,
        alpha: framing
          ? inFrame(band)
            ? Math.max(0.35, 0.82 - age * 0.03)
            : 0.08
          : (HISTORY_OPACITIES[age] ?? 0.05),
        strands: placePanel(band, cell, panelTopY(band, cell)),
      }
    })
    if (upcomingBand && !framing) {
      out.push({
        key: `u${upcomingBand.id}`,
        fadeIn: true,
        alpha: 0.5,
        strands: placePanel(upcomingBand, cell, panelTopY(upcomingBand, cell), 'ghost'),
      })
    }
    return out
  }, [visibleHistory, upcomingBand, framing, inFrame, cell])

  // A loop that closes through threads lights in the earlier panels it runs through too.
  const echo = useMemo<PlacedStrand[]>(() => {
    if (cell <= 0 || sweepingStrands.size === 0 || settledBand.id !== activeBand.id) return []
    const chain = [...visibleHistory, settledBand]
    const out: PlacedStrand[] = []
    for (const [bi, idx] of threadBelow(chain, [...sweepingStrands])) {
      const band = chain[bi]!
      const placed = placePanel(band, cell, panelTopY(band, cell))
      for (const k of idx) if (placed[k]) out.push(placed[k])
    }
    return out
  }, [sweepingStrands, visibleHistory, settledBand, activeBand.id, cell])

  const guide = useMemo<LoomPanelData | null>(
    () =>
      activeBand.crestId && cell > 0 && !settledBand.solved
        ? { key: `g${activeBand.id}`, alpha: 0.55, strands: placePanel(activeBand, cell, activeTop, 'guide', true) }
        : null,
    [activeBand, settledBand.solved, cell, activeTop],
  )

  // One lattice per room across all its panels, so the pattern runs on unbroken; each is clipped to its own panels.
  const latticeCache = useRef(new Map<string, string>())
  const lattice = useMemo<RoomLattice[]>(() => {
    if (cell <= 0) return []
    const reach = (framing ? size.w : 0) + bleed.side
    const box = { x0: -gridX - reach, x1: size.w - gridX + reach }
    const rooms: RoomLattice[] = []
    for (const b of [...visibleHistory, activeBand, ...(upcomingBand && !framing ? [upcomingBand] : [])]) {
      const top = panelTopY(b, cell)
      const key = b.roomCrest ?? ''
      const last = rooms.at(-1)
      // Newer panels sit higher: extend the room upward.
      if (last && last.key === key && Math.abs(last.y0 - (top + b.tall * cell)) < 1) last.y0 = top
      else rooms.push({ key, y0: top, y1: top + b.tall * cell, d: '' })
    }
    // A room's lattice only changes with its bounds: turning a tile reuses it.
    const cache = latticeCache.current
    if (cache.size > 24) cache.clear()
    return rooms
      .map((r) => {
        const id = `${r.key}:${r.y0}:${r.y1}:${box.x0}:${box.x1}:${cell}`
        let d = cache.get(id)
        if (d === undefined) {
          d = latticePath(roomLattice(r.key || undefined), { ...box, y0: r.y0 - latticeBleed(cell), y1: r.y1 + latticeBleed(cell) }, cell)
          cache.set(id, d)
        }
        return { ...r, key: `${r.key}:${r.y1}`, d }
      })
      .filter((r) => r.d)
  }, [visibleHistory, activeBand, upcomingBand, framing, cell, gridX, size.w, bleed.side])

  // Seals on every closed crest still on the cloth. Each is worked out once per panel.
  const sealSpots = useRef(new Map<string, SealData>())
  const seals = useMemo<SealData[]>(() => {
    if (cell <= 0) return []
    const sealOf = (band: KumikoBand, alpha: number): SealData | null => {
      if (!band.crestId || !band.crestKanji) return null
      // Panel numbers start again with every weave: the crest and its row tell them apart.
      const cacheKey = `${band.id}:${band.crestId}:${band.worldRowBase}:${cell}`
      if (sealSpots.current.size > 32) sealSpots.current.clear()
      let seal = sealSpots.current.get(cacheKey)
      if (!seal) {
        const chars = [...band.crestKanji]
        const spot = sealSpot(band, cell, panelTopY(band, cell), chars.length)
        seal = { key: band.id, chars, name: band.crestName ?? '', x: spot.x, y: spot.y, scale: spot.scale, alpha }
        sealSpots.current.set(cacheKey, seal)
      }
      return { ...seal, alpha }
    }
    const out = visibleHistory.map((band, idx) => {
      const age = visibleHistory.length - 1 - idx
      return sealOf(band, framing ? 0.85 : Math.min(1, 0.3 + (HISTORY_OPACITIES[age] ?? 0.05)))
    })
    if (settledBand.solved && settledBand.id === activeBand.id) out.push(sealOf(settledBand, 1))
    return out.filter((x): x is SealData => x !== null)
  }, [visibleHistory, settledBand, activeBand.id, framing, cell])

  const shoji = useMemo(() => ({ paths: closedLoopPaths(settledBand), top: activeTop }), [settledBand, activeTop])

  useKeys(
    {
      ArrowRight: () => setFocus((f) => (f === null ? 0 : (f + 1) % activeBand.tiles.length)),
      ArrowDown: () => setFocus((f) => (f === null ? 0 : (f + 1) % activeBand.tiles.length)),
      ArrowLeft: () => setFocus((f) => (f === null ? 0 : (f - 1 + activeBand.tiles.length) % activeBand.tiles.length)),
      ArrowUp: () => setFocus((f) => (f === null ? 0 : (f - 1 + activeBand.tiles.length) % activeBand.tiles.length)),
      ' ': () => {
        if (focus !== null) onTurn(focus)
      },
      Enter: () => {
        if (focus !== null) onTurn(focus)
      },
    },
    enabled && !framing,
  )

  // Touch targets sit where the active panel rests.
  const restTop = size.h * 0.48 - (activeBand.tall * cell) / 2
  const interactive = enabled && !framing

  return (
    <View
      style={styles.stage}
      onLayout={(e) => {
        const { width: w, height: h } = e.nativeEvent.layout
        setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }))
      }}
    >
      {cell > 0 ? (
        <>
          <View pointerEvents="none" style={[styles.bleed, { left: -bleed.side, right: -bleed.side, bottom: -bleed.bottom }]}>
            <KumikoLoom
              width={size.w + bleed.side * 2}
              height={size.h + bleed.bottom}
              cell={cell}
              gridX={gridX + bleed.side}
              cameraY={cameraY}
              zoom={zoom}
              palette={palette}
              lattice={lattice}
              panels={panels}
              guide={guide}
              shoji={shoji}
              live={live}
              echo={echo}
              flashKey={sweepKey * 1000 + hintCount}
              calmness={calmness}
              reduced={reduced}
            />
            <KumikoSeals
              seals={seals}
              cell={cell}
              gridX={gridX + bleed.side}
              cameraY={cameraY}
              zoom={zoom}
              color={palette.line.big}
              activeId={activeBand.id}
              reduced={reduced}
            />
          </View>
          <View pointerEvents={interactive ? 'box-none' : 'none'} style={StyleSheet.absoluteFill}>
            {activeBand.tiles.map((tile, i) => (
              <Pressable
                key={`${activeBand.id}:${tile.r}:${tile.c}`}
                accessibilityRole="button"
                accessibilityLabel={kumikoCopy.tileLabel(tile.r + 1, tile.c + 1)}
                accessibilityValue={{
                  text: kumikoCopy.tileValue(activeMaskOf(tile), tile.kind === 'twin' ? twinParityOf(tile) : null),
                }}
                accessibilityHint={kumikoCopy.tileHint}
                disabled={!interactive}
                onPress={() => onTurn(i)}
                onFocus={() => setFocus(i)}
                onBlur={() => setFocus(null)}
                style={[
                  styles.target,
                  {
                    left: gridX + tile.c * cell,
                    top: restTop + tile.r * cell,
                    width: cell,
                    height: cell,
                    borderColor: focus === i ? tokens.color.accentDim : 'transparent',
                  },
                ]}
              />
            ))}
          </View>
        </>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  stage: {
    flex: 1,
    width: '100%',
  },
  bleed: {
    position: 'absolute',
    top: 0,
  },
  target: {
    position: 'absolute',
    borderWidth: 1,
    borderRadius: 10,
  },
})
