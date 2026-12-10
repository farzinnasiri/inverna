import { useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, ActivityIndicator, Linking, Pressable, StyleSheet, View } from 'react-native'
import Animated, { Easing, FadeIn, FadeInDown, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated'
import { Text } from '@/ui/rn/Text'
import { AlarmClock, Check, Clock, Crown, Gamepad2, Infinity as InfinityIcon, Lock, PenLine, Pin, ShieldOff, SunMoon, Users, Waves, WifiOff } from 'lucide-react-native'
import { canPreviewFreeTier } from '@/platform'
import { paywall as copy } from '@/ui/copy'
import { PRIVACY_URL, TERMS_URL } from '@/ui/links'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { useNav, type PaywallContext } from '@/ui/state/nav'
import { useSettings } from '@/ui/state/settings'
import { useIsUnlocked, useUnlock } from '@/ui/state/unlock'
import { Button, Sheet } from './controls'
import { GLASS_TINT, GlassSurface } from './Glass'

/** Twilight Indigo accent dedicated to Inverna Premium (brass stays reserved for selections). */
export const UPGRADE_INK = '#BFB5FF'
/** Premium once it's theirs: green, the colour of "unlocked" (indigo stays for what's still to get). */
export const OWNED_INK = '#7CE0B0'

/** What Premium gives: the paywall and the Premium sheet show this same list. */
const FEATURE_ITEMS = [
  { key: 'games' as const, Icon: Gamepad2, ink: '#BFB5FF', bg: 'rgba(142, 124, 255, 0.16)', border: 'rgba(142, 124, 255, 0.34)' },
  { key: 'sounds' as const, Icon: Waves, ink: '#8BE0EA', bg: 'rgba(63, 184, 201, 0.16)', border: 'rgba(63, 184, 201, 0.34)' },
  { key: 'own' as const, Icon: PenLine, ink: '#9BE3B8', bg: 'rgba(82, 204, 146, 0.14)', border: 'rgba(82, 204, 146, 0.32)' },
  { key: 'light' as const, Icon: SunMoon, ink: '#FFC88C', bg: 'rgba(240, 154, 69, 0.16)', border: 'rgba(240, 154, 69, 0.34)' },
  { key: 'timer' as const, Icon: Clock, ink: '#8EC5FF', bg: 'rgba(100, 168, 255, 0.16)', border: 'rgba(100, 168, 255, 0.34)' },
  { key: 'alarms' as const, Icon: AlarmClock, ink: '#E8CB8E', bg: 'rgba(214, 178, 106, 0.16)', border: 'rgba(214, 178, 106, 0.34)' },
  { key: 'pins' as const, Icon: Pin, ink: '#F2B8D8', bg: 'rgba(226, 132, 186, 0.16)', border: 'rgba(226, 132, 186, 0.34)' },
] as const
const CHECK_INK = OWNED_INK

const TRUST_PILLS = [
  {
    key: 'offline' as const,
    Icon: WifiOff,
    ink: '#8EC5FF',
    bg: 'rgba(100, 168, 255, 0.13)',
    border: 'rgba(100, 168, 255, 0.28)',
  },
  {
    key: 'once' as const,
    Icon: InfinityIcon,
    ink: '#7CE0B0',
    bg: 'rgba(82, 204, 146, 0.13)',
    border: 'rgba(82, 204, 146, 0.28)',
  },
  {
    key: 'noAds' as const,
    Icon: ShieldOff,
    ink: '#F6A59B',
    bg: 'rgba(240, 132, 118, 0.13)',
    border: 'rgba(240, 132, 118, 0.28)',
  },
  {
    key: 'private' as const,
    Icon: Lock,
    ink: '#C4B8FF',
    bg: 'rgba(164, 148, 255, 0.13)',
    border: 'rgba(164, 148, 255, 0.28)',
  },
] as const

/** Visual feature stack shared by the Paywall and Premium sheets. */
export function UnlockFeatureStack({
  checked = false,
  reveal = false,
}: {
  /** Already theirs (the Premium sheet): a check on each line. */
  checked?: boolean
  /** Just bought: the lines come in one after another, each with its check. */
  reveal?: boolean
}) {
  const { color } = useTokenColors()
  return (
    <GlassSurface variant="card" radius={20} style={styles.card}>
      {FEATURE_ITEMS.map(({ key, Icon, ink, bg, border }, idx) => (
        <Animated.View
          key={key}
          entering={reveal ? FadeInDown.delay(REVEAL_FROM_MS + idx * REVEAL_STEP_MS).duration(380).reduceMotion(ReduceMotion.System) : undefined}
          style={[styles.featureRow, idx > 0 ? [styles.featureDiv, { borderTopColor: color.line }] : null]}
        >
          <View style={[styles.iconBadge, { backgroundColor: bg, borderColor: border }]}>
            <Icon size={17} strokeWidth={1.85} color={ink} />
          </View>
          <Text style={[styles.featureTitle, { color: color.ink }]} numberOfLines={2}>
            {copy.features[key]}
          </Text>
          {checked ? (
            <Animated.View
              entering={reveal ? FadeIn.delay(REVEAL_FROM_MS + idx * REVEAL_STEP_MS + 220).duration(260).reduceMotion(ReduceMotion.System) : undefined}
              style={styles.checkBadge}
              accessibilityLabel="Unlocked"
            >
              <Check size={13} strokeWidth={2.4} color={CHECK_INK} />
            </Animated.View>
          ) : null}
        </Animated.View>
      ))}
    </GlassSurface>
  )
}

/** The welcome's feature lines: after the crown lands, one every so often. */
const REVEAL_FROM_MS = 420
const REVEAL_STEP_MS = 110

/**
 * The crown, landing: a glass disc that springs in, and one ring of green
 * light (it's theirs now) that widens and fades behind it. Once, never on a loop.
 * The wrap leaves room above for the ring, so the sheet's top edge never cuts it.
 */
function CrownMoment() {
  const scale = useSharedValue(0.6)
  const ring = useSharedValue(0)
  useEffect(() => {
    scale.set(withSpring(1, { duration: 700, dampingRatio: 0.62, reduceMotion: ReduceMotion.System }))
    ring.set(withDelay(160, withTiming(1, { duration: 1100, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.System })))
  }, [scale, ring])
  const disc = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }))
  const glow = useAnimatedStyle(() => ({ opacity: 0.55 * (1 - ring.get()), transform: [{ scale: 1 + CROWN_RING_GROW * ring.get() }] }))
  return (
    <View style={styles.crownWrap} accessible={false}>
      <Animated.View pointerEvents="none" style={[styles.crownRing, glow]} />
      <Animated.View style={disc}>
        <GlassSurface variant="pill" radius={CROWN / 2} tint={GLASS_TINT.owned} style={styles.crownDisc}>
          <Crown size={30} strokeWidth={1.8} color={OWNED_INK} />
        </GlassSurface>
      </Animated.View>
    </View>
  )
}
const CROWN = 72
/** How far the ring widens: it reaches this much past the disc on every side. */
const CROWN_RING_GROW = 0.7
const CROWN_ROOM = Math.ceil((CROWN * CROWN_RING_GROW) / 2) + 2

/**
 * What the paywall becomes once Premium arrives from it: thanks, and what's
 * theirs now, each line checked as it comes in. It stays until they close it.
 */
function PaywallWelcome({ kind }: { kind: 'bought' | 'restored' }) {
  const { color } = useTokenColors()
  const title = kind === 'bought' ? copy.welcomeTitle : copy.welcomeBackTitle
  const body = kind === 'bought' ? copy.welcomeBody : copy.welcomeBackBody
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(`${title}. ${body}`)
  }, [title, body])
  return (
    <View style={styles.column}>
      <CrownMoment />
      <Animated.View entering={FadeIn.delay(200).duration(320).reduceMotion(ReduceMotion.System)} style={styles.welcomeHeader}>
        <Text accessibilityRole="header" style={[styles.title, styles.centered, { color: color.ink }]}>
          {title}
        </Text>
        <Text style={[styles.body, styles.centered, { color: color.ink2 }]}>{body}</Text>
      </Animated.View>
      <UnlockFeatureStack checked reveal />
    </View>
  )
}

/** Four compact ownership & privacy chips (zero wall of text). */
export function TrustPillGrid() {
  return (
    <View style={styles.pillGrid}>
      {TRUST_PILLS.map(({ key, Icon, ink, bg, border }) => (
        <View key={key} style={[styles.trustPill, { backgroundColor: bg, borderColor: border }]}>
          <Icon size={13} strokeWidth={2} color={ink} />
          <Text style={[styles.trustPillText, { color: ink }]} numberOfLines={1}>
            {copy.pills[key]}
          </Text>
        </View>
      ))}
    </View>
  )
}

function headingFor(ctx: PaywallContext | null, peek: boolean, freeSound?: string): { title: string; body: string } {
  if (peek) {
    if (ctx?.after === 'game' && ctx.label) return { title: copy.peekAfterGame(ctx.label), body: copy.peekAfterGameSub }
    if (ctx?.after === 'sound' && ctx.label) return { title: copy.peekAfterSound(ctx.label), body: copy.peekAfterSoundSub }
    return { title: copy.peekTitle, body: copy.peekSub }
  }
  switch (ctx?.reason) {
    case 'game':
      return { title: copy.titleForGame(ctx.label), body: ctx.label ? copy.bodyForNamed : copy.body }
    case 'sound':
      return { title: copy.titleForSound(ctx.label), body: ctx.label ? copy.bodyForNamed : copy.body }
    case 'custom-sound':
      // Names the sound already in the free place (often the one made in onboarding), so it isn't a surprise.
      return { title: copy.titleForCustomSound, body: freeSound ? copy.bodyForCustomSoundNamed(freeSound) : copy.bodyForCustomSound }
    case 'manual-light':
      return { title: copy.titleForManualLight, body: copy.bodyForManualLight }
    case 'timer':
      return { title: copy.titleForTimer, body: copy.bodyForTimer }
    case 'give-or-take':
      return { title: copy.titleForGiveOrTake, body: copy.bodyForGiveOrTake }
    case 'pin':
      return { title: copy.titleForPin, body: copy.bodyForPin }
    case 'alarm':
      return { title: copy.titleForAlarm, body: copy.bodyForAlarm }
    default:
      return { title: copy.title, body: copy.body }
  }
}

/**
 * Buying and restoring, shared by the sheet's content (Restore) and its
 * pinned actions (Buy): one note under the button says how either went.
 */
function usePurchase(context: PaywallContext | null) {
  const busy = useUnlock((s) => s.busy)
  const loadingProduct = useUnlock((s) => s.loadingProduct)
  const [note, setNote] = useState<string | null>(null)
  // A note about a purchase belongs to the showing it was started from: an
  // answer that comes back after the sheet closed (or opened again) says nothing.
  const showing = useRef(0)
  const noteFor = (asked: number, text: string) => {
    if (asked === showing.current) setNote(text)
  }

  // Asked again each time the sheet opens (a fresh price, and ownership); never on close.
  const open = context !== null
  useEffect(() => {
    showing.current++
    setNote(null)
    if (open) void useUnlock.getState().check()
  }, [open, context?.reason, context?.label])

  const retryPrice = () => {
    if (busy || loadingProduct) return
    setNote(null)
    void useUnlock.getState().check()
  }

  const buy = async () => {
    if (busy) return
    setNote(null)
    const asked = showing.current
    const res = await useUnlock.getState().buy()
    if (res === 'pending') noteFor(asked, copy.pending)
    else if (res === 'failed') noteFor(asked, copy.failed)
  }

  const restore = async () => {
    if (busy) return
    setNote(null)
    const asked = showing.current
    const owned = await useUnlock.getState().restore()
    // Closing Apple's sign-in says nothing, as with Buy.
    if (owned === null) noteFor(asked, copy.restoreUnreachable)
    else if (!owned) noteFor(asked, copy.nothingToRestore)
  }

  // Apple's code sheet: a code that worked unlocks (now, or a moment later via the store's listener).
  const redeem = async () => {
    if (busy) return
    setNote(null)
    const asked = showing.current
    const owned = await useUnlock.getState().redeem()
    if (owned === null) noteFor(asked, copy.restoreUnreachable)
    // Not on yet: a code that worked may still be on its way (it unlocks, and
    // this sheet turns into the welcome, when it lands). Never silence.
    else if (owned === false) noteFor(asked, copy.redeemPending)
  }

  return { note, retryPrice, buy, restore, redeem }
}

type Purchase = ReturnType<typeof usePurchase>

/** The "Inverna Premium" pill: indigo on the paywall, green on the Premium sheet once it's theirs. */
export function PremiumBadge({ owned = false }: { owned?: boolean }) {
  const ink = owned ? OWNED_INK : UPGRADE_INK
  return (
    <GlassSurface variant="pill" radius={999} tint={owned ? GLASS_TINT.owned : GLASS_TINT.upgrade} style={styles.badge}>
      <Crown size={13} strokeWidth={2} color={ink} />
      <Text style={[styles.badgeText, { color: ink }]}>{copy.badge}</Text>
    </GlassSurface>
  )
}

/** Family Sharing footnote shared by Paywall and Premium sheets. */
export function FamilySharingRow() {
  const { color } = useTokenColors()
  return (
    <View style={styles.familyRow}>
      <Users size={13} strokeWidth={1.8} color={UPGRADE_INK} />
      <Text style={[styles.familyText, { color: color.ink3 }]}>{copy.familySharing}</Text>
    </View>
  )
}

function PaywallContent({
  context,
  peek,
  onExpand,
}: {
  context: PaywallContext | null
  /** Still the half sheet: the list runs on under the buttons, and a tap on it opens the sheet. */
  peek: boolean
  onExpand: () => void
}) {
  const { color } = useTokenColors()
  const devPreviewFree = useUnlock((s) => s.devPreviewFree)
  const freeSound = useSettings((s) => s.customSounds[0]?.name)
  // The words a half sheet opened with stay when it opens to full.
  const { title, body } = headingFor(context, Boolean(context?.peek), freeSound)
  const inDevPreview = canPreviewFreeTier && devPreviewFree

  return (
    <View style={styles.column}>
      <View style={styles.header}>
        <PremiumBadge />
        <Text accessibilityRole="header" style={[styles.title, { color: color.ink }]}>
          {title}
        </Text>
        <Text style={[styles.body, { color: color.ink2 }]}>{body}</Text>
      </View>

      {/* Offline, pay once, no ads, no data: right under the heading, seen without scrolling at either height. */}
      <TrustPillGrid />
      {/* The same content at both heights, so opening the sheet only shows more of it. */}
      <Pressable
        onPress={onExpand}
        disabled={!peek}
        accessible={peek}
        accessibilityRole={peek ? 'button' : undefined}
        accessibilityLabel={peek ? copy.peekExpand : undefined}
        style={({ pressed }) => [{ opacity: peek && pressed ? 0.8 : 1 }]}
      >
        <UnlockFeatureStack />
      </Pressable>
      {inDevPreview ? <Text style={[styles.note, { color: UPGRADE_INK }]}>{copy.devPreviewNote}</Text> : null}
    </View>
  )
}

/** Buy and "Not now", pinned under the content so they're in reach at any height. */
function PaywallActions({ onDismiss, purchase }: { onDismiss: () => void; purchase: Purchase }) {
  const { color } = useTokenColors()
  const price = useUnlock((s) => s.price)
  const loadingProduct = useUnlock((s) => s.loadingProduct)
  const familyShareable = useUnlock((s) => s.familyShareable)
  const unreachable = useUnlock((s) => s.unreachable)
  const devPreviewFree = useUnlock((s) => s.devPreviewFree)
  const busy = useUnlock((s) => s.busy)
  const inDevPreview = canPreviewFreeTier && devPreviewFree
  const showUnavailable = !inDevPreview && !loadingProduct && !price && unreachable
  const { note } = purchase

  return (
    <View style={styles.actions}>
      {note || showUnavailable ? (
        <View style={styles.statusWrap}>
          <Text accessibilityLiveRegion="polite" style={[styles.note, { color: color.ink2 }]}>
            {note ?? copy.unreachable}
          </Text>
          {showUnavailable ? (
            <Button variant="quiet" size="sm" onPress={purchase.retryPrice}>
              {copy.retry}
            </Button>
          ) : null}
        </View>
      ) : null}
      {/* Not disabled while the price is asked again: the button dimming each time read as a flicker. */}
      <Button variant="upgrade" block disabled={busy !== null || !price} onPress={() => void purchase.buy()}>
        {busy === 'buy' || (loadingProduct && !price) ? <ActivityIndicator color="#FFFFFF" /> : copy.cta(price)}
      </Button>
      {familyShareable ? <FamilySharingRow /> : null}
      <Button variant="quiet" size="sm" block onPress={onDismiss}>
        {copy.notNow}
      </Button>
      {/* Restore, Redeem, Privacy and Terms at every height: whoever sees Buy can also restore, and read the terms. */}
      <View style={styles.links}>
        <Pressable accessibilityRole="button" disabled={busy !== null} onPress={() => void purchase.restore()} hitSlop={8}>
          <Text style={[styles.link, { color: color.ink2 }]}>{busy === 'restore' ? '…' : copy.restore}</Text>
        </Pressable>
        <Text style={[styles.dot, { color: color.ink3 }]}>·</Text>
        <Pressable accessibilityRole="button" disabled={busy !== null} onPress={() => void purchase.redeem()} hitSlop={8}>
          <Text style={[styles.link, { color: color.ink2 }]}>{busy === 'redeem' ? '…' : copy.redeem}</Text>
        </Pressable>
        <Text style={[styles.dot, { color: color.ink3 }]}>·</Text>
        <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(PRIVACY_URL).catch(() => {})} hitSlop={8}>
          <Text style={[styles.link, { color: color.ink3 }]}>{copy.privacy}</Text>
        </Pressable>
        <Text style={[styles.dot, { color: color.ink3 }]}>·</Text>
        <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(TERMS_URL).catch(() => {})} hitSlop={8}>
          <Text style={[styles.link, { color: color.ink3 }]}>{copy.terms}</Text>
        </Pressable>
      </View>
    </View>
  )
}

/**
 * Global dismissible Inverna Premium sheet, mounted in RootLayout. The launch
 * paywall opens as a half-height peek (`compact`): the same content as the
 * full sheet, its list running on under the buttons. A drag up anywhere on it,
 * or a tap on the list, grows it to full height in place. Closing a launch paywall without
 * buying counts as a "Not now" (core/launchPaywall).
 */
export function PaywallSheet() {
  const paywall = useNav((s) => s.paywall)
  const welcome = useUnlock((s) => s.welcome)
  const [mounted, setMounted] = useState(paywall !== null)
  if (paywall !== null && !mounted) setMounted(true)

  // A welcome nobody will see (the sheet is gone, or it came from Settings) is dropped.
  useEffect(() => {
    if (welcome && !paywall) useUnlock.getState().clearWelcome()
  }, [welcome, paywall])

  if (!mounted) return null
  return <PaywallSheetBody paywall={paywall} welcome={welcome} onDismiss={() => setMounted(false)} />
}

function PaywallSheetBody({
  paywall,
  welcome,
  onDismiss,
}: {
  paywall: PaywallContext | null
  welcome: 'bought' | 'restored' | null
  onDismiss: () => void
}) {
  const closePaywall = useNav((s) => s.closePaywall)
  const unlocked = useIsUnlocked()
  const busy = useUnlock((s) => s.busy)
  const [expanded, setExpanded] = useState(() => !paywall?.peek)
  const purchase = usePurchase(paywall)

  useEffect(() => {
    if (paywall) setExpanded(!paywall.peek)
  }, [paywall])

  // Premium from this sheet (bought, a code, restored): it turns into the
  // welcome and stays until they close it. Premium from anywhere else while
  // it's open (Ask to Buy approved, another device) closes it. Not while a
  // purchase is still in flight: StoreKit's update can unlock a moment
  // before the purchase itself answers, and closing then lost the welcome.
  useEffect(() => {
    if (unlocked && paywall && !welcome && busy === null) closePaywall()
  }, [unlocked, paywall, welcome, busy, closePaywall])

  const peek = Boolean(paywall?.peek) && !expanded
  const expand = () => setExpanded(true)

  // "Not now", a drag down or a tap outside.
  const dismiss = () => {
    if (paywall?.reason === 'launch' && !useUnlock.getState().busy && !useUnlock.getState().welcome) {
      const st = useSettings.getState()
      st.set({ launchPaywallDeclines: st.launchPaywallDeclines + 1 })
    }
    closePaywall()
  }

  if (welcome) {
    return (
      <Sheet
        open={paywall !== null}
        onClose={closePaywall}
        onDismiss={onDismiss}
        label={welcome === 'bought' ? copy.welcomeTitle : copy.welcomeBackTitle}
        footer={
          <Button variant="upgrade" block onPress={closePaywall}>
            {copy.welcomeDone}
          </Button>
        }
      >
        <PaywallWelcome kind={welcome} />
      </Sheet>
    )
  }

  return (
    <Sheet
      open={paywall !== null}
      onClose={dismiss}
      onDismiss={onDismiss}
      onDragUp={peek ? expand : undefined}
      compact={peek}
      label={copy.title}
      footer={<PaywallActions onDismiss={dismiss} purchase={purchase} />}
    >
      <PaywallContent context={paywall} peek={peek} onExpand={expand} />
    </Sheet>
  )
}

const styles = StyleSheet.create({
  column: { width: '100%', gap: 14 },
  header: { gap: 6 },
  welcomeHeader: { gap: 6, alignItems: 'center' },
  centered: { textAlign: 'center' },
  crownWrap: { alignSelf: 'center', width: CROWN, height: CROWN, marginTop: CROWN_ROOM, alignItems: 'center', justifyContent: 'center' },
  crownRing: {
    position: 'absolute',
    width: CROWN,
    height: CROWN,
    borderRadius: CROWN / 2,
    borderWidth: 1.5,
    borderColor: OWNED_INK,
  },
  crownDisc: { width: CROWN, height: CROWN, alignItems: 'center', justifyContent: 'center' },
  badge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 5,
    marginBottom: 2,
  },
  badgeText: { fontSize: 12, fontWeight: '600', letterSpacing: 0.2 },
  title: { fontSize: 27, fontWeight: '600', letterSpacing: -0.6, lineHeight: 33 },
  body: { fontSize: 15, lineHeight: 21 },
  card: { paddingHorizontal: 14, paddingVertical: 4 },
  featureRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9 },
  featureDiv: { borderTopWidth: StyleSheet.hairlineWidth },
  iconBadge: {
    width: 36,
    height: 36,
    borderRadius: 12,
    borderCurve: 'continuous',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureTitle: { flex: 1, fontSize: 15, fontWeight: '600', letterSpacing: -0.2 },
  checkBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(82, 204, 146, 0.34)',
    backgroundColor: 'rgba(82, 204, 146, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  trustPill: {
    width: '48.5%',
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 12,
    borderCurve: 'continuous',
    borderWidth: 1,
  },
  trustPillText: { fontSize: 12.5, fontWeight: '600', letterSpacing: -0.1 },
  actions: { gap: 8 },
  familyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  familyText: { fontSize: 12.5 },
  statusWrap: { alignItems: 'center', gap: 4 },
  note: { fontSize: 13, lineHeight: 18, textAlign: 'center' },
  // Wraps onto more lines with large text instead of running off the screen.
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', columnGap: 8, rowGap: 4 },
  link: { fontSize: 13 },
  dot: { fontSize: 13 },
})
