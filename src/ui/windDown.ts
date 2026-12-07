/**
 * The evening's three moves, and the only places they happen:
 *
 * - `startWindDown`: "Get ready for bed" on Play. Lights out is set for the
 *   length on the bar; the screen warms and dims toward it.
 * - `goToSleep`: "I'm going to sleep", from a game's top bar, the bar on Play
 *   while getting ready, or the bedtime nudge. Lights out is now.
 * - `takeANap`: the same from a game in the daytime, but not tonight's lights out.
 * - `lightsOut`: what lights out does, however it came: it's recorded,
 *   the sound plays half an hour more (All night stays), and Goodnight shows.
 *
 * So there is one rule for the sound after lights out, not one per button.
 */
import { markHintUsed } from '@/ui/state/hints'
import { formatHHMM, nightKey } from '@/core/night'
import { eveningMinute } from '@/core/sleepRange'
import { feel } from '@/ui/feel'
import { useSession } from '@/ui/state/session'
import { useSettings } from '@/ui/state/settings'
import { playTonightsSound, useSound } from '@/ui/state/sound'

/** The lengths the bar steps through, in minutes. */
export const WIND_DOWN_LENGTHS = [15, 30, 45, 60] as const

/** The next length after `minutes`, round to the shortest again. */
export function nextWindDownLength(minutes: number): number {
  const i = WIND_DOWN_LENGTHS.findIndex((m) => m === minutes)
  return WIND_DOWN_LENGTHS[(i + 1) % WIND_DOWN_LENGTHS.length]!
}

/**
 * Start now, for `minutes`. Lights out moves to now + that long for tonight,
 * so the light, the games and the pulse all head for the same moment; the
 * sound plays on a while past it (see deadlineFor in state/sound). Unplug
 * always brings sound: with nothing playing, tonight's sound (the one on
 * Play's sound pill) starts, after the session so it gets Unplug's deadline.
 */
export function startWindDown(minutes: number): void {
  feel('commit')
  markHintUsed('windDown')
  const now = new Date()
  const end = new Date(now.getTime() + minutes * 60_000)
  useSettings.getState().set({
    unplugLightsOut: { night: nightKey(now), bedtime: formatHHMM(end.getHours(), end.getMinutes()) },
  })
  useSession.getState().start(minutes)
  const sound = useSound.getState()
  if (!sound.playing) {
    playTonightsSound(useSettings.getState().sleepTimer)
  }
}

/**
 * Lights out, at `at`: recorded for the morning check-in, the sound's half
 * hour starts, Goodnight shows. It is also tonight's bedtime from here on (the
 * same one-night override getting ready for bed sets), so tonight's reminder
 * and the night light don't still head for the later bedtime they slept before.
 */
export function lightsOut(at: Date): void {
  const st = useSettings.getState()
  const hhmm = formatHHMM(at.getHours(), at.getMinutes())
  st.set({
    lastLightsOutNight: nightKey(at),
    unplugLightsOut: { night: nightKey(at), bedtime: hhmm },
  })
  st.recordSleep('lightsOut', at)
  useSound.getState().lightsOut(at.getTime())
  useSession.getState().goodnight(at.getTime())
}

/**
 * Goodnight lifted by a tap. If they came straight back (within ASLEEP_AFTER_MIN),
 * tonight's lights out didn't stick, so Play returns to their evening instead of
 * staying on "Goodnight".
 */
export function dismissGoodnight(now: Date = new Date()): void {
  const quick = useSession.getState().dismiss()
  if (!quick) return
  const today = nightKey(now)
  const st = useSettings.getState()
  const patch: { lastLightsOutNight?: null; unplugLightsOut?: null } = {}
  if (st.lastLightsOutNight === today) patch.lastLightsOutNight = null
  if (st.unplugLightsOut?.night === today) patch.unplugLightsOut = null
  if (Object.keys(patch).length > 0) st.set(patch)
}

/**
 * "I'm going to sleep": lights out now. Like getting ready for bed, it always
 * brings sound: with nothing playing, tonight's sound starts first.
 */
export function goToSleep(): void {
  feel('commit')
  const sound = useSound.getState()
  if (!sound.playing) {
    playTonightsSound(useSettings.getState().sleepTimer)
  }
  lightsOut(new Date())
}

/**
 * A nap, in the daytime: Goodnight and the sound's half hour, like going to
 * sleep, but it isn't tonight's lights out. Nothing is recorded, so Play
 * still shows tonight's bedtime and sleep learning only hears the night.
 */
export function takeANap(): void {
  feel('commit')
  const sound = useSound.getState()
  if (!sound.playing) {
    playTonightsSound(useSettings.getState().sleepTimer)
  }
  useSound.getState().lightsOut(Date.now())
  useSession.getState().goodnight(Date.now(), true)
}

/** Whether it's the evening or night, when going to sleep is tonight's lights out (else it's a nap). */
export function isSleepTime(now: Date = new Date()): boolean {
  return eveningMinute(now.getHours(), now.getMinutes()) !== null
}

/** "I'm going to sleep" from inside a game: lights out at night, a nap in the daytime. */
export function sleepOrNap(): void {
  if (isSleepTime()) goToSleep()
  else takeANap()
}

/** Stop early: the sound fades, and tonight goes back to their bedtime (tonight's, if they set one). */
export function endWindDown(): void {
  feel('commit')
  useSession.getState().dismiss()
  useSound.getState().stop(1.2)
  useSettings.getState().set({ unplugLightsOut: null })
}
