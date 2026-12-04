import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Session } from '@/core/session'
import { nightKey } from '@/core/night'
import { isBoolean, isNullable, isNumber, isRecord, isString, pickValid } from '@/core/decode'
import { kvStorage } from './storage'

const isSession = (v: unknown): v is Session =>
  isRecord(v) && isNumber(v.startedAt) && isNumber(v.minutes) && v.minutes > 0 && isNullable(isString)(v.presetId)

interface SessionState {
  session: Session | null
  /**
   * Lights out has happened and Goodnight is showing (the wind down reached
   * it, or they said they're going to sleep). The wind down itself is over by
   * then. Cleared when they tap back in, and it doesn't outlast the night:
   * opened again the next day (or half a day after a nap), Play shows.
   */
  ended: boolean
  /** When Goodnight began (ms), so it can expire. */
  endedAt: number | null
  start: (minutes: number, presetId: string | null) => void
  /** Lights out: the wind down (if any) is over, and Goodnight shows. */
  goodnight: (at?: number) => void
  dismiss: () => void
  /** Clear a Goodnight left from an earlier night (on launch and coming back). */
  expire: (now: number) => void
}

/** Goodnight lasts at most this long, and never past the night it began on. */
const GOODNIGHT_MAX_MS = 12 * 3600_000

export function goodnightStale(endedAt: number | null, now: number): boolean {
  return endedAt === null || now - endedAt > GOODNIGHT_MAX_MS || nightKey(new Date(endedAt)) !== nightKey(new Date(now))
}

export const useSession = create<SessionState>()(
  persist(
    (set, get) => ({
      session: null,
      ended: false,
      endedAt: null,
      start: (minutes, presetId) => set({ session: { startedAt: Date.now(), minutes, presetId }, ended: false, endedAt: null }),
      // A wind down that ran out while the app was closed may end on a long-gone night: no Goodnight then.
      goodnight: (at = Date.now()) => set({ session: null, ended: !goodnightStale(at, Date.now()), endedAt: at }),
      dismiss: () => set({ session: null, ended: false, endedAt: null }),
      expire: (now) => {
        if (get().ended && goodnightStale(get().endedAt, now)) set({ ended: false, endedAt: null })
      },
    }),
    {
      name: 'session',
      storage: kvStorage,
      version: 1,
      merge: (saved, current) => {
        const merged = pickValid(saved, current, { session: isNullable(isSession), ended: isBoolean, endedAt: isNullable(isNumber) })
        return merged.ended && goodnightStale(merged.endedAt, Date.now()) ? { ...merged, ended: false, endedAt: null } : merged
      },
    },
  ),
)
