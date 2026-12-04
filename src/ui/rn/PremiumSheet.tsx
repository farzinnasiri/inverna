import { StyleSheet, Text, View } from 'react-native'
import { Check, Clock, Crown, Gamepad2, SunMoon, Users, Waves } from 'lucide-react-native'
import { paywall as paywallCopy, settingsCopy } from '@/ui/copy'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { useUnlock } from '@/ui/state/unlock'
import { Button, Sheet } from './controls'
import { GLASS_TINT, GlassSurface } from './Glass'
import { TrustPillGrid, UPGRADE_INK } from './Paywall'

const CHECK_INK = '#7CE0B0'
const CHECK_BG = 'rgba(82, 204, 146, 0.16)'
const CHECK_BORDER = 'rgba(82, 204, 146, 0.34)'

const UNLOCKED_FEATURES = [
  {
    key: 'games',
    title: paywallCopy.features.games.title,
    detail: paywallCopy.features.games.detail,
    Icon: Gamepad2,
    ink: '#BFB5FF',
    bg: 'rgba(142, 124, 255, 0.16)',
    border: 'rgba(142, 124, 255, 0.34)',
  },
  {
    key: 'sounds',
    title: paywallCopy.features.sounds.title,
    detail: paywallCopy.features.sounds.detail,
    Icon: Waves,
    ink: '#8BE0EA',
    bg: 'rgba(63, 184, 201, 0.16)',
    border: 'rgba(63, 184, 201, 0.34)',
  },
  {
    key: 'light',
    title: paywallCopy.features.light.title,
    detail: paywallCopy.features.light.detail,
    Icon: SunMoon,
    ink: '#FFC88C',
    bg: 'rgba(240, 154, 69, 0.16)',
    border: 'rgba(240, 154, 69, 0.34)',
  },
  {
    key: 'timers',
    title: paywallCopy.features.timers.title,
    detail: paywallCopy.features.timers.detail,
    Icon: Clock,
    ink: '#8EC5FF',
    bg: 'rgba(100, 168, 255, 0.16)',
    border: 'rgba(100, 168, 255, 0.34)',
  },
] as const

/**
 * Celebratory sheet opened from the unlocked "Premium" glass pill in Settings.
 * Shows everything unlocked forever, offline ownership pills, and Family Sharing.
 */
export function PremiumSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { color } = useTokenColors()
  const familyShareable = useUnlock((s) => s.familyShareable)

  return (
    <Sheet open={open} onClose={onClose} label={settingsCopy.unlockedTitle}>
      <View style={styles.column}>
        <View style={styles.header}>
          <GlassSurface variant="pill" radius={999} tint={GLASS_TINT.upgrade} style={styles.badge}>
            <Crown size={13} strokeWidth={2} color={UPGRADE_INK} />
            <Text style={[styles.badgeText, { color: UPGRADE_INK }]}>{paywallCopy.badge}</Text>
          </GlassSurface>
          <Text accessibilityRole="header" style={[styles.title, { color: color.ink }]}>
            {settingsCopy.unlockedTitle}
          </Text>
        </View>

        <GlassSurface variant="card" radius={20} style={styles.card}>
          {UNLOCKED_FEATURES.map(({ key, title, detail, Icon, ink, bg, border }, idx) => (
            <View
              key={key}
              style={[
                styles.featureRow,
                idx > 0 ? [styles.featureDiv, { borderTopColor: color.line }] : null,
              ]}
            >
              <View style={[styles.iconBadge, { backgroundColor: bg, borderColor: border }]}>
                <Icon size={17} strokeWidth={1.85} color={ink} />
              </View>
              <View style={styles.featureCopy}>
                <Text style={[styles.featureTitle, { color: color.ink }]}>{title}</Text>
                <Text style={[styles.featureDetail, { color: color.ink2 }]} numberOfLines={2}>
                  {detail}
                </Text>
              </View>
              <View style={styles.checkBadge} accessibilityLabel="Unlocked">
                <Check size={13} strokeWidth={2.4} color={CHECK_INK} />
              </View>
            </View>
          ))}
        </GlassSurface>

        <TrustPillGrid />

        {familyShareable ? (
          <View style={styles.familyRow}>
            <Users size={13} strokeWidth={1.8} color={UPGRADE_INK} />
            <Text style={[styles.familyText, { color: color.ink3 }]}>{paywallCopy.familySharing}</Text>
          </View>
        ) : null}

        <View style={styles.actions}>
          <Button variant="quiet" block onPress={onClose}>
            {settingsCopy.unlockedDone}
          </Button>
        </View>
      </View>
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
  card: { paddingHorizontal: 14, paddingVertical: 4 },
  featureRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11 },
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
  featureCopy: { flex: 1, gap: 1 },
  featureTitle: { fontSize: 15, fontWeight: '600', letterSpacing: -0.2 },
  featureDetail: { fontSize: 13, lineHeight: 18 },
  checkBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    backgroundColor: CHECK_BG,
    borderColor: CHECK_BORDER,
    alignItems: 'center',
    justifyContent: 'center',
  },
  familyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  familyText: { fontSize: 12.5 },
  actions: { marginTop: 2 },
})
