import { nightKey } from './night'

/** "Not now" this many times to the launch paywall and it never opens by itself again. */
export const LAUNCH_PAYWALL_MAX_DECLINES = 2

export interface LaunchPaywallState {
  /** When it last opened by itself at launch (ms), or null. */
  lastShownAt: number | null
  /** Times it was closed without buying. */
  declines: number
}

/**
 * Whether the paywall may open by itself at launch (free tier only; the
 * screen checks that and that nothing else is open): at most once a night
 * (nightKey, so 1 am is still the evening before), and never again after a
 * second "Not now".
 */
export function launchPaywallDue(s: LaunchPaywallState, now: Date): boolean {
  if (s.declines >= LAUNCH_PAYWALL_MAX_DECLINES) return false
  return s.lastShownAt === null || nightKey(new Date(s.lastShownAt)) !== nightKey(now)
}
