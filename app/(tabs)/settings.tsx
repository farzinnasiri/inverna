import Constants from 'expo-constants'
import { useState } from 'react'
import { Linking, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import Animated, { interpolate, useAnimatedStyle } from 'react-native-reanimated'
import { router } from 'expo-router'
import { Check, ChevronDown, ChevronRight, ChevronUp, ExternalLink, LockOpen, Trash2 } from 'lucide-react-native'
import { canChangeGiveOrTake, canUseManualLight } from '@/core/access'
import { formatRange } from '@/core/night'
import { feel } from '@/ui/feel'
import { clearAll } from '@/core/storage'
import { canPreviewFreeTier, notifications } from '@/platform'
import { about, settingsCopy } from '@/ui/copy'
import { planRemindersNow, useReminderPermission } from '@/ui/rn/reminders'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { Button, FRAME_MAX_WIDTH, HoldButton, Sheet, Toggle } from '@/ui/rn/controls'
import { GLASS_TINT, GlassSurface } from '@/ui/rn/Glass'
import { UPGRADE_INK } from '@/ui/rn/Paywall'
import { scrollEndClearance, useResponsiveLayout } from '@/ui/rn/hooks'
import { SleepAround } from '@/ui/rn/SleepAround'
import { IslandBreath, useIslandBreath } from '@/ui/rn/IslandBreath'
import { LightControls } from '@/ui/rn/LightControls'
import { ScienceSheet } from '@/ui/rn/ScienceSheet'
import { MakerPortrait } from '@/ui/rn/portrait/MakerPortrait'
import { PRIVACY_URL, SUPPORT_URL } from '@/ui/links'
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'
import { useHighScores } from '@/ui/state/highscores'
import { useNav } from '@/ui/state/nav'
import { useSession } from '@/ui/state/session'
import { useSettings } from '@/ui/state/settings'
import { useSound } from '@/ui/state/sound'
import { useIsUnlocked, useUnlock } from '@/ui/state/unlock'

export default function SettingsScreen() {
  const { color } = useTokenColors()
  const { insets, isCompact, sideMargin } = useResponsiveLayout()
  const userName = useSettings((s) => s.userName)
  const reminders = useSettings((s) => s.reminders)

  const schedule = useSettings((s) => s.schedule)
  const sfx = useSettings((s) => s.sfx)
  const autoDescent = useSettings((s) => s.autoDescent)
  const hapticsOn = useSettings((s) => s.haptics)
  const set = useSettings((s) => s.set)
  const setSchedule = useSettings((s) => s.setSchedule)
  const learnedNights = useSettings((s) => s.rangeLearnedNights)

  const [editingBedtime, setEditingBedtime] = useState(false)
  const [lightOpen, setLightOpen] = useState(false)
  const [reminderStatus, setReminderStatus] = useState<string | null>(null)
  const [confirmWipe, setConfirmWipe] = useState(false)
  const [aboutOpen, setAboutOpen] = useState(false)
  const [scienceOpen, setScienceOpen] = useState(false)

  const unlocked = useIsUnlocked()
  const unlockPrice = useUnlock((s) => s.price)
  const devPreviewFree = useUnlock((s) => s.devPreviewFree)
  const setDevPreviewFree = useUnlock((s) => s.setDevPreviewFree)

  // `reminders` is what they asked for; iOS may still say no. The switch shows
  // whether reminders can actually arrive, and comes on by itself once they're
  // allowed in iPhone Settings.
  const permission = useReminderPermission()
  const blocked = reminders && permission === 'denied'
  const setReminders = async (on: boolean) => {
    setReminderStatus(null)
    if (on && blocked) {
      void Linking.openSettings()
      return
    }
    set({ reminders: on })
    if (!on) return
    const res = await planRemindersNow({ ask: true })
    if (res === 'failed') setReminderStatus(settingsCopy.reminderFailed)
  }

  // Erase everything and start again from the first onboarding page.
  const eraseAll = async () => {
    feel('commit')
    // Nothing of theirs stays on the lock screen or can be resumed from it.
    useSound.getState().reset()
    useSession.getState().dismiss()
    useHighScores.getState().clearAll()
    useNav.setState({ checkIn: false, mixOpen: false, paywall: null })
    // Scheduled ones and any still in Notification Centre (they can carry their name).
    clearAll()
    const cleanup = notifications.clearReminders({ delivered: true })
    useSettings.setState(useSettings.getInitialState())
    setConfirmWipe(false)
    setEditingBedtime(false)
    await cleanup
    router.replace('/onboarding')
  }

  // Pull past the top to breathe in, hold, let go (IslandBreath).
  const pageTop = insets.top + (isCompact ? 12 : 20)
  const breath = useIslandBreath(pageTop)
  const { scrollY } = breath
  // The status-bar scrim fades in over the first 24pt of scroll.
  const scrimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.get(), [0, 24], [0, 1], 'clamp'),
  }))

  return (
    <View style={styles.root}>
      <Animated.ScrollView
        onScroll={breath.onScroll}
        scrollEventThrottle={16}
        style={styles.scroll}
        // Insets are counted once, here, so the last row clears the floating tab bar.
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustsScrollIndicatorInsets={false}
        contentContainerStyle={[
          styles.content,
          {
            paddingHorizontal: sideMargin,
            paddingTop: pageTop,
            paddingBottom: scrollEndClearance(insets.bottom),
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.frame}>
          <Text style={[styles.title, { color: color.ink }]}>Settings</Text>

          {/* No title: the placeholder says what it is, and a name filled in speaks for itself. */}
          <GlassSurface variant="card" radius={18} style={styles.nameCard}>
              <TextInput
                value={userName}
                onChangeText={(v) => set({ userName: v.slice(0, 24) })}
                placeholder={settingsCopy.namePlaceholder}
                placeholderTextColor={color.ink3}
                autoCapitalize="words"
                autoCorrect={false}
                autoComplete="given-name"
                textContentType="givenName"
                returnKeyType="done"
                style={[styles.nameInput, { color: color.ink }]}
                accessibilityLabel={settingsCopy.nameLabel}
              />
          </GlassSurface>

          {/* Full Unlock status or upgrade entry point (Twilight Indigo, distinct from brass selections). */}
          <GlassSurface variant="card" radius={22} tint={!unlocked ? GLASS_TINT.upgrade : undefined} style={styles.card}>
            {unlocked ? (
              <View style={[styles.row, styles.rowTall]}>
                <View style={styles.rowText}>
                  <Text style={[styles.rowLabel, { color: color.ink }]}>{settingsCopy.unlockedTitle}</Text>
                  <Text style={[styles.rowNote, { color: color.ink3 }]}>{settingsCopy.unlockedNote}</Text>
                </View>
                <Check size={17} strokeWidth={2} color={UPGRADE_INK} />
              </View>
            ) : (
              <Pressable
                onPress={() => {
                  feel('tick')
                  useNav.getState().openPaywall('settings')
                }}
                accessibilityRole="button"
                accessibilityLabel={settingsCopy.unlockTitle}
                style={({ pressed }) => [styles.row, styles.rowTall, { opacity: pressed ? 0.72 : 1 }]}
              >
                <View style={styles.rowText}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <LockOpen size={14} strokeWidth={2} color={UPGRADE_INK} />
                    <Text style={[styles.rowLabel, { color: UPGRADE_INK }]}>{settingsCopy.unlockTitle}</Text>
                  </View>
                  <Text style={[styles.rowNote, { color: color.ink2 }]}>{settingsCopy.unlockNote}</Text>
                </View>
                <View style={styles.bedRight}>
                  {unlockPrice ? (
                    <Text style={[styles.lightSummary, { color: UPGRADE_INK }]}>{unlockPrice}</Text>
                  ) : null}
                  <ChevronRight size={17} strokeWidth={1.65} color={UPGRADE_INK} />
                </View>
              </Pressable>
            )}
          </GlassSurface>

          <LightAndColour open={lightOpen} onToggle={() => setLightOpen((o) => !o)} />

          <GlassSurface variant="card" radius={22} style={styles.card}>
            <Pressable
              onPress={() => setEditingBedtime((e) => !e)}
              style={[styles.row, styles.rowTall]}
              accessibilityRole="button"
              accessibilityState={{ expanded: editingBedtime }}
              accessibilityLabel={`${settingsCopy.rangeLabel}, ${formatRange(schedule)}`}
            >
              <View style={styles.rowText}>
                <Text style={[styles.rowLabel, { color: color.ink }]}>{settingsCopy.rangeLabel}</Text>
                <Text style={[styles.bedValue, { color: color.accent }]} numberOfLines={1}>
                  {formatRange(schedule)}
                </Text>
                {/* Only once it has learned: the range alone says enough until then. */}
                {learnedNights ? (
                  <Text style={[styles.rowNote, { color: color.ink3 }]}>{settingsCopy.rangeLearned(learnedNights)}</Text>
                ) : null}
              </View>
              <View style={styles.bedRight}>
                {editingBedtime ? (
                  <ChevronUp size={16} strokeWidth={1.65} color={color.ink3} />
                ) : (
                  <ChevronDown size={16} strokeWidth={1.65} color={color.ink3} />
                )}
              </View>
            </Pressable>

            {editingBedtime && (
              <View style={[styles.wheelWrap, { borderTopColor: color.line }]}>
                <SleepAround
                  compact
                  showSummary={false}
                  giveOrTake={canChangeGiveOrTake(unlocked) ? 'edit' : 'locked'}
                  schedule={schedule}
                  onChange={(patch) => setSchedule({ ...patch, enabled: true })}
                />
              </View>
            )}

            {Platform.OS !== 'web' ? (
              <View style={[styles.row, styles.rowTall, styles.rowDiv, { borderTopColor: color.line }]}>
                <View style={styles.rowText}>
                  <Text style={[styles.rowLabel, { color: color.ink }]}>{settingsCopy.reminderLabel}</Text>
                  <Text style={[styles.rowNote, { color: color.ink3 }]}>
                    {reminderStatus ?? (blocked ? settingsCopy.reminderDenied : settingsCopy.reminderNote)}
                  </Text>
                </View>
                <Toggle label={settingsCopy.reminderLabel} checked={reminders && !blocked} onChange={(v) => void setReminders(v)} />
              </View>
            ) : null}

            <View style={[styles.row, styles.rowTall, styles.rowDiv, { borderTopColor: color.line }]}>
              <View style={styles.rowText}>
                <Text style={[styles.rowLabel, { color: color.ink }]}>{settingsCopy.slowDownLabel}</Text>
                <Text style={[styles.rowNote, { color: color.ink3 }]}>{settingsCopy.slowDownNote}</Text>
              </View>
              <Toggle
                label={settingsCopy.slowDownLabel}
                checked={autoDescent}
                onChange={(v) => {
                  set({ autoDescent: v })
                  setTimeout(() => useSound.getState().syncDescent(new Date(), 0.8), 0)
                }}
              />
            </View>

            <View style={[styles.row, styles.rowDiv, { borderTopColor: color.line }]}>
              <Text style={[styles.rowLabel, { color: color.ink }]}>Game sounds</Text>
              <Toggle label="Game sounds" checked={sfx} onChange={(v) => set({ sfx: v })} />
            </View>

            <View style={[styles.row, styles.rowDiv, { borderTopColor: color.line }]}>
              <Text style={[styles.rowLabel, { color: color.ink }]}>Haptics</Text>
              <Toggle label="Haptics" checked={hapticsOn} onChange={(v) => set({ haptics: v })} />
            </View>
          </GlassSurface>

          <GlassSurface variant="card" radius={22} style={styles.card}>
            <Pressable
              onPress={() => {
                setScienceOpen(true)
              }}
              accessibilityRole="button"
              accessibilityLabel={settingsCopy.howItWorks}
              style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1 }]}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowLabel, { color: color.ink }]}>{settingsCopy.howItWorks}</Text>
                <Text style={[styles.rowNote, { color: color.ink3 }]}>{settingsCopy.howItWorksNote}</Text>
              </View>
              <ChevronRight size={17} strokeWidth={1.65} color={color.ink3} />
            </Pressable>
          </GlassSurface>

          <GlassSurface variant="card" radius={22} style={styles.card}>
            {(
              [
                [settingsCopy.privacy, settingsCopy.privacyNote, PRIVACY_URL],
                [settingsCopy.support, settingsCopy.supportNote, SUPPORT_URL],
              ] as const
            ).map(([label, note, url], i) => (
              <Pressable
                key={url}
                onPress={() => void Linking.openURL(url)}
                accessibilityRole="link"
                accessibilityLabel={label}
                style={({ pressed }) => [
                  styles.row,
                  i > 0 && [styles.rowDiv, { borderTopColor: color.line }],
                  { opacity: pressed ? 0.7 : 1 },
                ]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[styles.rowLabel, { color: color.ink }]}>{label}</Text>
                  <Text style={[styles.rowNote, { color: color.ink3 }]}>{note}</Text>
                </View>
                <ExternalLink size={16} strokeWidth={1.65} color={color.ink3} />
              </Pressable>
            ))}
          </GlassSurface>

          {confirmWipe ? (
            <View style={styles.wipeConfirm}>
              <HoldButton label={settingsCopy.eraseHold} onConfirm={() => void eraseAll()} />
              <Button variant="ghost" size="sm" block onPress={() => setConfirmWipe(false)}>
                Cancel
              </Button>
            </View>
          ) : (
            <Pressable
              onPress={() => {
                setConfirmWipe(true)
              }}
              accessibilityRole="button"
              accessibilityLabel={settingsCopy.erase}
              style={({ pressed }) => [
                styles.wipeRow,
                {
                  borderColor: 'rgba(226, 122, 118, 0.28)',
                  backgroundColor: 'rgba(226, 122, 118, 0.08)',
                  opacity: pressed ? 0.8 : 1,
                },
              ]}
            >
              <Trash2 size={15} strokeWidth={1.65} color="#E27A76" />
              <Text style={styles.wipeText}>{settingsCopy.erase}</Text>
            </Pressable>
          )}

          {/* Dev & Web preview switch: never compiled/enabled in Beta or Production builds. */}
          {canPreviewFreeTier ? (
            <GlassSurface variant="card" radius={22} style={styles.card}>
              <View style={[styles.row, styles.rowTall]}>
                <View style={styles.rowText}>
                  <Text style={[styles.rowLabel, { color: color.ink }]}>{settingsCopy.devPreviewFree}</Text>
                  <Text style={[styles.rowNote, { color: color.ink3 }]}>{settingsCopy.devPreviewFreeNote}</Text>
                </View>
                <Toggle
                  label={settingsCopy.devPreviewFree}
                  checked={devPreviewFree}
                  onChange={(v) => setDevPreviewFree(v)}
                />
              </View>
            </GlassSurface>
          ) : null}

          {/* A small note from the person who made it. */}
          <Pressable
            onPress={() => {
              setAboutOpen(true)
            }}
            accessibilityRole="button"
            style={({ pressed }) => [styles.credit, { opacity: pressed ? 0.6 : 1 }]}
          >
            {Constants.expoConfig?.version && (
              <Text style={[styles.creditText, { color: color.ink3 }]}>Inverna v{Constants.expoConfig.version.replace(/^(\d+\.\d+)\.0$/, '$1')}</Text>
            )}
            <Text style={[styles.creditText, { color: color.ink3 }]}>{about.credit}</Text>
          </Pressable>
        </View>
      </Animated.ScrollView>
      <IslandBreath breath={breath} />

      {/* Content scrolling up fades out under the status bar instead of running behind the time (NAT-07).
          Only once something has scrolled there: at rest it read as a black band over the scene. */}
      <Animated.View pointerEvents="none" style={[styles.topScrim, scrimStyle]}>
      <Svg width="100%" height={insets.top + 24}>
        <Defs>
          <LinearGradient id="settingsTopScrim" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#000000" stopOpacity={0.85} />
            <Stop offset={String(insets.top / (insets.top + 24))} stopColor="#000000" stopOpacity={0.55} />
            <Stop offset="1" stopColor="#000000" stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#settingsTopScrim)" />
      </Svg>
      </Animated.View>

      <ScienceSheet open={scienceOpen} onClose={() => setScienceOpen(false)} />

      <Sheet open={aboutOpen} onClose={() => setAboutOpen(false)} label={about.title} closeButton>
        {/* The note starts beside the portrait and carries on full width below it. */}
        <View style={styles.aboutHead}>
          <View style={styles.aboutHeadText}>
            <Text style={[styles.aboutTitle, { color: color.ink }]}>{about.title}</Text>
            <Text style={[styles.aboutLine, { color: color.ink2 }]}>{about.lines[0]}</Text>
          </View>
          <MakerPortrait style={styles.aboutPortrait} />
        </View>
        {about.lines.slice(1).map((line) => (
          <Text key={line} style={[styles.aboutLine, { color: color.ink2 }]}>
            {line}
          </Text>
        ))}
        <Text style={[styles.aboutSign, { color: color.accent }]}>{about.signature}</Text>
      </Sheet>
    </View>
  )
}

const styles = StyleSheet.create({
  topScrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  credit: {
    alignItems: 'center',
    gap: 4,
    alignSelf: 'center',
    paddingVertical: 14,
    paddingHorizontal: 20,
    marginTop: 8,
  },
  creditText: {
    fontSize: 13.5,
    fontWeight: '500',
  },
  aboutHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
  },
  aboutHeadText: {
    flex: 1,
  },
  aboutPortrait: {
    // Beside the paragraph rather than the title.
    marginTop: 30,
    marginRight: -10,
  },
  aboutTitle: {
    fontSize: 26,
    fontWeight: '600',
    letterSpacing: -0.5,
    marginBottom: 6,
  },
  aboutLine: {
    fontSize: 16,
    lineHeight: 24,
    marginTop: 10,
  },
  aboutSign: {
    fontSize: 16,
    fontWeight: '500',
    fontStyle: 'italic',
    marginTop: 18,
    marginBottom: 8,
  },
  nameCard: {
    height: 52,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  nameInput: {
    fontSize: 16,
    fontWeight: '500',
  },
  rowNote: {
    fontSize: 12.5,
    marginTop: 2,
  },
  root: {
    flex: 1,
    // The backdrop is drawn once behind all tabs (app/(tabs)/_layout.tsx).
    backgroundColor: 'transparent',
  },
  scroll: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    alignItems: 'center',
  },
  frame: {
    width: '100%',
    maxWidth: FRAME_MAX_WIDTH,
    gap: 18,
  },
  title: {
    fontSize: 30,
    fontWeight: '300',
    letterSpacing: -0.7,
  },
  card: {
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    height: 54,
  },
  rowDiv: {
    borderTopWidth: 1,
  },
  /** Rows with a note under the label grow with it instead of overflowing. */
  rowTall: {
    height: undefined,
    minHeight: 54,
    paddingVertical: 12,
    gap: 12,
  },
  rowText: {
    flex: 1,
    flexShrink: 1,
  },
  lightBody: {
    gap: 18,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 16,
    borderTopWidth: 1,
  },
  rowLabel: {
    fontSize: 15,
    fontWeight: '500',
  },
  bedRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  bedValue: {
    fontSize: 15.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  lightSummary: {
    fontSize: 14,
    fontWeight: '500',
  },
  wheelWrap: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 12,
    borderTopWidth: 1,
  },
  wipeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 46,
    borderRadius: 16,
    borderWidth: 1,
    borderCurve: 'continuous',
  },
  wipeText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#E27A76',
  },
  wipeConfirm: {
    gap: 6,
  },
})

/**
 * Light & colour, folded by default. Two sliders (brightness, warmth) whose
 * fill shows what they do, and Adaptive light & colour above them. While
 * adaptive is on the sliders are locked and follow what it's doing now; turning
 * it off leaves them where adaptive had them, so nothing jumps.
 */
function LightAndColour({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const { color } = useTokenColors()
  const unlocked = useIsUnlocked()
  const adaptive = useSettings((s) => s.adaptiveLight)
  const effectiveAdaptive = canUseManualLight(unlocked) ? adaptive : true

  return (
    <GlassSurface variant="card" radius={22} style={styles.card}>
      <Pressable onPress={onToggle} accessibilityRole="button" accessibilityState={{ expanded: open }} style={styles.row}>
        <Text style={[styles.rowLabel, { color: color.ink }]}>{settingsCopy.lightLabel}</Text>
        <View style={styles.bedRight}>
          <Text style={[styles.lightSummary, { color: effectiveAdaptive ? color.accent : color.ink2 }]}>
            {effectiveAdaptive ? settingsCopy.lightAdaptiveSummary : settingsCopy.lightManualSummary}
          </Text>
          {open ? (
            <ChevronUp size={16} strokeWidth={1.65} color={color.ink3} />
          ) : (
            <ChevronDown size={16} strokeWidth={1.65} color={color.ink3} />
          )}
        </View>
      </Pressable>

      {open ? (
        <View style={[styles.lightBody, { borderTopColor: color.line }]}>
          <LightControls />
        </View>
      ) : null}
    </GlassSurface>
  )
}
