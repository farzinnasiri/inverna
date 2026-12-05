import { useEffect, useState } from 'react'
import { ActivityIndicator, Linking, Pressable, StyleSheet, View } from 'react-native'
import { Text } from '@/ui/rn/Text'
import { Check, ChevronUp, Clock, Crown, Gamepad2, Infinity as InfinityIcon, Lock, PenLine, Pin, ShieldOff, SunMoon, Users, Waves, WifiOff } from 'lucide-react-native'
import { canPreviewFreeTier, showStoreDetail } from '@/platform'
import { feel } from '@/ui/feel'
import { paywall as copy } from '@/ui/copy'
import { PRIVACY_URL } from '@/ui/links'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { useNav, type PaywallContext } from '@/ui/state/nav'
import { useSettings } from '@/ui/state/settings'
import { useIsUnlocked, useUnlock } from '@/ui/state/unlock'
import { Button, Sheet } from './controls'
import { GLASS_TINT, GlassSurface } from './Glass'

/** Twilight Indigo accent dedicated to Inverna Premium (brass stays reserved for selections). */
export const UPGRADE_INK = '#BFB5FF'

/** What Premium gives: the paywall and the Premium sheet show this same list. */
const FEATURE_ITEMS = [
  { key: 'games' as const, Icon: Gamepad2, ink: '#BFB5FF', bg: 'rgba(142, 124, 255, 0.16)', border: 'rgba(142, 124, 255, 0.34)' },
  { key: 'sounds' as const, Icon: Waves, ink: '#8BE0EA', bg: 'rgba(63, 184, 201, 0.16)', border: 'rgba(63, 184, 201, 0.34)' },
  { key: 'own' as const, Icon: PenLine, ink: '#9BE3B8', bg: 'rgba(82, 204, 146, 0.14)', border: 'rgba(82, 204, 146, 0.32)' },
  { key: 'light' as const, Icon: SunMoon, ink: '#FFC88C', bg: 'rgba(240, 154, 69, 0.16)', border: 'rgba(240, 154, 69, 0.34)' },
  { key: 'timer' as const, Icon: Clock, ink: '#8EC5FF', bg: 'rgba(100, 168, 255, 0.16)', border: 'rgba(100, 168, 255, 0.34)' },
  { key: 'pins' as const, Icon: Pin, ink: '#F2B8D8', bg: 'rgba(226, 132, 186, 0.16)', border: 'rgba(226, 132, 186, 0.34)' },
] as const
const CHECK_INK = '#7CE0B0'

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

/**
 * Visual feature stack shared by the Paywall sheet and Onboarding's final tier explainer.
 * `plain`: in the app's own ink and hairlines, no colours of its own (onboarding's last page).
 */
export function UnlockFeatureStack({
  compact = false,
  plain = false,
  checked = false,
}: {
  compact?: boolean
  plain?: boolean
  /** Already theirs (the Premium sheet): a check on each line. */
  checked?: boolean
}) {
  const { color } = useTokenColors()
  return (
    <GlassSurface variant="card" radius={20} style={[styles.card, compact ? styles.cardCompact : null]}>
      {FEATURE_ITEMS.map(({ key, Icon, ...tint }, idx) => {
        const title = copy.features[key]
        const { ink, bg, border } = plain ? { ink: color.ink2, bg: 'transparent', border: color.lineStrong } : tint
        return (
          <View
            key={key}
            style={[
              styles.featureRow,
              idx > 0 ? [styles.featureDiv, { borderTopColor: color.line }] : null,
              compact ? styles.featureRowCompact : null,
            ]}
          >
            <View style={[styles.iconBadge, compact ? styles.iconBadgeCompact : null, { backgroundColor: bg, borderColor: border }]}>
              <Icon size={compact ? 15 : 17} strokeWidth={1.85} color={ink} />
            </View>
            <Text style={[styles.featureTitle, compact ? styles.featureTitleCompact : null, { color: color.ink }]} numberOfLines={2}>
              {title}
            </Text>
            {checked ? (
              <View style={styles.checkBadge} accessibilityLabel="Unlocked">
                <Check size={13} strokeWidth={2.4} color={CHECK_INK} />
              </View>
            ) : null}
          </View>
        )
      })}
    </GlassSurface>
  )
}

/** Four compact ownership & privacy chips (zero wall of text). `plain`: ink and hairlines only. */
export function TrustPillGrid({ plain = false }: { plain?: boolean }) {
  const { color } = useTokenColors()
  return (
    <View style={styles.pillGrid}>
      {TRUST_PILLS.map(({ key, Icon, ...tint }) => {
        const { ink, bg, border } = plain ? { ink: color.ink2, bg: 'transparent', border: color.lineStrong } : tint
        return (
        <View key={key} style={[styles.trustPill, { backgroundColor: bg, borderColor: border }]}>
          <Icon size={13} strokeWidth={2} color={ink} />
          <Text style={[styles.trustPillText, { color: ink }]} numberOfLines={1}>
            {copy.pills[key]}
          </Text>
        </View>
        )
      })}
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

  // Asked again each time the sheet opens (a fresh price, and ownership); never on close.
  const open = context !== null
  useEffect(() => {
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
    feel('commit')
    setNote(null)
    const res = await useUnlock.getState().buy()
    if (res === 'pending') setNote(copy.pending)
    else if (res === 'failed') setNote(copy.failed)
  }

  const restore = async () => {
    if (busy) return
    setNote(null)
    const owned = await useUnlock.getState().restore()
    // Closing Apple's sign-in says nothing, as with Buy.
    if (owned === null) setNote(copy.restoreUnreachable)
    else if (!owned) setNote(copy.nothingToRestore)
  }

  // Closing Apple's sheet without a code says nothing: there's nothing to report.
  const redeem = async () => {
    if (busy) return
    setNote(null)
    const owned = await useUnlock.getState().redeem()
    if (owned === null) setNote(copy.restoreUnreachable)
  }

  return { note, retryPrice, buy, restore, redeem }
}

type Purchase = ReturnType<typeof usePurchase>

function PaywallContent({
  context,
  peek,
  onExpand,
}: {
  context: PaywallContext | null
  peek: boolean
  onExpand: () => void
}) {
  const { color } = useTokenColors()
  const devPreviewFree = useUnlock((s) => s.devPreviewFree)
  const freeSound = useSettings((s) => s.customSounds[0]?.name)
  const { title, body } = headingFor(context, peek, freeSound)
  const inDevPreview = canPreviewFreeTier && devPreviewFree

  return (
    <View style={styles.column}>
      <View style={styles.header}>
        <GlassSurface variant="pill" radius={999} tint={GLASS_TINT.upgrade} style={styles.badge}>
          <Crown size={13} strokeWidth={2} color={UPGRADE_INK} />
          <Text style={[styles.badgeText, { color: UPGRADE_INK }]}>{copy.badge}</Text>
        </GlassSurface>
        <Text accessibilityRole="header" style={[styles.title, { color: color.ink }]}>
          {title}
        </Text>
        <Text style={[styles.body, { color: color.ink2 }]}>{body}</Text>
      </View>

      {peek ? (
        // The sheet's own drag up (from its handle) expands it too.
        <Pressable
          onPress={onExpand}
          accessibilityRole="button"
          accessibilityLabel={copy.peekExpand}
          style={({ pressed }) => [{ opacity: pressed ? 0.72 : 1 }]}
        >
          <GlassSurface variant="pill" radius={16} interactive style={styles.peekExpandPill}>
            <ChevronUp size={15} strokeWidth={2} color={UPGRADE_INK} />
            <Text style={[styles.peekExpandText, { color: color.ink2 }]}>{copy.peekExpand}</Text>
          </GlassSurface>
        </Pressable>
      ) : (
        <>
          <UnlockFeatureStack />
          <TrustPillGrid />
          {inDevPreview ? <Text style={[styles.note, { color: UPGRADE_INK }]}>{copy.devPreviewNote}</Text> : null}
        </>
      )}
    </View>
  )
}

/** Buy and "Not now", pinned under the content so they're in reach at any height. */
function PaywallActions({ peek, onDismiss, purchase }: { peek: boolean; onDismiss: () => void; purchase: Purchase }) {
  const { color } = useTokenColors()
  const price = useUnlock((s) => s.price)
  const loadingProduct = useUnlock((s) => s.loadingProduct)
  const familyShareable = useUnlock((s) => s.familyShareable)
  const unreachable = useUnlock((s) => s.unreachable)
  const storeDetail = useUnlock((s) => s.storeDetail)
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
          {showUnavailable && showStoreDetail && storeDetail ? (
            <Text selectable style={[styles.storeDetail, { color: color.ink3 }]}>
              {storeDetail}
            </Text>
          ) : null}
          {showUnavailable ? (
            <Button variant="quiet" size="sm" onPress={purchase.retryPrice}>
              {copy.retry}
            </Button>
          ) : null}
        </View>
      ) : null}
      <Button variant="upgrade" block disabled={busy !== null || loadingProduct || !price} onPress={() => void purchase.buy()}>
        {busy === 'buy' || (loadingProduct && !price) ? <ActivityIndicator color="#FFFFFF" /> : copy.cta(price)}
      </Button>
      {!peek && familyShareable ? (
        <View style={styles.familyRow}>
          <Users size={13} strokeWidth={1.8} color={UPGRADE_INK} />
          <Text style={[styles.familyText, { color: color.ink3 }]}>{copy.familySharing}</Text>
        </View>
      ) : null}
      <Button variant="quiet" size="sm" block onPress={onDismiss}>
        {copy.notNow}
      </Button>
      {/* Restore, Redeem and Privacy at every height: whoever sees Buy can also restore. */}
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
      </View>
    </View>
  )
}

/**
 * Global dismissible Inverna Premium sheet, mounted in RootLayout. The launch
 * paywall opens as a half-height peek (`compact`) that expands in place, by
 * the pill or by dragging the sheet up. Closing a launch paywall without
 * buying counts as a "Not now" (core/launchPaywall).
 */
export function PaywallSheet() {
  const paywall = useNav((s) => s.paywall)
  const closePaywall = useNav((s) => s.closePaywall)
  const unlocked = useIsUnlocked()
  const [expanded, setExpanded] = useState(true)
  const purchase = usePurchase(paywall)

  useEffect(() => {
    if (paywall) {
      setExpanded(!paywall.peek)
    }
  }, [paywall])

  // Close cleanly the moment purchase or restore succeeds.
  useEffect(() => {
    if (unlocked && paywall) closePaywall()
  }, [unlocked, paywall, closePaywall])

  const peek = Boolean(paywall?.peek) && !expanded

  const expand = () => setExpanded(true)

  // "Not now", a drag down or a tap outside.
  const dismiss = () => {
    if (paywall?.reason === 'launch' && !useUnlock.getState().busy) {
      const st = useSettings.getState()
      st.set({ launchPaywallDeclines: st.launchPaywallDeclines + 1 })
    }
    closePaywall()
  }

  return (
    <Sheet
      open={paywall !== null}
      onClose={dismiss}
      onDragUp={peek ? expand : undefined}
      compact={peek}
      label={copy.title}
      footer={<PaywallActions peek={peek} onDismiss={dismiss} purchase={purchase} />}
    >
      <PaywallContent context={paywall} peek={peek} onExpand={expand} />
    </Sheet>
  )
}

const styles = StyleSheet.create({
  column: { width: '100%', gap: 14 },
  header: { gap: 6 },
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
  cardCompact: { paddingHorizontal: 12, paddingVertical: 2 },
  featureRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9 },
  featureRowCompact: { paddingVertical: 8, gap: 10 },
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
  iconBadgeCompact: { width: 32, height: 32, borderRadius: 10 },
  featureTitle: { flex: 1, fontSize: 15, fontWeight: '600', letterSpacing: -0.2 },
  featureTitleCompact: { fontSize: 14 },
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
  storeDetail: { fontSize: 11.5, lineHeight: 16, textAlign: 'center' },
  // Wraps onto more lines with large text instead of running off the screen.
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', columnGap: 8, rowGap: 4 },
  link: { fontSize: 13 },
  dot: { fontSize: 13 },
  peekExpandPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    paddingHorizontal: 14,
  },
  peekExpandText: { fontSize: 13.5, fontWeight: '500', letterSpacing: -0.1 },
})
