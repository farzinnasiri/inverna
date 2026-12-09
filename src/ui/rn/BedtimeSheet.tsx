import { useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native'
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import Svg, { Defs, Line, LinearGradient, Stop } from 'react-native-svg'
import { Activity, AlarmClock, ChevronsUpDown, Eye, Lock, Minus, Moon, Pause, Play, Timer, Volume2, VolumeX, type LucideIcon } from 'lucide-react-native'
import { allowedTimer, canPlayPreset, canUseAlarms, canUseSavedSound } from '@/core/access'
import { paletteFamily, resolveBackdrop, SCENE_PALETTES } from '@/core/backdrop/scenes'
import { effectiveSchedule } from '@/core/night'
import { PRESETS, presetById, type SoundIconId } from '@/core/sound/catalog'
import {
  chooseSounds,
  defaultMind,
  defaultSleepy,
  napKind,
  napMinutesAt,
  napPositionOf,
  stageOf,
  windDownLength,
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
import { allowAlarms } from '@/ui/alarms'
import { goToSleep, rememberTonight, startWindDown, takeANap } from '@/ui/windDown'
import { NAP_FRESH, NAP_FULL, NAP_GROGGY, NapWaves, SleepyMoon } from './BedtimePictures'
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
 * - pick ("Help me pick a sound" on Sounds): the same two sliders, then the
 *   sounds; it plays the one they keep.
 * - nap ("Take a nap", or a game's moon in the daytime): how long, the sound,
 *   then one breath and the screen goes dark.
 * - sleep (a game's moon at night): only the breath.
 *
 * The sliders start where they most likely are (core/tonight), so Next is
 * often all it takes; Skip goes straight to the sound. The sheet keeps one
 * height through every step: what changes fades in place, and nothing moves.
 */

type Step = 'sleepy' | 'mind' | 'length' | 'sound' | 'breath'

const STEPS: Record<BedtimeMode, readonly Step[]> = {
  bed: ['sleepy', 'mind', 'sound'],
  pick: ['sleepy', 'mind', 'sound'],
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
  own: boolean
}

function soundInfo(id: string): SoundInfo {
  const preset = presetById(id)
  if (preset) {
    return { name: preset.name, icon: preset.icon, ink: SCENE_PALETTES[preset.scene].caustic, why: copy.why[id] ?? preset.hint, own: false }
  }
  const mine = useSettings.getState().customSounds.find((s) => s.id === id)
  const mix = mine?.mix ?? null
  return {
    name: mine?.name ?? 'Your sound',
    icon: mine?.icon ?? 'mix',
    ink: SCENE_PALETTES[paletteFamily(resolveBackdrop(null, mix))].caustic,
    why: copy.ownWhy,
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
  return {
    sleepy: tonight?.sleepy ?? defaultSleepy(schedule, now),
    mind: tonight?.mind ?? defaultMind(st.profile?.mind),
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
  const [napPos, setNapPos] = useState(napPositionOf(start.napMinutes))
  const [lengthAt, setLengthAt] = useState(0)
  const [selected, setSelected] = useState(1)
  const [phase, setPhase] = useState<BreathPhase>('idle')
  const sleepyLive = useSharedValue(start.sleepy)
  const mindLive = useSharedValue(start.mind)
  const napLive = useSharedValue(napPositionOf(start.napMinutes))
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
    setNapPos(napPositionOf(s.napMinutes))
    setLengthAt(0)
    setPhase('idle')
    sleepyLive.set(s.sleepy)
    mindLive.set(s.mind)
    napLive.set(napPositionOf(s.napMinutes))
    answered.current = false
    previewed.current = false
    committed.current = false
  }, [open, timers, sleepyLive, mindLive, napLive])

  const step = steps[Math.min(index, steps.length - 1)]!
  const napMinutes = napMinutesAt(napPos)
  const feelNow: TonightFeel = mode === 'nap' ? { sleepy: NAP_SLEEPY, mind: start.profileMind } : { sleepy, mind }

  // The three sounds, worked out again only when what they said changes.
  const choice = useMemo(() => {
    const { list, own } = candidatesFor(unlocked)
    return chooseSounds(feelNow, list, { own, playing: start.before.id })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feelNow.sleepy, feelNow.mind, unlocked, start])
  useEffect(() => setSelected(choice.selected), [choice])
  const selectedId = choice.options[selected] ?? choice.options[0] ?? null
  const napAlarmOn = useSettings((s) => s.napAlarm)
  const napRings = napAlarmOn && canUseAlarms(unlocked) && alarms.kind !== 'none'
  const selectedPlaying = useSound((s) => s.playing && selectedId !== null && (s.presetId === selectedId || s.mixMeta?.id === selectedId))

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
  const next = () => {
    if (step === 'sleepy' || step === 'mind') answered.current = true
    goTo(index + 1)
  }
  const skip = () => goTo(steps.indexOf('sound'))

  const pickSound = (i: number) => {
    const id = choice.options[i]
    if (!id) return
    feel('tick')
    setSelected(i)
    // With a sound already playing, the one they pick takes its place, to hear. With nothing playing it
    // stays quiet: picking a sound only chooses it, and it starts with the nap or the wind down.
    if (!start.before.playing) return
    previewed.current = true
    playChosenSound(id, useSettings.getState().sleepTimer)
  }

  /** A row's own play/pause: hear it (and pick it), or stop it. Closing the sheet still puts back what was playing. */
  const playOrPause = (i: number) => {
    const id = choice.options[i]
    if (!id) return
    feel('tick')
    previewed.current = true
    const s = useSound.getState()
    if (s.playing && (s.presetId === id || s.mixMeta?.id === id)) {
      s.stop(0.4)
      return
    }
    setSelected(i)
    playChosenSound(id, useSettings.getState().sleepTimer)
  }

  const commit = () => {
    if (!selectedId) return
    if (mode === 'bed' || mode === 'pick') {
      if (answered.current) rememberTonight({ sleepy, mind })
    }
    if (mode === 'bed') {
      committed.current = true
      startWindDown(start.length.options[lengthAt] ?? start.length.minutes, selectedId)
      onClose()
      return
    }
    if (mode === 'pick') {
      committed.current = true
      feel('commit')
      playChosenSound(selectedId, useSettings.getState().sleepTimer)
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
  const bodyH = Math.round(Math.min(470, Math.max(410, screenH * 0.5)) + (scale - 1) * 150)
  const moving = open && appActive && !reduced

  const title =
    step === 'sleepy'
      ? copy.sleepyTitle
      : step === 'mind'
        ? copy.mindTitle
        : step === 'length'
          ? copy.napTitle
          : step === 'sound'
            ? mode === 'nap'
              ? copy.napSoundTitle
              : copy.soundTitle
            : ''
  // Under the sound step's title, for getting ready and picking: what they said, in a line.
  const subtitle =
    step === 'sound' && mode !== 'nap' && answered.current ? copy.feelLine(copy.sleepyWords[stageOf(sleepy)]!, copy.mindWords[stageOf(mind)]!) : null

  const outNow = phase === 'out'

  const content = (() => {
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
          <View style={styles.verdict} accessibilityLiveRegion="polite">
            <Text style={[styles.verdictTag, { color: NAP_INK[kind], borderColor: rgbaOf(NAP_INK[kind], 0.4) }]}>{copy.nap[kind].tag}</Text>
            <Text style={[styles.verdictLine, { color: color.ink2 }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
              {copy.nap[kind].line}
            </Text>
          </View>
          <PillSlider
            value={napPos}
            title={copy.napLabel}
            label={copy.napTitle}
            valueLabel={(x) => copy.minutes(napMinutesAt(x))}
            fillColors={NAP_FILLS}
            fillStops={NAP_STOPS}
            liveValue={napLive}
            onChange={setNapPos}
            left={<Timer size={17} strokeWidth={1.8} color={color.ink3} />}
            right={<Moon size={17} strokeWidth={1.8} color={color.ink2} />}
          />
          {alarms.kind !== 'none' ? (
            <NapAlarmSwitch
              clock={clock12(new Date(Date.now() + napMinutes * 60_000))}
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
          {mode === 'pick' ? null : mode === 'nap' ? (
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
    step === 'sleepy' || step === 'mind' || step === 'length'
      ? { label: copy.next, onPress: next }
      : step === 'sound'
        ? {
            label: mode === 'bed' ? copy.start : mode === 'nap' ? copy.next : selectedPlaying ? copy.done : copy.play,
            onPress: commit,
          }
        : null
  const canSkip = step === 'sleepy' || step === 'mind' || step === 'length'

  const label = mode === 'nap' ? goodnightCopy.readyForNap : mode === 'sleep' ? goodnightCopy.readyForSleep : mode === 'pick' ? copy.soundTitle : copy.sleepyTitle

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
function Measured({ style, children }: { style: object; children: (height: number) => React.ReactNode }) {
  const [h, setH] = useState(0)
  return (
    <View style={style} onLayout={(e: LayoutChangeEvent) => setH(Math.round(e.nativeEvent.layout.height))}>
      {h > 0 ? children(h) : null}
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
  const tag = playing ? copy.playingTag : best ? copy.bestTag : info.own ? copy.ownTag : null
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
          <SoundGlyph icon={info.icon} size={19} color={picked ? info.ink : color.ink2} />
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
          <Text style={[styles.rowWhy, { color: color.ink3 }]} numberOfLines={2}>
            {info.why}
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
 */
function NapAlarmSwitch({ clock, onLocked }: { clock: string; onLocked: () => void }) {
  const { color } = useTokenColors()
  const unlocked = useIsUnlocked()
  const on = useSettings((s) => s.napAlarm)
  const [denied, setDenied] = useState(false)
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
  return (
    <View style={styles.alarmRow}>
      <AlarmClock size={17} strokeWidth={1.8} color={on ? color.accent : color.ink2} />
      <View style={styles.alarmWords}>
        <Text style={[styles.alarmText, { color: color.ink }]} numberOfLines={1}>
          {alarmCopy.napSwitch(clock)}
        </Text>
        {denied ? (
          <Text style={[styles.alarmNote, { color: color.ink3 }]} numberOfLines={2}>
            {alarmCopy.napDenied}
          </Text>
        ) : on && alarms.kind === 'notification' ? (
          <Text style={[styles.alarmNote, { color: color.ink3 }]} numberOfLines={2}>
            {alarmCopy.notificationOnly}
          </Text>
        ) : null}
      </View>
      <Toggle label={alarmCopy.napSwitch(clock)} checked={on} onChange={(v) => void toggle(v)} />
    </View>
  )
}

interface PlanItem {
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
function PlanRow({ items, span }: { items: PlanItem[]; span: string }) {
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
  rows: {
    gap: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 70,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  rowIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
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
