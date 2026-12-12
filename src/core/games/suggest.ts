/**
 * Which games to offer before bed or a nap (the bedtime sheet's "Want to play
 * something first?"): two, or three with Premium, each with a different reason
 * that's true of them tonight. With no true reason left, fewer.
 *
 * Only games they can play, and nothing that's hard work at the end of the
 * day, unless it's one they're already in the middle of. How late it is
 * changes the rest: close to bedtime nothing new; late, only what's easy to
 * stop (and their own game, if it is).
 */
import { canPlayGame } from '../access'
import type { Lateness } from '../playTimer'
import { GAMES_BY_INTENT, type GameId, type NightIntent } from './catalog'

/** Why a game is offered; the words are in copy.playFirst. */
export type GameReason =
  /** It suits how they say they feel. */
  | 'busy'
  | 'sleepy'
  | 'awake'
  /** The one they played last, waiting where they left it. */
  | 'saved'
  /** They play it more than any other. */
  | 'favourite'
  /** They've never opened it. */
  | 'untried'

export interface GameSuggestion {
  id: GameId
  why: GameReason
}

/** Logic puzzles that take some working out: theirs to choose, not ours to put in front of a tired person. */
const HARD_WORK: ReadonlySet<GameId> = new Set(['nine', 'weave', 'drift', 'dim'])
/** Only the few that suit a feeling best are said to suit it. */
const SUITS = 4
/** Played this often, the most played one is a favourite rather than a first try. */
const FAVOURITE_PLAYS = 3

const FEELS: Record<NightIntent, GameReason> = { focus: 'busy', melt: 'sleepy', light: 'awake' }

export const SUGGESTIONS_FREE = 2
export const SUGGESTIONS_PREMIUM = 3

export interface SuggestInput {
  /** What they said tonight makes of it (core/tonight `intentOf`), or 'melt' when they haven't said: easy to stop is true of those whoever asks. */
  intent: NightIntent
  plays: Partial<Record<GameId, number>>
  /** The game they opened last, if it has a save to go back to. */
  saved: GameId | null
  unlocked: boolean
  /** A whole number that moves on each day, so the one that suits them isn't always the same. */
  turn: number
  /** How late it is for tonight (core/playTimer). A nap is 'early': the night says nothing about it. */
  lateness: Lateness
}

export function suggestGames({ intent: said, plays, saved, unlocked, turn, lateness }: SuggestInput): GameSuggestion[] {
  // Late, whatever they said, what suits them is what's easy to stop.
  const intent: NightIntent = lateness === 'late' ? 'melt' : said
  const playable = (id: GameId) => canPlayGame(id, unlocked)
  const count = (id: GameId) => plays[id] ?? 0
  const easy = GAMES_BY_INTENT[intent].filter((id) => playable(id) && !HARD_WORK.has(id))

  const [most, next] = (Object.keys(plays) as GameId[]).filter(playable).sort((a, b) => count(b) - count(a))
  const favourite = most && count(most) >= FAVOURITE_PLAYS && count(most) > (next ? count(next) : 0) ? most : null
  // Late, their own game only if it's easy to stop too.
  const ownOk = (id: GameId) => playable(id) && (lateness !== 'late' || !HARD_WORK.has(id))
  const theirs: GameSuggestion | null =
    saved && ownOk(saved)
      ? { id: saved, why: 'saved' }
      : favourite && ownOk(favourite)
        ? { id: favourite, why: 'favourite' }
        : null

  const taken = new Set<GameId>(theirs ? [theirs.id] : [])
  const suits = GAMES_BY_INTENT[intent].filter((id) => !HARD_WORK.has(id)).slice(0, SUITS).filter((id) => playable(id) && !taken.has(id))
  const fits: GameSuggestion | null = suits.length > 0 ? { id: suits[turn % suits.length]!, why: FEELS[intent] } : null
  if (fits) taken.add(fits.id)

  // Something new is for when there's time for it.
  const fresh = lateness === 'early' ? easy.find((id) => !taken.has(id) && count(id) === 0) : undefined
  const untried: GameSuggestion | null = fresh ? { id: fresh, why: 'untried' } : null
  if (untried) taken.add(untried.id)

  // Someone with a busy or wide awake head can still want one that's easy to stop.
  const spare = GAMES_BY_INTENT.melt.filter((id) => !HARD_WORK.has(id)).slice(0, SUITS).find((id) => playable(id) && !taken.has(id))
  const easyToStop: GameSuggestion | null = spare && fits?.why !== 'sleepy' ? { id: spare, why: 'sleepy' } : null

  return [fits, theirs, untried, easyToStop].filter((s) => s !== null).slice(0, unlocked ? SUGGESTIONS_PREMIUM : SUGGESTIONS_FREE)
}
