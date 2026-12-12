import { useMemo } from 'react'
import { AppState } from 'react-native'
import { create } from 'zustand'
import { allowedTimer, canUseSavedSound, canPlayPreset, tonightsSound, type TonightsSound } from '@/core/access'
import { computeDescent, type DescentSnapshot } from '@/core/sound/arc'
import { formatBedtime12h, formatHHMM, minutesUntilRangeEnd, UNTIL_LIGHTS_OUT } from '@/core/night'
import { sessionEnd, sessionLevels } from '@/core/session'
import { descentOf, napEnd } from '@/core/sessionState'
import { DEFAULT_PRESET_ID, isSilent, presetById, type CustomSound, type Mix, type SoundIconId } from '@/core/sound/catalog'
import { DEFAULT_HARMONIC_KEY, type HarmonicKeyId } from '@/core/sound/harmonics'
import { sound } from '@/platform'
import { useSession } from './session'
import { currentSchedule, useSettings } from './settings'
import { isAppUnlocked, useUnlock, useIsUnlocked } from './unlock'

interface SoundState {
  playing: boolean
  /** The preset loaded (playing, or last played); null for a mix. */
  presetId: string | null
  /** The mix loaded (playing, or last played). */
  mix: Mix | null
  harmonicKey: HarmonicKeyId
  descent: DescentSnapshot
  volume: number
  /**
   * The one deadline: when the sound fades out (sleep timer, or the end of a
   * wind-down, whichever is first). Kept through an interruption.
   */
  stopAt: number | null
  /** Paused by the OS (a call, Siri), and may play again when it ends. */
  interrupted: boolean
  /** The sleep-timer choice for what's loaded (minutes, 0 = all night, UNTIL_LIGHTS_OUT). */
  timer: number
  /** What's loaded is onboarding's tour preview: never resumable from the lock screen. */
  preview: boolean
  /**
   * `preview`: onboarding's tour may play any preset; nothing is picked or saved by it.
   * `fadeIn`: seconds to rise from silence (default 1.4). `level`: a share of the
   * volume to rise to (onboarding plays a little quieter than the app).
   */
  playPreset: (id: string, timerMinutes?: number, opts?: { preview?: boolean; fadeIn?: number; level?: number }) => void
  /** What the lock screen calls a mix: a saved sound's name, or "Your mix". */
  mixMeta: MixMeta | null
  playMix: (mix: Mix, timerMinutes?: number, meta?: MixMeta | null) => void
  /**
   * An edit of what's loaded: the deadline stays. `meta` renames it (left
   * out, the name stays); `presetId` when the edit lands exactly on a preset
   * (the Composer's Reset).
   */
  updateMix: (mix: Mix, meta?: MixMeta | null, presetId?: string | null) => void
  /** `rampSeconds`: how long the change takes (a slider follows the finger; a return to their volume is slow). */
  setVolume: (volume: number, rampSeconds?: number) => void
  /** The sound's share of their volume for now (onboarding's rain building up); the saved volume and game sounds stay as they are. */
  setLevel: (level: number, rampSeconds?: number) => void
  /** 0..1: the sound heard as if from under water (onboarding's way in); 0 is as it was. */
  setMuffle: (amount: number, rampSeconds?: number) => void
  /**
   * When what's playing fades, by the sound timer's rules. It becomes their
   * sound timer, unless `remember` is false (Help me pick a sound keeps its own).
   */
  setTimer: (minutes: number, opts?: { remember?: boolean }) => void
  /**
   * Lights out happened at `at` (a wind down reached it, or they said they're
   * going to sleep): what's playing fades half an hour later, unless it's All
   * night. The one rule after lights out; see `lightsOut` in ui/windDown.
   */
  lightsOut: (at: number) => void
  /** A nap: the sound fades at `stopAt` (the end of the nap), whatever the timer says. */
  fadeAt: (stopAt: number) => void
  /** Something changed when the sound should stop (getting ready started): work it out again by the usual rules. */
  refreshDeadline: () => void
  syncSessionPlayback: (now: number) => void
  syncDescent: (now?: Date, rampSeconds?: number) => DescentSnapshot
  stop: (fadeSeconds?: number, opts?: { hideNotification?: boolean }) => void
  /** Erase all data: stop, hide Now Playing, and forget what was loaded. */
  reset: () => void
  /**
   * Keep game sounds ready to play at once for `seconds` (0 = stop). A
   * sleeping engine takes a moment to wake, so a tap's sound came late.
   * The app does this itself after it opens; onboarding asks for its length.
   */
  keepCuesReady: (seconds: number) => void
}

/** After the app opens or comes back, game sounds stay ready this long. */
export const CUES_READY_AFTER_OPEN_S = 90
/** The most onboarding keeps them ready for; it lets go when it closes. */
export const CUES_READY_ONBOARDING_S = 30 * 60
/** Opening waits this long, so the first screens draw first and the game-sounds setting has arrived. */
const CUES_READY_LAUNCH_DELAY_MS = 1500

export interface MixMeta {
  /** A saved sound's id; none for "Your mix". */
  id?: string
  title: string
  hint: string
  icon: SoundIconId
}

/** How a saved sound is named while it plays. */
export const mixMetaOf = (sound: CustomSound): MixMeta => ({ id: sound.id, title: sound.name, hint: sound.hint, icon: sound.icon })

/** Tonight's sound as it would play now (see `tonightsSound`). */
export function currentTonight(): TonightsSound {
  const { sessionPreset, customSounds } = useSettings.getState()
  return tonightsSound(sessionPreset, customSounds, isAppUnlocked())
}

const SLEEP_FADE_SECONDS = 12

export { UNTIL_LIGHTS_OUT }
/** Past the end of the sleep time already: fade after this long rather than play all night. */
const LATE_FADE_MIN = 45

/** Minutes until the sound should fade (0 = no timer) for a timer choice. */
export function resolveTimer(requested: number, now = new Date()): number {
  // A length set while unlocked falls back to the free default once locked.
  const choice = allowedTimer(requested, isAppUnlocked())
  if (choice !== UNTIL_LIGHTS_OUT) return Math.max(0, choice)
  const until = minutesUntilRangeEnd(currentSchedule(now), now)
  if (until === null) return 0
  return until > 0 && until <= 12 * 60 ? until : LATE_FADE_MIN
}

/** After lights out, the sound plays on this long while they fall asleep, then fades. */
export const PLAYS_PAST_LIGHTS_OUT_MIN = 30

/** The rule after lights out: half an hour more, or all night if that's the choice. */
function afterLightsOut(choice: number, lightsOutAt: number): number | null {
  if (allowedTimer(choice, isAppUnlocked()) === 0) return null
  return lightsOutAt + PLAYS_PAST_LIGHTS_OUT_MIN * 60_000
}

/**
 * When what's going on says the sound fades: getting ready, half an hour past
 * the dark (or never, for All night); a nap, or playing before one, as that
 * nap ends. `null` plays all night; `undefined`: nothing says, so the sound
 * timer decides. A play timer says nothing: the moon only asks.
 */
function windDownDeadline(choice: number, now: number): number | null | undefined {
  const { phase } = useSession.getState()
  const nap = napEnd(phase)
  if (nap !== null) return nap
  if (phase.kind !== 'windDown') return undefined
  const end = sessionEnd(phase)
  return end > now ? afterLightsOut(choice, end) : undefined
}

/**
 * When sound started now should fade out. The sound timer is only a timer for
 * the sound, but a wind-down overrides it: the sound plays on past lights out
 * while they fall asleep, then fades. "All night" is the one choice a
 * wind-down keeps (noise that covers a snoring partner or the street), and
 * not before a nap, which the sound always ends with.
 * Null plays all night.
 */
function deadlineFor(choice: number, now = Date.now()): number | null {
  const planned = windDownDeadline(choice, now)
  if (planned !== undefined) return planned
  const minutes = resolveTimer(choice, new Date(now))
  return minutes > 0 ? now + minutes * 60_000 : null
}

/** Fade out on the audio clock at the deadline, so it happens even with the phone locked. */
function armDeadline(stopAt: number | null, now = Date.now()) {
  if (stopAt !== null && stopAt > now) sound.scheduleSleepFade?.((stopAt - now) / 1000, SLEEP_FADE_SECONDS)
  else sound.cancelSleepFade?.()
}

let volumeSaveTimer: ReturnType<typeof setTimeout> | null = null
let volumeToSave: number | null = null
function saveVolumeNow() {
  if (volumeSaveTimer) clearTimeout(volumeSaveTimer)
  volumeSaveTimer = null
  if (volumeToSave === null) return
  const volume = volumeToSave
  volumeToSave = null
  if (useSettings.getState().volume !== volume) useSettings.setState({ volume })
}
function saveVolumeSoon(volume: number) {
  volumeToSave = volume
  if (volumeSaveTimer) clearTimeout(volumeSaveTimer)
  volumeSaveTimer = setTimeout(saveVolumeNow, 400)
}

/** The descent for what's loaded: `mix` is the sound's own (its pulse band). */
function buildDescentSnapshot(presetId: string | null, mix: Mix | null, now = new Date()): DescentSnapshot {
  const settings = useSettings.getState()
  const session = descentOf(useSession.getState().phase)
  const preset = presetById(presetId ?? settings.sessionPreset ?? DEFAULT_PRESET_ID)
  return computeDescent({
    now,
    session,
    preset,
    depth: settings.modulationDepth,
    band: (mix ?? preset?.mix)?.band ?? null,
  })
}

/**
 * The lock screen's title and line for what's loaded. The line says when it
 * really stops (`stopAt`, after a wind down or lights out took over the
 * timer), so it is set again whenever that moves.
 */
function nowPlayingFor(presetId: string | null, meta: MixMeta | null, stopAt: number | null) {
  const preset = presetId ? presetById(presetId) : null
  if (preset) {
    return { title: preset.name, subtitle: nowPlayingSubtitle(preset.hint, stopAt), icon: preset.icon, scene: preset.scene }
  }
  return {
    title: meta?.title ?? 'Your mix',
    subtitle: nowPlayingSubtitle(meta?.hint || 'Your own sleep sound', stopAt),
    icon: meta?.icon ?? 'mix',
  }
}

function nowPlayingSubtitle(hint: string, stopAt: number | null): string {
  if (stopAt === null) return hint
  const at = new Date(stopAt)
  return `${hint} · until ${formatBedtime12h(formatHHMM(at.getHours(), at.getMinutes()))}`
}

export const useSound = create<SoundState>()((set, get) => {
  // The lock screen's Pause and Play are the user's own: Pause clears the
  // deadline, Play starts the timer afresh.
  sound.onExternalPause?.(() => {
    sound.cancelSleepFade?.()
    set({ playing: false, stopAt: null, interrupted: false })
  })
  sound.onExternalPlay?.((mix) => {
    // A tour preview, or a sound they no longer have access to, can't be
    // started again from the lock screen.
    if (get().preview || !mayPlayLoaded()) {
      get().stop(0, { hideNotification: true })
      return
    }
    const now = Date.now()
    const stopAt = deadlineFor(get().timer, now)
    armDeadline(stopAt, now)
    sound.setNowPlayingMeta?.(nowPlayingFor(get().presetId, get().mixMeta, stopAt))
    // The engine resumes the last mix that made sound, which may not be the
    // store's if the mix was turned all the way down since.
    const current = get().mix
    set({ playing: true, stopAt, interrupted: false, ...(current && isSilent(current) ? { mix } : null) })
  })
  // The deadline came while JS may have been asleep: the engine has already stopped.
  sound.onExpired?.(() => set({ playing: false, stopAt: null, interrupted: false }))
  // A call or Siri: the deadline stays. Playing again afterwards only if
  // nothing stopped the sound meanwhile and the deadline hasn't passed.
  sound.onInterruption?.((event) => {
    if (event.phase === 'began') {
      if (get().playing) set({ playing: false, interrupted: true })
      return
    }
    const { interrupted, stopAt, mix } = get()
    if (!interrupted) return
    const now = Date.now()
    if (!event.shouldResume || !mix) {
      sound.cancelSleepFade?.()
      set({ interrupted: false, stopAt: null })
      return
    }
    if (stopAt !== null && now >= stopAt - SLEEP_FADE_SECONDS * 1000) {
      get().stop(0, { hideNotification: true })
      return
    }
    sound.setMix(mix, 1.0)
    armDeadline(stopAt, now)
    set({ playing: true, interrupted: false })
  })
  // Getting ready, or playing before a nap, takes over when the sound fades (see deadlineFor).
  // Ending one (finished or put away), or a game turning it into the play timer, keeps the moment the sound fades.
  useSession.subscribe((next, prev) => {
    const takesOver = next.phase.kind === 'windDown' || next.phase.kind === 'beforeNap'
    if (next.phase === prev.phase || !takesOver || !get().playing) return
    const now = Date.now()
    const stopAt = deadlineFor(get().timer, now)
    armDeadline(stopAt, now)
    sound.setNowPlayingMeta?.(nowPlayingFor(get().presetId, get().mixMeta, stopAt))
    set({ stopAt })
  })

  // Moving bedtime (usual or tonight's) moves an "Until lights out" deadline too.
  useSettings.subscribe((next, prev) => {
    if (
      next.schedule === prev.schedule &&
      next.tonightBedtime === prev.tonightBedtime &&
      next.unplugLightsOut === prev.unplugLightsOut
    ) {
      return
    }
    const st = get()
    if (!st.playing && !st.interrupted) return
    if (allowedTimer(st.timer, isAppUnlocked()) !== UNTIL_LIGHTS_OUT) return
    const now = Date.now()
    if (windDownDeadline(st.timer, now) !== undefined) return
    const stopAt = deadlineFor(st.timer, now)
    if (stopAt === st.stopAt) return
    sound.setNowPlayingMeta?.(nowPlayingFor(st.presetId, st.mixMeta, stopAt))
    if (st.playing) armDeadline(stopAt, now)
    set({ stopAt })
  })

  /** Whether what's loaded may play with the access they have now. */
  function mayPlayLoaded(unlocked = isAppUnlocked()): boolean {
    const { presetId, mixMeta } = get()
    return (
      (!presetId || canPlayPreset(presetId, unlocked)) &&
      (!mixMeta?.id || canUseSavedSound(mixMeta.id, useSettings.getState().customSounds, unlocked))
    )
  }

  // Access went away (a refund or the end of Family Sharing, or the dev free-tier preview): a paid
  // sound that's playing fades out instead of stopping dead.
  useUnlock.subscribe((access, before) => {
    if (isAppUnlocked(access) || !isAppUnlocked(before)) return
    const { playing, preview, stop } = get()
    if (playing && !preview && !mayPlayLoaded(false)) stop(3)
  })

  // Game sounds ready to play at once: always for a bounded while, and never
  // in the background, where a silent awake engine would only cost battery.
  let cuesReadyUntil = 0
  const keepCuesReadyFor = (seconds: number, extend: boolean) => {
    const until = Date.now() + Math.max(0, seconds) * 1000
    cuesReadyUntil = extend ? Math.max(cuesReadyUntil, until) : until
    if (AppState.currentState === 'background') return
    sound.keepCuesReady?.(Math.max(0, cuesReadyUntil - Date.now()) / 1000)
  }
  AppState.addEventListener('change', (next) => {
    // Coming back keeps what onboarding asked for, and counts as opening the app.
    if (next === 'active') keepCuesReadyFor(CUES_READY_AFTER_OPEN_S, true)
    else if (next === 'background') {
      sound.keepCuesReady?.(0, true)
      saveVolumeNow()
    }
  })
  setTimeout(() => keepCuesReadyFor(CUES_READY_AFTER_OPEN_S, true), CUES_READY_LAUNCH_DELAY_MS)

  // The engine starts at the saved volume, so a muted phone stays muted for
  // the first game sound after a relaunch too.
  sound.setMaster(useSettings.getState().volume, 0)

  let lastSessionMaster: number | null = null
  const descentEqual = (a: DescentSnapshot, b: DescentSnapshot) =>
    a.progress === b.progress &&
    a.phase === b.phase &&
    a.modHz === b.modHz &&
    a.amDepth === b.amDepth &&
    a.binauralScale === b.binauralScale &&
    a.breathHz === b.breathHz &&
    a.breathDepth === b.breathDepth &&
    a.masterCutoffHz === b.masterCutoffHz &&
    a.padCutoffHz === b.padCutoffHz &&
    a.cueBloomCutoffHz === b.cueBloomCutoffHz &&
    a.spatialHz === b.spatialHz &&
    a.cueDarkness === b.cueDarkness &&
    a.depth === b.depth &&
    a.autoActive === b.autoActive

  const tonight = currentTonight()
  const initialPreset = tonight.presetId ? presetById(tonight.presetId) : undefined
  const initialMix = tonight.saved?.mix ?? initialPreset?.mix ?? null
  const initialKey = initialPreset?.harmonicKey ?? initialMix?.harmonicKey ?? DEFAULT_HARMONIC_KEY
  const initialDescent = buildDescentSnapshot(tonight.presetId ?? DEFAULT_PRESET_ID, initialMix)
  sound.setHarmonicKey?.(initialKey)
  sound.setDescent?.(initialDescent, 0.1)
  // Only tonight's sound is worked out ahead; the rest wait until something plays.
  if (initialMix) sound.prepare?.(initialMix)

  return {
    playing: false,
    presetId: null,
    mix: null,
    mixMeta: null,
    harmonicKey: initialKey,
    descent: initialDescent,
    volume: useSettings.getState().volume,
    stopAt: null,
    interrupted: false,
    timer: useSettings.getState().sleepTimer,
    preview: false,

    playPreset: (id, timerMinutes, opts) => {
      const preset = presetById(id)
      if (!preset || !(opts?.preview || canPlayPreset(preset.id, isAppUnlocked()))) return
      const choice = timerMinutes ?? useSettings.getState().sleepTimer
      const now = Date.now()
      const stopAt = deadlineFor(choice, now)
      const descent = buildDescentSnapshot(preset.id, preset.mix)
      sound.setHarmonicKey?.(preset.harmonicKey)
      sound.setDescent?.(descent, 0.6)
      sound.setNowPlayingMeta?.(nowPlayingFor(preset.id, null, stopAt))
      sound.setMaster(get().volume, 0.5)
      sound.setAmbientLevel?.(opts?.level ?? 1, 0.5)
      sound.setMix(preset.mix, opts?.fadeIn ?? 1.4)
      // Playing only if the engine really started (no audio context: stays stopped).
      if (!sound.isRunning) return
      armDeadline(stopAt, now)
      set({
        playing: true,
        presetId: preset.id,
        mix: preset.mix,
        mixMeta: null,
        harmonicKey: preset.harmonicKey,
        descent,
        stopAt,
        interrupted: false,
        timer: choice,
        preview: opts?.preview ?? false,
      })
    },

    playMix: (mix, timerMinutes, meta = null) => {
      if (meta?.id && !canUseSavedSound(meta.id, useSettings.getState().customSounds, isAppUnlocked())) return
      // Nothing to hear: stopped, not "playing" silence.
      if (isSilent(mix)) {
        get().stop()
        set({ mix, presetId: null, mixMeta: meta })
        return
      }
      const choice = timerMinutes ?? useSettings.getState().sleepTimer
      const now = Date.now()
      const stopAt = deadlineFor(choice, now)
      const key = mix.harmonicKey ?? get().harmonicKey ?? DEFAULT_HARMONIC_KEY
      const keyed = { ...mix, harmonicKey: key }
      const descent = buildDescentSnapshot(null, mix)
      sound.setHarmonicKey?.(key)
      sound.setDescent?.(descent, 0.6)
      sound.setNowPlayingMeta?.(nowPlayingFor(null, meta, stopAt))
      sound.setMaster(get().volume, 0.5)
      sound.setMix(keyed, 1.2)
      if (!sound.isRunning) return
      armDeadline(stopAt, now)
      set({ playing: true, presetId: null, mix: keyed, harmonicKey: key, descent, stopAt, mixMeta: meta, interrupted: false, timer: choice, preview: false })
    },

    // An edit: what's heard changes, the deadline and its fade don't.
    updateMix: (mix, meta, presetId = null) => {
      const mixMeta = meta === undefined ? get().mixMeta : meta
      if (mixMeta?.id && !canUseSavedSound(mixMeta.id, useSettings.getState().customSounds, isAppUnlocked())) return
      const key = mix.harmonicKey ?? get().harmonicKey ?? DEFAULT_HARMONIC_KEY
      const nextMix = { ...mix, harmonicKey: key }
      sound.setHarmonicKey?.(key)
      if (get().playing) {
        sound.setNowPlayingMeta?.(nowPlayingFor(presetId, mixMeta, get().stopAt))
        sound.setMix(nextMix, 0.25)
      }
      // A new pulse band moves the rate (and what the Sounds chip says).
      if (nextMix.band !== get().mix?.band) {
        const descent = buildDescentSnapshot(null, nextMix)
        sound.setDescent?.(descent, 0.6)
        set({ descent })
      }
      // Turning every layer down stops the sound in the engine; say so here too,
      // or Play shows a sound that isn't playing and the sleep timer keeps running.
      if (get().playing && isSilent(nextMix)) {
        sound.cancelSleepFade?.()
        set({ mix: nextMix, mixMeta, presetId, harmonicKey: key, playing: false, stopAt: null })
        return
      }
      set({ mix: nextMix, mixMeta, presetId, harmonicKey: key })
    },

    setVolume: (raw, rampSeconds = 0.12) => {
      const volume = Math.min(1, Math.max(0, raw))
      sound.setMaster(volume, rampSeconds)
      // Their volume is the whole sound again (onboarding's rain level ends here).
      sound.setAmbientLevel?.(1, rampSeconds)
      set({ volume })
      // A slider sends about a dozen a second: the gain follows each, the saved setting only the last.
      saveVolumeSoon(volume)
    },

    setLevel: (raw, rampSeconds = 2.0) => {
      const level = Math.min(1, Math.max(0, raw))
      sound.setAmbientLevel?.(level, rampSeconds)
    },

    setMuffle: (amount, rampSeconds = 1.2) => {
      sound.setMuffle?.(amount, rampSeconds)
    },

    // Single owner for the sound timer: persists to settings and updates any live deadline.
    // The choice always sticks to what's loaded, so Play on the lock screen
    // (or the end of a call) uses it too. Only a sound that's playing, or
    // paused by a call, has a deadline to move.
    setTimer: (choice, opts) => {
      if (opts?.remember !== false && useSettings.getState().sleepTimer !== choice) useSettings.setState({ sleepTimer: choice })
      const st = get()
      if (!st.playing && !st.interrupted) {
        set({ timer: choice })
        return
      }
      const now = Date.now()
      const stopAt = deadlineFor(choice, now)
      sound.setNowPlayingMeta?.(nowPlayingFor(st.presetId, st.mixMeta, stopAt))
      if (st.playing) armDeadline(stopAt, now)
      set({ stopAt, timer: choice })
    },

    lightsOut: (at) => {
      const st = get()
      if (!st.playing) return
      const now = Date.now()
      const stopAt = afterLightsOut(st.timer, at)
      armDeadline(stopAt, now)
      sound.setNowPlayingMeta?.(nowPlayingFor(st.presetId, st.mixMeta, stopAt))
      set({ stopAt })
    },

    fadeAt: (stopAt) => {
      const st = get()
      if (!st.playing) return
      armDeadline(stopAt, Date.now())
      sound.setNowPlayingMeta?.(nowPlayingFor(st.presetId, st.mixMeta, stopAt))
      set({ stopAt })
    },

    refreshDeadline: () => {
      const st = get()
      if (!st.playing) return
      const now = Date.now()
      const stopAt = deadlineFor(st.timer, now)
      armDeadline(stopAt, now)
      sound.setNowPlayingMeta?.(nowPlayingFor(st.presetId, st.mixMeta, stopAt))
      set({ stopAt })
    },

    syncSessionPlayback: (now) => {
      const { playing, stopAt, stop, volume } = get()
      if (!playing) {
        lastSessionMaster = null
        return
      }
      // Fallback if the audio clock couldn't deliver its expiry event.
      if (stopAt !== null && now >= stopAt) {
        lastSessionMaster = null
        stop(now - stopAt > 1500 ? 0.05 : 2.5, { hideNotification: true })
        return
      }
      const session = descentOf(useSession.getState().phase)
      if (session) {
        const nextMaster = volume * sessionLevels(session, now).volume
        if (lastSessionMaster === null || Math.abs(nextMaster - lastSessionMaster) > 1e-4) {
          lastSessionMaster = nextMaster
          sound.setMaster(nextMaster, 0.8)
        }
      } else {
        lastSessionMaster = null
      }
    },

    syncDescent: (now = new Date(), rampSeconds = 3.0) => {
      const state = get()
      const settings = useSettings.getState()
      const activePreset = presetById(state.presetId ?? settings.sessionPreset ?? DEFAULT_PRESET_ID)
      const key = state.mix?.harmonicKey ?? activePreset?.harmonicKey ?? DEFAULT_HARMONIC_KEY
      const next = buildDescentSnapshot(state.presetId ?? activePreset?.id ?? DEFAULT_PRESET_ID, state.mix, now)

      // Every 15 s from the root: when nothing moved, nothing re-renders or re-ramps.
      if (key === state.harmonicKey && descentEqual(next, state.descent)) return state.descent
      sound.setHarmonicKey?.(key)
      sound.setDescent?.(next, rampSeconds)

      set({ descent: next, harmonicKey: key })
      return next
    },

    stop: (fadeSeconds = 1.4, opts) => {
      lastSessionMaster = null
      // A stopped tour preview leaves nothing on the lock screen to play again.
      sound.stop(fadeSeconds, get().preview ? { hideNotification: true } : opts)
      set({ playing: false, stopAt: null, interrupted: false })
    },

    reset: () => {
      volumeToSave = null
      if (volumeSaveTimer) clearTimeout(volumeSaveTimer)
      volumeSaveTimer = null
      sound.cancelSleepFade?.()
      if (sound.reset) sound.reset()
      else sound.stop(0, { hideNotification: true })
      // Settings go back to their defaults too; the volume with them.
      const initial = useSettings.getInitialState()
      const volume = initial.volume
      const descent = buildDescentSnapshot(DEFAULT_PRESET_ID, null)
      sound.setMaster(volume, 0)
      sound.setHarmonicKey?.(DEFAULT_HARMONIC_KEY)
      sound.setDescent?.(descent, 0.1)
      set({
        playing: false,
        presetId: null,
        mix: null,
        mixMeta: null,
        stopAt: null,
        interrupted: false,
        preview: false,
        volume,
        timer: initial.sleepTimer,
        harmonicKey: DEFAULT_HARMONIC_KEY,
        descent,
      })
    },

    keepCuesReady: (seconds) => keepCuesReadyFor(seconds, false),
  }
})

/**
 * What Play's sound pill names and plays next: what played last this launch
 * (a preset, a saved sound by its name, or Your mix) if it may still play,
 * else tonight's sound. The one answer for the pill, the game bar, getting
 * ready for bed and going to sleep.
 */
export type NextSound =
  | { kind: 'mix'; mix: Mix; meta: MixMeta | null; name: string; icon: SoundIconId }
  | { kind: 'saved'; sound: CustomSound; name: string; icon: SoundIconId }
  | { kind: 'preset'; presetId: string; name: string; icon: SoundIconId }

export function nextSound(
  loaded: { presetId: string | null; mix: Mix | null; mixMeta: MixMeta | null },
  sessionPreset: string | null,
  sounds: readonly CustomSound[],
  unlocked: boolean,
): NextSound {
  const { presetId, mix, mixMeta } = loaded
  // A saved sound that was deleted, or is locked now, isn't offered again.
  const lastIsMix = presetId === null && mix !== null && !isSilent(mix) && (!mixMeta?.id || canUseSavedSound(mixMeta.id, sounds, unlocked))
  if (lastIsMix) return { kind: 'mix', mix, meta: mixMeta, name: mixMeta?.title ?? 'Your mix', icon: mixMeta?.icon ?? 'mix' }
  const next = tonightsSound(presetId ?? sessionPreset, sounds, unlocked)
  if (next.saved) return { kind: 'saved', sound: next.saved, name: next.saved.name, icon: next.saved.icon }
  const preset = presetById(next.presetId)
  return { kind: 'preset', presetId: next.presetId, name: preset?.name ?? 'Sound', icon: preset?.icon ?? 'rain' }
}

/**
 * The scene for the sound Play shows (its colours on Play, and the lamps in
 * Kumiko and Lanterns): what's playing, else the one the pill would play.
 */
export function sceneSound(
  loaded: { playing: boolean; presetId: string | null; mix: Mix | null; mixMeta: MixMeta | null },
  sessionPreset: string | null,
  sounds: readonly CustomSound[],
  unlocked: boolean,
): { presetId: string | null; mix: Mix | null } {
  if (loaded.playing) return { presetId: loaded.presetId, mix: loaded.mix }
  const next = nextSound(loaded, sessionPreset, sounds, unlocked)
  if (next.kind === 'mix') return { presetId: null, mix: next.mix }
  if (next.kind === 'saved') return { presetId: null, mix: next.sound.mix }
  return { presetId: next.presetId, mix: presetById(next.presetId)?.mix ?? null }
}

/** `sceneSound` for what's loaded now. */
export function useSceneSound(): { presetId: string | null; mix: Mix | null } {
  const playing = useSound((s) => s.playing)
  const presetId = useSound((s) => s.presetId)
  const mix = useSound((s) => s.mix)
  const mixMeta = useSound((s) => s.mixMeta)
  const sessionPreset = useSettings((s) => s.sessionPreset)
  const sounds = useSettings((s) => s.customSounds)
  const unlocked = useIsUnlocked()
  return useMemo(
    () => sceneSound({ playing, presetId, mix, mixMeta }, sessionPreset, sounds, unlocked),
    [playing, presetId, mix, mixMeta, sessionPreset, sounds, unlocked],
  )
}

function playNext(next: NextSound, timerMinutes: number): void {
  const st = useSound.getState()
  if (next.kind === 'mix') st.playMix(next.mix, timerMinutes, next.meta)
  else if (next.kind === 'saved') st.playMix(next.sound.mix, timerMinutes, mixMetaOf(next.sound))
  else st.playPreset(next.presetId, timerMinutes)
}

/** Starts the sound Play's pill shows (see `nextSound`): getting ready for bed and going to sleep bring this one. */
export function playTonightsSound(timerMinutes: number): void {
  const st = useSound.getState()
  const { sessionPreset, customSounds } = useSettings.getState()
  playNext(nextSound(st, sessionPreset, customSounds, isAppUnlocked()), timerMinutes)
}

/**
 * Plays one of the sounds offered when getting ready for bed or a nap (a
 * preset or one of their own, by id) and makes it tonight's sound, so the
 * pill, the games and going to sleep all bring this one. Already playing: it
 * carries on rather than starting again.
 */
export function playChosenSound(id: string, timerMinutes: number): void {
  const st = useSound.getState()
  const { customSounds, set } = useSettings.getState()
  const own = customSounds.find((s) => s.id === id)
  set({ sessionPreset: id })
  if (own) {
    if (st.playing && st.mixMeta?.id === own.id) return
    st.playMix(own.mix, timerMinutes, mixMetaOf(own))
    return
  }
  if (st.playing && st.presetId === id) return
  st.playPreset(id, timerMinutes)
}

/**
 * One-tap ambient sound control shared by Play, the game top bar and the game
 * Sound sheet: plays what played last (a preset, a saved sound by its name,
 * or Your mix), else tonight's sound; or fades it out.
 */
/** Lightweight tab-bar selector: only re-renders when the Sounds tab glyph actually changes. */
export function useAmbientIcon(): SoundIconId {
  const presetId = useSound((s) => s.presetId)
  const hasMix = useSound((s) => s.presetId === null && s.mix !== null && !isSilent(s.mix))
  const mixMeta = useSound((s) => s.mixMeta)
  const sessionPreset = useSettings((s) => s.sessionPreset)
  const sounds = useSettings((s) => s.customSounds)
  const unlocked = useIsUnlocked()
  if (hasMix && (!mixMeta?.id || canUseSavedSound(mixMeta.id, sounds, unlocked))) {
    return mixMeta?.icon ?? 'mix'
  }
  const next = tonightsSound(presetId ?? sessionPreset, sounds, unlocked)
  if (next.saved) return next.saved.icon
  return presetById(next.presetId)?.icon ?? 'rain'
}

export function useAmbientToggle(): { playing: boolean; name: string; icon: SoundIconId; toggle: () => void } {
  const playing = useSound((s) => s.playing)
  const presetId = useSound((s) => s.presetId)
  const mix = useSound((s) => s.mix)
  const mixMeta = useSound((s) => s.mixMeta)
  const sessionPreset = useSettings((s) => s.sessionPreset)
  const sounds = useSettings((s) => s.customSounds)
  const unlocked = useIsUnlocked()
  const next = nextSound({ presetId, mix, mixMeta }, sessionPreset, sounds, unlocked)
  const toggle = () => {
    const st = useSound.getState()
    if (st.playing) st.stop(0.8)
    else playTonightsSound(useSettings.getState().sleepTimer)
  }
  return { playing, name: next.name, icon: next.icon, toggle }
}
