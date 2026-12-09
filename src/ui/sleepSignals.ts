/**
 * How a game tells the sleep engine about its player, beyond the touches the
 * shell already reads (see "what games say" in core/sleepiness). One game is
 * open at a time, and its GameShell listens; with none open these do nothing.
 *
 *   sleepSignals.outcome(true)   // the ball got past them
 *   sleepSignals.outcome(false)  // they returned it
 *   sleepSignals.reading(0.7)    // the game's own reading, 0..1
 */
export interface SleepSink {
  outcome(slipped: boolean): void
  reading(value: number): void
}

let sink: SleepSink | null = null

export const sleepSignals: SleepSink = {
  outcome: (slipped) => sink?.outcome(slipped),
  reading: (value) => sink?.reading(value),
}

/** The open game's shell listens; returns the detach. */
export function listenForSleepSignals(next: SleepSink): () => void {
  sink = next
  return () => {
    if (sink === next) sink = null
  }
}
