import { useEffect, useRef, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import Animated, { cancelAnimation, Easing, useAnimatedProps, useAnimatedReaction, useDerivedValue, useSharedValue, withTiming } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import Svg, { ClipPath, Defs, G, Path } from 'react-native-svg'
import { AudioLines, Gamepad2, Moon, SunMoon, Trash2, type LucideIcon } from 'lucide-react-native'
import { settingsCopy as copy } from '@/ui/copy'
import { feel } from '@/ui/feel'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { Text } from '@/ui/rn/Text'
import { useIsUnlocked } from '@/ui/state/unlock'
import { useAmbientTime } from './ambientClock'
import { Button, Sheet } from './controls'
import { GlassSurface } from './Glass'
import { useReducedMotion } from './hooks'
import { MARK } from './InvernaMark'

const AnimatedPath = Animated.createAnimatedComponent(Path)

/** Erasing's own colour: a soft red, never an alarm. */
export const ERASE_INK = '#E27A76'
const LIQUID = '#D9524B'
const LIQUID_TOP = '#F08A80'
/** How long the hold takes, in seconds: long enough that it can't happen by accident. */
const HOLD_S = 5
const MARK_SIZE = 168

const WHAT: readonly { icon: LucideIcon; text: string }[] = [
  { icon: AudioLines, text: copy.eraseSounds },
  { icon: Moon, text: copy.eraseNights },
  { icon: Gamepad2, text: copy.eraseGames },
  { icon: SunMoon, text: copy.eraseLight },
]

/**
 * Erase all data, in two steps. First it asks, saying what goes. Then the
 * Inverna mark fills with red while they hold it, five seconds, a tick at
 * each; letting go drains it. Full, it's felt once (`commit`) and everything
 * on the phone is erased (`onErase`). VoiceOver can't hold: its double tap on
 * the mark erases, the step before having asked.
 */
export function EraseSheet({
  open,
  onClose,
  onErase,
  onClosed,
}: {
  open: boolean
  onClose: () => void
  onErase: () => void
  /** The sheet has finished sliding down (after any close). */
  onClosed?: () => void
}) {
  const { color } = useTokenColors()
  const unlocked = useIsUnlocked()
  const [step, setStep] = useState<'ask' | 'hold'>('ask')
  useEffect(() => {
    if (open) setStep('ask')
  }, [open])

  return (
    <Sheet open={open} onClose={onClose} onDismiss={onClosed} onBack={step === 'hold' ? () => setStep('ask') : null} label={copy.eraseTitle}>
      {step === 'ask' ? (
        <View>
          <View style={[styles.icon, { backgroundColor: 'rgba(226, 122, 118, 0.14)' }]}>
            <Trash2 size={19} strokeWidth={1.7} color={ERASE_INK} />
          </View>
          <Text style={[styles.title, { color: color.ink }]}>{copy.eraseTitle}</Text>
          <Text style={[styles.body, { color: color.ink2 }]}>{copy.eraseBody}</Text>
          <View style={styles.list}>
            {WHAT.map(({ icon: Icon, text }) => (
              <View key={text} style={styles.listRow}>
                <Icon size={17} strokeWidth={1.7} color={color.ink3} />
                <Text style={[styles.listText, { color: color.ink }]}>{text}</Text>
              </View>
            ))}
          </View>
          {unlocked ? (
            // push-out: no one word left alone on the last line.
            <Text lineBreakStrategyIOS="push-out" style={[styles.note, { color: color.ink3 }]}>
              {copy.erasePremium}
            </Text>
          ) : null}
          <View style={styles.actions}>
            <Pressable
              onPress={() => setStep('hold')}
              accessibilityRole="button"
              accessibilityLabel={copy.eraseGo}
              style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
            >
              <GlassSurface variant="pill" radius={26} tint="rgba(226, 122, 118, 0.22)" interactive style={styles.eraseBtn}>
                <Text style={[styles.eraseText, { color: '#FFD9D5' }]}>{copy.eraseGo}</Text>
              </GlassSurface>
            </Pressable>
            <Button variant="quiet" size="sm" block onPress={onClose}>
              {copy.eraseKeep}
            </Button>
          </View>
        </View>
      ) : (
        <HoldToErase onErase={onErase} />
      )}
    </Sheet>
  )
}

function HoldToErase({ onErase }: { onErase: () => void }) {
  const { color } = useTokenColors()
  const reduced = useReducedMotion()
  const progress = useSharedValue(0)
  const [holding, setHolding] = useState(false)
  const [left, setLeft] = useState(HOLD_S)
  const done = useRef(false)
  const time = useAmbientTime(holding && !reduced)

  const finish = () => {
    if (done.current) return
    done.current = true
    feel('commit')
    // A beat to see it full, then it's gone.
    setTimeout(onErase, 450)
  }
  const start = () => {
    if (done.current) return
    setHolding(true)
    const from = progress.get()
    progress.set(
      withTiming(1, { duration: HOLD_S * 1000 * (1 - from), easing: Easing.linear }, (finished) => {
        if (finished) scheduleOnRN(finish)
      }),
    )
  }
  const stop = () => {
    if (done.current) return
    setHolding(false)
    cancelAnimation(progress)
    progress.set(withTiming(0, { duration: 260 + 600 * progress.get(), easing: Easing.out(Easing.cubic) }))
  }
  useEffect(() => () => cancelAnimation(progress), [progress])

  // A tick at each second held: a count stepping under the finger, as the breath's five do.
  const second = (n: number) => {
    setLeft(HOLD_S - n)
    if (n > 0 && n < HOLD_S) feel('tick')
  }
  useAnimatedReaction(
    () => Math.min(HOLD_S, Math.floor(progress.get() * HOLD_S + 0.001)),
    (n, prev) => {
      if (n !== prev) scheduleOnRN(second, n)
    },
  )

  // The red, filling the mark from the bottom, its surface rocking a little while held.
  const liquid = useDerivedValue(() => {
    const p = progress.get()
    const t = time.get()
    if (p <= 0.001) return { body: '', top: '' }
    const level = 256 - p * 268
    const amp = p >= 0.999 ? 0 : 5
    let top = ''
    for (let x = -8; x <= 264; x += 8) {
      const y = level + amp * Math.sin(x / 34 + t * 2.4) + amp * 0.5 * Math.sin(x / 19 - t * 1.7)
      top += `${x === -8 ? 'M' : 'L'}${x} ${y.toFixed(1)}`
    }
    return { body: `${top}L264 264L-8 264Z`, top }
  })
  const bodyProps = useAnimatedProps(() => ({ d: liquid.get().body }))
  const topProps = useAnimatedProps(() => ({ d: liquid.get().top }))

  return (
    <View style={styles.hold}>
      <Text style={[styles.title, styles.center, { color: color.ink }]}>
        {copy.eraseHoldLead}
        <Text style={{ color: ERASE_INK, fontWeight: '800' }}>{copy.eraseHoldWord}</Text>
      </Text>
      <Text style={[styles.body, styles.center, { color: color.ink2 }]}>{copy.eraseHoldSub}</Text>
      <Pressable
        onPressIn={start}
        onPressOut={stop}
        accessibilityRole="button"
        accessibilityLabel={copy.eraseHoldTitle}
        accessibilityHint={copy.eraseHoldA11y}
        accessibilityActions={[{ name: 'activate' }]}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === 'activate') finish()
        }}
        style={styles.markWrap}
      >
        <Svg width={MARK_SIZE} height={MARK_SIZE} viewBox="0 0 256 256">
          <Defs>
            <ClipPath id="eraseMark">
              <Path d={MARK} />
            </ClipPath>
          </Defs>
          <Path d={MARK} fill="#FFFFFF" fillOpacity={0.16} />
          <G clipPath="url(#eraseMark)">
            <AnimatedPath animatedProps={bodyProps} fill={LIQUID} />
            <AnimatedPath animatedProps={topProps} fill="none" stroke={LIQUID_TOP} strokeWidth={4} />
          </G>
        </Svg>
      </Pressable>
      <Text style={[styles.count, { color: holding || left < HOLD_S ? ERASE_INK : color.ink3 }]}>
        {left > 0 ? copy.eraseLeft(left) : copy.erasing}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  icon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  title: {
    fontSize: 22,
    fontWeight: '600',
    letterSpacing: -0.4,
  },
  center: {
    textAlign: 'center',
  },
  body: {
    fontSize: 16,
    lineHeight: 23,
    marginTop: 8,
  },
  list: {
    gap: 12,
    marginTop: 18,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  listText: {
    flex: 1,
    fontSize: 15.5,
  },
  note: {
    fontSize: 13.5,
    lineHeight: 19,
    marginTop: 16,
  },
  actions: {
    gap: 8,
    marginTop: 24,
  },
  eraseBtn: {
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(226, 122, 118, 0.4)',
  },
  eraseText: {
    fontSize: 16,
    fontWeight: '600',
  },
  hold: {
    alignItems: 'center',
    paddingBottom: 8,
  },
  markWrap: {
    marginTop: 28,
    padding: 12,
  },
  count: {
    marginTop: 18,
    fontSize: 15,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
})
