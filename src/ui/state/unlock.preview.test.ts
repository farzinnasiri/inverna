import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { KeyValueStore } from '@/core/storage'

// Dev and Web: no StoreKit, and the "Preview free tier" switch is available.
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }))
vi.mock('@/platform', () => ({
  skipPaywall: true,
  canPreviewFreeTier: true,
  store: {
    owned: async () => null,
    product: async () => ({ why: 'unreachable' as const, detail: 'test' }),
    buy: async () => 'cancelled',
    restore: async () => null,
    redeemCode: async () => null,
    subscribe: () => () => {},
  },
}))

/** The phone's storage, which outlives the app's modules. */
const disk = new Map<string, string>()
const phone: KeyValueStore = {
  getItem: (k) => disk.get(k) ?? null,
  setItem: (k, v) => void disk.set(k, v),
  removeItem: (k) => void disk.delete(k),
  keys: () => [...disk.keys()],
}

/** A launch: fresh modules on the same storage. */
async function launch() {
  vi.resetModules()
  const storage = await import('@/core/storage')
  storage.installKeyValueStore(phone)
  return import('./unlock')
}

beforeEach(() => disk.clear())

describe('the Dev free-tier preview', () => {
  it('survives a restart, so Dev after Erase all data stays a free user until unlocked by hand', async () => {
    const first = await launch()
    first.useUnlock.getState().setDevPreviewFree(true)

    const next = await launch()
    // As on a phone where this store is made before storage is ready: launch's check reads it again.
    next.useUnlock.setState({ devPreviewFree: false })
    await next.useUnlock.getState().check()
    expect(next.isAppUnlocked()).toBe(false)
  })

  it('stays unlocked after a restart once "bought" in the preview', async () => {
    const first = await launch()
    first.useUnlock.getState().setDevPreviewFree(true)
    await first.useUnlock.getState().buy()

    const next = await launch()
    await next.useUnlock.getState().check()
    expect(next.isAppUnlocked()).toBe(true)
  })
})
