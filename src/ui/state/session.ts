import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Session } from '@/core/session'
import { isBoolean, isNullable, isNumber, isRecord, isString, pickValid } from '@/core/decode'
import { kvStorage } from './storage'

const isSession = (v: unknown): v is Session =>
  isRecord(v) && isNumber(v.startedAt) && isNumber(v.minutes) && v.minutes > 0 && isNullable(isString)(v.presetId)

interface SessionState {
  session: Session | null
  /**
   * Lights out has happened and Goodnight is showing (the wind down reached
   * it, or they said they're going to sleep). The wind down itself is over by
   * then. Cleared when they tap back in.
   */
  ended: boolean
  start: (minutes: number, presetId: string | null) => void
  /** Lights out: the wind down (if any) is over, and Goodnight shows. */
  goodnight: () => void
  dismiss: () => void
}

export const useSession = create<SessionState>()(
  persist(
    (set) => ({
      session: null,
      ended: false,
      start: (minutes, presetId) => set({ session: { startedAt: Date.now(), minutes, presetId }, ended: false }),
      goodnight: () => set({ session: null, ended: true }),
      dismiss: () => set({ session: null, ended: false }),
    }),
    {
      name: 'session',
      storage: kvStorage,
      version: 1,
      merge: (saved, current) => pickValid(saved, current, { session: isNullable(isSession), ended: isBoolean }),
    },
  ),
)
