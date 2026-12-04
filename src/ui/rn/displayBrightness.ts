import { Platform } from 'react-native'

/**
 * iOS's screen brightness now (0..1). With auto-brightness on it follows the
 * room, so it's the closest thing to a light meter Inverna has. Null where it
 * can't be read (the web, or a dev client built before Expo Brightness).
 */
export async function readDisplayBrightness(): Promise<number | null> {
  if (Platform.OS !== 'ios') return null
  try {
    const { getBrightnessAsync } = await import('expo-brightness')
    const b = await getBrightnessAsync()
    return Number.isFinite(b) ? Math.min(1, Math.max(0, b)) : null
  } catch {
    return null
  }
}
