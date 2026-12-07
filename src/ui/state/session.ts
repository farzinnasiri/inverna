import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Session } from '@/core/session'
import { ASLEEP_AFTER_MIN, landingAfter, morningDue, morningPast } from '@/core/goodnight'
import { nightKey } from '@/core/night'
import { isBoolean, isNullable, isNumber, isRecord, pickValid } from '@/core/decode'
import { STORAGE_KEYS } from '@/core/storage'
import { kvStorage } from './storage'

const isSession = (v: unknown): v is Session =>
  isRecord(v) && isNumber(v.startedAt) && isNumber(v.minutes) && v.minutes > 0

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
  /** That Goodnight is a nap's: no good morning after it. */
  nap: boolean
  /**
   * Lights out of the night they're sleeping through, for the morning: its
   * first visit in the daytime says good morning and how long it's been.
   * Kept when Goodnight lifts in the night; cleared by a nap, by coming back
   * within ASLEEP_AFTER_MIN (they weren't asleep), or once greeted.
   */
  sleptAt: number | null
  /** The good morning screen is up. */
  morning: boolean
  start: (minutes: number) => void
  /** Lights out: the wind down (if any) is over, and Goodnight shows. */
  goodnight: (at?: number, nap?: boolean) => void
  /** Goodnight lifted (a tap), or the wind down stopped. Returns true if it was a quick return that cancelled tonight's lights out. */
  dismiss: () => boolean
  /**
   * The app is in front again (or just launched): clear a Goodnight left
   * from an earlier night, and put up good morning when it's due. Says where
   * the app should be under the dark, if not where it was.
   */
  wake: (now: number) => 'sounds' | 'play' | null
  /** Good morning lifted. */
  greeted: () => void
  /** Forget it all (Settings → Erase). */
  reset: () => void
}

/** Goodnight lasts at most this long, and never past the night it began on. */
const GOODNIGHT_MAX_MS = 12 * 3600_000

function goodnightStale(endedAt: number | null, now: number): boolean {
  return endedAt === null || now - endedAt > GOODNIGHT_MAX_MS || nightKey(new Date(endedAt)) !== nightKey(new Date(now))
}

const CLEAR = { session: null, ended: false, endedAt: null, nap: false }

export const useSession = create<SessionState>()(
  persist(
    (set, get) => ({
      session: null,
      ended: false,
      endedAt: null,
      nap: false,
      sleptAt: null,
      morning: false,
      start: (minutes) => set({ session: { startedAt: Date.now(), minutes }, ended: false, endedAt: null, nap: false }),
      // A wind down that ran out while the app was closed may end on a long-gone night: no Goodnight then.
      goodnight: (at = Date.now(), nap = false) => {
        const prev = get().sleptAt
        // Lights out again later the same night (back to sleep after waking): the night still began at the first.
        const sleptAt = nap ? prev : prev !== null && nightKey(new Date(prev)) === nightKey(new Date(at)) && prev < at ? prev : at
        set({ session: null, ended: !goodnightStale(at, Date.now()), endedAt: at, nap, sleptAt, morning: false })
      },
      dismiss: () => {
        const { ended, endedAt, nap, sleptAt } = get()
        // Back within minutes of their lights out: they weren't asleep, and that lights out isn't when the night began.
        const quick = ended && !nap && endedAt !== null && Date.now() - endedAt < ASLEEP_AFTER_MIN * 60_000
        set({ ...CLEAR, sleptAt: quick && sleptAt === endedAt ? null : sleptAt })
        return quick
      },
      wake: (now) => {
        const at = new Date(now)
        const { ended, endedAt, sleptAt, morning } = get()
        if (morning) return 'play'
        if (morningDue(sleptAt, at)) {
          set({ ...CLEAR, morning: true })
          return 'play'
        }
        if (sleptAt !== null && morningPast(sleptAt, at)) set({ sleptAt: null })
        if (!ended || endedAt === null) return null
        if (goodnightStale(endedAt, now)) set({ ended: false, endedAt: null, nap: false })
        return landingAfter(endedAt, at)
      },
      greeted: () => set({ morning: false, sleptAt: null }),
      reset: () => set({ ...CLEAR, sleptAt: null, morning: false }),
    }),
    {
      name: STORAGE_KEYS.session,
      storage: kvStorage,
      version: 1,
      merge: (saved, current) => {
        const merged = pickValid(saved, current, {
          session: isNullable(isSession),
          ended: isBoolean,
          endedAt: isNullable(isNumber),
          nap: isBoolean,
          sleptAt: isNullable(isNumber),
          morning: isBoolean,
        })
        return merged.ended && goodnightStale(merged.endedAt, Date.now()) ? { ...merged, ended: false, endedAt: null, nap: false } : merged
      },
    },
  ),
)
