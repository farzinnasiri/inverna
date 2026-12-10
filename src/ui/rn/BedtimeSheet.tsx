import { useEffect, useMemo, useRef, useState } from 'react'
import { Linking, Pressable, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native'
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import Svg, { Defs, Line, LinearGradient, Stop } from 'react-native-svg'
import { Activity, AlarmClock, ChevronsUpDown, Eye, Lock, Minus, Moon, Pause, Play, Rabbit, Snail, Timer, Volume2, VolumeX, type LucideIcon } from 'lucide-react-native'
import { allowedTimer, canPlayPreset, canUseAlarms, canUseSavedSound, canUseTimer, PICK_TIMERS, pickTimerFor } from '@/core/access'
import { paletteFamily, resolveBackdrop, SCENE_PALETTES } from '@/core/backdrop/scenes'
import { effectiveSchedule } from '@/core/night'
import { PRESETS, presetById, type SoundIconId } from '@/core/sound/catalog'
import {
  chooseSounds,
  dayHour,
  dayLevel,
  dayPartsSoFar,
  defaultBody,
  defaultMind,
  defaultSleepy,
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
import { alarm as alarmCopy, bedtimeSheet as copy, breath as breathCopy, goodnight as goodnightCopy } from '@/ui/copy'
import { feel } from '@/ui/feel'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { clock12 } from '@/ui/rn/play/hero'
import { Text, MAX_FONT_SCALE } from '@/ui/rn/Text'
import { tonightFeelOf, useSettings } from '@/ui/state/settings'
import { PLAYS_PAST_LIGHTS_OUT_MIN, playChosenSound, useSound } from '@/ui/state/sound'
import { useNav, type BedtimeMode } from '@/ui/state/nav'
import { useIsUnlocked } from '@/ui/state/unlock'
import { allowAlarms, useAlarmPermission } from '@/ui/alarms'
import { goToSleep, rememberTonight, startWindDown, takeANap } from '@/ui/windDown'
import { NAP_FRESH, NAP_FULL, NAP_GROGGY, NapWaves, SleepyMoon } from './BedtimePictures'
import { BODY_INKS, BodyPulse, DAY_INKS, DayGlasses, inkAt, MIND_INKS, MindThread, SoundMap, type MapStar } from './PickPictures'
import { Button, PillSlider, Sheet, Toggle } from './controls'
import { GlassLens, GlassSurface, GLASS_TINT, RadialGlow } from './Glass'
import { useAppActive, useFeedback, useLatest, useReducedMotion, useTimers } from './hooks'
import { FadeSwap } from './motion'
import { GOODNIGHT_FADE_MS } from './SessionCurtain'
import { UPGRADE_INK } from './Paywall'
import { MOON_INK } from './SleepMoon'
import { SoundGlyph } from './SoundGlyph'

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
 * - sleep (a game's moon at night): only the breath.
 *
 * The sliders start where they most likely are (core/tonight), so Next is
 * often all it takes; Skip goes straight to the sound. The sound step is the
 * same for all three: the sound map (where they are, the three nearest lit),
 * the three to play, and what happens next (or the pick's timer). The sheet keeps one
 * height through every step: what changes fades in place, and nothing moves.
 */

type Step = 'sleepy' | 'mind' | 'body' | 'day' | 'length' | 'sound' | 'breath'

const STEPS: Record<BedtimeMode, readonly Step[]> = {
  bed: ['sleepy', 'mind', 'sound'],
  pick: ['mind', 'body', 'day', 'sound'],
  nap: ['length', 'sound', 'breath'],
  sleep: ['breath'],
}

/** The sliders' fills, changing colour as they go: warm and awake to moonlight; a calm blue to a busy orange (as in onboarding). */
const SLEEPY_FILLS = ['rgba(242, 196, 110, 0.24)', 'rgba(138, 166, 255, 0.36)'] as const
const MIND_FILLS = ['rgba(143, 176, 255, 0.22)', 'rgba(242, 148, 74, 0.34)'] as const
const rgbaOf = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`
}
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

/** One breath before sleep: in while the moon is held, a short hold, then let go and out. */
const IN_MS = 3000
const HOLD_MS = 2000
const OUT_MS = 4200
const NUDGE_AFTER_MS = 4000
/** Letting go is lights out at once; the sheet darkens with Goodnight, then goes. */
const CLOSE_AFTER_MS = GOODNIGHT_FADE_MS + 200
const LENS = 132
const MOON_GLOW = '#B9C6FF'
const MOON_GLOW_STOPS = [[0, 0.5], [0.45, 0.28], [0.8, 0.08], [1, 0]] as const

type BreathPhase = 'idle' | 'in' | 'hold' | 'ready' | 'nudge' | 'out'

interface Props {
  open: boolean
  mode: BedtimeMode
  onClose: () => void
}

/** The app's one bedtime sheet for Play and Sounds, opened through nav (games have their own, for their moon). */
export function BedtimeHost() {
  const mode = useNav((s) => s.bedtime)
  const [shown, setShown] = useState<BedtimeMode>(mode ?? 'bed')
  if (mode && mode !== shown) setShown(mode)
  return <BedtimeSheet open={mode !== null} mode={mode ?? shown} onClose={() => useNav.getState().setBedtime(null)} />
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

interface SoundInfo {
  name: string
  icon: SoundIconId
  ink: string
  why: string
  /** A few words: what's in it. */
  hint: string
  own: boolean
}

function soundInfo(id: string): SoundInfo {
  const preset = presetById(id)
  if (preset) {
    return { name: preset.name, icon: preset.icon, ink: SCENE_PALETTES[preset.scene].caustic, why: copy.why[id] ?? preset.hint, hint: preset.hint, own: false }
  }
  const mine = useSettings.getState().customSounds.find((s) => s.id === id)
  const mix = mine?.mix ?? null
  return {
    name: mine?.name ?? 'Your sound',
    icon: mine?.icon ?? 'mix',
    ink: SCENE_PALETTES[paletteFamily(resolveBackdrop(null, mix))].caustic,
    why: copy.ownWhy,
    hint: mine?.hint || copy.ownWhy,
    own: true,
  }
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

function BedtimeBody({ open, mode, onClose, onDismiss }: Props & { onDismiss: () => void }) {
  const { color } = useTokenColors()
  const reduced = useReducedMotion()
  const appActive = useAppActive()
  const unlocked = useIsUnlocked()
  const { fontScale, height: screenH } = useWindowDimensions()
  const steps = STEPS[mode]
  const multi = steps.length > 1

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
  /** What a sound tried here plays with: the pick's own timer, else their sound timer. */
  const timerNow = () => (mode === 'pick' ? pickTimer : useSettings.getState().sleepTimer)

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

  const commit = () => {
    if (!selectedId) return
    if (mode === 'bed' && answered.current) rememberTonight({ sleepy, mind })
    // The body stands in for how sleepy they are, for tonight's games.
    if (mode === 'pick' && answered.current) rememberTonight({ sleepy: sleepyOfBody(body), mind })
    if (mode === 'bed') {
      committed.current = true
      startWindDown(start.length.options[lengthAt] ?? start.length.minutes, selectedId)
      onClose()
      return
    }
    if (mode === 'pick') {
      committed.current = true
      feel('commit')
      playChosenSound(selectedId, pickTimer)
      // Already playing (they tried it here): it still fades on the pick's timer, which stays the pick's own.
      useSound.getState().setTimer(pickTimer, { remember: false })
      onClose()
      return
    }
    // A nap: on to the breath.
    goTo(index + 1)
  }

  const breatheOut = () => {
    committed.current = true
    if (mode === 'nap') takeANap(napMinutes, selectedId)
    else goToSleep()
    timers.later(() => onClose(), CLOSE_AFTER_MS)
  }

  // One height for every step, so nothing moves as they go; the buttons sit under it, on the sheet's bottom edge.
  const scale = Math.min(MAX_FONT_SCALE, Math.max(1, fontScale))
  const bodyH = Math.round(Math.min(540, Math.max(440, screenH * 0.6)) + (scale - 1) * 150)
  const moving = open && appActive && !reduced

  const title =
    step === 'sleepy'
      ? copy.sleepyTitle
      : step === 'mind'
        ? copy.mindTitle
        : step === 'body'
          ? copy.bodyTitle
          : step === 'day'
            ? copy.dayTitle(start.hour)
            : step === 'length'
              ? copy.napTitle
              : step === 'sound'
                ? mode === 'nap'
                  ? copy.napSoundTitle
                  : mode === 'pick'
                    ? copy.pickTitle
                    : copy.soundTitle
                : ''
  // Under the sound step's title, for getting ready and picking: what they said, in a line.
  const subtitle =
    step !== 'sound' || mode === 'nap' || !answered.current
      ? null
      : mode === 'pick'
        ? copy.pickLine(copy.mindWords[stageOf(mind)]!, copy.bodyWords[stageOf(body)]!, copy.dayWords[stageOf(dayNow)]!)
        : copy.feelLine(copy.sleepyWords[stageOf(sleepy)]!, copy.mindWords[stageOf(mind)]!)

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
            <PickTimer value={pickTimer} onStep={stepTimer} />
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
              length={start.length.options[lengthAt] ?? start.length.minutes}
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
    return <BreathStep nap={mode === 'nap'} active={open && step === 'breath'} onPhase={setPhase} onOut={breatheOut} />
  })()

  const primary =
    asking || step === 'length'
      ? { label: copy.next, onPress: next }
      : step === 'sound'
        ? {
            label: mode === 'bed' ? copy.start : mode === 'nap' ? copy.next : selectedPlaying ? copy.done : copy.play,
            onPress: commit,
          }
        : null
  const canSkip = asking || step === 'length'

  const label = mode === 'nap' ? goodnightCopy.readyForNap : mode === 'sleep' ? goodnightCopy.readyForSleep : mode === 'pick' ? copy.pickTitle : copy.sleepyTitle

  // One row, always the same height, on the sheet's bottom edge: Skip beside Next, or the step's one button.
  // The breath has none (the moon is the button), so the row keeps its place empty.
  const actions = multi ? (
    <View style={styles.actions}>
      {primary ? (
        <>
          {canSkip ? (
            <View style={styles.skip}>
              <Button variant="quiet" block onPress={skip}>
                {copy.skip}
              </Button>
            </View>
          ) : null}
          <View style={styles.primary}>
            <Button variant="primary" block onPress={primary.onPress}>
              {primary.label}
            </Button>
          </View>
        </>
      ) : (
        <View style={styles.primarySlot} />
      )}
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

/**
 * Help me pick a sound's timer: what it's set to, as a button that steps to
 * the next length (15 min … 90 min, then Until I stop). Kept for next time.
 * A plain button: a hold menu (Expo UI's Host) never drew inside this sheet.
 */
function PickTimer({ value, onStep }: { value: number; onStep: () => void }) {
  const { color } = useTokenColors()
  const shown = value === 0 ? copy.untilStopped : copy.minutes(value)
  return (
    <View style={styles.timerRow}>
      <Timer size={17} strokeWidth={1.8} color={color.ink2} />
      <Text style={[styles.timerText, { color: color.ink }]} numberOfLines={1}>
        {copy.timer}
      </Text>
      <Pressable
        onPress={onStep}
        accessibilityRole="button"
        accessibilityLabel={copy.timerLabel(shown)}
        accessibilityHint={copy.timerHint}
        hitSlop={8}
        style={({ pressed }) => [styles.timerHold, { opacity: pressed ? 0.7 : 1 }]}
      >
        <GlassSurface variant="pill" radius={15} tint={GLASS_TINT.selected} style={styles.timerButton}>
          <Text style={[styles.planTime, { color: color.ink, flexShrink: 1 }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
            {shown}
          </Text>
          <ChevronsUpDown size={12} strokeWidth={2} color={color.ink2} />
        </GlassSurface>
      </Pressable>
    </View>
  )
}

/**
 * One of the three sounds, as a row: its icon, its name and why it suits
 * them, and a word on the right only where there's something to say (it's
 * playing, it's the best for now, it's theirs).
 */
function SoundRow({
  id,
  picked,
  best,
  onPress,
  onPlay,
}: {
  id: string
  picked: boolean
  best: boolean
  onPress: () => void
  onPlay: () => void
}) {
  const { color } = useTokenColors()
  const info = soundInfo(id)
  const playing = useSound((s) => s.playing && (s.presetId === id || s.mixMeta?.id === id))
  const tag = playing ? copy.playingTag : best ? copy.bestTag : null
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: picked }}
      accessibilityLabel={`${info.name}${tag ? `, ${tag}` : ''}. ${info.why}`}
      style={({ pressed }) => [{ transform: [{ scale: pressed ? 0.98 : 1 }] }]}
    >
      <GlassSurface
        variant="card"
        radius={18}
        tint={picked ? rgbaOf(info.ink, 0.18) : undefined}
        interactive
        style={[styles.row, picked ? { borderColor: rgbaOf(info.ink, 0.55) } : null]}
      >
        <View style={[styles.rowIcon, { backgroundColor: rgbaOf(info.ink, picked ? 0.22 : 0.1) }]}>
          <SoundGlyph icon={info.icon} size={17} color={picked ? info.ink : color.ink2} />
        </View>
        <View style={styles.rowWords}>
          <View style={styles.rowTop}>
            <Text style={[styles.rowName, { color: color.ink }]} numberOfLines={1}>
              {info.name}
            </Text>
            {tag ? (
              <Text style={[styles.rowTag, { color: info.ink, borderColor: rgbaOf(info.ink, 0.4) }]} numberOfLines={1}>
                {tag}
              </Text>
            ) : null}
          </View>
          {/* Cut in the middle, never shrunk: their own sound's list of parts can run long. */}
          <Text style={[styles.rowWhy, { color: color.ink3 }]} numberOfLines={1} adjustsFontSizeToFit={false} ellipsizeMode="middle">
            {info.hint}
          </Text>
        </View>
        {/* Its own button at the row's end, centred: the words keep their place, only a little narrower. */}
        <Pressable
          onPress={onPlay}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={`${playing ? copy.pauseSound : copy.playSound} ${info.name}`}
          style={({ pressed }) => [
            styles.rowPlay,
            { backgroundColor: rgbaOf(info.ink, playing ? 0.24 : 0.12), borderColor: rgbaOf(info.ink, playing ? 0.5 : 0.28) },
            pressed ? { transform: [{ scale: 0.92 }] } : null,
          ]}
        >
          {playing ? (
            <Pause size={15} strokeWidth={2.2} color={info.ink} fill={info.ink} />
          ) : (
            <Play size={15} strokeWidth={2.2} color={info.ink} fill={info.ink} style={{ marginLeft: 2 }} />
          )}
        </Pressable>
      </GlassSurface>
    </Pressable>
  )
}

/** Getting ready, as three moments: the sound starts, the screen goes dark (tap the time to change it), the sound fades. */
function BedPlan({ length, toBedtime, onLength }: { length: number; toBedtime: boolean; onLength: () => void }) {
  const timer = useSettings((s) => s.sleepTimer)
  const unlocked = useIsUnlocked()
  const now = Date.now()
  const dark = new Date(now + length * 60_000)
  const allNight = allowedTimer(timer, unlocked) === 0
  return (
    <PlanRow
      items={[
        { icon: Play, time: copy.now, caption: copy.soundOn },
        {
          icon: Moon,
          time: clock12(dark),
          caption: toBedtime ? copy.bedtime : copy.darkAt,
          onPress: onLength,
          a11y: { label: copy.lengthLabel(clock12(dark), length), hint: copy.lengthHint },
        },
        allNight
          ? { icon: Volume2, time: copy.allNight, caption: copy.soundStays }
          : { icon: VolumeX, time: clock12(new Date(dark.getTime() + PLAYS_PAST_LIGHTS_OUT_MIN * 60_000)), caption: copy.soundOff },
      ]}
      span={copy.minutes(length)}
    />
  )
}

/**
 * A nap's alarm (Premium): "Wake me up at 3:15 PM", the time following the
 * slider. Turning it on asks iOS the first time; it's remembered for the next nap.
 * If iOS says no (then, or later in iPhone Settings), the switch shows off and
 * a button opens Settings; once they allow it there, the switch is back on.
 */
function NapAlarmSwitch({ clock, permission, onLocked }: { clock: string; permission: 'granted' | 'denied' | 'undetermined'; onLocked: () => void }) {
  const { color } = useTokenColors()
  const unlocked = useIsUnlocked()
  const on = useSettings((s) => s.napAlarm)
  const [denied, setDenied] = useState(false)
  // They asked for it here, then allowed it in Settings: it's on when they come back.
  useEffect(() => {
    if (!denied || permission !== 'granted') return
    setDenied(false)
    useSettings.getState().set({ napAlarm: true })
  }, [denied, permission])
  if (!unlocked) {
    return (
      <Pressable onPress={onLocked} accessibilityRole="button" style={({ pressed }) => [styles.alarmRow, { opacity: pressed ? 0.75 : 1 }]}>
        <AlarmClock size={17} strokeWidth={1.8} color={UPGRADE_INK} />
        <Text style={[styles.alarmText, { color: UPGRADE_INK }]} numberOfLines={1}>
          {alarmCopy.napLocked(clock)}
        </Text>
        <Lock size={14} strokeWidth={1.9} color={UPGRADE_INK} />
      </Pressable>
    )
  }
  const toggle = async (next: boolean) => {
    feel('tick')
    if (next && !(await allowAlarms())) {
      setDenied(true)
      return
    }
    setDenied(false)
    useSettings.getState().set({ napAlarm: next })
  }
  // Asked for, but iOS won't let it ring. Someone who never turned it on isn't told.
  const off = (on && permission === 'denied') || (denied && permission !== 'granted')
  return (
    <View style={styles.alarmRow}>
      <AlarmClock size={17} strokeWidth={1.8} color={on && !off ? color.accent : color.ink2} />
      <View style={styles.alarmWords}>
        <Text style={[styles.alarmText, { color: color.ink }]} numberOfLines={1}>
          {alarmCopy.napSwitch(clock)}
        </Text>
        {off ? (
          <Text style={[styles.alarmNote, { color: color.ink3 }]} numberOfLines={2}>
            {alarmCopy.napDenied}
          </Text>
        ) : on && alarms.kind === 'notification' ? (
          <Text style={[styles.alarmNote, { color: color.ink3 }]} numberOfLines={2}>
            {alarmCopy.notificationOnly}
          </Text>
        ) : null}
      </View>
      {off ? (
        <Button size="sm" onPress={() => void Linking.openSettings()}>
          {alarmCopy.allow}
        </Button>
      ) : (
        <Toggle label={alarmCopy.napSwitch(clock)} checked={on} onChange={(v) => void toggle(v)} />
      )}
    </View>
  )
}

export interface PlanItem {
  icon: LucideIcon
  time: string
  caption: string
  onPress?: () => void
  a11y?: { label: string; hint: string }
}

/**
 * What will happen, as two or three moments on a line: an icon, a time and a
 * few words each. The first stretch says how long, and fades from light to
 * moonlight like the screen does.
 */
export function PlanRow({ items, span }: { items: PlanItem[]; span: string }) {
  const { color } = useTokenColors()
  const [w, setW] = useState(0)
  const n = items.length
  const centre = (i: number) => (w / n) * (i + 0.5)
  return (
    <View style={styles.plan} onLayout={(e: LayoutChangeEvent) => setW(Math.round(e.nativeEvent.layout.width))}>
      {w > 0 ? (
        <Svg width={w} height={PLAN_DOT} style={styles.planLine} pointerEvents="none">
          <Defs>
            {/* In the row's own units: a gradient sized to a flat line's box has no height, and draws nothing. */}
            <LinearGradient id="dim" gradientUnits="userSpaceOnUse" x1={centre(0)} y1="0" x2={centre(1)} y2="0">
              <Stop offset="0" stopColor="#E2E6EC" stopOpacity={0.5} />
              <Stop offset="1" stopColor={MOON_INK} stopOpacity={0.4} />
            </LinearGradient>
          </Defs>
          <Line x1={centre(0) + PLAN_DOT / 2 + 6} y1={PLAN_DOT / 2} x2={centre(1) - PLAN_DOT / 2 - 6} y2={PLAN_DOT / 2} stroke="url(#dim)" strokeWidth={1.5} />
          {items.slice(2).map((_, k) => (
            <Line
              key={k}
              x1={centre(k + 1) + PLAN_DOT / 2 + 6}
              y1={PLAN_DOT / 2}
              x2={centre(k + 2) - PLAN_DOT / 2 - 6}
              y2={PLAN_DOT / 2}
              stroke={MOON_INK}
              strokeOpacity={0.3}
              strokeWidth={1.5}
              strokeDasharray="2 5"
            />
          ))}
        </Svg>
      ) : null}
      {w > 0 ? (
        <Text style={[styles.span, { left: centre(0), width: centre(1) - centre(0), color: color.ink3 }]} numberOfLines={1}>
          {span}
        </Text>
      ) : null}
      {items.map((it, i) => {
        const face = (
          <>
            <View style={[styles.planDot, { backgroundColor: i === 0 ? 'rgba(226, 230, 236, 0.1)' : 'rgba(138, 166, 255, 0.12)' }]}>
              <it.icon size={16} strokeWidth={1.8} color={i === 0 ? color.ink : MOON_INK} />
            </View>
            {it.onPress ? (
              <GlassSurface variant="pill" radius={13} tint={GLASS_TINT.selected} interactive style={styles.timeButton}>
                <Text style={[styles.planTime, { color: color.ink }]} numberOfLines={1}>
                  {it.time}
                </Text>
                <ChevronsUpDown size={11} strokeWidth={2} color={color.ink2} />
              </GlassSurface>
            ) : (
              <Text style={[styles.planTime, styles.planTimePlain, { color: color.ink }]} numberOfLines={1}>
                {it.time}
              </Text>
            )}
            <Text style={[styles.planCaption, { color: color.ink3 }]} numberOfLines={2}>
              {it.caption}
            </Text>
          </>
        )
        return it.onPress ? (
          <Pressable
            key={i}
            onPress={it.onPress}
            accessibilityRole="button"
            accessibilityLabel={it.a11y?.label}
            accessibilityHint={it.a11y?.hint}
            style={({ pressed }) => [styles.planItem, { opacity: pressed ? 0.75 : 1 }]}
          >
            {face}
          </Pressable>
        ) : (
          <View key={i} style={styles.planItem} accessible accessibilityLabel={`${it.time}: ${it.caption}`}>
            {face}
          </View>
        )
      })}
    </View>
  )
}

/**
 * One breath before sleep, as the moon's sheet always had it: hold the moon
 * to breathe in; it fills with moonlight, holds, and asks them to let go.
 * Letting go is the out-breath: Goodnight fades in while it lasts. Let go
 * during the in-breath and it simply empties again.
 */
function BreathStep({ nap, active, onPhase, onOut }: { nap: boolean; active: boolean; onPhase: (p: BreathPhase) => void; onOut: () => void }) {
  const { color } = useTokenColors()
  const { cue } = useFeedback()
  const reduced = useReducedMotion()
  const [phase, setPhaseState] = useState<BreathPhase>('idle')
  const fill = useSharedValue(0)
  const timers = useTimers()
  const onOutRef = useLatest(onOut)
  const onPhaseRef = useLatest(onPhase)
  const setPhase = (p: BreathPhase) => {
    setPhaseState(p)
    onPhaseRef.current(p)
  }

  useEffect(() => {
    timers.clear()
    if (!active) return
    setPhaseState('idle')
    onPhaseRef.current('idle')
    fill.set(0)
  }, [active, fill, timers, onPhaseRef])

  const ease = (to: number, ms: number) => withTiming(to, { duration: ms, easing: Easing.inOut(Easing.sin), reduceMotion: ReduceMotion.Never })

  const pressIn = () => {
    if (phase !== 'idle') return
    setPhase('in')
    fill.set(ease(1, IN_MS))
    timers.later(() => feel('tick'), 1000)
    timers.later(() => feel('tick'), 2000)
    timers.later(() => {
      feel('settle')
      setPhase('hold')
    }, IN_MS)
    timers.later(() => setPhase('ready'), IN_MS + HOLD_MS)
    timers.later(() => setPhase('nudge'), IN_MS + HOLD_MS + NUDGE_AFTER_MS)
  }

  const breatheOut = () => {
    timers.clear()
    setPhase('out')
    cue('exhale', 0.7)
    fill.set(ease(0, OUT_MS))
    onOutRef.current()
  }

  const pressOut = () => {
    if (phase === 'in') {
      timers.clear()
      setPhase('idle')
      fill.set(ease(0, 500))
      return
    }
    if (phase === 'hold' || phase === 'ready' || phase === 'nudge') breatheOut()
  }

  const light = useAnimatedStyle(() => ({ opacity: 0.12 + 0.88 * fill.get() }))
  const words =
    phase === 'in'
      ? breathCopy.in
      : phase === 'hold'
        ? breathCopy.hold
        : phase === 'ready'
          ? goodnightCopy.letGoMoon
          : phase === 'nudge'
            ? goodnightCopy.liftFinger
            : phase === 'out'
              ? breathCopy.out
              : null
  const title = nap ? goodnightCopy.readyForNap : goodnightCopy.readyForSleep
  const lit = phase === 'ready' || phase === 'nudge' || phase === 'hold'

  return (
    <View style={styles.breath}>
      {/* Where every step's title is: the ask, then the breath's own words. */}
      <View style={styles.topSlot}>
        <FadeSwap swapKey={words ?? 'ask'} reduced={reduced} style={styles.slotFill}>
          {words === null ? (
            <View style={styles.slotFill}>
              <Text style={[styles.breathTitle, { color: color.ink }]} accessibilityRole="header">
                {title}
              </Text>
              <Text style={[styles.hint, { color: color.ink2 }]}>{goodnightCopy.holdToBreathe}</Text>
            </View>
          ) : (
            <Text style={[styles.slotFill, styles.breathTitle, styles.breathWords, { color: MOON_INK }]} numberOfLines={1} accessibilityLiveRegion="polite">
              {words}
            </Text>
          )}
        </FadeSwap>
      </View>
      <Pressable
        onPressIn={pressIn}
        onPressOut={pressOut}
        disabled={phase === 'out'}
        accessibilityRole="button"
        accessibilityLabel={goodnightCopy.holdLabel}
        accessibilityActions={[{ name: 'activate' }]}
        onAccessibilityAction={() => {
          if (phase === 'idle') breatheOut()
        }}
        style={styles.lensWrap}
      >
        <View style={styles.lens}>
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, light]}>
            <RadialGlow size={LENS} color={MOON_GLOW} stops={MOON_GLOW_STOPS} />
          </Animated.View>
          <GlassLens size={LENS}>
            <Moon size={34} strokeWidth={1.6} color={lit ? MOON_INK : color.ink} fill={lit ? MOON_INK : 'transparent'} />
          </GlassLens>
        </View>
      </Pressable>
    </View>
  )
}

const PLAN_DOT = 34
/** Room above the row for the stretch's length, over its line. */
const PLAN_TOP = 18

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
  primarySlot: {
    height: 52,
  },
  timerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
    marginTop: 'auto',
    paddingTop: 8,
  },
  timerText: {
    flex: 1,
    fontSize: 15,
    fontWeight: '500',
  },
  timerHold: {
    width: 124,
    height: 30,
  },
  timerButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 12,
  },
  alarmRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
    marginTop: 8,
  },
  alarmWords: {
    flex: 1,
  },
  alarmText: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: '500',
  },
  alarmNote: {
    fontSize: 12.5,
    marginTop: 2,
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
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 54,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  rowIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowWords: {
    flex: 1,
    gap: 2,
  },
  rowPlay: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rowName: {
    flexShrink: 1,
    fontSize: 15.5,
    lineHeight: 20,
    fontWeight: '600',
  },
  rowTag: {
    marginLeft: 'auto',
    fontSize: 11.5,
    fontWeight: '600',
    borderWidth: 1,
    borderRadius: 10,
    overflow: 'hidden',
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  rowWhy: {
    fontSize: 13,
    lineHeight: 17,
  },
  plan: {
    flexDirection: 'row',
    marginTop: 'auto',
    paddingTop: PLAN_TOP,
  },
  planLine: {
    position: 'absolute',
    left: 0,
    top: PLAN_TOP,
  },
  planItem: {
    flex: 1,
    alignItems: 'center',
    gap: 5,
  },
  planDot: {
    width: PLAN_DOT,
    height: PLAN_DOT,
    borderRadius: PLAN_DOT / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 26,
    paddingHorizontal: 10,
    marginTop: 2,
  },
  planTime: {
    fontSize: 13.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  planTimePlain: {
    height: 26,
    lineHeight: 26,
    marginTop: 2,
  },
  planCaption: {
    fontSize: 12,
    lineHeight: 15,
    textAlign: 'center',
  },
  span: {
    position: 'absolute',
    top: PLAN_TOP + PLAN_DOT / 2 - 21,
    textAlign: 'center',
    fontSize: 11.5,
  },
  breath: {
    flex: 1,
    alignSelf: 'stretch',
    alignItems: 'center',
    paddingTop: 2,
    paddingBottom: 8,
    minHeight: 280,
  },
  topSlot: {
    alignSelf: 'stretch',
    height: 62,
  },
  slotFill: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    alignItems: 'center',
  },
  breathTitle: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '600',
    letterSpacing: -0.45,
    textAlign: 'center',
  },
  hint: {
    marginTop: 4,
    fontSize: 15,
    lineHeight: 20,
    textAlign: 'center',
  },
  breathWords: {
    top: 6,
    textAlign: 'center',
  },
  lensWrap: {
    flex: 1,
    justifyContent: 'center',
  },
  lens: {
    width: LENS,
    height: LENS,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
