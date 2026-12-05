import type { DescentSnapshot } from './arc'
import type { Mix, SoundIconId, SoundSceneId } from './catalog'
import type { HarmonicKeyId } from './harmonics'

/**
 * `exhale`: the out-breath from the island (Play & onboarding), a slow rolled chord.
 * `drop`: one note of onboarding's opening tune in the rain's key (steps through a short motif).
 * `resolve`: resolves the opening tune warmly home when the Inverna mark is drawn.
 */
export type CueName = 'tap' | 'place' | 'clear' | 'chime' | 'undo' | 'exhale' | 'drop' | 'resolve'

export interface NowPlayingMeta {
  title: string
  subtitle?: string
  /** Drives exact 1-to-1 per-soundscape Dynamic Island & Lock Screen artwork. */
  icon?: SoundIconId
  scene?: SoundSceneId
}

export type InterruptionEvent = { phase: 'began' } | { phase: 'ended'; shouldResume: boolean }

export interface SoundEngine {
  /**
   * The sound likely to play next: work out what it needs in the background
   * so it starts at once. Touches no audio session.
   */
  prepare?(mix: Mix): void
  setMix(mix: Mix, fadeSeconds?: number): void
  setDescent?(snapshot: DescentSnapshot, rampSeconds?: number): void
  setHarmonicKey?(keyId: HarmonicKeyId): void
  /** 0..1: the sound heard as if from under water (onboarding's way in); 0 is as it was. */
  setMuffle?(amount: number, rampSeconds?: number): void
  setMaster(volume: number, rampSeconds?: number): void
  /**
   * 0..1: the sound's share of their volume, for onboarding's rain building
   * up. Game sounds don't pass through it, so a quiet rain never makes the
   * buttons hard to hear.
   */
  setAmbientLevel?(level: number, rampSeconds?: number): void
  /**
   * Schedule a CoreAudio/WebAudio-thread fade-out on the native audio timeline so
   * sleep timers fade cleanly to silence on time even when iOS suspends JS while locked.
   */
  scheduleSleepFade?(delaySeconds: number, fadeSeconds?: number): void
  /** Cancel any pending native sleep-timer fade-out and restore unity gain. */
  cancelSleepFade?(): void
  /**
   * The sleep fade reached its end and the engine stopped itself: sources
   * gone, context suspended, Now Playing hidden. Comes from the audio thread,
   * so it arrives even when JS timers are asleep on a locked phone.
   */
  onExpired?(listener: () => void): () => void
  stop(fadeSeconds?: number, opts?: { hideNotification?: boolean }): void
  cue(name: CueName, volume?: number): void
  setCuesEnabled(enabled: boolean): void
  /**
   * Keep game sounds ready to play at once for `seconds` (0 = stop keeping
   * them ready): the engine wakes now and doesn't sleep after a quiet moment,
   * so the first tap isn't late. Always bounded; the sound store decides when.
   */
  keepCuesReady?(seconds: number, now?: boolean): void
  setNowPlayingMeta?(meta: NowPlayingMeta | null): void
  /** Forget what played (Erase all data): stop now, hide Now Playing, keep nothing to resume. */
  reset?(): void
  /**
   * The OS took the audio (a call, Siri) and gave it back. On `began` the
   * engine has already gone quiet; on `ended` it waits to be told to play.
   */
  onInterruption?(listener: (event: InterruptionEvent) => void): () => void
  onExternalPause?(listener: () => void): () => void
  /** OS Play (headphones, lock screen); `mix` is what resumed. */
  onExternalPlay?(listener: (mix: Mix) => void): () => void
  readonly isRunning: boolean
}
