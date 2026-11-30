import { Text, View } from 'react-native'
import { Volume2, VolumeX } from 'lucide-react-native'
import { useTokenColors } from '@/ui/hooks/useTokenColors'
import { useSound } from '@/ui/state/sound'
import { PillSlider, Sheet } from './controls'
import { LightControls } from './LightControls'

export function GameControlsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { color } = useTokenColors()
  const volume = useSound((s) => s.volume)
  const setVolume = useSound((s) => s.setVolume)
  return (
    <Sheet
      open={open}
      onClose={onClose}
      label="Game controls"
      closeButton
      compact
      header={
        <Text accessibilityRole="header" style={{ fontSize: 20, fontWeight: '600', color: color.ink, marginBottom: 12 }}>
          Game controls
        </Text>
      }
    >
      <View style={{ gap: 16 }}>
        <PillSlider
          title="Volume"
          value={volume}
          onChange={setVolume}
          valueLabel={(v) => `${Math.round(v * 100)}%`}
          left={<VolumeX size={16} color={color.ink3} />}
          right={<Volume2 size={17} color={color.ink} />}
        />
        <LightControls inGame />
      </View>
    </Sheet>
  )
}
