import { AppState } from 'react-native'
import { isUp, takesScreen } from '@/core/sessionState'
import { useSession } from '@/ui/state/session'

/**
 * Keeps Inverna's own prompts (the bedtime sheet, the reminder offer, Apple's
 * rating sheet) from landing on top of an iOS permission dialog, the end of
 * onboarding (NAT-05), Goodnight, or an app that isn't in front.
 */
let quietUntil = 0
let asking = 0

/** Hold prompts for a moment (onboarding just finished). */
export function holdPrompts(ms: number): void {
  quietUntil = Math.max(quietUntil, Date.now() + ms)
}

/**
 * True while a permission dialog may be up, prompts are held, Goodnight or
 * good morning is showing (or Goodnight is only lifted for a moment: they're
 * up in the night), it's time for their nap, or the app is in the background.
 */
export function promptsHeld(): boolean {
  const { phase } = useSession.getState()
  return asking > 0 || Date.now() < quietUntil || takesScreen(phase) || isUp(phase) || AppState.currentState !== 'active'
}

/** True while something that may show the iOS permission dialog is running. */
export function askingNow(): boolean {
  return asking > 0
}

/** Run something that may show the iOS permission dialog. */
export async function whileAsking<T>(job: () => Promise<T>): Promise<T> {
  asking++
  try {
    return await job()
  } finally {
    asking--
    holdPrompts(800)
  }
}

/** Call `open` after `delayMs`, waiting longer while prompts are held. Returns a cancel. */
export function openWhenQuiet(open: () => void, delayMs: number): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null
  const attempt = () => {
    if (promptsHeld()) {
      timer = setTimeout(attempt, 800)
      return
    }
    timer = null
    open()
  }
  timer = setTimeout(attempt, delayMs)
  return () => {
    if (timer) clearTimeout(timer)
  }
}
