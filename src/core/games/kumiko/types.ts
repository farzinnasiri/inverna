/**
 * Kumiko: endless Japanese hairline joinery weave.
 *
 * Pure TypeScript types for `src/core/games/kumiko/`. No React, no DOM,
 * no wall-clock calls — time enters every function as an explicit argument.
 */
import type { EveningKind } from '../../evening'
import type { NightIntent } from '../catalog'
import type { PhoneHabit, SleepFactor } from '../../profile'
import type { DayAnswer, NowAnswer } from '../../tonight'

/** Cardinal port bitmask on a tile: North=1, East=2, South=4, West=8. */
export const PORT_N = 1
export const PORT_E = 2
export const PORT_S = 4
export const PORT_W = 8

/**
 * Joinery stroke geometry inside a tile:
 * - `arc`: smooth quarter-circle curves and straight beams
 * - `miter`: crisp 45° wooden bevels (diamonds, hexagons, pagoda eaves)
 * - `twin`: two non-crossing quarter-arcs (shippō weave; enables multi-way closure)
 */
export type TileKind = 'arc' | 'miter' | 'twin'

/** Dusk stone colour indices matching `useTokenColors().pieces`. */
export type DuskTone = 'ochre' | 'straw' | 'sage' | 'clay' | 'rosewood' | 'stone' | 'bone'

export interface KumikoTile {
  /** Local row within its panel (0 = top/north of panel). */
  r: number
  /** Column on the shared 5-column loom (0..4). */
  c: number
  kind: TileKind
  /** Unrotated port bitmask (always 15 for `twin`). */
  baseMask: number
  /** Canonical port bitmask for crest discovery (or target mask). */
  canonicalMask: number
  /** Canonical twin-arc parity (0 = N↔E & S↔W, 1 = E↔S & W↔N). */
  canonicalParity: 0 | 1
  /** Current quarter-turns clockwise (0..3). */
  turns: number
}

export interface KumikoBand {
  id: number
  worldRowBase: number
  tall: number
  tone: DuskTone
  tiles: KumikoTile[]
  solved: boolean
  /** Optional curated Japanese crest id woven into this panel. */
  crestId: string | null
  crestName: string | null
  crestKanji: string | null
  /** True when the player closed this panel in its canonical crest geometry. */
  crestDiscovered: boolean
  /** Strand indices already counted by the pacing model in this panel. */
  creditedStrands?: number[]
  /** Columns where this panel's threads carry up into the next panel (north ports of its top row). */
  sockets: number[]
  /** Columns where the previous panel's threads come in (south ports of its bottom row). */
  anchors: number[]
  /** The room this panel belongs to. A crest closes a room; the next one weaves in a new style. */
  room: number
  /** The crest that opened this panel's room (none before the first crest). It names the room and sets its lattice. */
  roomCrest?: string
  /** Panels in this panel's room, its crest included: chosen as the room starts, so its end can be shown. */
  roomLength: number
  /** Which panel of its room this is, from 1 (the crest is the last). */
  roomStep: number
}

export interface TapSample {
  /** Monotonic play-clock timestamp (ms). */
  atMs: number
  /** True when this tap rotated past an alignment or exceeded optimal turns on the tile. */
  overshoot: boolean
}

export interface PacingState {
  /** Rolling window of recent manual tap samples (up to 16). */
  taps: TapSample[]
  /** Rolling window of recent inter-knot durations (up to 6). */
  knotGapsMs: number[]
  /** Rolling timestamps of recent Hint presses (kept separate from manual tap cadence). */
  recentHintsMs?: number[]
  /** Player's personal opening baseline tap cadence (ms), learned from early manual taps. */
  baselineTapMs: number | null
  /** Play-clock timestamp (ms) of the last manual tap. */
  lastTapMs: number
  /** Play-clock timestamp (ms) of the last completed knot. */
  lastKnotMs: number
  /** 0 = drifting off, 1 = brisk/alert. */
  pace: number
  /** 0..1 continuous drowsiness estimate combining behavior + night context. */
  sleepySignal: number
  /** Consecutive knots resolved while `sleepySignal >= 0.66`. */
  sleepyKnots: number
  /** 0..1 procedural panel complexity target. */
  challenge: number
  /** Whether the quiet sleep-handoff strip has already been offered or dismissed tonight. */
  handoffOffered: boolean
  /** Extra softness applied if the player tapped "Slower pace" / "Keep playing". */
  manualSlowOffset: number
}

/**
 * Snapshot of Inverna's night signals passed into Kumiko's pure pacing model.
 * Keeps `src/core/` completely decoupled from Zustand stores and wall clocks.
 */
export interface KumikoNightContext {
  /** Calm supplied by the active wind-down session. */
  calm: number
  eveningKind: EveningKind
  /** 0..1 through the wind-down window before bedtime. */
  windowProgress: number
  minutesToBedtime: number | null
  minutesSinceBedtime: number | null
  tonightDay: DayAnswer | null
  tonightNow: NowAnswer | null
  tonightIntent: NightIntent | null
  /** Onboarding mind busyness 0..1, or null if skipped. */
  profileMind: number | null
  profileHabits: readonly PhoneHabit[]
  profileFactors: readonly SleepFactor[]
  /** True when an active Wind-down session or Sleep timer already has a stop deadline. */
  hasActiveTimer: boolean
  /** Remaining minutes on active Sleep timer / Wind-down, if any. */
  timerMinutesLeft: number | null
  /** True when GameShell's bedtime nudge already fired tonight (avoid double-prompting). */
  bedtimeNudgeAlreadyShown: boolean
}

export interface KumikoEvent {
  type: 'turn' | 'align' | 'knot' | 'crest' | 'handoff'
  /** True when initiated by the Hint button (drops plain tick haptic, softens cue). */
  hinted?: boolean
  /** Panel id where the interaction landed. */
  bandId?: number
  /** Index of the tile turned (for anchoring traveling closure light at the touched joint). */
  tileIndex?: number
  /** Strand indices that transitioned from open to closed on this turn. */
  closedStrands?: number[]
  /** Crest metadata on `crest` events, and on the `knot` that closes a crest's panel another way. */
  crestId?: string
  name?: string
  kanji?: string
  /** True on first-ever canonical discovery of this crest; false on repeat solves. */
  firstTime?: boolean
}

export interface KumikoState {
  version: 2
  seed: number
  rngStep: number
  /** `[activePanel, upcomingPanel]`. */
  bands: KumikoBand[]
  /** Completed panels from tonight's cloth, oldest first (up to 16 retained). */
  recentBands: KumikoBand[]
  nextWorldRow: number
  nextBandId: number
  patternsAdvanced: number
  /** Rooms passed tonight: each crest woven is a checkpoint into the next room. */
  room: number
  /** Rooms in tonight's cloth: when the last one's crest closes, the night's weave is finished. */
  nightRooms: number
  knotsClosed: number
  discoveredCrests: string[]
  recentCrests: string[]
  bandsSinceCrest: number
  elapsedMs: number
  resting: boolean
  pacing: PacingState
  events: KumikoEvent[]
}
