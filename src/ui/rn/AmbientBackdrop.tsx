import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { StyleSheet, useWindowDimensions, View } from 'react-native'
import { useIsFocused } from 'expo-router'
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import Svg, { Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg'
import { SCENE_PALETTES, paletteFamily, resolveBackdrop, resolveBlend } from '@/core/backdrop/scenes'
import { TRANSITION_SECONDS } from '@/core/backdrop/sim'
import { presetById, type Mix, type SoundSceneId } from '@/core/sound/catalog'
import { sceneSound, useSound, type MixMeta } from '@/ui/state/sound'
import { useSettings } from '@/ui/state/settings'
import { useIsUnlocked } from '@/ui/state/unlock'
import { swing, useAmbientTime, useCovered } from './ambientClock'
import { SkiaBackdrop } from './backdrop/SkiaBackdrop'
import { useAppActive, useReducedMotion } from './hooks'

/**
 * How much of each layer shows, 0..1, for a backdrop that arrives a layer at a
 * time (onboarding's welcome: rain first, then the water, then the light).
 */
export interface BackdropReveal {
  /** The scene's moving matter: drops, embers, strings. */
  particles: Readonly<SharedValue<number>>
  /** The soft field under it; the breath's light and the island's pulse are drawn here. */
  field: Readonly<SharedValue<number>>
  /** The palette's canopy, mid and horizon glows. */
  glow: Readonly<SharedValue<number>>
  /** The slow caustic rings. */
  rings: Readonly<SharedValue<number>>
}
export type BackdropLayer = keyof BackdropReveal

/**
 * Colour layer of one palette family: volumetric canopy / mid / horizon glows and
 * the slow caustic rings. Two of these crossfade when the colour family changes.
 * The moving scene itself (drops, embers, strings...) is the Skia layer on top.
 */
const SceneAtmosphere = memo(function SceneAtmosphere({
  scene,
  idPrefix,
  width,
  height,
  orbW,
  orbH,
  canopyStyle,
  midStyle,
  horizonStyle,
  causticUpperStyle,
  causticLowerStyle,
}: {
  scene: SoundSceneId
  idPrefix: string
  width: number
  height: number
  orbW: number
  orbH: number
  canopyStyle: object
  midStyle: object
  horizonStyle: object
  causticUpperStyle: object
  causticLowerStyle: object
}) {
  const pal = SCENE_PALETTES[scene]
  const idCanopy = `${idPrefix}Canopy`
  const idMid = `${idPrefix}Mid`
  const idHorizon = `${idPrefix}Horizon`

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {/* 1. Upper volumetric light canopy */}
      <Animated.View
        style={[
          styles.layer,
          { width: orbW, height: orbH, top: -orbH * 0.30, left: (width - orbW) / 2 - width * 0.06 },
          canopyStyle,
        ]}
      >
        <Svg width={orbW} height={orbH}>
          <Defs>
            <RadialGradient id={idCanopy} cx="48%" cy="46%" r="54%">
              <Stop offset="0%" stopColor={pal.canopy} stopOpacity="0.92" />
              <Stop offset="48%" stopColor={pal.mid} stopOpacity="0.36" />
              <Stop offset="100%" stopColor="#000000" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x={0} y={0} width={orbW} height={orbH} fill={`url(#${idCanopy})`} />
        </Svg>
      </Animated.View>

      {/* 2. Rich mid-viewport volumetric veil */}
      <Animated.View
        style={[
          styles.layer,
          { width: orbW * 1.05, height: orbH * 1.05, top: height * 0.22, left: (width - orbW * 1.05) / 2 + width * 0.08 },
          midStyle,
        ]}
      >
        <Svg width={orbW * 1.05} height={orbH * 1.05}>
          <Defs>
            <RadialGradient id={idMid} cx="50%" cy="50%" r="52%">
              <Stop offset="0%" stopColor={pal.mid} stopOpacity="0.54" />
              <Stop offset="48%" stopColor={pal.canopy} stopOpacity="0.20" />
              <Stop offset="100%" stopColor="#000000" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x={0} y={0} width={orbW * 1.05} height={orbH * 1.05} fill={`url(#${idMid})`} />
        </Svg>
      </Animated.View>

      {/* 3. Lower refractive horizon glow */}
      <Animated.View
        style={[
          styles.layer,
          { width: orbW * 1.16, height: orbH * 0.92, bottom: -orbH * 0.28, left: (width - orbW * 1.16) / 2 },
          horizonStyle,
        ]}
      >
        <Svg width={orbW * 1.16} height={orbH * 0.92}>
          <Defs>
            <RadialGradient id={idHorizon} cx="50%" cy="58%" r="54%">
              <Stop offset="0%" stopColor={pal.caustic} stopOpacity="0.30" />
              <Stop offset="36%" stopColor={pal.horizon} stopOpacity="0.56" />
              <Stop offset="100%" stopColor="#000000" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x={0} y={0} width={orbW * 1.16} height={orbH * 0.92} fill={`url(#${idHorizon})`} />
        </Svg>
      </Animated.View>

      {/* 4. Caustic arcs: light bent through water, slowly turning */}
      <Animated.View
        style={[
          styles.layer,
          { width: width * 1.3, height: width * 1.3, top: height * 0.02, left: -width * 0.15 },
          causticUpperStyle,
        ]}
      >
        <Svg width={width * 1.3} height={width * 1.3} viewBox="0 0 480 480">
          <ArcFade id={`${idPrefix}ArcUp`} color={pal.caustic} />
          <SoftArc d="M40 262 C92 104, 352 66, 446 178" fade={`${idPrefix}ArcUp`} opacity={0.26} />
          <SoftArc d="M72 300 C150 176, 318 150, 412 236" fade={`${idPrefix}ArcUp`} opacity={0.2} />
        </Svg>
      </Animated.View>

      {/* 5. Secondary counter-rotating lower caustic arc */}
      <Animated.View
        style={[
          styles.layer,
          { width: width * 1.24, height: width * 1.24, bottom: -width * 0.14, left: -width * 0.12 },
          causticLowerStyle,
        ]}
      >
        <Svg width={width * 1.24} height={width * 1.24} viewBox="0 0 480 480">
          <ArcFade id={`${idPrefix}ArcLow`} color={pal.detail} />
          <SoftArc d="M62 222 C160 322, 330 332, 420 244" fade={`${idPrefix}ArcLow`} opacity={0.24} />
        </Svg>
      </Animated.View>
    </View>
  )
})

/** An arc's colour, fading to nothing at both ends so it never starts or stops on a hard tip. */
function ArcFade({ id, color }: { id: string; color: string }) {
  return (
    <Defs>
      <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0">
        <Stop offset="0" stopColor={color} stopOpacity="0" />
        <Stop offset="0.35" stopColor={color} stopOpacity="1" />
        <Stop offset="0.65" stopColor={color} stopOpacity="1" />
        <Stop offset="1" stopColor={color} stopOpacity="0" />
      </LinearGradient>
    </Defs>
  )
}

/**
 * A caustic as light, not a drawn line: a wide faint glow, a softer band and
 * a fine core, stacked. (SVG blur isn't dependable on iOS, so the glow is built.)
 */
function SoftArc({ d, fade, opacity }: { d: string; fade: string; opacity: number }) {
  const stroke = `url(#${fade})`
  return (
    <>
      <Path d={d} fill="none" stroke={stroke} strokeOpacity={opacity * 0.12} strokeWidth={9} strokeLinecap="round" />
      <Path d={d} fill="none" stroke={stroke} strokeOpacity={opacity * 0.28} strokeWidth={3.5} strokeLinecap="round" />
      <Path d={d} fill="none" stroke={stroke} strokeOpacity={opacity * 0.6} strokeWidth={1} strokeLinecap="round" />
    </>
  )
}

interface Held {
  playing: boolean
  mix: Mix | null
  presetId: string | null
  mixMeta: MixMeta | null
}

/** After a sheet closes, how long a change keeps washing in (one whole transition, and a little). */
const SETTLE_MS = TRANSITION_SECONDS * 1000 + 400

/**
 * What the scene showed when a sheet opened over it, held until the sheet
 * closes. Then, for one transition, `washing`: whatever changed under the
 * sheet (a mix made in the Composer) washes in everywhere at once, gently,
 * instead of arriving live behind the glass or growing from the dial.
 */
function useHeldBehindSheets(covered: boolean): { held: Held | null; washing: boolean } {
  const [held, setHeld] = useState<Held | null>(null)
  const [washing, setWashing] = useState(false)
  const wasCovered = useRef(false)
  useEffect(() => {
    if (covered) {
      wasCovered.current = true
      const s = useSound.getState()
      setHeld({ playing: s.playing, mix: s.mix, presetId: s.presetId, mixMeta: s.mixMeta })
      return undefined
    }
    setHeld(null)
    if (!wasCovered.current) return undefined
    wasCovered.current = false
    // In the same render as the live sound, so the change starts as a wash.
    setWashing(true)
    const t = setTimeout(() => setWashing(false), SETTLE_MS)
    return () => clearTimeout(t)
  }, [covered])
  return { held, washing }
}

/**
 * Full-screen night backdrop, shown behind the Play, Sounds and Settings tabs.
 *
 * Two layers:
 * - Colour: the palette family's glows and caustic rings (SceneAtmosphere),
 *   crossfading over 1.6s when the family changes (half a second for a
 *   `tint`, which answers a tap).
 * - Scene: one living Skia scene per sound (SkiaBackdrop). On a sound change it
 *   morphs: a soft front grows out of the dial and the shapes behind it turn
 *   into the new scene's shapes.
 * Out of focus (another tab, or a game on top) it stays mounted but still:
 * repeats are cancelled and the scene clock stops, so coming back is instant
 * with nothing rebuilt. All tabs share one scene simulation.
 */
/** How long the colour takes to change: a new sound's family, or a tint answering a tap. */
const FAMILY_FADE_MS = 1600
const TINT_FADE_MS = 450

function AmbientBackdropView({
  presetId,
  mix,
  tint,
  still = false,
  dim = 1,
  reveal,
  wash = false,
}: {
  /** Show this sound's scene instead of the one playing or saved (onboarding pages). */
  presetId?: string
  /** Or this mix's scene, as the Composer's mixes show (onboarding's own sound). */
  mix?: Mix | null
  /**
   * Only the colour of this mix, over the scene that shows: a hint of a sound
   * still being made, while the scene itself waits (onboarding's sound pages).
   */
  tint?: Mix | null
  /** Colour only: no particles and no drifting, so it costs next to nothing (behind games). */
  still?: boolean
  /** 0..1 overall strength. */
  dim?: number
  /** Show each layer only this much (onboarding). Without it every layer is whole. */
  reveal?: BackdropReveal
  /** A new scene washes in everywhere at once instead of growing from the dial (onboarding's page turns). */
  wash?: boolean
} = {}) {
  const isFocused = useIsFocused()
  const appActive = useAppActive()
  const { width, height } = useWindowDimensions()
  const covered = useCovered()
  const { held, washing } = useHeldBehindSheets(covered)
  // Behind a sheet the scene shows what it showed when the sheet opened, and
  // these don't even re-render it: the Composer's faders change the sound a
  // dozen times a second.
  const playing = useSound((s) => (held ? held.playing : s.playing))
  const soundMix = useSound((s) => (held ? held.mix : s.mix))
  const soundPreset = useSound((s) => (held ? held.presetId : s.presetId))
  const soundMeta = useSound((s) => (held ? held.mixMeta : s.mixMeta))
  const sessionPreset = useSettings((s) => s.sessionPreset)
  const sounds = useSettings((s) => s.customSounds)
  const unlocked = useIsUnlocked()
  const breathHz = useSound((s) => s.descent.breathHz)
  const descent = useSound((s) => s.descent.progress)
  const reduced = useReducedMotion()

  // Told what to show (onboarding): that preset, or that mix. Otherwise what plays, or tonight's sound.
  const told = presetId !== undefined || Boolean(mix)
  // What plays, else what Play's pill would play (sceneSound): the same answer as Play's hero.
  const shown = sceneSound({ playing, presetId: soundPreset, mix: soundMix, mixMeta: soundMeta }, sessionPreset, sounds, unlocked)
  const scenePreset = told ? (presetId ?? null) : shown.presetId
  const activeMix = told ? (presetId ? (presetById(presetId)?.mix ?? null) : (mix ?? null)) : shown.mix
  const backdrop = resolveBackdrop(scenePreset, activeMix)
  // A hand-made mix weaves its other loud layers in (rain and fire: drops and embers).
  const blend = useMemo(() => resolveBlend(scenePreset, activeMix), [scenePreset, activeMix])
  const family = paletteFamily(tint ? resolveBackdrop(null, tint) : backdrop)

  // Slow crossfade between colour families, on two atmosphere layers that stay
  // mounted and trade places. The new family is drawn into the hidden layer
  // first and only then faded in, and a change waits for the running fade to
  // finish. Restarting a fade part way (or mounting the outgoing layer as the
  // fade began) showed for a frame as a flash of the other family.
  const [layers, setLayers] = useState<{ scenes: [SoundSceneId, SoundSceneId]; front: 0 | 1; fading: boolean }>({
    scenes: [family, family],
    front: 0,
    fading: false,
  })
  const opacity0 = useSharedValue(1)
  const opacity1 = useSharedValue(0)

  useEffect(() => {
    if (layers.fading || family === layers.scenes[layers.front]) return
    if (reduced) {
      setLayers((l) => ({ ...l, scenes: l.front === 0 ? [family, l.scenes[1]] : [l.scenes[0], family] }))
      return
    }
    setLayers((l) => {
      const back = l.front === 0 ? 1 : 0
      return { scenes: back === 0 ? [family, l.scenes[1]] : [l.scenes[0], family], front: back, fading: true }
    })
  }, [family, layers, reduced])

  // A tint answers a tap on onboarding's sound pages: it comes quickly.
  const fadeMs = tint ? TINT_FADE_MS : FAMILY_FADE_MS
  useEffect(() => {
    if (!layers.fading) return
    const timing = { duration: fadeMs, easing: Easing.inOut(Easing.cubic), reduceMotion: ReduceMotion.System }
    const [incoming, outgoing] = layers.front === 0 ? [opacity0, opacity1] : [opacity1, opacity0]
    incoming.set(withTiming(1, timing))
    outgoing.set(withTiming(0, timing))
    const t = setTimeout(() => setLayers((l) => ({ ...l, fading: false })), fadeMs + 100)
    return () => clearTimeout(t)
    // The length is read as the fade starts; a running fade keeps its own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layers.fading, layers.front, opacity0, opacity1])

  const intensitySV = useSharedValue(playing ? 1 : 0.72)

  useEffect(() => {
    intensitySV.set(
      withTiming(playing ? 1 : 0.72, {
        duration: 750,
        easing: Easing.inOut(Easing.sin),
        reduceMotion: ReduceMotion.System,
      }),
    )
  }, [playing, intensitySV])

  // The atmosphere drifts on the shared ambient clock (30 steps a second), not
  // on repeating animations, which would step it, and every glass surface over
  // it, at the display's full 120 Hz. Sleeping a sheet over it stops it too.
  const time = useAmbientTime(!reduced && !still && isFocused && appActive && !covered)
  const driftA = useDerivedValue(() => swing(time.get(), 30))
  const driftB = useDerivedValue(() => swing(time.get(), 38))
  const breath = useDerivedValue(() => swing(time.get(), 20))
  const causticSpin = useDerivedValue(() => (time.get() / 48) % 1)

  const orbW = Math.max(width, 390) * 1.32
  const orbH = Math.max(height * 0.62, 480)

  const canopyStyle = useAnimatedStyle(() => ({
    opacity: (0.72 + breath.get() * 0.24) * intensitySV.get() * (reveal ? reveal.glow.get() : 1),
    transform: [
      { translateX: (driftA.get() - 0.5) * 48 },
      { translateY: (driftB.get() - 0.5) * 32 },
      { scale: 0.98 + breath.get() * 0.08 },
    ],
  }))

  const midStyle = useAnimatedStyle(() => ({
    opacity: (0.56 + (1 - breath.get()) * 0.24) * intensitySV.get() * (reveal ? reveal.glow.get() : 1),
    transform: [
      { translateX: (0.5 - driftB.get()) * 62 },
      { translateY: (driftA.get() - 0.5) * 44 },
      { scale: 1.04 - breath.get() * 0.08 },
    ],
  }))

  const horizonStyle = useAnimatedStyle(() => ({
    opacity: (0.60 + breath.get() * 0.24) * intensitySV.get() * (reveal ? reveal.glow.get() : 1),
    transform: [
      { translateX: (driftA.get() - 0.5) * 38 },
      { scaleX: 1.02 + breath.get() * 0.09 },
    ],
  }))

  const causticUpperStyle = useAnimatedStyle(() => ({
    opacity: (0.34 + breath.get() * 0.16) * intensitySV.get() * (reveal ? reveal.rings.get() : 1),
    transform: [
      { rotate: `${causticSpin.get() * 360}deg` },
      { scale: 0.97 + breath.get() * 0.06 },
    ],
  }))

  const causticLowerStyle = useAnimatedStyle(() => ({
    opacity: (0.26 + (1 - breath.get()) * 0.14) * intensitySV.get() * (reveal ? reveal.rings.get() : 1),
    transform: [
      { rotate: `${-causticSpin.get() * 360}deg` },
      { scale: 1.02 - breath.get() * 0.05 },
    ],
  }))

  const layer0Style = useAnimatedStyle(() => ({ opacity: opacity0.get() }))
  const layer1Style = useAnimatedStyle(() => ({ opacity: opacity1.get() }))

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.wrap]}>
      <View style={[StyleSheet.absoluteFill, dim < 1 ? { opacity: dim } : null]}>
      {/* Mount only the visible atmosphere layer when idle; keep both only during a 1.6s family crossfade. */}
      {([0, 1] as const).map((i) =>
        layers.fading || i === layers.front ? (
          <Animated.View key={i} style={[StyleSheet.absoluteFill, i === 0 ? layer0Style : layer1Style]}>
            <SceneAtmosphere
              scene={layers.scenes[i]}
              idPrefix={i === 0 ? 'invernaA' : 'invernaB'}
              width={width}
              height={height}
              orbW={orbW}
              orbH={orbH}
              canopyStyle={canopyStyle}
              midStyle={midStyle}
              horizonStyle={horizonStyle}
              causticUpperStyle={causticUpperStyle}
              causticLowerStyle={causticLowerStyle}
            />
          </Animated.View>
        ) : null,
      )}
      {still ? null : (
        <SkiaBackdrop
          backdrop={backdrop}
          blend={blend}
          playing={playing}
          breathHz={breathHz}
          descent={descent}
          reduced={reduced}
          active={isFocused && appActive && !covered}
          fieldOpacity={reveal?.field}
          particleOpacity={reveal?.particles}
          wash={wash || washing}
        />
      )}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: {
    zIndex: 0,
    overflow: 'hidden',
    backgroundColor: '#000000',
  },
  layer: {
    position: 'absolute',
  },
})

/** Drawn again only when what it's told changes: onboarding's pages re-render on every tap. */
export const AmbientBackdrop = memo(AmbientBackdropView)
