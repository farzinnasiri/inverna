import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { Text } from '@/ui/rn/Text'
import { SunMoon } from 'lucide-react-native'
import { feel } from '@/ui/feel'
import { calibrateOffer as copy } from '@/ui/copy'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { useNav } from '@/ui/state/nav'
import { useSettings } from '@/ui/state/settings'
import { Button, Sheet } from './controls'

/**
 * Play's offer to set the night light, made at night while it isn't set
 * (core/playOffers decides when). Yes opens the dials (LightCalibrator).
 * "Not now" or closing it counts as a no: it waits a few nights, and after
 * two it stops; Settings still shows that it isn't set.
 */
export function CalibrateOfferSheet() {
  const open = useNav((s) => s.calibrateOffer)
  const [mounted, setMounted] = useState(open)
  if (open && !mounted) setMounted(true)
  if (!mounted) return null
  return <CalibrateOfferBody open={open} onDismiss={() => setMounted(false)} />
}

function CalibrateOfferBody({ open, onDismiss }: { open: boolean; onDismiss: () => void }) {
  const { color } = useTokenColors()

  const decline = () => {
    const st = useSettings.getState()
    st.set({ calibrateOfferDeclines: st.calibrateOfferDeclines + 1 })
    useNav.getState().setCalibrateOffer(false)
  }

  const start = () => {
    feel('commit')
    const nav = useNav.getState()
    nav.setCalibrateOffer(false)
    nav.setCalibrating(true)
  }

  return (
    <Sheet open={open} onClose={decline} onDismiss={onDismiss} label={copy.title}>
      <View style={[styles.icon, { backgroundColor: color.accentWash }]}>
        <SunMoon size={20} strokeWidth={1.7} color={color.accent} />
      </View>
      <Text style={[styles.title, { color: color.ink }]}>{copy.title}</Text>
      <Text style={[styles.body, { color: color.ink2 }]}>{copy.body}</Text>
      <View style={styles.actions}>
        <Button variant="primary" block onPress={start}>
          {copy.yes}
        </Button>
        <Button variant="quiet" size="sm" block onPress={decline}>
          {copy.notNow}
        </Button>
      </View>
    </Sheet>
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
  body: {
    fontSize: 16,
    lineHeight: 23,
    marginTop: 8,
  },
  actions: {
    gap: 8,
    marginTop: 20,
  },
})
