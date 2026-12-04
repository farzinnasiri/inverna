import { Image } from 'react-native'
import { AudioContext, AudioManager, PlaybackNotificationManager } from 'react-native-audio-api'
import type { SoundIconId } from '@/core/sound/catalog'
import type { NowPlayingMeta, SoundEngine } from '@/core/sound/engine'
import { createNeuroSoundEngine, type NowPlayingState } from './audio'
import type { AudioContextLike } from './audio/types'

const DEFAULT_ARTWORK_MODULE = require('../../assets/images/icon.png')

/**
 * The lock screen's and the Dynamic Island's artwork: every sound's own icon,
 * drawn from the same shapes as SoundGlyph by scripts/tab-sound-icons.cjs
 * (rerun it if SoundGlyph changes), brass on black.
 */
const ICON_ARTWORK_MODULES: Record<SoundIconId, number> = {
  rain: require('../../assets/artwork/icon-rain.png'),
  piano: require('../../assets/artwork/icon-piano.png'),
  fire: require('../../assets/artwork/icon-fire.png'),
  waves: require('../../assets/artwork/icon-waves.png'),
  moon: require('../../assets/artwork/icon-moon.png'),
  wind: require('../../assets/artwork/icon-wind.png'),
  feather: require('../../assets/artwork/icon-feather.png'),
  disc: require('../../assets/artwork/icon-disc.png'),
  orbit: require('../../assets/artwork/icon-orbit.png'),
  book: require('../../assets/artwork/icon-book.png'),
  trees: require('../../assets/artwork/icon-trees.png'),
  compass: require('../../assets/artwork/icon-compass.png'),
  leaf: require('../../assets/artwork/icon-leaf.png'),
  mountain: require('../../assets/artwork/icon-mountain.png'),
  snow: require('../../assets/artwork/icon-snow.png'),
  'cloud-moon': require('../../assets/artwork/icon-cloud-moon.png'),
  star: require('../../assets/artwork/icon-star.png'),
  heart: require('../../assets/artwork/icon-heart.png'),
  shell: require('../../assets/artwork/icon-shell.png'),
  bed: require('../../assets/artwork/icon-bed.png'),
  mix: require('../../assets/artwork/icon-mix.png'),
}

const artworkUriCache = new Map<string, string | undefined>()

function resolveArtworkUri(icon?: SoundIconId): string | undefined {
  const key = icon ?? 'default'
  if (artworkUriCache.has(key)) return artworkUriCache.get(key)
  try {
    const mod = (icon && ICON_ARTWORK_MODULES[icon]) || DEFAULT_ARTWORK_MODULE
    const resolved = Image.resolveAssetSource(mod)
    const uri = resolved?.uri || undefined
    artworkUriCache.set(key, uri)
    return uri
  } catch {
    artworkUriCache.set(key, undefined)
    return undefined
  }
}

/**
 * Native iOS / Android real-time neuroacoustic sound engine powered by
 * Software Mansion's `react-native-audio-api` (C++ CoreAudio / Oboe Web Audio API).
 *
 * - Runs the exact same zero-audio-file synthesis graph as Web on the native audio thread.
 * - Uses valid iOS AVAudioSessionCategoryPlayback (`options: []`) — automatically routes
 *   to Speaker, Headphones, Bluetooth A2DP, and AirPlay with silent-mode & background audio.
 * - Integrates `PlaybackNotificationManager` with per-soundscape artwork and persistent
 *   Lock Screen / Dynamic Island Play & Pause controls when paused.
 */
export function createPlatformSoundEngine(): SoundEngine {
  // What the session is set up for: game sounds mix with another app's music;
  // Inverna's own sound takes the audio over (and pauses the other app).
  let sessionPurpose: 'ambient' | 'cues' | null = null
  let sessionActive = false
  let controlsConfigured = false

  const prepareSession = async (purpose: 'ambient' | 'cues' = 'ambient') => {
    try {
      // Game sounds never take the audio from Inverna's own sound once it has it.
      const want = purpose === 'cues' && sessionActive && sessionPurpose === 'ambient' ? 'ambient' : purpose
      if (sessionPurpose !== want) {
        AudioManager.setSystemOptions({
          ios: {
            category: 'playback',
            mode: 'default',
            options: want === 'cues' ? ['mixWithOthers'] : [],
            allowHaptics: false,
            notifyOthersOnDeactivation: true,
          },
        })
        AudioManager.observeAudioInterruptions(true)
        // Only once it worked: a failure is tried again next time (it used to stick).
        sessionPurpose = want
        // Activate again so a change to Inverna's own sound takes effect now.
        sessionActive = false
      }
      if (!sessionActive) {
        await AudioManager.setAudioSessionActivity(true)
        sessionActive = true
      }
    } catch {
      sessionActive = false
    }
  }

  const updateNowPlaying = (meta: NowPlayingMeta | null, state: NowPlayingState) => {
    try {
      if (state === 'stopped') {
        void PlaybackNotificationManager.hide().catch(() => {})
        return
      }
      const artwork = resolveArtworkUri(meta?.icon)
      const showPromise = PlaybackNotificationManager.show({
        title: meta?.title ?? 'Theta rain',
        artist: 'Inverna',
        album: meta?.subtitle ?? 'Night Soundscape',
        ...(artwork ? { artwork: { uri: artwork } } : {}),
        state: state === 'playing' ? 'playing' : 'paused',
        isLiveStream: true,
      })

      if (!controlsConfigured) {
        controlsConfigured = true
        void showPromise
          .then(async () => {
            await PlaybackNotificationManager.enableControl('play', true)
            await PlaybackNotificationManager.enableControl('pause', true)
            await PlaybackNotificationManager.enableControl('nextTrack', false)
            await PlaybackNotificationManager.enableControl('previousTrack', false)
            await PlaybackNotificationManager.enableControl('skipForward', false)
            await PlaybackNotificationManager.enableControl('skipBackward', false)
            await PlaybackNotificationManager.enableControl('seekTo', false)
          })
          .catch(() => {
            // Try again with the next update.
            controlsConfigured = false
          })
      } else {
        void showPromise.catch(() => {})
      }
    } catch {
      /* ignore if notification center unavailable */
    }
  }

  return createNeuroSoundEngine({
    compensateBufferSampleRate: true,
    createContext: () => {
      try {
        // Set up for game sounds, which mix with another app's music: making
        // the engine (game sounds warming up at launch) must never pause
        // someone's podcast. Inverna's own sound asks for the audio when it starts.
        void prepareSession('cues')
        // 'playback' asks iOS for a 4096-frame IO buffer (~85 ms). Locked on a
        // charger with the Always-On Display, iOS runs audio on its slowest
        // cores; the bigger buffer gives the render thread slack. The cost is
        // later game-cue taps. iOS treats it as a preference.
        // Measured on device: development builds can't keep up there (the
        // audio library compiles unoptimised and runs a debug check on every
        // 128-frame slice), so judge this in a release build.
        // The device's own sample rate. The crackle seen while hot and charging
        // (and when taking a screenshot) was a development-build problem: a
        // release build on TestFlight plays cleanly at the device rate, so
        // this stays the tested setup.
        return new AudioContext({ latencyHint: 'playback' }) as unknown as AudioContextLike
      } catch {
        return null
      }
    },
    hooks: {
      onPrepareSession: prepareSession,
      onNowPlayingUpdate: updateNowPlaying,
      // Nothing is playing: hand the audio session back, so other apps' music
      // can carry on and iOS can let the app sleep.
      onIdle: () => {
        if (!sessionActive) return
        sessionActive = false
        void AudioManager.setAudioSessionActivity(false).catch(() => {})
      },
      bindRemoteControls: ({ onPause, onPlay, onInterruption, isPlaying }) => {
        const subs: ({ remove?: () => void } | undefined)[] = []
        try {
          subs.push(
            PlaybackNotificationManager.addEventListener('playbackNotificationPause', () => onPause()),
          )
          subs.push(
            PlaybackNotificationManager.addEventListener('playbackNotificationStop', () => onPause()),
          )
          subs.push(
            PlaybackNotificationManager.addEventListener('playbackNotificationPlay', () => onPlay()),
          )
          subs.push(
            // Headphones or a speaker went away: pause, as Music does, instead
            // of carrying on out loud from the phone.
            AudioManager.addSystemEventListener('routeChange', (ev) => {
              if (ev.reason === 'OldDeviceUnavailable' && isPlaying()) onPause()
            }),
          )
          subs.push(
            AudioManager.addSystemEventListener('interruption', (ev) => {
              sessionActive = false
              if (ev.type === 'began') {
                onInterruption({ phase: 'began' })
              } else if (ev.type === 'ended') {
                // The sound store decides whether to play again (not past its deadline, not stopped meanwhile).
                onInterruption({ phase: 'ended', shouldResume: Boolean(ev.shouldResume) })
              }
            }),
          )
        } catch {
          /* ignore if remote controls unavailable */
        }

        return () => {
          for (const sub of subs) {
            try {
              sub?.remove?.()
            } catch {
              /* ignore */
            }
          }
        }
      },
    },
  })
}

