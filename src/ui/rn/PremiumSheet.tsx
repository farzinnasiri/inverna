import { StyleSheet, View } from 'react-native'
import { Text } from '@/ui/rn/Text'
import { Crown, Users } from 'lucide-react-native'
import { paywall as paywallCopy, settingsCopy } from '@/ui/copy'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { useUnlock } from '@/ui/state/unlock'
import { Button, Sheet } from './controls'
import { GLASS_TINT, GlassSurface } from './Glass'
import { TrustPillGrid, UnlockFeatureStack, UPGRADE_INK } from './Paywall'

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

        <UnlockFeatureStack checked />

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
  familyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  familyText: { fontSize: 12.5 },
  actions: { marginTop: 2 },
})
