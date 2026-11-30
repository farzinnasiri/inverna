/**
 * Play's hero: the big line and the one under it (tap to change tonight's
 * bedtime), the accessory slot (the wind-down timeline, the two choices past
 * bedtime, or the sound's ribbon), and the sound with its timer.
 */
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useIsFocused, useRouter } from 'expo-router'
import { Pause, Play, Timer } from 'lucide-react-native'
import { paletteFamily, resolveBackdrop, SCENE_PALETTES } from '@/core/backdrop/scenes'
import { windowProgress, type EveningState } from '@/core/evening'
import { presetById } from '@/core/sound/catalog'
import { feel } from '@/ui/feel'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { play as copy } from '@/ui/copy'
import { useCovered } from '@/ui/rn/ambientClock'
import { GLASS_TINT, GlassSurface } from '@/ui/rn/Glass'
import { Horizon } from '@/ui/rn/Horizon'
import { WaveLift } from '@/ui/rn/IslandBreath'
import { useAppActive, useReducedMotion } from '@/ui/rn/hooks'
import { Rise } from '@/ui/rn/motion'
import { holdPrompts } from '@/ui/rn/promptGate'
import { SoundGlyph } from '@/ui/rn/SoundGlyph'
import { SoundRibbon } from '@/ui/rn/sound/SoundRibbon'
import { useSettings } from '@/ui/state/settings'
import { useAmbientToggle, useSound } from '@/ui/state/sound'
import { clock12, type Hero } from './hero'

/** Least height the hero needs: the big line, one line under it, and the accessory slot. */
export const HERO_MIN = 144
export const SOUND_ROW_H = 48
const ARRIVE_HERO = { distance: 14, scaleFrom: 0.985, duration: 440 } as const

export function PlayHero({
  hero,
  evening,
  now,
  running,
  askingPastBedtime,
  insetTop,
  sideMargin,
  width,
  isCompact,
  reduced,
  onBedtime,
  onUnplug,
  onTimer,
}: {
  hero: Hero
  evening: EveningState
  now: Date
  /** A wind-down is running: the bedtime can't be changed from here meanwhile. */
  running: boolean
  askingPastBedtime: boolean
  insetTop: number
  sideMargin: number
  width: number
  isCompact: boolean
  reduced: boolean
  onBedtime: () => void
  onUnplug: () => void
  onTimer: () => void
}) {
  const router = useRouter()
  const { color } = useTokenColors()
  const ambient = useAmbientToggle()
  const winding = evening.kind === 'winding' && evening.windowStart !== null
  const bedLabel = evening.bedtime ? clock12(evening.bedtime) : ''
  // While a sound plays, its pill says when it fades.
  const stopAt = useSound((s) => s.stopAt)
  const fadeLine = ambient.playing ? (stopAt ? clock12(new Date(stopAt)) : copy.playsAllNightShort) : null

  return (
    <WaveLift baseX={0} baseY={insetTop} amount={0.5} style={styles.heroLift}>
      <Rise {...ARRIVE_HERO} delay={20} reduced={reduced} style={[styles.hero, { minHeight: HERO_MIN }]}>
        <Pressable
          onPress={onBedtime}
          disabled={running}
          accessibilityRole="button"
          accessibilityLabel={`${hero.big} ${hero.sub}`}
          accessibilityHint="Change tonight's bedtime"
          style={({ pressed }) => [styles.heroTap, { opacity: pressed ? 0.78 : 1 }]}
        >
          <Text
            style={[
              hero.phrase ? styles.phrase : styles.big,
              {
                color: color.ink,
                fontSize: hero.phrase ? (isCompact ? 28 : 32) : isCompact ? 44 : 54,
              },
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {hero.big}
          </Text>
          <Text style={[styles.sub, { color: color.ink2 }]} numberOfLines={1}>
            {hero.sub}
          </Text>
        </Pressable>

        {/* Accessory slot: the wind-down timeline, or the two choices past bedtime. */}
        <View style={styles.accessory}>
          {winding && evening.windowStart ? (
            <Horizon progress={windowProgress(evening, now)} startLabel={clock12(evening.windowStart)} endLabel={bedLabel} />
          ) : askingPastBedtime ? (
            <View style={styles.choices}>
              <Pressable onPress={onUnplug} accessibilityRole="button" style={styles.choice}>
                <GlassSurface variant="pill" radius={20} tint={GLASS_TINT.suggested} style={styles.choicePill}>
                  <Text style={[styles.choiceText, { color: color.accent }]}>{copy.pastWindDown}</Text>
                </GlassSurface>
              </Pressable>
              <Pressable onPress={onBedtime} accessibilityRole="button" style={styles.choice}>
                <GlassSurface variant="pill" radius={20} style={styles.choicePill}>
                  <Text style={[styles.choiceText, { color: color.ink }]}>{copy.pastChange}</Text>
                </GlassSurface>
              </Pressable>
            </View>
          ) : (
            // Nothing to show here tonight: the sound, as a ribbon of light.
            <View style={[styles.ribbon, { marginHorizontal: -sideMargin }]} pointerEvents="none">
              <PlayRibbon width={width} />
            </View>
          )}
        </View>
        {/* The sound, right by its ribbon: what plays (tap to play or pause), when it fades, and its timer. */}
        <View style={styles.soundRow}>
          <Pressable
            onPress={() => {
              holdPrompts(4000)
              ambient.toggle()
            }}
            onLongPress={() => {
              feel('settle')
              router.push('/sounds')
            }}
            accessibilityRole="button"
            accessibilityLabel={`${ambient.playing ? `Pause ${ambient.name}` : `Play ${ambient.name}`}${fadeLine ? `, ${stopAt ? copy.fadesAt(fadeLine) : copy.playsAllNight}` : ''}`}
            accessibilityHint="Long press to choose another sound"
            style={({ pressed }) => [styles.soundSlot, { transform: [{ scale: pressed ? 0.97 : 1 }] }]}
          >
            <GlassSurface variant="pill" radius={SOUND_ROW_H / 2} accent={ambient.playing} style={styles.soundPill}>
              <View
                style={[
                  styles.soundIcon,
                  {
                    backgroundColor: ambient.playing ? color.accentWash : 'rgba(255,255,255,0.06)',
                  },
                ]}
              >
                <SoundGlyph icon={ambient.icon} size={16} color={ambient.playing ? color.accent : color.ink2} />
              </View>
              <Text style={[styles.soundName, { color: color.ink }]} numberOfLines={1}>
                {ambient.name}
              </Text>
              <Text style={[styles.soundFade, { color: color.ink3 }]} numberOfLines={1}>
                {fadeLine ?? ''}
              </Text>
              {ambient.playing ? (
                <Pause size={15} strokeWidth={2} color={color.accent} fill={color.accent} />
              ) : (
                <Play size={15} strokeWidth={2} color={color.ink2} fill={color.ink2} />
              )}
            </GlassSurface>
          </Pressable>
          <Pressable
            onPress={() => {
              holdPrompts(4000)
              onTimer()
            }}
            accessibilityRole="button"
            accessibilityLabel={copy.timerLabel}
            accessibilityHint={copy.timerHint}
            style={({ pressed }) => [{ transform: [{ scale: pressed ? 0.94 : 1 }] }]}
          >
            <GlassSurface variant="pill" radius={SOUND_ROW_H / 2} interactive style={styles.timerBtn}>
              <Timer size={18} strokeWidth={1.7} color={stopAt && ambient.playing ? color.accent : color.ink2} />
            </GlassSurface>
          </Pressable>
        </View>
      </Rise>
    </WaveLift>
  )
}

/** Room above and below the ribbon's waves for their glow to fade out (it overflows its slot). */
const RIBBON_PAD = 22

/** The ribbon on Play follows whatever sound is playing (or would play), in its scene's colour. */
function PlayRibbon({ width }: { width: number }) {
  const { color } = useTokenColors()
  const playing = useSound((s) => s.playing)
  const presetId = useSound((s) => s.presetId)
  const liveMix = useSound((s) => s.mix)
  const breathHz = useSound((s) => s.descent.breathHz)
  const sessionPreset = useSettings((s) => s.sessionPreset)
  const focused = useIsFocused()
  const appActive = useAppActive()
  const covered = useCovered()
  const reduced = useReducedMotion()
  const id = presetId ?? sessionPreset
  const mix = (playing ? liveMix : null) ?? presetById(id ?? '')?.mix ?? null
  const palette = SCENE_PALETTES[paletteFamily(resolveBackdrop(id, mix))]
  const l = mix?.layers ?? {}
  const energy = (l.rain ?? 0) + (l.waves ?? 0) + (l.fire ?? 0) + (l.wind ?? 0) + (l.brown ?? 0) + (l.pink ?? 0) + (mix?.padGain ?? 0) * 0.8
  return (
    <SoundRibbon
      width={width}
      height={56 + RIBBON_PAD * 2}
      pad={RIBBON_PAD}
      playing={playing}
      animate={focused && appActive && !reduced && !covered}
      motion={Math.min(1, energy / 2.4)}
      breathHz={breathHz}
      tint={palette.caustic}
      accent={color.accent}
    />
  )
}

const styles = StyleSheet.create({
  heroLift: {
    flex: 1,
  },
  hero: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  heroTap: {
    alignItems: 'center',
    alignSelf: 'stretch',
    paddingHorizontal: 12,
  },
  big: {
    fontWeight: '200',
    letterSpacing: -1.6,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  phrase: {
    fontWeight: '300',
    letterSpacing: -0.6,
    textAlign: 'center',
    marginVertical: 8,
  },
  sub: {
    fontSize: 15,
    height: 20,
  },
  accessory: {
    alignSelf: 'stretch',
    height: 56,
    justifyContent: 'flex-end',
  },
  ribbon: {
    height: 56,
    // The canvas is taller than the slot so the glow can fade out; it overlaps
    // the space around it without taking any.
    justifyContent: 'center',
    overflow: 'visible',
  },
  choices: {
    flexDirection: 'row',
    gap: 10,
  },
  choice: {
    flex: 1,
  },
  choicePill: {
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceText: {
    fontSize: 14,
    fontWeight: '600',
  },
  soundRow: {
    alignSelf: 'stretch',
    height: SOUND_ROW_H,
    flexDirection: 'row',
    gap: 10,
  },
  soundSlot: {
    flex: 1,
  },
  soundPill: {
    height: SOUND_ROW_H,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingLeft: 8,
    paddingRight: 16,
  },
  soundIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  soundName: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  soundFade: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  timerBtn: {
    width: SOUND_ROW_H,
    height: SOUND_ROW_H,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
