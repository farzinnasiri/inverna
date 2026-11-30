import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Lock } from 'lucide-react-native'
import { allowedTimer, canPlayPreset, canUseTimer } from '@/core/access'
import { PRESETS } from '@/core/sound/catalog'
import { harmonicKeyMeta } from '@/core/sound/harmonics'
import { sound } from '@/platform'
import { feel } from '@/ui/feel'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { useNav } from '@/ui/state/nav'
import { useSettings } from '@/ui/state/settings'
import { useAmbientToggle, useSound } from '@/ui/state/sound'
import { useIsUnlocked } from '@/ui/state/unlock'
import { formatBedtime12h, formatHHMM } from '@/core/night'
import { soundTimer } from '@/ui/copy'
import { UNTIL_LIGHTS_OUT } from '@/ui/state/sound'
import { Sheet, Slider, Toggle } from './controls'
import { LightControls } from './LightControls'

/** A clock time this many minutes from now, "11:40 PM". */
const clockIn = (minutes: number) => {
  const d = new Date(Date.now() + minutes * 60_000)
  return formatBedtime12h(formatHHMM(d.getHours(), d.getMinutes()))
}

const TIMER_CHOICES: readonly { value: number; label: string }[] = [
  { value: 15, label: '15 min' },
  { value: 30, label: '30 min' },
  { value: 45, label: '45 min' },
  { value: 60, label: '1 hour' },
  { value: UNTIL_LIGHTS_OUT, label: 'Bedtime' },
  { value: 0, label: soundTimer.allNightShort },
]

/**
 * Everything about sound and light, in one place, in every game: what's
 * playing and how loud, another sound, when it fades out, the night light,
 * and the game's own sounds and haptics.
 */
export function GameAudioSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { color } = useTokenColors()
  const playing = useSound((s) => s.playing)
  const presetId = useSound((s) => s.presetId)
  const harmonicKey = useSound((s) => s.harmonicKey)
  const volume = useSound((s) => s.volume)
  const stopAt = useSound((s) => s.stopAt)
  const timer = useSound((s) => s.timer)
  const playPreset = useSound((s) => s.playPreset)
  const setVolume = useSound((s) => s.setVolume)
  const stop = useSound((s) => s.stop)

  const sleepTimer = useSettings((s) => s.sleepTimer)
  const sfx = useSettings((s) => s.sfx)
  const haptics = useSettings((s) => s.haptics)
  const set = useSettings((s) => s.set)
  const keyLabel = harmonicKeyMeta(harmonicKey).moodName
  const ambient = useAmbientToggle()
  const unlocked = useIsUnlocked()
  const toggleAmbient = (on: boolean) => {
    if (on !== playing) ambient.toggle()
  }
  const chosenTimer = allowedTimer(playing ? timer : sleepTimer, unlocked)
  const pickTimer = (choice: number) => {
    feel('tick')
    if (!canUseTimer(choice, unlocked)) {
      onClose()
      useNav.getState().openPaywall('timer')
      return
    }
    set({ sleepTimer: choice })
    useSound.getState().setTimer(choice)
  }
  const fades = playing && stopAt ? soundTimer.fadingAt(clockIn(Math.max(0, Math.round((stopAt - Date.now()) / 60_000)))) : null

  return (
    <Sheet open={open} onClose={onClose} label="Sound and light" closeButton>
      <Text style={[styles.title, { color: color.ink }]}>Sound & light</Text>

      <View style={[styles.row, { borderBottomColor: color.line }]}>
        <View style={styles.rowText}>
          <Text style={[styles.rowLabel, { color: color.ink }]} numberOfLines={1}>
            {ambient.name}
          </Text>
          <Text style={[styles.caption, { color: color.ink3 }]}>{playing ? (fades ?? soundTimer.allNight) : 'Sleep sound'}</Text>
        </View>
        <Toggle checked={playing} onChange={toggleAmbient} label={`Play ${ambient.name}`} />
      </View>

      <View style={styles.volBlock}>
        <View style={styles.volHead}>
          <Text style={[styles.caption, { color: color.ink3 }]}>Volume</Text>
          <Text style={[styles.caption, styles.num, { color: color.ink3 }]}>{Math.round(volume * 100)}%</Text>
        </View>
        <Slider value={volume} onChange={setVolume} label="Volume" />
      </View>

      <View style={styles.chips}>
        {PRESETS.filter((p) => p.page === 0).map((p) => {
          const locked = !canPlayPreset(p.id, unlocked)
          const active = !locked && playing && presetId === p.id
          return (
            <Pressable
              key={p.id}
              onPress={() => {
                if (locked) {
                  feel('tick')
                  onClose()
                  useNav.getState().openPaywall('sound', p.name)
                  return
                }
                if (active) stop(0.8)
                else playPreset(p.id, sleepTimer)
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${p.name}${locked ? ', locked' : ''}`}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? color.accentWash : color.surface2,
                  borderColor: active ? color.accentDim : color.line,
                  opacity: locked ? 0.72 : 1,
                },
              ]}
            >
              <Text style={[styles.chipText, { color: active ? color.ink : color.ink2 }]}>{p.name}</Text>
              {locked ? <Lock size={11} strokeWidth={1.9} color={color.accent} /> : null}
            </Pressable>
          )
        })}
      </View>

      <Text style={[styles.section, { color: color.ink3 }]}>{soundTimer.title}</Text>
      <View style={styles.chips}>
        {TIMER_CHOICES.map((c) => {
          const active = chosenTimer === c.value
          const timerLocked = !canUseTimer(c.value, unlocked)
          return (
            <Pressable
              key={c.value}
              onPress={() => pickTimer(c.value)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${c.value === UNTIL_LIGHTS_OUT ? soundTimer.endOfSleep : c.value === 0 ? soundTimer.allNight : soundTimer.after(c.value)}${timerLocked ? ', locked' : ''}`}
              style={[
                styles.chip,
                { backgroundColor: active ? color.accentWash : color.surface2, borderColor: active ? color.accentDim : color.line },
              ]}
            >
              <Text style={[styles.chipText, { color: active ? color.ink : timerLocked ? color.ink3 : color.ink2 }]}>{c.label}</Text>
              {timerLocked ? <Lock size={11} strokeWidth={1.9} color={color.accent} /> : null}
            </Pressable>
          )
        })}
      </View>

      <Text style={[styles.section, { color: color.ink3 }]}>Light</Text>
      <View style={[styles.lightBlock, { borderBottomColor: color.line }]}>
        <LightControls />
      </View>

      <View style={[styles.row, { borderBottomColor: color.line }]}>
        <View style={styles.rowText}>
          <Text style={[styles.rowLabel, { color: color.ink }]}>Game sounds</Text>
          <Text style={[styles.caption, { color: color.ink3 }]}>Matches {keyLabel}</Text>
        </View>
        <Toggle
          checked={sfx}
          onChange={(v) => {
            set({ sfx: v })
            sound.setCuesEnabled(v)
          }}
          label="Game sounds"
        />
      </View>

      <View style={styles.rowLast}>
        <Text style={[styles.rowLabel, { color: color.ink }]}>Haptics</Text>
        <Toggle checked={haptics} onChange={(v) => set({ haptics: v })} label="Haptics" />
      </View>
    </Sheet>
  )
}

const styles = StyleSheet.create({
  title: {
    fontSize: 22,
    fontWeight: '600',
    letterSpacing: -0.3,
    marginBottom: 14,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 52,
    borderBottomWidth: 1,
  },
  rowLast: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 52,
  },
  rowLabel: {
    fontSize: 16,
    fontWeight: '500',
  },
  rowText: {
    flex: 1,
    flexShrink: 1,
    paddingRight: 12,
  },
  section: {
    fontSize: 13,
    fontWeight: '500',
    marginTop: 6,
    marginBottom: 2,
  },
  lightBlock: {
    paddingTop: 8,
    paddingBottom: 18,
    marginBottom: 2,
    borderBottomWidth: 1,
  },
  volBlock: {
    paddingVertical: 10,
    gap: 4,
  },
  volHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  caption: {
    fontSize: 13,
    fontWeight: '500',
  },
  num: {
    fontVariant: ['tabular-nums'],
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
    marginBottom: 12,
  },
  chip: {
    flexDirection: 'row',
    gap: 5,
    height: 36,
    paddingHorizontal: 13,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: {
    fontSize: 13.5,
    fontWeight: '500',
  },
})
