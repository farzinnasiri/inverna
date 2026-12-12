/**
 * The ways to bed, and the only place they happen. Each one moves the session
 * (core/sessionState: the night and the nap) and does what that move means
 * for the sound and what's recorded. Screens call these; nothing else sends
 * the session an event.
 *
 * The night:
 * - `startWindDown`: "Get ready for bed" on Play, once the bedtime sheet has
 *   asked how they feel and they picked a sound. The screen warms and dims
 *   for the length they chose (to their bedtime when it's near), then goes dark.
 * - `gameOpened`: a game while getting ready. It goes on as the play timer,
 *   so the dark never comes over the game; the moon asks instead.
 * - `setPlayTimer`, `clearPlayTimer`: the play timer's ring in a game.
 * - `goToSleep`: "I'm going to sleep", from a game's moon, the moon on Play,
 *   or a finished weave. The dark is now: the night's, or their nap's.
 * - `backToSleep`: up for a moment (the dark tapped away while the sound
 *   plays): the same dark again, the night's sleep start kept.
 *
 * A nap:
 * - `takeANap`: in the daytime, for as long as they chose; not tonight's
 *   sleep start, and the sound plays for the nap, then fades.
 * - `playBeforeNap`: a game first, then their nap (`startNap`, `fiveMoreMinutes`).
 * - `turnOffNapAlarm`: no alarm for this nap after all.
 *
 * And `keepTime`, the clock: whatever was due has happened, even if nobody
 * was looking.
 *
 * The nap's alarm is never set by a button. After every move, and on every
 * tick, it's made to match what the session says (`keepAlarm`): a nap that
 * moved, ended, or was replaced by the night can't leave a wrong one behind.
 */
import { markHintUsed } from '@/ui/state/hints'
import { cameStraightBack, isUp, landingOf, napAlarmAt, napEnd, napOf, type SessionEvent } from '@/core/sessionState'
import { sessionEnd } from '@/core/session'
import { effectiveSchedule, formatHHMM, nightKey } from '@/core/night'
import { defaultPlayMinutes } from '@/core/playTimer'
import { eveningMinute } from '@/core/sleepRange'
import { feel } from '@/ui/feel'
import { useSession } from '@/ui/state/session'
import { clearNapAlarm, setNapAlarm } from './alarms'
import { tonightFeelOf, useSettings } from '@/ui/state/settings'
import { useUnlock } from '@/ui/state/unlock'
import { NAP_DEFAULT, type TonightFeel } from '@/core/tonight'
import { playChosenSound, playTonightsSound, useSound } from '@/ui/state/sound'

const phaseNow = () => useSession.getState().phase

/** Move the session, then make the alarm match where it is. */
function send(event: SessionEvent) {
  const next = useSession.getState().send(event)
  keepAlarm()
  return next
}

/* ------------------------------------------------------------ the alarm */

/** What was last asked of the alarm: asked once, not again every second while the phone works on it or says no. */
let alarmAsked: number | null | undefined

/** The nap's alarm, made to match the session: set for when the nap ends, or gone. */
function keepAlarm(now: number = Date.now()): void {
  const want = napAlarmAt(phaseNow(), now)
  const { napAlarmAt: setFor, set } = useSettings.getState()
  if (want === null) {
    // Set, or asked for and still on its way to the phone.
    const onPhone = setFor ?? alarmAsked ?? null
    alarmAsked = null
    // No nap that rings: it goes. One whose time has come is ringing, and only they stop that.
    if (onPhone !== null && onPhone > now) void clearNapAlarm()
    else if (setFor !== null) set({ napAlarmAt: null })
    return
  }
  if (want === alarmAsked) return
  // Already on the phone, from before Inverna was closed.
  if (want !== setFor) {
    // Premium isn't known for the first moments after opening: asked again once it is.
    if (useUnlock.getState().status === 'checking') return
    void setNapAlarm(new Date(want))
  }
  alarmAsked = want
}

useUnlock.subscribe((access, before) => {
  if (before.status === 'checking' && access.status !== 'checking') keepAlarm()
})

/** Forget what was asked of the alarm, for a fresh start (tests, Erase all data). */
export function forgetAlarmAsked(): void {
  alarmAsked = undefined
}

/* -------------------------------------------------------------- shared */

/** Tonight's two sliders, kept for the night: games pace to them and the moon asks by them. */
export function rememberTonight(feel: TonightFeel, now: Date = new Date()): void {
  useSettings.getState().set({ tonightFeel: { night: nightKey(now), sleepy: feel.sleepy, mind: feel.mind } })
}

/** The sound they chose (a preset or one of their own, by id), else the one already set for tonight. */
function startSound(soundId?: string | null): void {
  const timer = useSettings.getState().sleepTimer
  if (soundId) playChosenSound(soundId, timer)
  else if (!useSound.getState().playing) playTonightsSound(timer)
}

/** Up from the dark and starting something new: that night's dark is over first, by the usual rule. */
function leaveTheDark(): void {
  if (isUp(phaseNow())) wakeUp()
}

/** Stop what's easing toward sleep: awake again, and the sound fades. Tonight goes back to their bedtime; a nap that was coming is off. */
export function endWindDown(): void {
  const phase = phaseNow()
  if (phase.kind !== 'windDown' && phase.kind !== 'playTimer' && phase.kind !== 'beforeNap' && phase.kind !== 'napDue') return
  feel('commit')
  send({ type: 'awake', now: Date.now() })
  useSound.getState().stop(1.2)
  if (phase.kind === 'windDown' || phase.kind === 'playTimer') useSettings.getState().set({ unplugLightsOut: null })
}

/* ---------------------------------------------------- getting ready for bed */

/**
 * Start now, for `minutes`. Sleep start moves to now + that long for tonight,
 * so the light, the games and the pulse all head for the same moment; the
 * sound plays on a while past it (see deadlineFor in state/sound). Getting
 * ready always brings sound: the one they chose, or tonight's. The session
 * starts first, so the sound gets its deadline; one already playing is
 * given it too.
 */
export function startWindDown(minutes: number, soundId?: string | null): void {
  feel('commit')
  markHintUsed('windDown')
  leaveTheDark()
  const now = new Date()
  const end = new Date(now.getTime() + minutes * 60_000)
  useSettings.getState().set({
    unplugLightsOut: { night: nightKey(now), bedtime: formatHHMM(end.getHours(), end.getMinutes()) },
  })
  send({ type: 'windDown', now: now.getTime(), minutes })
  startSound(soundId)
  useSound.getState().refreshDeadline()
}

/**
 * A game opened. Getting ready goes on as its play timer, so the dark never
 * comes over the game. Otherwise, in the evening, a play timer starts by
 * itself with tonight's default (core/playTimer), unless one is already
 * running, a nap is coming, or they turned it off earlier tonight.
 */
export function gameOpened(now: Date = new Date()): void {
  const phase = phaseNow()
  if (phase.kind === 'windDown') {
    send({ type: 'game', now: now.getTime() })
    return
  }
  if (phase.kind !== 'awake' && !isUp(phase)) return
  const st = useSettings.getState()
  if (st.playTimerOff === nightKey(now)) return
  // Their own bedtime for tonight, not one a wind down set.
  const minutes = defaultPlayMinutes(effectiveSchedule(st.schedule, st.tonightBedtime, now), now, tonightFeelOf(st.tonightFeel, now))
  if (minutes !== null) setPlayTimer(minutes)
}

/** The play timer's ring: the moon asks in `minutes` (before a nap, it's the nap's time to play). */
export function setPlayTimer(minutes: number): void {
  leaveTheDark()
  const before = phaseNow()
  send({ type: 'playTimer', now: Date.now(), minutes })
  // Before a nap, the nap moves with it, and its sound.
  if (napOf(before)) useSound.getState().refreshDeadline()
}

/** "No timer": the night's play timer is off, and none starts by itself again tonight. The sound plays on by its own timer. */
export function clearPlayTimer(): void {
  const night = nightKey(new Date())
  useSettings.getState().set({ playTimerOff: night })
  if (phaseNow().kind !== 'playTimer') return
  send({ type: 'awake', now: Date.now() })
  useSettings.getState().set({ unplugLightsOut: null })
}

/* -------------------------------------------------------- the night's sleep */

/**
 * Sleep start, at `at`: recorded for the morning, the sound's half hour
 * starts, Goodnight shows. It is also tonight's bedtime from here on (the
 * same one-night override getting ready for bed sets), so tonight's reminder
 * and the night light don't still head for the later bedtime they slept before.
 */
function lightsOut(at: Date): void {
  sleepStarted(at)
  send({ type: 'sleep', now: Date.now(), at: at.getTime() })
}

/** What sleep start means, besides the dark. */
function sleepStarted(at: Date): void {
  const st = useSettings.getState()
  const hhmm = formatHHMM(at.getHours(), at.getMinutes())
  st.set({
    lastLightsOutNight: nightKey(at),
    unplugLightsOut: { night: nightKey(at), bedtime: hhmm },
  })
  st.recordSleep('lightsOut', at)
  useSound.getState().lightsOut(at.getTime())
}

/**
 * "I'm going to sleep": the dark is now (or, dozed off over a game, as of
 * `at`, their last touch). Playing before a nap, it's the nap. Like getting
 * ready for bed, it always brings sound: with nothing playing, tonight's
 * sound starts first.
 */
export function goToSleep(at: Date = new Date()): void {
  const phase = phaseNow()
  if (phase.kind === 'asleep' || phase.kind === 'napping') return
  if (napOf(phase)) {
    startNap(at)
    return
  }
  // Up for a moment: it's the same sleep, not a new one.
  if (isUp(phase)) {
    backToSleep()
    return
  }
  feel('commit')
  startSound()
  lightsOut(at)
}

/**
 * "Back to sleep", after the dark was tapped away for a moment: the dark again,
 * with no sheet and no breath. Nothing is recorded again: the night still
 * began at the first sleep start. At night the sound gets a fresh half hour
 * (All night stays); a nap's sound keeps its time, the nap hasn't moved.
 */
export function backToSleep(): void {
  const phase = phaseNow()
  if (!isUp(phase)) return
  feel('commit')
  if (phase.kind === 'up') {
    startSound()
    useSound.getState().lightsOut(Date.now())
  }
  send({ type: 'back', now: Date.now() })
}

/** Back to the dark with nobody's finger on it: the phone was locked, or Inverna left, while they were up. */
export function lockedWhileUp(): void {
  send({ type: 'back', now: Date.now() })
}

/** The dark tapped away. While their sound plays they're only up for a moment; without it they're awake. */
export function tapAwake(soundPlaying: boolean): void {
  const { kind } = phaseNow()
  if (soundPlaying && (kind === 'asleep' || kind === 'napping')) send({ type: 'up', now: Date.now() })
  else wakeUp()
}

/**
 * Awake, from the dark or from being up. If they came straight back (within
 * ASLEEP_AFTER_MIN), tonight's sleep start didn't stick, so Play returns to
 * their evening instead of staying on "Goodnight".
 */
export function wakeUp(now: Date = new Date()): void {
  const quick = cameStraightBack(phaseNow(), now.getTime())
  send({ type: 'awake', now: now.getTime() })
  if (!quick) return
  const today = nightKey(now)
  const st = useSettings.getState()
  const patch: { lastLightsOutNight?: null; unplugLightsOut?: null } = {}
  if (st.lastLightsOutNight === today) patch.lastLightsOutNight = null
  if (st.unplugLightsOut?.night === today) patch.unplugLightsOut = null
  if (Object.keys(patch).length > 0) st.set(patch)
}

/** The app is in front (or just opened): an old dark goes, good morning may be due. Says where to be under the dark, if not here. */
export function openedApp(now: number = Date.now()): 'sounds' | 'play' | null {
  const { phase, sleptAt } = useSession.getState()
  const to = landingOf({ phase, sleptAt }, now)
  send({ type: 'open', now })
  return to
}

/* ------------------------------------------------------------------- naps */

const napLength = () => useSettings.getState().napMinutes ?? NAP_DEFAULT

/**
 * A nap, in the daytime, for `minutes` (their last nap's length if not
 * given), from `at`: Goodnight, and the sound plays for the nap, then fades.
 * It isn't tonight's sleep start: nothing is recorded, so Play still shows
 * tonight's bedtime and sleep learning only hears the night.
 */
export function takeANap(minutes?: number, soundId?: string | null, at: Date = new Date()): void {
  feel('commit')
  const length = minutes ?? napLength()
  if (minutes !== undefined) useSettings.getState().set({ napMinutes: minutes })
  startSound(soundId)
  send({ type: 'nap', now: Date.now(), at: at.getTime(), minutes: length })
  const end = napEnd(phaseNow())
  if (end !== null) useSound.getState().fadeAt(end)
}

/**
 * A game first, for `playMinutes`, then a nap of `napMinutes`. The sound and
 * the alarm are set for the end of the nap straight away, so they keep their
 * word even if the app is closed before it begins; whenever it really begins,
 * they follow it.
 */
export function playBeforeNap(playMinutes: number, napMinutes: number, soundId?: string | null): void {
  feel('commit')
  leaveTheDark()
  useSettings.getState().set({ napMinutes })
  send({ type: 'beforeNap', now: Date.now(), minutes: playMinutes, nap: napMinutes })
  startSound(soundId)
  useSound.getState().refreshDeadline()
}

/** The nap they were playing before: now (or as of `at`, if they dozed off). */
export function startNap(at: Date = new Date()): void {
  const nap = napOf(phaseNow())
  if (nap) takeANap(nap.minutes, null, at)
}

/** "5 more minutes", when it's time for their nap. */
export function fiveMoreMinutes(): void {
  const before = phaseNow()
  const { phase } = send({ type: 'more', now: Date.now() })
  if (phase === before) return
  feel('commit')
  useSound.getState().refreshDeadline()
}

/** No alarm for this nap after all (Play, or Goodnight's line). */
export function turnOffNapAlarm(): void {
  send({ type: 'alarmOff' })
}

/** Whether it's the evening or night, when going to sleep is tonight's sleep start (else it's a nap). */
export function isSleepTime(now: Date = new Date()): boolean {
  return eveningMinute(now.getHours(), now.getMinutes()) !== null
}

/** "I'm going to sleep" with no sheet to say how (Kumiko's finished weave, or dozing off): the nap they planned or tonight's sleep, else a nap. */
export function sleepOrNap(at: Date = new Date()): void {
  if (isSleepTime(at) || napOf(phaseNow())) goToSleep(at)
  else takeANap(undefined, null, at)
}

/* --------------------------------------------------------------- the clock */

/**
 * Once a second while anything is timed, and whenever the app is in front
 * again. Getting ready that has reached its end is over as of that end,
 * however late it's noticed: the night's sleep start. A nap nobody answered
 * for began a minute after it asked.
 */
export function keepTime(now: number = Date.now()): void {
  useSound.getState().syncSessionPlayback(now)
  const before = phaseNow()
  const { phase } = send({ type: 'tick', now })
  keepAlarm(now)
  if (phase === before) return
  // Found the next morning, it was still last night's sleep start, recorded as of its end.
  if (before.kind === 'windDown' && now >= sessionEnd(before)) sleepStarted(new Date(sessionEnd(before)))
  // Nobody answered, so the nap began by itself: its sound fades as it ends, playing or not.
  else if (phase.kind === 'napping') {
    const end = napEnd(phase)
    if (end !== null) useSound.getState().fadeAt(end)
  }
}
