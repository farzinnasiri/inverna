import { analyzeBand } from './strands'
import { crestById } from './patterns'
import { isArrayOf, isBoolean, isNullable, isNumber, isOneOf, isRecord, isString } from '../../decode'
import { activeMaskOf, generateNextBand, panelShape, turnsToCanonical } from './generator'
import {
  createPacing,
  DEFAULT_NIGHT_CONTEXT,
  evaluatePacing,
  kumikoKinetics,
  recordHint,
  recordKnotClosed,
  recordTap,
} from './pacing'
import {
  PORT_E,
  PORT_N,
  PORT_S,
  PORT_W,
  type KumikoBand,
  type KumikoEvent,
  type KumikoNightContext,
  type KumikoState,
  type KumikoTile,
} from './types'

export * from './types'
export { KUMIKO_COLS, activeMaskOf, isRotatableTile, rotateMaskCW, turnsToCanonical, twinParityOf } from './generator'
export { DEFAULT_NIGHT_CONTEXT, contextSleepPrior, initialChallenge, kumikoKinetics } from './pacing'
export { VERIFIED_CRESTS, crestById } from './patterns'
export { analyzeBand, closedLoopPaths, threadBelow } from './strands'

const DIRS = [
  { bit: PORT_N, opp: PORT_S, dr: -1, dc: 0 },
  { bit: PORT_E, opp: PORT_W, dr: 0, dc: 1 },
  { bit: PORT_S, opp: PORT_N, dr: 1, dc: 0 },
  { bit: PORT_W, opp: PORT_E, dr: 0, dc: -1 },
] as const

/** Retained cooled panels for deep tapestry history & Tonight's Cloth pullback. */
export const RETAINED_BANDS = 16

/** Keep `[activePanel, upcomingPanel]` so the next weave previews above the frame rail. */
const QUEUED_BANDS = 2

/** Count how many edges of `tile` currently align cleanly with adjacent tiles in `band`. */
export function countAlignedJoints(band: KumikoBand, tile: KumikoTile): number {
  const byPos = new Map(band.tiles.map((t) => [`${t.r},${t.c}`, t]))
  const mask = activeMaskOf(tile)
  let aligned = 0
  for (const d of DIRS) {
    if (!(mask & d.bit)) continue
    const nb = byPos.get(`${tile.r + d.dr},${tile.c + d.dc}`)
    if (!nb) continue
    if (activeMaskOf(nb) & d.opp) aligned++
  }
  return aligned
}

/**
 * True when a tile currently matches its canonical orientation in a crest
 * (for `twin` tiles, checks exact arc pairing parity; for `arc`/`miter`, checks active port mask).
 */
export function isCanonicalOrientation(tile: KumikoTile): boolean {
  if (tile.kind === 'twin') return (tile.turns & 1) === 0
  return activeMaskOf(tile) === tile.canonicalMask
}

function fillQueue(state: KumikoState, ctx: KumikoNightContext): KumikoState {
  let cur = state
  while (cur.bands.length < QUEUED_BANDS) {
    const dealIndex = cur.patternsAdvanced + cur.bands.length
    const ramp = Math.min(1, 0.22 + dealIndex * 0.14)
    const prevBand = cur.bands[cur.bands.length - 1] ?? cur.recentBands.at(-1)
    const lastSeen = [...cur.recentBands, ...cur.bands].slice(-4)
    // A crest still ahead in the queue closes its room before this panel.
    const room = cur.room + cur.bands.filter((b) => b.crestId).length
    // A room's length is chosen as it starts: the opening room is four panels, then 4–6, shorter when sleepy.
    const roomStarts = !prevBand || !!prevBand.crestId
    const roomLength = !prevBand ? OPENING_ROOM : roomStarts ? roomLengthFor(Math.min(cur.pacing.challenge, ramp)) : prevBand.roomLength
    const deal = generateNextBand({
      ...cur,
      bandId: cur.nextBandId,
      worldRowBase: cur.nextWorldRow,
      challenge: Math.min(cur.pacing.challenge, ramp),
      allowCrests: true,
      gentleCrests: kumikoKinetics(cur.pacing, ctx.calm).gentleCrests,
      anchors: prevBand?.sockets ?? [],
      room,
      roomLength,
      avoidShapes: lastSeen.map(panelShape),
    })
    // The room after a crest is that crest's room; panels inside a room keep it.
    const roomCrest = prevBand?.crestId ?? prevBand?.roomCrest
    cur = {
      ...cur,
      rngStep: deal.rngStep,
      bandsSinceCrest: deal.bandsSinceCrest,
      recentCrests: deal.recentCrests,
      bands: [...cur.bands, roomCrest ? { ...deal.band, roomCrest } : deal.band],
      nextBandId: cur.nextBandId + 1,
      nextWorldRow: cur.nextWorldRow + deal.band.tall,
    }
  }
  return cur
}

/** The opening room: three teaching panels, then the first crest. */
const OPENING_ROOM = 4

/** Panels in a room, its crest included: 4 when sleepy, up to 6 when alert. */
export function roomLengthFor(challenge: number): number {
  return 4 + Math.round(Math.min(1, Math.max(0, challenge)) * 2)
}

/**
 * Rooms in tonight's cloth: about one for every six minutes left on a sleep
 * timer (two to six), or four.
 */
export function nightRoomsFor(ctx: Pick<KumikoNightContext, 'timerMinutesLeft'>): number {
  if (ctx.timerMinutesLeft === null || !(ctx.timerMinutesLeft > 0)) return 4
  return Math.min(6, Math.max(2, Math.round(ctx.timerMinutesLeft / 6)))
}

/** Where the night stands: the room being woven, how far through it, and whether it is the night's last. */
export function nightProgress(state: KumikoState): { room: number; step: number; length: number; nightRooms: number; lastRoom: boolean } {
  const band = state.bands[0]!
  const { nightRooms } = state
  return { room: band.room, step: Math.min(band.roomStep, band.roomLength), length: band.roomLength, nightRooms, lastRoom: band.room >= nightRooms - 1 }
}

/** True when the panel being woven is the crest that finishes tonight's cloth, and it has closed. */
export function finishesNight(state: KumikoState): boolean {
  const band = state.bands[0]
  return !!band?.crestId && band.solved && nightProgress(state).lastRoom
}

/** Keep weaving past the end of tonight's cloth: two more rooms. */
export function extendNight(state: KumikoState, rooms = 2): KumikoState {
  return { ...state, nightRooms: Math.max(state.nightRooms, state.bands[0]!.room + 1) + rooms }
}

export function createKumiko(opts: {
  seed: number
  calm?: number
  context?: Partial<KumikoNightContext>
  discoveredCrests?: readonly string[]
}): KumikoState {
  const ctx: KumikoNightContext = {
    ...DEFAULT_NIGHT_CONTEXT,
    ...opts.context,
    calm: opts.calm ?? opts.context?.calm ?? DEFAULT_NIGHT_CONTEXT.calm,
  }
  const initial: KumikoState = {
    version: 2,
    seed: opts.seed >>> 0,
    rngStep: 0,
    bands: [],
    recentBands: [],
    nextWorldRow: 0,
    nextBandId: 1,
    patternsAdvanced: 0,
    knotsClosed: 0,
    room: 0,
    discoveredCrests: opts.discoveredCrests ? [...opts.discoveredCrests] : [],
    recentCrests: [],
    bandsSinceCrest: 0,
    elapsedMs: 0,
    resting: false,
    pacing: createPacing(ctx),
    nightRooms: nightRoomsFor(ctx),
    events: [],
  }
  return fillQueue(initial, ctx)
}

export function advancePattern(
  state: KumikoState,
  expectedId: number,
  ctx = DEFAULT_NIGHT_CONTEXT,
): KumikoState {
  const current = state.bands[0]
  if (state.resting || current?.id !== expectedId || !current.solved) return state
  const next = {
    ...state,
    patternsAdvanced: state.patternsAdvanced + 1,
    room: current.crestId ? state.room + 1 : state.room,
    bands: state.bands.slice(1),
    recentBands: [...state.recentBands, current].slice(-RETAINED_BANDS),
    events: [],
  }
  return fillQueue(next, ctx)
}

function applyTileTurn(
  state: KumikoState,
  bandId: number,
  index: number,
  ctx: KumikoNightContext,
  activeMs: number,
  hinted: boolean,
): KumikoState {
  const band = state.bands[0]!
  if (state.resting || band.id !== bandId) return state
  const tile = band.tiles[index]
  if (!tile) return state

  const turned = { ...tile, turns: (tile.turns + 1) % 4 }
  const next = { ...band, tiles: band.tiles.map((t, i) => (i === index ? turned : t)) }
  const before = analyzeBand(band, index)
  const after = analyzeBand(next, index)
  next.solved = after.complete
  next.crestDiscovered = !!next.crestId && next.solved && next.tiles.every(isCanonicalOrientation)

  const isCrestSolve = next.crestDiscovered && !!next.crestId
  // Closing a crest's panel any other way still shows its seal; only the
  // authored weave counts as a discovery.
  const closesCrestPanel = !!next.crestId && next.solved && !band.solved
  const firstDiscovery = isCrestSolve && !state.discoveredCrests.includes(next.crestId!)
  const jointDelta = countAlignedJoints(next, turned) - countAlignedJoints(band, tile)
  const closed = after.strands.flatMap((s, i) => (s.closed && !before.strands[i]!.closed ? [i] : []))
  const credited = closed.filter((i) => !band.creditedStrands?.includes(i))
  const type: KumikoEvent['type'] = isCrestSolve
    ? 'crest'
    : closed.length
      ? 'knot'
      : jointDelta > 0
        ? 'align'
        : 'turn'

  const elapsedMs = Math.max(activeMs, state.elapsedMs)
  const knotsClosed = state.knotsClosed + (credited.length ? 1 : 0)

  // Assisted hint turns never pollute manual tap cadence or overshoot baseline.
  const tapPacing = hinted
    ? recordHint(state.pacing, elapsedMs, ctx, knotsClosed)
    : recordTap(state.pacing, elapsedMs, !band.solved && jointDelta < 0, ctx, knotsClosed)
  const closure = !hinted && credited.length ? recordKnotClosed(tapPacing, elapsedMs, ctx, knotsClosed) : null
  if (credited.length) next.creditedStrands = [...(band.creditedStrands ?? []), ...credited]

  const primaryEvent: KumikoEvent = {
    type,
    ...(hinted ? { hinted: true } : {}),
    bandId: band.id,
    tileIndex: index,
    ...(closed.length ? { closedStrands: closed } : {}),
    ...(isCrestSolve || closesCrestPanel
      ? {
          crestId: next.crestId!,
          name: next.crestName ?? next.crestId!,
          kanji: next.crestKanji ?? '',
          firstTime: firstDiscovery,
        }
      : {}),
  }

  return {
    ...state,
    elapsedMs,
    bands: [next, ...state.bands.slice(1)],
    knotsClosed,
    pacing: closure?.pacing ?? tapPacing,
    discoveredCrests: firstDiscovery ? [...state.discoveredCrests, next.crestId!] : state.discoveredCrests,
    events: [
      ...state.events,
      primaryEvent,
      ...(closure?.shouldOfferHandoff ? [{ type: 'handoff' } as const] : []),
    ],
  }
}

export function tapTile(
  state: KumikoState,
  bandId: number,
  r: number,
  c: number,
  ctx = DEFAULT_NIGHT_CONTEXT,
  activeMs = state.elapsedMs,
): KumikoState {
  const band = state.bands[0]
  if (!band || state.resting || band.id !== bandId) return state
  const index = band.tiles.findIndex((t) => t.r === r && t.c === c)
  if (index < 0) return state
  return applyTileTurn(state, bandId, index, ctx, activeMs, false)
}

/**
 * Perform one gentle quarter-turn toward the active panel's canonical solution.
 * Prefers a tile with loose ends that is 1 turn away, then any tile with remaining
 * canonical turns (including twin-arc parity). If the active panel is already solved
 * and holding, advances immediately to the next panel.
 */
export function hintTile(
  state: KumikoState,
  ctx = DEFAULT_NIGHT_CONTEXT,
  activeMs = state.elapsedMs,
): KumikoState {
  const band = state.bands[0]
  if (!band || state.resting) return state
  if (band.solved) return advancePattern(state, band.id, ctx)

  const analysis = analyzeBand(band)
  const looseTiles = new Set<number>()
  for (const s of analysis.strands) {
    if (s.loose !== 0) looseTiles.add(s.tile)
  }

  let bestIndex = -1
  let bestScore = Infinity
  band.tiles.forEach((tile, i) => {
    const remaining = turnsToCanonical(tile)
    if (remaining <= 0) return
    const hasLoose = looseTiles.has(i)
    // Priority: loose + 1 turn away (score 1) < loose + 2..3 turns < non-loose twin/tile.
    const score = (hasLoose ? 0 : 10) + remaining
    if (score < bestScore) {
      bestScore = score
      bestIndex = i
    }
  })

  if (bestIndex < 0) return state
  return applyTileTurn(state, band.id, bestIndex, ctx, activeMs, true)
}

/** Apply the player's response to the quiet sleep-handoff strip. */
export function respondToHandoff(
  state: KumikoState,
  choice: 'rest' | 'slower',
  ctx: KumikoNightContext = DEFAULT_NIGHT_CONTEXT,
): KumikoState {
  if (choice === 'rest') {
    return {
      ...state,
      resting: true,
      pacing: { ...state.pacing, handoffOffered: true },
    }
  }
  const manualSlowOffset = Math.min(1, state.pacing.manualSlowOffset + 0.45)
  const pacing = evaluatePacing(
    { ...state.pacing, handoffOffered: true, manualSlowOffset },
    ctx,
    state.knotsClosed,
  )
  return {
    ...state,
    resting: false,
    pacing,
  }
}

/** Wake the weave gently if the player touches the screen while resting. */
export function wakeKumiko(state: KumikoState): KumikoState {
  if (!state.resting) return state
  return { ...state, resting: false }
}

/** Drain queued events without mutating the previous snapshot. */
export function takeEvents(state: KumikoState): { state: KumikoState; events: KumikoEvent[] } {
  if (state.events.length === 0) return { state, events: [] }
  return { state: { ...state, events: [] }, events: state.events }
}

/** Runtime save validator for `useGameSave('kumiko', ...)`. */
const isTileKind = isOneOf(['arc', 'miter', 'twin'] as const)
const isTone = isOneOf(['ochre', 'straw', 'sage', 'clay', 'rosewood', 'stone', 'bone'] as const)

const isKumikoTile = (v: unknown): v is KumikoTile =>
  isRecord(v) &&
  isNumber(v.r) &&
  isNumber(v.c) &&
  isTileKind(v.kind) &&
  isNumber(v.baseMask) &&
  isNumber(v.canonicalMask) &&
  (v.canonicalParity === 0 || v.canonicalParity === 1) &&
  Number.isInteger(v.r) &&
  Number.isInteger(v.c) &&
  v.c >= 0 &&
  v.c < 5 &&
  v.r >= 0 &&
  Number.isInteger(v.baseMask) &&
  v.baseMask > 0 &&
  v.baseMask <= 15 &&
  v.canonicalMask === v.baseMask &&
  (v.kind !== 'twin' || v.baseMask === 15) &&
  isNumber(v.turns) &&
  Number.isInteger(v.turns) &&
  v.turns >= 0 &&
  v.turns <= 3

const isCount = (v: unknown): v is number => isNumber(v) && Number.isInteger(v) && v >= 0

const isColumnList = (v: unknown): v is number[] =>
  isArrayOf(isNumber)(v) && v.every((c) => Number.isInteger(c) && c >= 0 && c < 5)

/** Far above anything the generator makes; past these a save is damaged. */
const MAX_ROOM_LENGTH = 12
const MAX_PANEL_ROWS = 64

const isKumikoBand = (v: unknown): v is KumikoBand => {
  if (!isRecord(v) || !isArrayOf(isKumikoTile)(v.tiles)) return false
  const { tiles } = v
  return (
    isNumber(v.id) &&
    isNumber(v.worldRowBase) &&
    isCount(v.tall) &&
    v.tall >= 1 &&
    v.tall <= MAX_PANEL_ROWS &&
    isTone(v.tone) &&
    tiles.length > 0 &&
    tiles.every((t) => t.r < Number(v.tall)) &&
    new Set(tiles.map((t) => t.r * 5 + t.c)).size === tiles.length &&
    isBoolean(v.solved) &&
    isNullable(isString)(v.crestId) &&
    isNullable(isString)(v.crestName) &&
    isNullable(isString)(v.crestKanji) &&
    isBoolean(v.crestDiscovered) &&
    isColumnList(v.sockets) &&
    isColumnList(v.anchors) &&
    isCount(v.room) &&
    (v.roomCrest === undefined || (isString(v.roomCrest) && crestById(v.roomCrest) !== null)) &&
    // Rooms are a handful of panels; the screen draws one mark for each.
    isCount(v.roomLength) &&
    v.roomLength >= 1 &&
    v.roomLength <= MAX_ROOM_LENGTH &&
    isCount(v.roomStep) &&
    v.roomStep >= 1 &&
    v.roomStep <= v.roomLength &&
    (v.creditedStrands === undefined ||
      (isArrayOf(isNumber)(v.creditedStrands) &&
        v.creditedStrands.every((i) => Number.isInteger(i) && i >= 0 && i < 2 * tiles.length)))
  )
}

const isTapSample = (v: unknown): v is { atMs: number; overshoot: boolean } =>
  isRecord(v) && isNumber(v.atMs) && isBoolean(v.overshoot)

const isPacingState = (v: unknown): v is KumikoState['pacing'] =>
  isRecord(v) &&
  isArrayOf(isTapSample)(v.taps) &&
  isArrayOf(isNumber)(v.knotGapsMs) &&
  (v.recentHintsMs === undefined || isArrayOf(isNumber)(v.recentHintsMs)) &&
  isNullable(isNumber)(v.baselineTapMs) &&
  isNumber(v.lastTapMs) &&
  isNumber(v.lastKnotMs) &&
  isNumber(v.pace) &&
  isNumber(v.sleepySignal) &&
  isNumber(v.sleepyKnots) &&
  isNumber(v.challenge) &&
  isBoolean(v.handoffOffered) &&
  isNumber(v.manualSlowOffset)

function hasBoardData(
  v: unknown,
): v is Record<string, unknown> & Omit<KumikoState, 'version' | 'patternsAdvanced'> {
  return (
    isRecord(v) &&
    isNumber(v.seed) &&
    isNumber(v.rngStep) &&
    isArrayOf(isKumikoBand)(v.bands) &&
    v.bands.length > 0 &&
    isArrayOf(isKumikoBand)(v.recentBands) &&
    v.recentBands.length <= RETAINED_BANDS &&
    isCount(v.knotsClosed) &&
    isCount(v.room) &&
    isCount(v.nightRooms) &&
    v.nightRooms >= 1 &&
    isNumber(v.nextWorldRow) &&
    isNumber(v.nextBandId) &&
    isArrayOf(isString)(v.discoveredCrests) &&
    isArrayOf(isString)(v.recentCrests) &&
    isNumber(v.bandsSinceCrest) &&
    isNumber(v.elapsedMs) &&
    isBoolean(v.resting) &&
    isPacingState(v.pacing) &&
    Array.isArray(v.events)
  )
}

export function isKumikoState(v: unknown): v is KumikoState {
  return isRecord(v) && v.version === 2 && isNumber(v.patternsAdvanced) && hasBoardData(v)
}

/**
 * A saved weave, as it was: anything that doesn't fit, or a panel that could
 * never close, starts a new one. Feedback isn't replayed, and whether each
 * panel is closed is worked out again from its pieces.
 */
export function restoreKumiko(value: unknown): KumikoState | null {
  if (!isKumikoState(value)) return null
  if (value.bands.some((band) => !analyzeBand({ ...band, tiles: band.tiles.map((tile) => ({ ...tile, turns: 0 })) }).complete))
    return null
  const bands = value.bands.map((band) => {
    const solved = analyzeBand(band).complete
    return { ...band, solved, crestDiscovered: solved && !!band.crestId && band.tiles.every(isCanonicalOrientation) }
  })
  return { ...value, bands, events: [] }
}
