import Constants from 'expo-constants'
import { TabPane } from '@/ui/rn/TabPane'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Linking, Platform, Pressable, StyleSheet, View } from 'react-native'
import { Text, TextInput } from '@/ui/rn/Text'
import Animated, { interpolate, useAnimatedStyle } from 'react-native-reanimated'
import { router } from 'expo-router'
import { ChevronDown, ChevronRight, ChevronUp, Crown, ExternalLink, LockOpen, Trash2 } from 'lucide-react-native'
import { canChangeGiveOrTake, canUseManualLight } from '@/core/access'
import { formatRange } from '@/core/night'
import { canPreviewFreeTier } from '@/platform'
import { about, paywall as paywallCopy, settingsCopy } from '@/ui/copy'
import { planRemindersNow, useReminderPermission } from '@/ui/rn/reminders'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { Button, FRAME_MAX_WIDTH, Sheet, Toggle } from '@/ui/rn/controls'
import { ERASE_INK, EraseSheet } from '@/ui/rn/EraseSheet'
import { GLASS_TINT, GlassSurface, glassKind, useReduceTransparency } from '@/ui/rn/Glass'
import { easeScene, useDeviceState } from '@/platform/deviceState'
import { OWNED_INK, UPGRADE_INK } from '@/ui/rn/Paywall'
import { PremiumSheet } from '@/ui/rn/PremiumSheet'
import { scrollEndClearance, useResponsiveLayout } from '@/ui/rn/hooks'
import { SleepAround } from '@/ui/rn/SleepAround'
import { IslandBreath, useIslandBreath } from '@/ui/rn/IslandBreath'
import { LightControls } from '@/ui/rn/LightControls'
import { ScienceSheet } from '@/ui/rn/ScienceSheet'
import { LICENSE_GROUPS } from '@/ui/licenses.generated'
import { MakerPortrait } from '@/ui/rn/portrait/MakerPortrait'
import { PRIVACY_URL, SUPPORT_URL, TERMS_URL } from '@/ui/links'
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'
import { eraseAllData } from '@/ui/state/eraseAll'
import { useNav } from '@/ui/state/nav'
import { useOnboardingOverlay } from '@/ui/rn/arrival'
import { useSettings } from '@/ui/state/settings'
import { useSound } from '@/ui/state/sound'
import { useIsUnlocked, useUnlock } from '@/ui/state/unlock'

/** "1.2.0" reads as 1.2; a patch number stays. */
const APP_VERSION = Constants.expoConfig?.version?.replace(/^(\d+\.\d+)\.0$/, '$1') ?? null

function SettingsScreen() {
  const { color } = useTokenColors()
  const { insets, isCompact, sideMargin } = useResponsiveLayout()
  const userName = useSettings((s) => s.userName)
  const reminders = useSettings((s) => s.reminders)

  const schedule = useSettings((s) => s.schedule)
  const sfx = useSettings((s) => s.sfx)
  const hapticsOn = useSettings((s) => s.haptics)
  const set = useSettings((s) => s.set)
  const setSchedule = useSettings((s) => s.setSchedule)
  const learnedNights = useSettings((s) => s.rangeLearnedNights)

  const [editingBedtime, setEditingBedtime] = useState(false)
  const [lightOpen, setLightOpen] = useState(false)
  const [reminderStatus, setReminderStatus] = useState<string | null>(null)
  const [confirmWipe, setConfirmWipe] = useState(false)
  const [sheet, setSheet] = useState<'about' | 'licenses' | 'science' | 'premium' | null>(null)
  const [showDevice, setShowDevice] = useState(false)
  const [nameDraft, setNameDraft] = useState(userName)
  const nameTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const nameDraftRef = useRef(nameDraft)
  nameDraftRef.current = nameDraft
  useEffect(() => setNameDraft(userName), [userName])
  const commitName = useCallback(
    (val = nameDraftRef.current) => {
      if (nameTimer.current) {
        clearTimeout(nameTimer.current)
        nameTimer.current = null
      }
      if (val !== useSettings.getState().userName) set({ userName: val })
    },
    [set],
  )
  useEffect(() => () => commitName(), [commitName])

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

  // Dev only: the whole onboarding again, keeping everything they have.
  const replayOnboarding = () => {
    useSound.getState().stop(0.6)
    useNav.setState(useNav.getInitialState())
    set({ onboarded: false })
    useOnboardingOverlay.getState().beginOnboarding()
    router.replace('/')
  }

  // Erase everything and start again from the first onboarding page (the sheet has already felt it).
  // The sheet slides down first and the erase waits for it: erasing under a
  // sliding sheet re-rendered the whole app mid-slide, and the sheet dropped
  // and hung part way. The timer makes sure it erases even if the slide never reports back.
  const erasePending = useRef<ReturnType<typeof setTimeout> | null>(null)
  const eraseNow = async () => {
    if (!erasePending.current) return
    clearTimeout(erasePending.current)
    erasePending.current = null
    setEditingBedtime(false)
    setLightOpen(false)
    setSheet(null)
    await eraseAllData()
    router.replace('/')
  }
  const eraseAll = () => {
    if (erasePending.current) return
    if (nameTimer.current) {
      clearTimeout(nameTimer.current)
      nameTimer.current = null
    }
    erasePending.current = setTimeout(() => void eraseNow(), 1500)
    setConfirmWipe(false)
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
          <View style={styles.headerRow}>
            <Text style={[styles.title, { color: color.ink }]}>Settings</Text>
            {unlocked ? (
              <Pressable
                onPress={() => setSheet('premium')}
                accessibilityRole="button"
                accessibilityLabel={paywallCopy.badge}
                hitSlop={6}
                style={({ pressed }) => ({
                  opacity: pressed ? 0.82 : 1,
                  transform: [{ scale: pressed ? 0.96 : 1 }],
                })}
              >
                <GlassSurface
                  variant="pill"
                  radius={999}
                  tint={GLASS_TINT.owned}
                  interactive
                  style={styles.premiumPill}
                >
                  <Crown size={13.5} strokeWidth={1.95} color={OWNED_INK} />
                  <Text style={[styles.premiumPillText, { color: OWNED_INK }]}>{settingsCopy.unlockedBadge}</Text>
                </GlassSurface>
              </Pressable>
            ) : null}
          </View>

          {/* No title: the placeholder says what it is, and a name filled in speaks for itself. */}
          <GlassSurface variant="card" radius={18} style={styles.nameCard}>
              <TextInput
                value={nameDraft}
                onChangeText={(v) => {
                  const next = v.slice(0, 24)
                  setNameDraft(next)
                  if (nameTimer.current) clearTimeout(nameTimer.current)
                  nameTimer.current = setTimeout(() => commitName(next), 400)
                }}
                onEndEditing={() => commitName()}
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

          {/* Upgrade entry point for free tier (Twilight Indigo, distinct from brass selections). */}
          {!unlocked ? (
            <GlassSurface variant="card" radius={22} tint={GLASS_TINT.upgrade} style={styles.card}>
              <Pressable
                onPress={() => useNav.getState().openPaywall('settings')}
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
            </GlassSurface>
          ) : null}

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
                <Text style={[styles.bedValue, { color: color.accent }]}>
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
              onPress={() => setSheet('science')}
              accessibilityRole="button"
              accessibilityLabel={settingsCopy.howItWorks}
              style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1 }]}
            >
              <Text style={[styles.rowLabel, { color: color.ink }]}>{settingsCopy.howItWorks}</Text>
              <ChevronRight size={17} strokeWidth={1.65} color={color.ink3} />
            </Pressable>
          </GlassSurface>

          <GlassSurface variant="card" radius={22} style={styles.card}>
            <Pressable
              onPress={() => void Linking.openURL(SUPPORT_URL).catch(() => {})}
              accessibilityRole="link"
              accessibilityLabel={settingsCopy.support}
              style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1 }]}
            >
              <Text style={[styles.rowLabel, { color: color.ink }]}>{settingsCopy.support}</Text>
              <ExternalLink size={16} strokeWidth={1.65} color={color.ink3} />
            </Pressable>
          </GlassSurface>

          {/* Erasing asks first, then asks for a long hold (EraseSheet). */}
          <GlassSurface variant="card" radius={22} style={styles.card}>
            <Pressable
              onPress={() => setConfirmWipe(true)}
              accessibilityRole="button"
              accessibilityLabel={settingsCopy.erase}
              style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1 }]}
            >
              <Text style={[styles.rowLabel, { color: ERASE_INK }]}>{settingsCopy.erase}</Text>
              <Trash2 size={16} strokeWidth={1.65} color={ERASE_INK} />
            </Pressable>
          </GlassSurface>

          {/* The version sits beside the privacy link: one line instead of two. */}
          <View style={styles.privacyLine}>
            <Pressable
              onPress={() => void Linking.openURL(PRIVACY_URL).catch(() => {})}
              accessibilityRole="link"
              accessibilityLabel={settingsCopy.privacy}
              hitSlop={8}
              style={({ pressed }) => [styles.privacyLink, { opacity: pressed ? 0.6 : 1 }]}
            >
              <Text style={[styles.privacyLinkText, { color: color.ink3 }]}>{settingsCopy.privacy}</Text>
            </Pressable>
            <Pressable
              onPress={() => void Linking.openURL(TERMS_URL).catch(() => {})}
              accessibilityRole="link"
              accessibilityLabel={settingsCopy.terms}
              hitSlop={8}
              style={({ pressed }) => [styles.privacyLink, { opacity: pressed ? 0.6 : 1 }]}
            >
              <Text style={[styles.privacyLinkText, { color: color.ink3 }]}>{settingsCopy.terms}</Text>
            </Pressable>
            <Pressable
              onPress={() => setSheet('licenses')}
              accessibilityRole="button"
              accessibilityLabel={settingsCopy.licenses}
              hitSlop={8}
              style={({ pressed }) => [styles.privacyLink, { opacity: pressed ? 0.6 : 1 }]}
            >
              <Text style={[styles.privacyLinkText, { color: color.ink3 }]}>{settingsCopy.licenses}</Text>
            </Pressable>
            {APP_VERSION ? (
              // Held, it shows how this phone draws the app: for a tester's
              // screenshot when something looks wrong on their phone.
              <Pressable onLongPress={() => setShowDevice((v) => !v)} delayLongPress={700} accessible={false}>
                <Text style={[styles.versionText, { color: color.ink3 }]}>Inverna v{APP_VERSION}</Text>
              </Pressable>
            ) : null}
          </View>
          {showDevice ? <DeviceLine color={color.ink3} /> : null}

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
              <View style={[styles.row, styles.rowTall]}>
                <View style={styles.rowText}>
                  <Text style={[styles.rowLabel, { color: color.ink }]}>{settingsCopy.devReplayOnboarding}</Text>
                  <Text style={[styles.rowNote, { color: color.ink3 }]}>{settingsCopy.devReplayOnboardingNote}</Text>
                </View>
                <Button variant="ghost" size="sm" onPress={replayOnboarding}>
                  {settingsCopy.devReplay}
                </Button>
              </View>
            </GlassSurface>
          ) : null}

          {/* A small note from the person who made it. */}
          <Pressable
            onPress={() => setSheet('about')}
            accessibilityRole="button"
            style={({ pressed }) => [styles.credit, { opacity: pressed ? 0.6 : 1 }]}
          >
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

      <ScienceSheet open={sheet === 'science'} onClose={() => setSheet(null)} />
      <PremiumSheet open={sheet === 'premium'} onClose={() => setSheet(null)} />
      <EraseSheet open={confirmWipe} onClose={() => setConfirmWipe(false)} onErase={eraseAll} onClosed={() => void eraseNow()} />

      {/* The notices of the libraries Inverna is built with (scripts/licenses.mjs). */}
      <Sheet open={sheet === 'licenses'} onClose={() => setSheet(null)} label={settingsCopy.licenses}>
        {sheet === 'licenses' ? (
          <>
            <Text style={[styles.aboutTitle, { color: color.ink }]}>{settingsCopy.licenses}</Text>
            <Text style={[styles.aboutLine, { color: color.ink2 }]}>{settingsCopy.licensesIntro}</Text>
            {/* Each licence text once, after the libraries under it and their copyright lines. */}
            {LICENSE_GROUPS.map((group) => (
              <View key={group.packages[0]!.names[0]} style={styles.licenseBlock}>
                <Text style={[styles.licenseName, { color: color.ink }]}>{group.license}</Text>
                {group.packages.map((p) => (
                  <View key={p.names[0]} style={styles.licensePackage}>
                    <Text style={[styles.licensePackageName, { color: color.ink2 }]}>{p.names.join(', ')}</Text>
                    {p.copyright.map((line) => (
                      <Text key={line} style={[styles.licenseText, { color: color.ink3 }]}>
                        {line}
                      </Text>
                    ))}
                  </View>
                ))}
                <Text style={[styles.licenseText, styles.licenseBody, { color: color.ink3 }]}>{group.text}</Text>
              </View>
            ))}
          </>
        ) : null}
      </Sheet>

      <Sheet open={sheet === 'about'} onClose={() => setSheet(null)} label={about.title}>
        {sheet === 'about' ? (
          <>
            {/* The note starts beside the portrait and carries on full width below it. */}
            <View style={styles.aboutHead}>
              <View style={styles.aboutHeadText}>
                <Text style={[styles.aboutTitle, { color: color.ink }]}>{about.title}</Text>
                <Text style={[styles.aboutLine, { color: color.ink2 }]}>{about.lines[0]}</Text>
              </View>
              <MakerPortrait style={styles.aboutPortrait} />
            </View>
            {about.lines.slice(1).map((line, i, rest) => (
              <Text key={line} style={[styles.aboutLine, i === rest.length - 1 && styles.aboutLast, { color: color.ink2 }]}>
                {line}
              </Text>
            ))}
          </>
        ) : null}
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
  aboutLast: {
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
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  premiumPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 32,
    paddingHorizontal: 12,
  },
  premiumPillText: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  title: {
    fontSize: 30,
    fontWeight: '300',
    letterSpacing: -0.7,
  },
  card: {
    overflow: 'hidden',
  },
  // A floor, not a fixed height: with large text a label wraps and the row grows.
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 8,
    minHeight: 54,
    gap: 12,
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
    flexShrink: 1,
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
  lightDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  wheelWrap: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 12,
    borderTopWidth: 1,
  },
  privacyLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    columnGap: 4,
    marginTop: -4,
  },
  privacyLink: {
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  licenseBlock: { marginTop: 18, gap: 6 },
  licenseName: { fontSize: 15, fontWeight: '600' },
  licenseText: { fontSize: 11.5, lineHeight: 16 },
  licensePackage: { gap: 1 },
  licensePackageName: { fontSize: 13, fontWeight: '500', lineHeight: 18 },
  licenseBody: { marginTop: 6 },
  versionText: {
    fontSize: 13.5,
    fontVariant: ['tabular-nums'],
  },
  deviceLine: {
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
    marginTop: 8,
    paddingHorizontal: 12,
  },
  privacyLinkText: {
    fontSize: 13.5,
    fontWeight: '500',
    textDecorationLine: 'underline',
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
  // Adaptive light that's never been set for their nights says so, folded or not (LightControls says how).
  const uncalibrated = useSettings((s) => s.lightCalibrations.length === 0) && effectiveAdaptive

  return (
    <GlassSurface variant="card" radius={22} style={styles.card}>
      <Pressable onPress={onToggle} accessibilityRole="button" accessibilityState={{ expanded: open }} style={styles.row}>
        <Text style={[styles.rowLabel, { color: color.ink }]}>{settingsCopy.lightLabel}</Text>
        <View style={styles.bedRight}>
          {uncalibrated ? <View style={[styles.lightDot, { backgroundColor: color.accent }]} /> : null}
          <Text style={[styles.lightSummary, { color: effectiveAdaptive ? color.accent : color.ink2 }]}>
            {uncalibrated
              ? settingsCopy.lightUncalibratedSummary
              : effectiveAdaptive
                ? settingsCopy.lightAdaptiveSummary
                : settingsCopy.lightManualSummary}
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

/** What this phone is doing that changes how the app draws (see the version line). */
function DeviceLine({ color }: { color: string }) {
  const device = useDeviceState()
  const plain = useReduceTransparency()
  const build = Constants.expoConfig?.ios?.buildNumber ?? '?'
  const parts = [
    `iOS ${String(Platform.Version)}`,
    device.model || 'model ?',
    `build ${build}`,
    `glass ${glassKind()}`,
    `reduce transparency ${plain ? 'on' : 'off'}`,
    `low power ${device.lowPower ? 'on' : 'off'}`,
    `heat ${device.thermal}`,
    `scene ${easeScene(device) ? 'eased' : 'full'}`,
  ]
  return <Text style={[styles.deviceLine, { color }]} selectable>{parts.join(' · ')}</Text>
}

export default function SettingsScreenTab() {
  return (
    <TabPane>
      <SettingsScreen />
    </TabPane>
  )
}
