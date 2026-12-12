import { useEffect, useMemo, useRef, useState } from 'react'
import { StyleSheet, View, useWindowDimensions, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native'
import { useSharedValue } from 'react-native-reanimated'
import { Activity, AlarmClock, Eye, Minus, Moon, Rabbit, Snail, Timer, VolumeX } from 'lucide-react-native'
import { canPlayPreset, canUseAlarms, canUseSavedSound, canUseTimer, PICK_TIMERS, pickTimerFor } from '@/core/access'
import type { GameId } from '@/core/games/catalog'
import { suggestGames } from '@/core/games/suggest'
import { dayNumber } from '@/core/goodnight'
import { effectiveSchedule } from '@/core/night'
import { latenessOf, NAP_PLAY_DEFAULT } from '@/core/playTimer'
import { isDark, napOf } from '@/core/sessionState'
import { PRESETS } from '@/core/sound/catalog'
import { isSaved, STORAGE_KEYS } from '@/core/storage'
import {
  chooseSounds,
  dayHour,
  dayLevel,
  dayPartsSoFar,
  defaultBody,
  defaultMind,
  defaultSleepy,
  intentOf,
  NAP_MAX,
  NAP_MIN,
  NAP_STEP,
  napKind,
  napMinutesAt,
  napPositionOf,
  pickSpotOf,
  sleepyOfBody,
  soundSpot,
  spotOf,
  stageOf,
  windDownLength,
  type MapSpot,
  type PickFeel,
  type SoundCandidate,
  type TonightFeel,
} from '@/core/tonight'
import { alarms } from '@/platform'
import { alarm as alarmCopy, bedtimeSheet as copy, goodnight as goodnightCopy, playFirst as playCopy } from '@/ui/copy'
import { feel } from '@/ui/feel'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { launchGame } from '@/ui/launchGame'
import { clock12 } from '@/ui/rn/play/hero'
import { Text, MAX_FONT_SCALE } from '@/ui/rn/Text'
import { useSession } from '@/ui/state/session'
import { tonightFeelOf, useSettings } from '@/ui/state/settings'
import { playChosenSound, useSound } from '@/ui/state/sound'
import { useNav, type BedtimeMode } from '@/ui/state/nav'
import { useIsUnlocked } from '@/ui/state/unlock'
import { useAlarmPermission } from '@/ui/alarms'
import { goToSleep, playBeforeNap, rememberTonight, startWindDown, takeANap } from '@/ui/windDown'
import { BreathStep, type BreathPhase } from './bedtime/BreathStep'
import { NapAlarmSwitch } from './bedtime/NapAlarmSwitch'
import { BedPlan, PlanRow } from './bedtime/PlanRow'
import { PlayFirstStep } from './bedtime/PlayFirstStep'
import { rgbaOf } from './bedtime/rgba'
import { soundInfo, SoundRow } from './bedtime/SoundRow'
import { StepRow } from './bedtime/StepRow'
import { NAP_FRESH, NAP_FULL, NAP_GROGGY, NapWaves, SleepyMoon } from './BedtimePictures'
import { BODY_INKS, BodyPulse, DAY_INKS, DayGlasses, inkAt, MIND_INKS, MindThread, SoundMap, type MapStar } from './PickPictures'
import { Button, PillSlider, Sheet } from './controls'
import { useAppActive, useLatest, useReducedMotion, useTimers } from './hooks'
import { FadeSwap } from './motion'
import { GOODNIGHT_FADE_MS } from './SessionCurtain'

/**
 * The bedtime sheet: every way to bed in one sheet, one step at a time, so a
 * nap's questions and its breath never hand over between two sheets.
 *
 * - bed ("Get ready for bed"): how sleepy, how busy the mind, then the sound
 *   picked for that and what will happen. Start begins getting ready.
 * - pick ("Help me pick a sound" on Sounds): how busy the mind is, how the
 *   body feels, how the day went, each a picture joined to its slider (see
 *   PickPictures); then the sounds, with a timer remembered for next time.
 * - nap ("Take a nap", or a game's moon in the daytime): how long, the sound,
 *   then one breath and the screen goes dark.
 * - sleep (a game's moon at night, or playing before a nap): only the breath.
 *
 * Opened from Play, getting ready and a nap also ask "Want to play something
 * first?" before the dark (PlayFirstStep): a tap on a game starts it, and the
 * button where Next always is says no. From inside a game they don't ask.
 *
 * The sliders start where they most likely are (core/tonight), so Next is
 * often all it takes; Skip goes straight to the sound. The sound step is the
 * same for all three: the sound map (where they are, the three nearest lit),
 * the three to play, and what happens next (or the pick's timer). The sheet keeps one
 * height through every step: what changes fades in place, and nothing moves.
 */

type Step = 'sleepy' | 'mind' | 'body' | 'day' | 'length' | 'sound' | 'play' | 'breath'

const STEPS: Record<BedtimeMode, readonly Step[]> = {
  bed: ['sleepy', 'mind', 'sound', 'play'],
  pick: ['mind', 'body', 'day', 'sound'],
  nap: ['length', 'sound', 'play', 'breath'],
  sleep: ['breath'],
}

/** The sliders' fills, changing colour as they go: warm and awake to moonlight; a calm blue to a busy orange (as in onboarding). */
const SLEEPY_FILLS = ['rgba(242, 196, 110, 0.24)', 'rgba(138, 166, 255, 0.36)'] as const
const MIND_FILLS = ['rgba(143, 176, 255, 0.22)', 'rgba(242, 148, 74, 0.34)'] as const
/** The nap slider: green while you'd wake fresh, rose through deep sleep, moonlight for a full nap. */
const NAP_FILLS = [rgbaOf(NAP_FRESH, 0.3), rgbaOf(NAP_FRESH, 0.3), rgbaOf(NAP_GROGGY, 0.34), rgbaOf(NAP_GROGGY, 0.34), rgbaOf(NAP_FULL, 0.34), rgbaOf(NAP_FULL, 0.34)]
const NAP_STOPS = [0, napPositionOf(30), napPositionOf(35), napPositionOf(75), napPositionOf(80), 1]
const NAP_INK = { fresh: NAP_FRESH, groggy: NAP_GROGGY, full: NAP_FULL } as const
/** Help me pick: each slider fills in its picture's colours. */
const PICK_FILLS = (inks: readonly string[]) => inks.map((c, i) => rgbaOf(c, 0.24 + (0.12 * i) / (inks.length - 1)))
const PICK_MIND_FILLS = PICK_FILLS(MIND_INKS)
const PICK_BODY_FILLS = PICK_FILLS(BODY_INKS)
/** How the day felt, before they say: a little below the middle. */
const DAY_START = 0.4

/** Where the four words of a feeling slider change (core stageOf): a haptic tick at each. */
const FEEL_TICKS = [0.25, 0.5, 0.75] as const
/** Where the nap slider's minutes change (napMinutesAt rounds to five): a tick at each. */
const NAP_TICKS = Array.from({ length: (NAP_MAX - NAP_MIN) / NAP_STEP }, (_, i) => napPositionOf(NAP_MIN + NAP_STEP * (i + 0.5)))

/** A nap's sound is picked as for someone sleepy, with the mind they told onboarding. */
const NAP_SLEEPY = 0.7

/** Letting go is lights out at once; the sheet darkens with Goodnight, then goes. */
const CLOSE_AFTER_MS = GOODNIGHT_FADE_MS + 200

interface Props {
  open: boolean
  mode: BedtimeMode
  /** Offer a game first (Play's; a game's own sheet doesn't). */
  games?: boolean
  onClose: () => void
}

/** The app's one bedtime sheet for Play and Sounds, opened through nav (games have their own, for their moon). */
export function BedtimeHost() {
  const mode = useNav((s) => s.bedtime)
  const [shown, setShown] = useState<BedtimeMode>(mode ?? 'bed')
  if (mode && mode !== shown) setShown(mode)
  return <BedtimeSheet open={mode !== null} mode={mode ?? shown} games onClose={() => useNav.getState().setBedtime(null)} />
}

export function BedtimeSheet(props: Props) {
  const [mounted, setMounted] = useState(props.open)
  if (props.open && !mounted) setMounted(true)
  if (!mounted) return null
  return <BedtimeBody {...props} onDismiss={() => setMounted(false)} />
}

/** What it would offer: playable presets, and their own sound (tonight's if it's theirs, else their first). */
function candidatesFor(unlocked: boolean): { list: SoundCandidate[]; own: string | null } {
  const { customSounds, sessionPreset } = useSettings.getState()
  const list: SoundCandidate[] = PRESETS.filter((p) => canPlayPreset(p.id, unlocked)).map((p) => ({ id: p.id, family: p.scene, mix: p.mix }))
  const usable = customSounds.filter((s) => canUseSavedSound(s.id, customSounds, unlocked))
  const own = usable.find((s) => s.id === sessionPreset) ?? usable[0]
  if (own) list.push({ id: own.id, family: 'own', mix: own.mix })
  return { list, own: own?.id ?? null }
}

/** Where it all starts, read once each time it opens. */
function startingPoint() {
  const st = useSettings.getState()
  const now = new Date()
  // Their own bedtime for tonight: not a wind down's, which this sheet is about to set.
  const schedule = effectiveSchedule(st.schedule, st.tonightBedtime, now)
  const tonight = tonightFeelOf(st.tonightFeel, now)
  const sound = useSound.getState()
  const sleepy = tonight?.sleepy ?? defaultSleepy(schedule, now)
  return {
    sleepy,
    mind: tonight?.mind ?? defaultMind(st.profile?.mind),
    body: defaultBody(sleepy),
    hour: dayHour(now),
    profileMind: defaultMind(st.profile?.mind),
    /** How they said they feel earlier tonight, if they did. */
    said: tonight,
    games: {
      plays: st.plays,
      saved: st.lastGame && isSaved(STORAGE_KEYS.game(st.lastGame)) ? st.lastGame : null,
      turn: dayNumber(now),
      lateness: latenessOf(schedule, now),
    },
    length: windDownLength(schedule, now, st.sessionMinutes),
    napMinutes: st.napMinutes,
    before: {
      playing: sound.playing,
      id: sound.playing ? (sound.presetId ?? sound.mixMeta?.id ?? null) : null,
      // A sound with no id (an unsaved mix): put back as it was, not lost to the one they tried.
      mix: sound.playing ? sound.mix : null,
      meta: sound.mixMeta,
      sessionPreset: st.sessionPreset,
    },
  }
}

function BedtimeBody({ open, mode, games = false, onClose, onDismiss }: Props & { onDismiss: () => void }) {
  const { color } = useTokenColors()
  const reduced = useReducedMotion()
  const appActive = useAppActive()
  const unlocked = useIsUnlocked()
  const { fontScale, height: screenH } = useWindowDimensions()
  const [start, setStart] = useState(startingPoint)
  const [index, setIndex] = useState(0)
  const [sleepy, setSleepy] = useState(start.sleepy)
  const [mind, setMind] = useState(start.mind)
  const [body, setBody] = useState(start.body)
  const [day, setDay] = useState<PickFeel['day']>([DAY_START, DAY_START, DAY_START])
  /** Where they put themselves on the sound map, instead of where their answers put them. */
  const [moved, setMoved] = useState<MapSpot | null>(null)
  const [napPos, setNapPos] = useState(napPositionOf(start.napMinutes))
  const [lengthAt, setLengthAt] = useState(0)
  const [selected, setSelected] = useState(1)
  const [phase, setPhase] = useState<BreathPhase>('idle')
  const sleepyLive = useSharedValue(start.sleepy)
  const mindLive = useSharedValue(start.mind)
  const napLive = useSharedValue(napPositionOf(start.napMinutes))
  const bodyLive = useSharedValue(start.body)
  const answered = useRef(false)
  const previewed = useRef(false)
  const committed = useRef(false)
  const timers = useTimers()

  // Each time it opens: from the first step, the sliders where they most likely are.
  useEffect(() => {
    timers.clear()
    if (!open) return
    const s = startingPoint()
    setStart(s)
    setIndex(0)
    setSleepy(s.sleepy)
    setMind(s.mind)
    setBody(s.body)
    setDay([DAY_START, DAY_START, DAY_START])
    setMoved(null)
    setNapPos(napPositionOf(s.napMinutes))
    setLengthAt(0)
    setPhase('idle')
    sleepyLive.set(s.sleepy)
    mindLive.set(s.mind)
    napLive.set(napPositionOf(s.napMinutes))
    bodyLive.set(s.body)
    answered.current = false
    previewed.current = false
    committed.current = false
  }, [open, timers, sleepyLive, mindLive, napLive, bodyLive])

  // The games to offer first, by what they've said: just now, or earlier tonight.
  const said = mode === 'bed' && answered.current ? { sleepy, mind } : mode === 'bed' ? start.said : null
  const intent = said ? intentOf(said) : 'melt'
  const suggested = useMemo(
    // A nap is in the daytime: the night says nothing about it.
    () => (games ? suggestGames({ ...start.games, intent, unlocked, lateness: mode === 'nap' ? 'early' : start.games.lateness }) : []),
    [games, start, intent, unlocked, mode],
  )
  const steps = STEPS[mode].filter((s) => s !== 'play' || suggested.length > 0)
  const multi = steps.length > 1
  const step = steps[Math.min(index, steps.length - 1)]!
  const napMinutes = napMinutesAt(napPos)
  const feelNow: TonightFeel = mode === 'nap' ? { sleepy: NAP_SLEEPY, mind: start.profileMind } : { sleepy, mind }
  const dayNow = dayLevel(day, start.hour)
  // Where their answers put them on the sound map, unless they moved themselves.
  const answeredSpot = mode === 'pick' ? pickSpotOf({ mind, body, day }, start.hour) : spotOf(feelNow)
  const spot = moved ?? answeredSpot

  // Every sound they could have, and the three nearest, worked out again only when where they are changes.
  // Read again each time it opens (`start`), so a sound they made since is on the map.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const candidates = useMemo(() => candidatesFor(unlocked), [unlocked, start])
  const stars = useMemo<MapStar[]>(() => candidates.list.map((c) => ({ id: c.id, spot: soundSpot(c), ink: soundInfo(c.id).ink })), [candidates])
  const choice = useMemo(
    // A sound already playing stays in the middle, until they move themselves on the map.
    () => chooseSounds(spot, candidates.list, { own: candidates.own, playing: moved ? null : start.before.id }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [spot.x, spot.y, candidates, moved === null, start],
  )
  useEffect(() => setSelected(choice.selected), [choice])
  const selectedId = choice.options[selected] ?? choice.options[0] ?? null
  const napAlarmOn = useSettings((s) => s.napAlarm)
  // Turned off in iPhone Settings since they switched it on: no alarm, and the plan says so.
  const alarmPermission = useAlarmPermission()
  const napRings = napAlarmOn && canUseAlarms(unlocked) && alarms.kind !== 'none' && alarmPermission !== 'denied'
  const selectedPlaying = useSound((s) => s.playing && selectedId !== null && (s.presetId === selectedId || s.mixMeta?.id === selectedId))
  const playingId = useSound((s) => (s.playing ? (s.presetId ?? s.mixMeta?.id ?? null) : null))
  const pickTimerSaved = useSettings((s) => s.pickTimer)
  const pickTimer = pickTimerFor(pickTimerSaved, unlocked)
  const pickTimerShown = pickTimer === 0 ? copy.untilStopped : copy.minutes(pickTimer)
  /** What a sound tried here plays with: the pick's own timer, else their sound timer. */
  const timerNow = () => (mode === 'pick' ? pickTimer : useSettings.getState().sleepTimer)

  /** The dark is for a nap: the one set up here, or the one they're playing before. */
  const planned = useSession((s) => napOf(s.phase) !== null)
  const napping = mode === 'nap' || planned
  const breathing = open && step === 'breath'
  useEffect(() => {
    if (!breathing) return
    useNav.getState().setBreathing(true)
    return () => useNav.getState().setBreathing(false)
  }, [breathing])
  // The dark came without them (their time was up): nothing here is left to ask.
  const dark = useSession((s) => isDark(s.phase))
  const onCloseRef = useLatest(onClose)
  useEffect(() => {
    if (open && dark && !committed.current) onCloseRef.current()
  }, [open, dark, onCloseRef])

  /** Closed without starting: a sound they tried here goes back to what it was. */
  const cancel = () => {
    if (!committed.current && previewed.current) {
      const { before } = start
      useSettings.getState().set({ sessionPreset: before.sessionPreset })
      const timer = useSettings.getState().sleepTimer
      if (before.playing && before.id) playChosenSound(before.id, timer)
      else if (before.playing && before.mix) useSound.getState().playMix(before.mix, timer, before.meta)
      else if (!before.playing) useSound.getState().stop(0.6)
    }
    onClose()
  }

  const goTo = (i: number) => {
    feel('tick')
    setIndex(Math.max(0, Math.min(steps.length - 1, i)))
  }
  const asking = step === 'sleepy' || step === 'mind' || step === 'body' || step === 'day'
  const next = () => {
    if (asking) answered.current = true
    // Answers changed since they moved themselves on the map: the answers decide again.
    setMoved(null)
    goTo(index + 1)
  }
  const skip = () => {
    setMoved(null)
    goTo(steps.indexOf('sound'))
  }

  const pickSound = (i: number) => {
    const id = choice.options[i]
    if (!id) return
    feel('tick')
    setSelected(i)
    // With a sound already playing, the one they pick takes its place, to hear. With nothing playing it
    // stays quiet: picking a sound only chooses it, and it starts with the nap or the wind down.
    if (!start.before.playing) return
    previewed.current = true
    playChosenSound(id, timerNow())
  }

  /** A row's own play/pause: hear it (and pick it), or stop it. Closing the sheet still puts back what was playing. */
  const playOrPause = (i: number) => {
    const id = choice.options[i]
    if (!id) return
    previewed.current = true
    const s = useSound.getState()
    if (s.playing && (s.presetId === id || s.mixMeta?.id === id)) {
      s.stop(0.4)
      return
    }
    setSelected(i)
    playChosenSound(id, timerNow())
  }

  /**
   * The pick's timer, remembered for next time: a tap steps to the next
   * choice, a hold lists them all. Its lengths are Premium: on the free plan
   * a length opens Premium instead.
   */
  const setPickTimer = (choice: number) => {
    if (!canUseTimer(choice, unlocked)) {
      useNav.getState().openPaywall('timer')
      return
    }
    feel('tick')
    useSettings.getState().set({ pickTimer: choice })
  }
  const stepTimer = () => {
    if (!unlocked) {
      useNav.getState().openPaywall('timer')
      return
    }
    setPickTimer(PICK_TIMERS[(PICK_TIMERS.indexOf(pickTimer) + 1) % PICK_TIMERS.length]!)
  }

  const readyMinutes = start.length.options[lengthAt] ?? start.length.minutes

  /** Getting ready for bed starts, with a game or without. */
  const startBed = () => {
    if (!selectedId || committed.current) return
    committed.current = true
    if (answered.current) rememberTonight({ sleepy, mind })
    startWindDown(readyMinutes, selectedId)
    onClose()
  }

  /** A game first: getting ready for bed goes on around it, or a nap follows it. */
  const play = (id: GameId) => {
    if (!selectedId || committed.current) return
    if (mode === 'nap') {
      committed.current = true
      playBeforeNap(NAP_PLAY_DEFAULT, napMinutes, selectedId)
      onClose()
    } else {
      startBed()
    }
    launchGame(id)
  }

  /** The sound step's button: on to what's next, or, with nothing after it, start. */
  const soundChosen = () => {
    if (!selectedId) return
    if (mode === 'pick') {
      if (committed.current) return
      committed.current = true
      // The body stands in for how sleepy they are, for tonight's games.
      if (answered.current) rememberTonight({ sleepy: sleepyOfBody(body), mind })
      feel('commit')
      playChosenSound(selectedId, pickTimer)
      // Already playing (they tried it here): it still fades on the pick's timer, which stays the pick's own.
      useSound.getState().setTimer(pickTimer, { remember: false })
      onClose()
      return
    }
    if (steps[index + 1]) goTo(index + 1)
    else startBed()
  }

  const breatheOut = () => {
    if (committed.current) return
    committed.current = true
    if (mode === 'nap') takeANap(napMinutes, selectedId)
    else goToSleep()
    timers.later(() => onClose(), CLOSE_AFTER_MS)
  }

  // One height for every step, so nothing moves as they go; the buttons sit under it, on the sheet's bottom edge.
  const scale = Math.min(MAX_FONT_SCALE, Math.max(1, fontScale))
  const bodyH = Math.round(Math.min(540, Math.max(440, screenH * 0.6)) + (scale - 1) * 150)
  const moving = open && appActive && !reduced

  const outNow = phase === 'out'

  const content = (() => {
    if (mode === 'pick' && (step === 'mind' || step === 'body' || step === 'day')) {
      const ask = (() => {
        if (step === 'mind') {
          const k = stageOf(mind)
          return {
            picture: (h: number) => (
              <MindThread
                mind={mindLive}
                height={h}
                active={moving}
                onSeek={(x) => {
                  answered.current = true
                  if (stageOf(x) !== stageOf(mindLive.get())) feel('tick')
                  mindLive.set(x)
                  setMind(x)
                }}
              />
            ),
            verdict: { ink: inkAt(MIND_INKS, (k + 0.5) / 4), tag: copy.mindStages[k]!, line: copy.mindLines[k]! },
            slider: (
              <PillSlider
                value={mind}
                title={copy.mindLabel}
                label={copy.mindTitle}
                valueLabel={(x) => copy.mindStages[stageOf(x)]!}
                fillColors={PICK_MIND_FILLS}
                ticks={FEEL_TICKS}
                liveValue={mindLive}
                onChange={(x) => {
                  answered.current = true
                  setMind(x)
                }}
                left={<Minus size={17} strokeWidth={1.8} color={color.ink3} />}
                right={<Activity size={17} strokeWidth={1.8} color={color.ink2} />}
              />
            ),
          }
        }
        if (step === 'body') {
          const k = stageOf(body)
          return {
            picture: (h: number) => (
              <BodyPulse
                body={bodyLive}
                height={h}
                active={moving}
                onSeek={(x) => {
                  answered.current = true
                  if (stageOf(x) !== stageOf(bodyLive.get())) feel('tick')
                  bodyLive.set(x)
                  setBody(x)
                }}
              />
            ),
            verdict: { ink: inkAt(BODY_INKS, (k + 0.5) / 4), tag: copy.bodyStages[k]!, line: copy.bodyLines[k]! },
            slider: (
              <PillSlider
                value={body}
                title={copy.bodyLabel}
                label={copy.bodyTitle}
                valueLabel={(x) => copy.bodyStages[stageOf(x)]!}
                fillColors={PICK_BODY_FILLS}
                ticks={FEEL_TICKS}
                liveValue={bodyLive}
                onChange={(x) => {
                  answered.current = true
                  setBody(x)
                }}
                left={<Snail size={17} strokeWidth={1.8} color={color.ink3} />}
                right={<Rabbit size={17} strokeWidth={1.8} color={color.ink2} />}
              />
            ),
          }
        }
        const k = stageOf(dayNow)
        // No slider: the glasses are the control, one per part of the day so far.
        return {
          picture: (h: number) => (
            <DayGlasses
              values={day}
              hour={start.hour}
              height={h}
              active={moving}
              names={copy.dayParts}
              words={(v) => copy.dayStages[stageOf(v)]!}
              later={copy.later}
              onPart={(i, v) => {
                answered.current = true
                // A tick as the part's word changes, like a slider's.
                if (stageOf(v) !== stageOf(day[i])) feel('tick')
                setDay(day.map((was, j) => (j === i ? v : was)) as unknown as PickFeel['day'])
              }}
            />
          ),
          verdict: { ink: inkAt(DAY_INKS, (k + 0.5) / 4), tag: copy.dayStages[k]!, line: dayLineOf(day, start.hour) },
          slider: null,
        }
      })()
      return (
        <View style={styles.fill}>
          <Measured style={styles.fill}>{ask.picture}</Measured>
          <Verdict {...ask.verdict} />
          {ask.slider}
        </View>
      )
    }
    if (step === 'sleepy' || step === 'mind') {
      return (
        <View style={styles.fill}>
          <Measured style={styles.fill}>
            {(h) => <SleepyMoon sleepy={sleepyLive} mind={mindLive} height={h} active={moving} />}
          </Measured>
          {step === 'sleepy' ? (
            <PillSlider
              value={sleepy}
              title={copy.sleepyLabel}
              label={copy.sleepyTitle}
              valueLabel={(x) => copy.sleepyStages[stageOf(x)]!}
              fillColors={SLEEPY_FILLS}
              ticks={FEEL_TICKS}
              liveValue={sleepyLive}
              onChange={(x) => {
                answered.current = true
                setSleepy(x)
              }}
              left={<Eye size={17} strokeWidth={1.8} color={color.ink3} />}
              right={<Moon size={17} strokeWidth={1.8} color={color.ink2} />}
            />
          ) : (
            <PillSlider
              value={mind}
              title={copy.mindLabel}
              label={copy.mindTitle}
              valueLabel={(x) => copy.mindStages[stageOf(x)]!}
              fillColors={MIND_FILLS}
              ticks={FEEL_TICKS}
              liveValue={mindLive}
              onChange={(x) => {
                answered.current = true
                setMind(x)
              }}
              left={<Minus size={17} strokeWidth={1.8} color={color.ink3} />}
              right={<Activity size={17} strokeWidth={1.8} color={color.ink2} />}
            />
          )}
        </View>
      )
    }
    if (step === 'length') {
      const kind = napKind(napMinutes)
      return (
        <View style={styles.fill}>
          <Measured style={styles.fill}>
            {(h) => (
              <NapWaves
                length={napLive}
                height={h}
                active={moving}
                labels={{ awake: copy.awake, deep: copy.deepSleep }}
                onSeek={(x) => {
                  feel('tick')
                  napLive.set(x)
                  setNapPos(x)
                }}
              />
            )}
          </Measured>
          <Verdict ink={NAP_INK[kind]} tag={copy.nap[kind].tag} line={copy.nap[kind].line} />
          <PillSlider
            value={napPos}
            title={copy.napLabel}
            label={copy.napTitle}
            valueLabel={(x) => copy.minutes(napMinutesAt(x))}
            fillColors={NAP_FILLS}
            fillStops={NAP_STOPS}
            ticks={NAP_TICKS}
            liveValue={napLive}
            onChange={setNapPos}
            left={<Timer size={17} strokeWidth={1.8} color={color.ink3} />}
            right={<Moon size={17} strokeWidth={1.8} color={color.ink2} />}
          />
          {alarms.kind !== 'none' ? (
            <NapAlarmSwitch
              clock={clock12(new Date(Date.now() + napMinutes * 60_000))}
              permission={alarmPermission}
              onLocked={() => {
                // One sheet at a time: this one goes, Premium comes up (as the timer hands over).
                cancel()
                useNav.getState().openPaywall('alarm')
              }}
            />
          ) : null}
        </View>
      )
    }
    if (step === 'sound') {
      const three = choice.options.length === 3
      return (
        <View style={styles.fill}>
          <View style={styles.rows}>
            {choice.options.map((id, i) => (
              <SoundRow
                key={id}
                id={id}
                picked={i === selected}
                // The middle one is picked for how they feel; once they try another, only what's playing is said.
                best={i === 1 && three && !choice.keptPlaying}
                onPress={() => pickSound(i)}
                onPlay={() => playOrPause(i)}
              />
            ))}
          </View>
          {/* The map under the sounds, near the thumb: drag "You", or tap one of the three. */}
          <Measured style={[styles.fill, styles.map]}>
            {(h) => (
              <SoundMap
                stars={stars}
                lit={choice.options}
                selected={selectedId}
                playing={playingId}
                you={spot}
                home={answeredSpot}
                away={moved !== null}
                height={h}
                active={moving}
                labels={copy.map}
                onMove={(p) => {
                  // A tick as the three change under the finger, like a slider's step.
                  const next = chooseSounds(p, candidates.list, { own: candidates.own })
                  if (next.options.join() !== choice.options.join()) feel('tick')
                  setMoved(p)
                }}
                onSelect={(id) => pickSound(choice.options.indexOf(id))}
                onBack={() => {
                  // Coming to rest on Suggested, under the finger.
                  feel('settle')
                  setMoved(null)
                }}
              />
            )}
          </Measured>
          {mode === 'pick' ? (
            <StepRow
              label={copy.timer}
              value={pickTimerShown}
              a11y={{ label: copy.timerLabel(pickTimerShown), hint: copy.timerHint }}
              onStep={stepTimer}
              style={styles.timerRow}
            />
          ) : mode === 'nap' ? (
            <PlanRow
              items={[
                { icon: Moon, time: copy.now, caption: copy.napDark },
                napRings
                  ? { icon: AlarmClock, time: clock12(new Date(Date.now() + napMinutes * 60_000)), caption: alarmCopy.rings }
                  : { icon: VolumeX, time: clock12(new Date(Date.now() + napMinutes * 60_000)), caption: copy.soundOff },
              ]}
              span={copy.minutes(napMinutes)}
            />
          ) : (
            <BedPlan
              length={readyMinutes}
              toBedtime={start.length.toBedtime && lengthAt === 0}
              onLength={() => {
                feel('tick')
                setLengthAt((lengthAt + 1) % start.length.options.length)
              }}
            />
          )}
        </View>
      )
    }
    if (step === 'play') {
      return (
        <PlayFirstStep games={suggested} onPlay={play} />
      )
    }
    return <BreathStep nap={napping} active={open && step === 'breath'} onPhase={setPhase} onOut={breatheOut} />
  })()

  /**
   * Each step in one place: its title, the line under it, its big button, and
   * Skip. Asking steps skip to the sound; Play first's Skip is going on
   * without a game, so it's the step's only button.
   */
  const view: { title: string; line: string | null; next: { label: string; onPress: () => void } | null; skip: (() => void) | null } = (() => {
    const onToNext = { label: copy.next, onPress: next }
    switch (step) {
      case 'sleepy':
        return { title: copy.sleepyTitle, line: null, next: onToNext, skip }
      case 'mind':
        return { title: copy.mindTitle, line: null, next: onToNext, skip }
      case 'body':
        return { title: copy.bodyTitle, line: null, next: onToNext, skip }
      case 'day':
        return { title: copy.dayTitle(start.hour), line: null, next: onToNext, skip }
      case 'length':
        return { title: copy.napTitle, line: null, next: onToNext, skip }
      case 'sound': {
        // What they said, in a line, once they've said it.
        const line =
          mode === 'nap' || !answered.current
            ? null
            : mode === 'pick'
              ? copy.pickLine(copy.mindWords[stageOf(mind)]!, copy.bodyWords[stageOf(body)]!, copy.dayWords[stageOf(dayNow)]!)
              : copy.feelLine(copy.sleepyWords[stageOf(sleepy)]!, copy.mindWords[stageOf(mind)]!)
        const label = mode === 'pick' ? (selectedPlaying ? copy.done : copy.play) : steps[index + 1] ? copy.next : copy.start
        return { title: mode === 'nap' ? copy.napSoundTitle : mode === 'pick' ? copy.pickTitle : copy.soundTitle, line, next: { label, onPress: soundChosen }, skip: null }
      }
      case 'play':
        return { title: playCopy.title, line: null, next: null, skip: mode === 'nap' ? () => goTo(index + 1) : startBed }
      case 'breath':
        return { title: '', line: null, next: null, skip: null }
    }
  })()
  const { title, line: subtitle } = view

  const label = napping ? goodnightCopy.readyForNap : mode === 'sleep' ? goodnightCopy.readyForSleep : mode === 'pick' ? copy.pickTitle : copy.sleepyTitle

  // One row, always the same height, on the sheet's bottom edge: Skip beside Next, Next alone, or Skip alone.
  // The breath has none (the moon is the button), so the row keeps its place empty.
  const actions = multi ? (
    <View style={styles.actions}>
      {view.skip ? (
        <View style={styles.skip}>
          <Button variant="quiet" block onPress={view.skip}>
            {copy.skip}
          </Button>
        </View>
      ) : null}
      {view.next ? (
        <View style={styles.primary}>
          <Button variant="primary" block onPress={view.next.onPress}>
            {view.next.label}
          </Button>
        </View>
      ) : null}
      {!view.next && !view.skip ? <View style={styles.primarySlot} /> : null}
    </View>
  ) : undefined

  return (
    <Sheet
      open={open}
      onClose={outNow ? () => {} : cancel}
      onDismiss={onDismiss}
      onBack={multi && index > 0 && !outNow ? () => goTo(index - 1) : null}
      label={label}
      compact={!multi}
      keepOverCurtain={step === 'breath'}
      darkenMs={outNow ? (reduced ? 200 : GOODNIGHT_FADE_MS) : null}
      footer={actions}
    >
      {multi ? (
        // A step at a time, the whole of it (title and all) fading out and the next fading in, in place.
        <FadeSwap swapKey={step} reduced={reduced} style={{ height: bodyH }}>
          {step !== 'breath' ? (
            <View style={styles.head}>
              <Text style={[styles.title, { color: color.ink }]} accessibilityRole="header">
                {title}
              </Text>
              {subtitle ? <Text style={[styles.subtitle, { color: color.ink2 }]}>{subtitle}</Text> : null}
            </View>
          ) : null}
          {content}
        </FadeSwap>
      ) : (
        content
      )}
    </Sheet>
  )
}

/** Gives its child the height it was laid out at (the pictures draw to a number). */
function Measured({ style, children }: { style: StyleProp<ViewStyle>; children: (height: number) => React.ReactNode }) {
  const [h, setH] = useState(0)
  return (
    <View style={style} onLayout={(e: LayoutChangeEvent) => setH(Math.round(e.nativeEvent.layout.height))}>
      {h > 0 ? children(h) : null}
    </View>
  )
}

/** Under a question's picture: the slider's word in its colour, and one plain line. */
function Verdict({ ink, tag, line }: { ink: string; tag: string; line: string }) {
  const { color } = useTokenColors()
  return (
    <View style={styles.verdict} accessibilityLiveRegion="polite">
      <Text style={[styles.verdictTag, { color: ink, borderColor: rgbaOf(ink, 0.4) }]}>{tag}</Text>
      <Text style={[styles.verdictLine, { color: color.ink2 }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
        {line}
      </Text>
    </View>
  )
}

/** The line under the day: only the morning so far, the same all day, or which part stood out. */
function dayLineOf(day: PickFeel['day'], hour: number): string {
  const n = dayPartsSoFar(hour)
  if (n === 1) return copy.dayMorning
  const so = day.slice(0, n)
  const hi = so.indexOf(Math.max(...so))
  const lo = so.indexOf(Math.min(...so))
  if (so[hi]! - so[lo]! < 0.18) return copy.daySame
  return so[hi]! >= 0.5 ? copy.dayHardest(copy.dayPartWords[hi]!) : copy.dayEasiest(copy.dayPartWords[lo]!)
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  head: {
    gap: 4,
    marginTop: 2,
    marginBottom: 12,
  },
  title: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '600',
    letterSpacing: -0.45,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 20,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
  },
  skip: {
    flex: 1,
  },
  primary: {
    flex: 2,
  },
  timerRow: {
    marginTop: 'auto',
    paddingTop: 8,
  },
  primarySlot: {
    height: 52,
  },
  verdict: {
    justifyContent: 'center',
    gap: 6,
    paddingTop: 10,
    paddingBottom: 14,
  },
  verdictTag: {
    alignSelf: 'flex-start',
    fontSize: 12.5,
    fontWeight: '600',
    borderWidth: 1,
    borderRadius: 11,
    overflow: 'hidden',
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  verdictLine: {
    fontSize: 14.5,
    lineHeight: 20,
  },
  map: {
    marginTop: 16,
  },
  rows: {
    gap: 8,
  },
})
