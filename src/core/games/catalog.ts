/**
 * The fourteen Inverna games. Pure data — shared by web and native.
 * Each has a clear nocturnal mood tier so tonight's check-in can curate
 * and morph the Home bento cleanly without streaks or leaderboards.
 */
export type GameId =
  | 'kumiko'
  | 'settle'
  | 'cascade'
  | 'hue'
  | 'thread'
  | 'kindle'
  | 'pond'
  | 'drift'
  | 'nine'
  | 'weave'
  | 'dim'
  | 'lanterns'
  | 'rally'
  | 'chime'

export type GameStatus = 'ready' | 'soon'
export type GameMood = 'calm' | 'focus' | 'light'

export interface GameMeta {
  id: GameId
  name: string
  /** The classic it is, said plainly. */
  classic: string
  /** One calm line. */
  line: string
  /** What it asks of the mind. */
  effect: string
  /** Mood affinity used by Tonight Check-in to rank and morph tiles. */
  mood: GameMood
  status: GameStatus
  /**
   * `shared`: Easy / Medium / Hard, set from the sleep profile and changed
   * under More options in New game; kept in settings and read through
   * `useDifficulty(id)` or `useCalm(id)`. `own`: the game learns its own pace
   * and offers no choice (Kumiko, Lanterns).
   */
  difficulty: 'shared' | 'own'
  /** How to play, in one or two short paragraphs of plain speech. */
  howTo: readonly string[]
  /** The first-time walkthrough: a few short steps shown over the board while you try them. */
  walkthrough: readonly string[]
}

export const GAMES: readonly GameMeta[] = [
  {
    id: 'kumiko',
    name: 'Kumiko',
    classic: 'Endless loops',
    line: 'Turn the pieces to close loops and build tonight’s weave.',
    effect: 'Quiet rhythm',
    mood: 'calm',
    status: 'ready',
    difficulty: 'own',
    howTo: [
      'Tap a piece to turn it. Turn the pieces until every line meets another and nothing is left loose. A closed loop lights up: brass for a small one, vermilion for a long one, and moon blue for a thread that carries on into the next panel. When the whole panel is closed, the weave moves on.',
      'Each room ends with a crest, a traditional Japanese pattern, and the marks at the bottom count down to it. Close the crest to stamp its seal and open the next room. After a few rooms, you’ll finish tonight’s weave. Nothing is timed, and the weave slows down as you get sleepy.',
    ],
    walkthrough: [
      'Tap any piece to turn it a quarter turn.',
      'Turn pieces so their ends meet. A line with no loose ends lights up.',
      'Close everything in the panel and the next one slides in.',
      'The marks at the bottom count down to the room’s crest. Close it to finish the room.',
      'Stuck? Tap the light bulb in the corner and it turns one piece for you.',
    ],
  },
  {
    id: 'pond',
    name: 'Pond',
    classic: 'Koi pond',
    line: 'Loop the lotus buds to reveal the picture hidden in the pond.',
    effect: 'Quiet planning',
    mood: 'calm',
    status: 'ready',
    difficulty: 'shared',
    howTo: [
      'Lotus buds float on the pond in families of the same colour. Draw a loop with your finger around every bud of one family, and nothing else, and the koi swims along it. Each loop paints one stroke of a hidden picture.',
      'A loop that also catches a bud from another family, or a dim sleeping bud, opens nothing, so thread your way between them. Nothing is timed. Endless keeps bringing new ponds and gets a little harder as you get better.',
    ],
    walkthrough: [
      'Find the buds that share a colour. That’s one family.',
      'Draw one loop around the whole family, without catching any other bud.',
      'The koi swims your loop and a stroke of the picture appears. Keep going until it’s complete.',
    ],
  },
  {
    id: 'hue',
    name: 'Hue',
    classic: 'Colour gradient',
    line: 'Swap tiles until every row and column blends smoothly.',
    effect: 'Visual order',
    mood: 'calm',
    status: 'ready',
    difficulty: 'shared',
    howTo: [
      'The board is a colour gradient that’s been shuffled. Swap tiles until every row and every column blends smoothly from one corner’s colour to the next.',
      'Tap two tiles to swap them, or drag one onto another. Tiles with a small diamond are fixed in place, so start from them and work inward. Hint shows one swap that helps.',
    ],
    walkthrough: [
      'Tiles with a small diamond are already right. Use them as your guide.',
      'Tap a tile, then another, to swap them. You can also drag one onto another.',
      'Keep swapping until each row and column fades evenly from corner to corner.',
      'Stuck? Tap Hint and it shows you two tiles to swap.',
    ],
  },
  {
    id: 'thread',
    name: 'Thread',
    classic: 'Connect paths',
    line: 'Connect matching shapes without crossing lines.',
    effect: 'Quiet focus',
    mood: 'focus',
    status: 'ready',
    difficulty: 'shared',
    howTo: [
      'Join each pair of matching shapes with a line. Drag from one shape to its twin. Lines can’t cross, and drawing over a line cuts it back.',
      'The puzzle is solved when every pair is joined and every square on the board is covered. If some squares are still empty, one of your lines needs to take the long way round.',
    ],
    walkthrough: [
      'Drag from a shape to its match to join them.',
      'Lines can’t cross. Drawing over a line cuts it back.',
      'Cover every square. If any are empty, reroute a line through them.',
    ],
  },
  {
    id: 'drift',
    name: 'Drift',
    classic: 'Sliding tiles',
    line: 'Slide the numbered tiles back into order.',
    effect: 'Sequential rhythm',
    mood: 'calm',
    status: 'ready',
    difficulty: 'shared',
    howTo: [
      'Put the numbered tiles in order, with 1 at the top left and the empty space ending at the bottom right. Tap a tile in the same row or column as the gap to slide it across, or swipe the board.',
      'A small gold dot marks a tile that’s in its right place. It’s easiest to finish the top row first, then the next, and work your way down.',
    ],
    walkthrough: [
      'Tap a tile in line with the gap to slide it over.',
      'A gold dot means a tile is in its right place.',
      'Finish the top row first, then work down row by row.',
    ],
  },
  {
    id: 'nine',
    name: 'Nine',
    classic: 'Sudoku',
    line: 'Fill every row, column, and box from one to nine at your pace.',
    effect: 'Quiet focus',
    mood: 'focus',
    status: 'ready',
    difficulty: 'shared',
    howTo: [
      'Fill the grid so every row, every column and every 3×3 box has the numbers 1 to 9, each once. Tap an empty square, then tap a number below to place it.',
      'Turn on Notes to pencil in the numbers a square could still be. Notes clear themselves when you place that number in the same row, column or box, and numbers that clash are marked.',
    ],
    walkthrough: [
      'Tap an empty square to select it.',
      'Tap a number below to place it. Each row, column and box needs 1 to 9 once.',
      'Not sure yet? Turn on Notes and jot down the options.',
      'Stuck? Tap Hint and it fills in one square for you.',
    ],
  },
  {
    id: 'weave',
    name: 'Weave',
    classic: 'Nonogram',
    line: 'Use the number clues to uncover a hidden picture.',
    effect: 'Patient deduction',
    mood: 'focus',
    status: 'ready',
    difficulty: 'shared',
    howTo: [
      'Fill in squares to reveal a hidden picture. The numbers beside each row and above each column are the runs of filled squares in that line, in order: 3 1 means three filled squares, a gap, then one more.',
      'Drag to fill squares, or switch to Mark to cross out squares you know are empty. Start with the biggest numbers, since they leave the fewest choices. Hint helps when a line feels stuck.',
    ],
    walkthrough: [
      'The numbers by each row and column are the runs of filled squares in that line, in order.',
      'Drag across squares to fill them.',
      'Switch to Mark to cross out squares you’re sure are empty.',
      'Stuck? Tap Hint and it fixes or fills one square for you.',
    ],
  },
  {
    id: 'dim',
    name: 'Dim',
    classic: 'Lights out',
    line: 'Flip tiles and their neighbours until the whole board is dark.',
    effect: 'Gentle logic',
    mood: 'calm',
    status: 'ready',
    difficulty: 'shared',
    howTo: [
      'Switch off every light on the board. Tapping a square flips it and the squares directly above, below, left and right of it, so lit ones go dark and dark ones light up.',
      'Tapping a square that’s already dark can still help, because it flips its lit neighbours. Hint shows one move that gets you closer.',
    ],
    walkthrough: [
      'Tap a square. It flips, along with the four squares around it.',
      'Lit squares go dark, and dark ones light up.',
      'Keep going until the whole board is dark.',
      'Stuck? Tap Hint and it shows you a square to tap.',
    ],
  },
  {
    id: 'lanterns',
    name: 'Lanterns',
    classic: 'Light paths',
    line: 'Turn the pipes to carry light up the tower to every lantern.',
    effect: 'Soft focus',
    mood: 'calm',
    status: 'ready',
    difficulty: 'own',
    howTo: [
      'Light rises into each floor of the tower from the lantern below. Tap a piece to turn it, and the light flows through every pipe it can reach. A floor is done when every lantern on it glows and no pipe is left open. Then the light climbs into the next floor.',
      'Every five floors the light changes colour. The tower grows as you get better and gets gentler as you get sleepy. Nothing is timed.',
    ],
    walkthrough: [
      'Light comes in from the lantern at the bottom.',
      'Tap a piece to turn it and lead the light to every lantern.',
      'When every lantern glows and no pipe is open, the light climbs to the next floor.',
      'Stuck? Tap the light bulb and it turns one piece for you.',
    ],
  },
  {
    id: 'settle',
    name: 'Settle',
    classic: 'Falling blocks',
    line: 'Stack falling blocks to clear rows at your own pace.',
    effect: 'Spatial focus',
    mood: 'light',
    status: 'ready',
    difficulty: 'shared',
    howTo: [
      'Blocks fall one at a time. Fit them together to fill whole rows across the board, and full rows clear away.',
      'Tap the board to rotate a block, drag sideways to move it, swipe down to drop it, and swipe up to hold it for later. The buttons do the same. If the stack reaches the top, the bottom four rows clear so you can keep going.',
    ],
    walkthrough: [
      'Drag sideways to move the falling block. Tap to rotate it.',
      'Swipe down to drop it, or swipe up to hold it for later.',
      'Fill a whole row and it clears away.',
    ],
  },
  {
    id: 'kindle',
    name: 'Ember',
    classic: 'Number merge',
    line: 'Slide matching numbers together until you reach 2048.',
    effect: 'Gentle planning',
    mood: 'focus',
    status: 'ready',
    difficulty: 'shared',
    howTo: [
      'Swipe up, down, left or right and every tile slides that way. Two tiles with the same number that run into each other merge into one with double the number. Try to build up to 2048.',
      'Keeping your biggest tile in one corner leaves room for the rest. If the board fills up, Undo takes back your last move, and Make room clears two small tiles.',
    ],
    walkthrough: [
      'Swipe in any direction. Every tile slides that way.',
      'Matching numbers that meet merge and double.',
      'Keep your biggest tile in a corner and build towards it.',
    ],
  },
  {
    id: 'cascade',
    name: 'Cascade',
    classic: 'Tile match',
    line: 'Tap groups of matching stones and watch them fall away.',
    effect: 'Tactile release',
    mood: 'light',
    status: 'ready',
    difficulty: 'shared',
    howTo: [
      'Tap a group of two or more touching stones of the same colour to clear it. Bigger groups score more.',
      'Try leaving one colour alone while you clear around it, so it gathers into one big group before you take it.',
    ],
    walkthrough: [
      'Tap two or more touching stones of the same colour to clear them.',
      'The stones above fall into the space.',
      'Bigger groups score more, so let a colour gather before you clear it.',
    ],
  },
  {
    id: 'chime',
    name: 'Chime',
    classic: 'Brick breaker',
    line: 'Bounce the ball off your paddle to clear each wall of blocks.',
    effect: 'Calm precision',
    mood: 'light',
    status: 'ready',
    difficulty: 'shared',
    howTo: [
      'Bounce the ball off your paddle to break every block in the wall. Tap to launch the ball, then drag the bar below the board to move the paddle. Hitting the ball near the paddle’s edge sends it off at a sharper angle.',
      'Blocks with a gold border take two hits. If you miss, the ball simply comes back to your paddle.',
    ],
    walkthrough: [
      'Tap to launch the ball.',
      'Drag the bar below to move your paddle.',
      'Hit near the paddle’s edge to change the angle.',
    ],
  },
  {
    id: 'rally',
    name: 'Rally',
    classic: 'Table rally',
    line: 'Bounce the ball back and forth at an easy pace.',
    effect: 'Steady rhythm',
    mood: 'light',
    status: 'ready',
    difficulty: 'shared',
    howTo: [
      'Keep the ball going back and forth across the court for as long as you can. Drag the bar below the court to move your paddle. Hitting the ball near the paddle’s edge sends it at a sharper angle.',
      'As bedtime gets closer, the ball slows down and your paddle gets a little wider.',
    ],
    walkthrough: [
      'Drag the bar below the court to move your paddle.',
      'Hit the ball back. Near the paddle’s edge sends it at an angle.',
      'Keep the rally going as long as you can.',
    ],
  },
]

export function gameMeta(id: GameId): GameMeta {
  return GAMES.find((g) => g.id === id)!
}

/** What someone wants from tonight's games. Shown as Unwind, Focus and Playful. */
export type NightIntent = 'melt' | 'focus' | 'light'

/** Every game, best fit first, for each intent: Play's first guess before play counts take over. */
export const GAMES_BY_INTENT: Record<NightIntent, readonly GameId[]> = {
  melt: ['kumiko', 'pond', 'hue', 'lanterns', 'drift', 'dim', 'thread', 'weave', 'nine', 'kindle', 'cascade', 'settle', 'chime', 'rally'],
  focus: ['nine', 'kumiko', 'weave', 'thread', 'drift', 'kindle', 'dim', 'hue', 'pond', 'lanterns', 'settle', 'cascade', 'chime', 'rally'],
  light: ['settle', 'kumiko', 'kindle', 'cascade', 'chime', 'rally', 'thread', 'dim', 'drift', 'hue', 'pond', 'nine', 'weave', 'lanterns'],
}

/** The two games every first guess leads with. */
export const FLAGSHIPS: readonly GameId[] = ['kumiko', 'lanterns']
