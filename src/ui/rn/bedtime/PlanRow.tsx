import { useState } from 'react'
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native'
import Svg, { Defs, Line, LinearGradient, Stop } from 'react-native-svg'
import { ChevronsUpDown, Moon, Play, Volume2, VolumeX, type LucideIcon } from 'lucide-react-native'
import { allowedTimer } from '@/core/access'
import { bedtimeSheet as copy } from '@/ui/copy'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { clock12 } from '@/ui/rn/play/hero'
import { Text } from '@/ui/rn/Text'
import { useSettings } from '@/ui/state/settings'
import { PLAYS_PAST_LIGHTS_OUT_MIN } from '@/ui/state/sound'
import { useIsUnlocked } from '@/ui/state/unlock'
import { GlassSurface, GLASS_TINT } from '../Glass'
import { MOON_INK } from '../SleepMoon'

const PLAN_DOT = 34
/** Room above the row for the stretch's length, over its line. */
const PLAN_TOP = 18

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

/** Getting ready, as three moments: the sound starts, the screen goes dark (tap the time to change it), the sound fades. */
export function BedPlan({ length, toBedtime, onLength }: { length: number; toBedtime: boolean; onLength: () => void }) {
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

const styles = StyleSheet.create({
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
})
