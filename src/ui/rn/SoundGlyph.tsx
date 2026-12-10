import type { ComponentType } from 'react'
import {
  BedDouble,
  BookOpen,
  CloudMoon,
  CloudRain,
  Compass,
  Disc3,
  Feather,
  Flame,
  Heart,
  Leaf,
  Moon,
  Mountain,
  Music2,
  Orbit,
  Shell,
  SlidersHorizontal,
  Snowflake,
  Star,
  Trees,
  Waves,
  Wind,
} from 'lucide-react-native'
import { presetById, type SoundIconId } from '@/core/sound/catalog'

/** The same icons as SF Symbols, for iOS's own menus (HoldMenu). */
export const SOUND_SYMBOLS: Record<SoundIconId, string> = {
  rain: 'cloud.rain',
  piano: 'music.note',
  fire: 'flame',
  waves: 'water.waves',
  moon: 'moon',
  wind: 'wind',
  feather: 'scribble',
  disc: 'opticaldisc',
  orbit: 'circle.dashed',
  book: 'book',
  trees: 'tree',
  compass: 'safari',
  leaf: 'leaf',
  mountain: 'mountain.2',
  snow: 'snowflake',
  'cloud-moon': 'cloud.moon',
  star: 'star',
  heart: 'heart',
  shell: 'fossil.shell',
  bed: 'bed.double',
  mix: 'slider.horizontal.3',
}

const ICONS: Record<SoundIconId, ComponentType<{ size?: number; strokeWidth?: number; color?: string }>> = {
  rain: CloudRain,
  piano: Music2,
  fire: Flame,
  waves: Waves,
  moon: Moon,
  wind: Wind,
  feather: Feather,
  disc: Disc3,
  orbit: Orbit,
  book: BookOpen,
  trees: Trees,
  compass: Compass,
  leaf: Leaf,
  mountain: Mountain,
  snow: Snowflake,
  'cloud-moon': CloudMoon,
  star: Star,
  heart: Heart,
  shell: Shell,
  bed: BedDouble,
  mix: SlidersHorizontal,
}

/**
 * Icons for every sound: the presets' and the extra ones for sounds people make.
 * Strictly zero generic AI sparkle icons anywhere.
 */
export function SoundGlyph({
  id,
  icon,
  size = 16,
  color,
}: {
  id?: string
  icon?: SoundIconId
  size?: number
  color: string
}) {
  const Icon = ICONS[icon ?? presetById(id)?.icon ?? 'wind']
  return <Icon size={size} strokeWidth={1.65} color={color} />
}
