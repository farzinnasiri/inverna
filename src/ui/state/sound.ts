import { create } from 'zustand'
import { allowedTimer, canUseSavedSound, canPlayPreset, fallbackFreePreset } from '@/core/access'
import { computeDescent, type DescentSnapshot } from '@/core/sound/arc'
import { minutesUntilRangeEnd, UNTIL_LIGHTS_OUT } from '@/core/night'
import { sessionEnd, sessionLevels } from '@/core/session'
import { DEFAULT_PRESET_ID, isSilent, presetById, SILENT_MIX, type Mix, type SoundIconId } from '@/core/sound/catalog'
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
  /** `meta` renames what's playing; left out, the name stays. */
  updateMix: (mix: Mix, meta?: MixMeta | null) => void
  setVolume: (volume: number) => void
  setTimer: (minutes: number) => void
  syncSessionPlayback: (now: number) => void
  syncDescent: (now?: Date, rampSeconds?: number) => DescentSnapshot
  stop: (fadeSeconds?: number, opts?: { hideNotification?: boolean }) => void
  /** Erase all data: stop, hide Now Playing, and forget what was loaded. */
  reset: () => void
}

export interface MixMeta {
  /** A saved sound's id; none for "Your mix". */
  id?: string
  title: string
  hint: string
  icon: SoundIconId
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

/** After a wind-down's lights out, the sound plays on this long while they fall asleep, then fades. */
export const PLAYS_PAST_LIGHTS_OUT_MIN = 30

/** Lights out of the wind-down in progress, if one is. */
function windDownEnd(now: number): number | null {
  const { session, ended } = useSession.getState()
  if (!session || ended) return null
  const end = sessionEnd(session)
  return end > now ? end : null
}

/**
 * When sound started now should fade out. The sound timer is only a timer for
 * the sound, but a wind-down overrides it: the sound plays on past lights out
 * while they fall asleep, then fades. "All night" is the one choice a
 * wind-down keeps (noise that covers a snoring partner or the street).
 * Null plays all night.
 */
function deadlineFor(choice: number, now = Date.now()): number | null {
  const end = windDownEnd(now)
  if (end !== null) {
    if (allowedTimer(choice, isAppUnlocked()) === 0) return null
    return end + PLAYS_PAST_LIGHTS_OUT_MIN * 60_000
  }
  const minutes = resolveTimer(choice, new Date(now))
  return minutes > 0 ? now + minutes * 60_000 : null
}

/** Fade out on the audio clock at the deadline, so it happens even with the phone locked. */
function armDeadline(stopAt: number | null, now = Date.now()) {
  if (stopAt !== null && stopAt > now) sound.scheduleSleepFade?.((stopAt - now) / 1000, SLEEP_FADE_SECONDS)
  else sound.cancelSleepFade?.()
}

function inferIconFromMix(mix: Mix | null): SoundIconId {
  if (!mix) return 'rain'
  if (mix.classicalMotif === 'reverie') return 'feather'
  if (mix.classicalMotif === 'adagio') return 'disc'
  if (mix.classicalMotif === 'nocturne') return 'piano'
  const l = mix.layers
  const ranked: [SoundIconId, number][] = [
    ['rain', l.rain ?? 0],
    ['waves', l.waves ?? 0],
    ['fire', l.fire ?? 0],
    ['wind', l.wind ?? 0],
    ['moon', (l.brown ?? 0) + (l.pink ?? 0) * 0.6 + (mix.band === 'delta' ? 0.5 : 0)],
  ]
  ranked.sort((a, b) => b[1] - a[1])
  return ranked[0]![1] > 0.05 ? ranked[0]![0] : 'rain'
}

/** The descent for what's loaded: `mix` is the sound's own (its pulse band). */
function buildDescentSnapshot(presetId: string | null, mix: Mix | null, now = new Date()): DescentSnapshot {
  const settings = useSettings.getState()
  const session = useSession.getState().session
  const preset = presetById(presetId ?? settings.sessionPreset ?? DEFAULT_PRESET_ID)
  return computeDescent({
    schedule: currentSchedule(now),
    now,
    session,
    preset,
    depth: settings.modulationDepth,
    followBedtime: settings.autoDescent,
    band: (mix ?? preset?.mix)?.band ?? null,
  })
}

/** The lock screen's title and line for what's loaded. */
function nowPlayingFor(presetId: string | null, mix: Mix | null, meta: MixMeta | null, choice: number) {
  const preset = presetId ? presetById(presetId) : null
  if (preset) {
    return { title: preset.name, subtitle: nowPlayingSubtitle(preset.hint, choice), icon: preset.icon, scene: preset.scene }
  }
  return mixNowPlaying(mix ?? SILENT_MIX, meta, choice)
}

function mixNowPlaying(mix: Mix, meta: MixMeta | null, choice: number) {
  return {
    title: meta?.title ?? 'Your mix',
    subtitle: nowPlayingSubtitle(meta?.hint || 'Your own sleep sound', choice),
    icon: meta?.icon ?? inferIconFromMix(mix),
  }
}

function nowPlayingSubtitle(hint: string, choice: number): string {
  if (choice === UNTIL_LIGHTS_OUT) return resolveTimer(choice) > 0 ? `${hint} (stops at bedtime)` : hint
  return choice > 0 ? `${hint} (${choice} min timer)` : hint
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
  // Starting a wind-down takes over when the sound fades (see deadlineFor).
  // Ending one (finished or put away) keeps the moment the sound fades.
  useSession.subscribe((next, prev) => {
    if (next.session === prev.session) return
    if (!next.session || !get().playing) return
    const now = Date.now()
    const stopAt = deadlineFor(get().timer, now)
    armDeadline(stopAt, now)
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

  // Access went away (only at launch, or the dev free-tier preview): a paid
  // sound that's playing fades out instead of stopping dead.
  useUnlock.subscribe((access, before) => {
    if (isAppUnlocked(access) || !isAppUnlocked(before)) return
    const { playing, preview, stop } = get()
    if (playing && !preview && !mayPlayLoaded(false)) stop(3)
  })

  // The engine starts at the saved volume, so a muted phone stays muted for
  // the first game sound after a relaunch too.
  sound.setMaster(useSettings.getState().volume, 0)

  const initialPreset = presetById(useSettings.getState().sessionPreset ?? DEFAULT_PRESET_ID)
  const initialKey = initialPreset?.harmonicKey ?? DEFAULT_HARMONIC_KEY
  const initialDescent = buildDescentSnapshot(initialPreset?.id ?? DEFAULT_PRESET_ID, initialPreset?.mix ?? null)
  sound.setHarmonicKey?.(initialKey)
  sound.setDescent?.(initialDescent, 0.1)
  // Only tonight's sound is worked out ahead; the rest wait until something plays.
  if (initialPreset) sound.prepare?.(initialPreset.mix)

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
      sound.setNowPlayingMeta?.(nowPlayingFor(preset.id, preset.mix, null, choice))
      sound.setMaster(get().volume * (opts?.level ?? 1), 0.5)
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
      sound.setNowPlayingMeta?.(nowPlayingFor(null, keyed, meta, choice))
      sound.setMaster(get().volume, 0.5)
      sound.setMix(keyed, 1.2)
      if (!sound.isRunning) return
      armDeadline(stopAt, now)
      set({ playing: true, presetId: null, mix: keyed, harmonicKey: key, descent, stopAt, mixMeta: meta, interrupted: false, timer: choice, preview: false })
    },

    // An edit: what's heard changes, the deadline and its fade don't.
    updateMix: (mix, meta) => {
      const mixMeta = meta === undefined ? get().mixMeta : meta
      if (mixMeta?.id && !canUseSavedSound(mixMeta.id, useSettings.getState().customSounds, isAppUnlocked())) return
      const key = mix.harmonicKey ?? get().harmonicKey ?? DEFAULT_HARMONIC_KEY
      const nextMix = { ...mix, harmonicKey: key }
      sound.setHarmonicKey?.(key)
      if (get().playing) {
        sound.setNowPlayingMeta?.(nowPlayingFor(null, nextMix, mixMeta, get().timer))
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
        set({ mix: nextMix, mixMeta, presetId: null, harmonicKey: key, playing: false, stopAt: null })
        return
      }
      set({ mix: nextMix, mixMeta, presetId: null, harmonicKey: key })
    },

    setVolume: (raw) => {
      const volume = Math.min(1, Math.max(0, raw))
      sound.setMaster(volume, 0.12)
      set({ volume })
      useSettings.getState().set({ volume })
    },

    setTimer: (choice) => {
      const st = get()
      if (!st.playing) return
      const now = Date.now()
      const stopAt = deadlineFor(choice, now)
      sound.setNowPlayingMeta?.(nowPlayingFor(st.presetId, st.mix, st.mixMeta, choice))
      armDeadline(stopAt, now)
      set({ stopAt, timer: choice })
    },

    syncSessionPlayback: (now) => {
      const { playing, stopAt, stop, volume } = get()
      if (!playing) return
      // Fallback if the audio clock couldn't deliver its expiry event.
      if (stopAt !== null && now >= stopAt) {
        stop(now - stopAt > 1500 ? 0.05 : 2.5, { hideNotification: true })
        return
      }
      const { session, ended } = useSession.getState()
      if (session && !ended) sound.setMaster(volume * sessionLevels(session, now).volume, 0.8)
    },

    syncDescent: (now = new Date(), rampSeconds = 3.0) => {
      const state = get()
      const settings = useSettings.getState()
      const activePreset = presetById(state.presetId ?? settings.sessionPreset ?? DEFAULT_PRESET_ID)
      const key = state.mix?.harmonicKey ?? activePreset?.harmonicKey ?? DEFAULT_HARMONIC_KEY
      const next = buildDescentSnapshot(state.presetId ?? activePreset?.id ?? DEFAULT_PRESET_ID, state.mix, now)

      // Every 15 s from the root: when nothing moved, nothing re-renders or re-ramps.
      if (key === state.harmonicKey && JSON.stringify(next) === JSON.stringify(state.descent)) return state.descent
      sound.setHarmonicKey?.(key)
      sound.setDescent?.(next, rampSeconds)

      set({ descent: next, harmonicKey: key })
      return next
    },

    stop: (fadeSeconds = 1.4, opts) => {
      // A stopped tour preview leaves nothing on the lock screen to play again.
      sound.stop(fadeSeconds, get().preview ? { hideNotification: true } : opts)
      set({ playing: false, stopAt: null, interrupted: false })
    },

    reset: () => {
      sound.cancelSleepFade?.()
      if (sound.reset) sound.reset()
      else sound.stop(0, { hideNotification: true })
      // Settings go back to their defaults too; the volume with them.
      const volume = useSettings.getInitialState().volume
      sound.setMaster(volume, 0)
      set({ playing: false, presetId: null, mix: null, mixMeta: null, stopAt: null, interrupted: false, preview: false, volume })
    },
  }
})

/**
 * One-tap ambient sound control shared by Play, the game top bar and the game
 * Sound sheet: plays what played last (a preset, a saved sound by its name,
 * or Your mix), else tonight's preset; or fades it out.
 */
export function useAmbientToggle(): { playing: boolean; name: string; icon: SoundIconId; toggle: () => void } {
  const playing = useSound((s) => s.playing)
  const presetId = useSound((s) => s.presetId)
  const mix = useSound((s) => s.mix)
  const mixMeta = useSound((s) => s.mixMeta)
  const sessionPreset = useSettings((s) => s.sessionPreset)
  const unlocked = useIsUnlocked()
  const lastIsMix = presetId === null && mix !== null && !isSilent(mix)
  const safeId = fallbackFreePreset(presetId ?? sessionPreset ?? DEFAULT_PRESET_ID, unlocked)
  const preset = presetById(safeId)
  const name = lastIsMix ? (mixMeta?.title ?? 'Your mix') : (preset?.name ?? 'Sound')
  const icon: SoundIconId = lastIsMix ? (mixMeta?.icon ?? inferIconFromMix(mix)) : (preset?.icon ?? 'rain')
  const toggle = () => {
    const st = useSound.getState()
    const timer = useSettings.getState().sleepTimer
    if (st.playing) st.stop(0.8)
    else if (lastIsMix && st.mix) st.playMix(st.mix, timer, st.mixMeta)
    else st.playPreset(safeId, timer)
  }
  return { playing, name, icon, toggle }
}
