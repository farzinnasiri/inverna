import { StyleSheet, View } from 'react-native'
import { Text } from '@/ui/rn/Text'
import { settingsCopy } from '@/ui/copy'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { useUnlock } from '@/ui/state/unlock'
import { Button, Sheet } from './controls'
import { FamilySharingRow, PremiumBadge, TrustPillGrid, UnlockFeatureStack } from './Paywall'

/**
 * Celebratory sheet opened from the unlocked "Premium" glass pill in Settings.
 * Shows everything unlocked forever, offline ownership pills, and Family Sharing.
 */
export function PremiumSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { color } = useTokenColors()
  const familyShareable = useUnlock((s) => s.familyShareable)

  return (
    <Sheet open={open} onClose={onClose} label={settingsCopy.unlockedTitle}>
      {open ? (
        <View style={styles.column}>
          <View style={styles.header}>
            <PremiumBadge owned />
            <Text accessibilityRole="header" style={[styles.title, { color: color.ink }]}>
              {settingsCopy.unlockedTitle}
            </Text>
          </View>

          <TrustPillGrid />
          <UnlockFeatureStack checked />
          {familyShareable ? <FamilySharingRow /> : null}

          <View style={styles.actions}>
            <Button variant="quiet" block onPress={onClose}>
              {settingsCopy.unlockedDone}
            </Button>
          </View>
        </View>
      ) : null}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  column: { width: '100%', gap: 14 },
  header: { gap: 6 },
  title: { fontSize: 27, fontWeight: '600', letterSpacing: -0.6, lineHeight: 33 },
  actions: { marginTop: 2 },
})
