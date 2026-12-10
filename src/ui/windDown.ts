/**
 * The ways to bed, and the only places they happen:
 *
 * - `startWindDown`: "Get ready for bed" on Play, once the bedtime sheet has
 *   asked how they feel and they picked a sound. The screen warms and dims
 *   for the length they chose (to their bedtime when it's near), then goes dark.
 * - `goToSleep`: "I'm going to sleep", from a game's moon, the moon on Play
 *   while getting ready, or the bedtime nudge. Lights out is now.
 * - `takeANap`: in the daytime, for as long as they chose; not tonight's
 *   lights out, and the sound plays for the nap, then fades.
 * - `lightsOut`: what lights out does, however it came: it's recorded,
 *   the sound plays half an hour more (All night stays), and Goodnight shows.
 * - `backToSleep`: up for a moment after lights out (Goodnight lifted while the
 *   sound plays): the same Goodnight again, the night's lights out kept.
 *
 * So there is one rule for the sound after lights out, not one per button.
 */
import { markHintUsed } from '@/ui/state/hints'
import { formatHHMM, nightKey } from '@/core/night'
import { eveningMinute } from '@/core/sleepRange'
import { feel } from '@/ui/feel'
import { useSession } from '@/ui/state/session'
import { setNapAlarm } from './alarms'
import { useSettings } from '@/ui/state/settings'
import { NAP_DEFAULT, type TonightFeel } from '@/core/tonight'
import { playChosenSound, playTonightsSound, useSound } from '@/ui/state/sound'

/** Tonight's two sliders, kept for the night: games pace to them and the moon asks by them. */
export function rememberTonight(feel: TonightFeel, now: Date = new Date()): void {
  useSettings.getState().set({ tonightFeel: { night: nightKey(now), sleepy: feel.sleepy, mind: feel.mind } })
}

/** The sound they chose (a preset or one of their own, by id), else the one already set for tonight. */
function startSound(soundId: string | null | undefined): void {
  const timer = useSettings.getState().sleepTimer
  if (soundId) playChosenSound(soundId, timer)
  else if (!useSound.getState().playing) playTonightsSound(timer)
}

/**
 * Start now, for `minutes`. Lights out moves to now + that long for tonight,
 * so the light, the games and the pulse all head for the same moment; the
 * sound plays on a while past it (see deadlineFor in state/sound). Getting
 * ready always brings sound: the one they chose, or tonight's. The session
 * starts first, so the sound gets its deadline; one already playing is
 * given it too.
 */
export function startWindDown(minutes: number, soundId?: string | null): void {
  feel('commit')
  markHintUsed('windDown')
  // Up from Goodnight and starting over: that lights out is over (and undone, if they'd only just gone).
  if (useSession.getState().lifted) dismissGoodnight()
  const now = new Date()
  const end = new Date(now.getTime() + minutes * 60_000)
  useSettings.getState().set({
    unplugLightsOut: { night: nightKey(now), bedtime: formatHHMM(end.getHours(), end.getMinutes()) },
  })
  useSession.getState().start(minutes)
  startSound(soundId)
  useSound.getState().refreshDeadline()
}

/**
 * Lights out, at `at`: recorded for the morning, the sound's half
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
  // Up for a moment after lights out: it's the same night's sleep, not a new lights out.
  if (useSession.getState().lifted) {
    backToSleep()
    return
  }
  feel('commit')
  const sound = useSound.getState()
  if (!sound.playing) {
    playTonightsSound(useSettings.getState().sleepTimer)
  }
  lightsOut(new Date())
}

/**
 * "Back to sleep", after Goodnight was lifted for a moment: Goodnight again,
 * with no sheet and no breath. Nothing is recorded again: the night still
 * began at the first lights out. At night the sound gets a fresh half hour
 * (All night stays); a nap's sound keeps its time, the nap hasn't moved.
 */
export function backToSleep(): void {
  feel('commit')
  const { nap } = useSession.getState()
  if (!nap) {
    if (!useSound.getState().playing) playTonightsSound(useSettings.getState().sleepTimer)
    useSound.getState().lightsOut(Date.now())
  }
  useSession.getState().resume()
}

/**
 * A nap, in the daytime, for `minutes` (their last nap's length if not
 * given): Goodnight, and the sound plays for the nap, then fades. It isn't
 * tonight's lights out: nothing is recorded, so Play still shows tonight's
 * bedtime and sleep learning only hears the night.
 */
export function takeANap(minutes?: number, soundId?: string | null): void {
  feel('commit')
  const st = useSettings.getState()
  const length = minutes ?? st.napMinutes ?? NAP_DEFAULT
  if (minutes !== undefined) st.set({ napMinutes: minutes })
  startSound(soundId)
  const now = Date.now()
  useSound.getState().fadeAt(now + length * 60_000)
  // Rings as the sound fades, if their nap's alarm is on (Premium).
  void setNapAlarm(new Date(now + length * 60_000))
  useSession.getState().goodnight(now, true)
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
