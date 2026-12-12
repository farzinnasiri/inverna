import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { decodeSession, sessionFromV1, sessionFromV2, sessionReducer, SESSION_START, type SessionEvent, type SessionState } from '@/core/sessionState'
import { STORAGE_KEYS } from '@/core/storage'
import { kvStorage } from './storage'

/**
 * Where they are between awake and asleep (core/sessionState), kept on the
 * phone. Read it anywhere; only ui/windDown moves it, because every move also
 * means something for the sound, the alarm or what's recorded.
 */
interface SessionStore extends SessionState {
  /** Move it. Returns where it is now. */
  send: (event: SessionEvent) => SessionState
}

export const useSession = create<SessionStore>()(
  persist(
    (set, get) => ({
      ...SESSION_START,
      send: (event) => {
        const { phase, sleptAt } = get()
        const before: SessionState = { phase, sleptAt }
        const next = sessionReducer(before, event)
        if (next !== before) set(next)
        return next
      },
    }),
    {
      name: STORAGE_KEYS.session,
      storage: kvStorage,
      // 3: the night and the nap apart (core/nightState, core/napState).
      version: 3,
      partialize: ({ phase, sleptAt }) => ({ phase, sleptAt }),
      migrate: (saved, version) => (version < 2 ? sessionFromV1(saved) : version < 3 ? sessionFromV2(saved) : saved),
      merge: (saved, current) => ({ ...current, ...decodeSession(saved, Date.now()) }),
    },
  ),
)
