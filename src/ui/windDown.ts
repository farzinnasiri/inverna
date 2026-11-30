/**
 * Starting and ending a wind-down, from anywhere on Play (the Wind down bar,
 * the "Wind down now" choice past bedtime). One tap starts it at the length
 * shown on the bar; nothing is asked first. The bar remembers the length
 * they pick (except late at night, see Play).
 */
import { formatHHMM, nightKey } from '@/core/night'
import { feel } from '@/ui/feel'
import { useSession } from '@/ui/state/session'
import { useSettings } from '@/ui/state/settings'
import { useSound } from '@/ui/state/sound'

/** The lengths the bar steps through, in minutes. */
export const WIND_DOWN_LENGTHS = [15, 30, 45, 60] as const

/** The next length after `minutes`, round to the shortest again. */
export function nextWindDownLength(minutes: number): number {
  const i = WIND_DOWN_LENGTHS.findIndex((m) => m === minutes)
  return WIND_DOWN_LENGTHS[(i + 1) % WIND_DOWN_LENGTHS.length]!
}

/**
 * Start now, for `minutes`. Lights out moves to now + that long for tonight,
 * so the light, the games and the pulse all head for the same moment; the
 * sound plays on a while past it (see deadlineFor in state/sound).
 */
export function startWindDown(minutes: number): void {
  feel('commit')
  const now = new Date()
  const end = new Date(now.getTime() + minutes * 60_000)
  useSettings.getState().set({
    tonightBedtime: { night: nightKey(now), bedtime: formatHHMM(end.getHours(), end.getMinutes()) },
  })
  useSession.getState().start(minutes, useSound.getState().presetId)
}

/** Stop early: the sound fades, and tonight goes back to the usual bedtime. */
export function endWindDown(): void {
  feel('commit')
  useSession.getState().dismiss()
  useSound.getState().stop(1.2)
  useSettings.getState().set({ tonightBedtime: null })
}
