import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NAMESPACE, STORAGE_KEYS } from '@/core/storage'

const fake = vi.hoisted(() => ({
  owned: true as boolean | null,
  revoked: false,
  buyResult: 'bought' as 'bought' | 'cancelled' | 'pending' | 'failed',
  familyShareable: true,
}))

vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }))
vi.mock('@/platform', () => ({
  bootPlatform: () => {},
  skipPaywall: false,
  canPreviewFreeTier: false,
  store: {
    owned: async () => fake.owned,
    revoked: async () => fake.revoked,
    product: async () => ({ displayPrice: '$6.99', familyShareable: fake.familyShareable }),
    buy: async () => fake.buyResult,
    restore: async () => fake.owned,
    redeemCode: async () => fake.owned,
    subscribe: () => () => {},
  },
}))

const { useUnlock, isAppUnlocked } = await import('./unlock')

beforeEach(() =>
  useUnlock.setState({
    status: 'checking',
    unreachable: false,
    ownershipUnknown: false,
    price: null,
    familyShareable: false,
    devPreviewFree: false,
    busy: null,
    welcome: null,
  }),
)

describe('StoreKit unlock state machine', () => {
  it('unlocks when owned, loads price & Family Sharing when locked, and never persists entitlement', async () => {
    expect('persist' in useUnlock).toBe(false)
    fake.owned = true
    await useUnlock.getState().check()
    expect(isAppUnlocked()).toBe(true)

    useUnlock.setState({ status: 'checking' })
    fake.owned = false
    await useUnlock.getState().check()
    expect(useUnlock.getState()).toMatchObject({ status: 'locked', price: '$6.99', familyShareable: true, unreachable: false })
  })

  it('never takes Premium away on an empty list or offline mid-session, but re-locks on cold launch', async () => {
    fake.owned = true
    await useUnlock.getState().check()

    fake.owned = false
    await useUnlock.getState().check()
    expect(await useUnlock.getState().restore()).toBe(false)
    expect(isAppUnlocked()).toBe(true)

    fake.owned = null
    await useUnlock.getState().check()
    expect(useUnlock.getState()).toMatchObject({ status: 'unlocked', unreachable: true })

    // Fresh launch starts at 'checking' and honors revocation or offline unknown.
    useUnlock.setState({ status: 'checking' })
    fake.owned = false
    await useUnlock.getState().check()
    expect(isAppUnlocked()).toBe(false)

    useUnlock.setState({ status: 'checking' })
    fake.owned = null
    await useUnlock.getState().check()
    expect(useUnlock.getState()).toMatchObject({ status: 'locked', unreachable: true, ownershipUnknown: true })
  })

  it('locks mid-session once StoreKit says the purchase was taken back (refund, Family Sharing ended)', async () => {
    fake.owned = true
    await useUnlock.getState().check()
    fake.owned = false
    fake.revoked = true
    try {
      await useUnlock.getState().check()
      expect(useUnlock.getState()).toMatchObject({ status: 'locked', price: '$6.99', unreachable: false })
    } finally {
      fake.revoked = false
    }
  })

  // The code's update can unlock before Apple's sheet returns; judged only afterwards, the paywall closed with no welcome.
  it('welcomes a code that unlocked while the redeem sheet was still closing, even if the sheet reports nothing', async () => {
    const { store } = await import('@/platform')
    for (const answer of [true, false, null]) {
      useUnlock.setState({ status: 'locked', welcome: null })
      const sheet = vi.spyOn(store, 'redeemCode').mockImplementationOnce(async () => {
        fake.owned = true
        await useUnlock.getState().check()
        return answer
      })
      expect(await useUnlock.getState().redeem()).toBe(true)
      expect(useUnlock.getState()).toMatchObject({ status: 'unlocked', welcome: 'bought', busy: null })
      sheet.mockRestore()
    }
    // Already Premium before the sheet opened: nothing to welcome.
    useUnlock.setState({ welcome: null })
    fake.owned = false
    expect(await useUnlock.getState().redeem()).toBe(false)
    expect(useUnlock.getState().welcome).toBeNull()
  })

  it('handles buy, redeem, and welcome banner cleanly without false unlocks on cancel/pending', async () => {
    fake.owned = false
    await useUnlock.getState().check()

    fake.buyResult = 'cancelled'
    await useUnlock.getState().buy()
    fake.buyResult = 'pending'
    await useUnlock.getState().buy()
    expect(isAppUnlocked()).toBe(false)

    fake.buyResult = 'bought'
    expect(await useUnlock.getState().buy()).toBe('bought')
    expect(useUnlock.getState()).toMatchObject({ status: 'unlocked', welcome: 'bought' })
    useUnlock.getState().clearWelcome()

    // Routine check unlock does not show the paywall welcome banner.
    useUnlock.setState({ status: 'checking', welcome: null })
    fake.owned = true
    await useUnlock.getState().check()
    expect(useUnlock.getState().welcome).toBeNull()

    // Offer code redemption unlocks immediately when owned.
    useUnlock.setState({ status: 'locked', welcome: null })
    fake.owned = false
    expect(await useUnlock.getState().redeem()).toBe(false)
    fake.owned = true
    expect(await useUnlock.getState().redeem()).toBe(true)
    expect(useUnlock.getState()).toMatchObject({ status: 'unlocked', welcome: 'bought', busy: null })
  })

  it('prevents stale ownership snapshots and Restore-vs-price races, and keeps price visible during refresh', async () => {
    const { store } = await import('@/platform')
    let reply!: (owned: boolean) => void
    const delayedOwned = vi.spyOn(store, 'owned').mockImplementationOnce(() => new Promise((r) => { reply = r }))
    try {
      const old = useUnlock.getState().check()
      fake.owned = false
      await useUnlock.getState().check()
      reply(true)
      await old
      expect(isAppUnlocked()).toBe(false)
    } finally {
      delayedOwned.mockRestore()
    }

    let price!: (p: { displayPrice: string; familyShareable: boolean }) => void
    const delayedPrice = vi.spyOn(store, 'product').mockImplementationOnce(() => new Promise((r) => { price = r }))
    try {
      fake.owned = false
      const checking = useUnlock.getState().check()
      await vi.waitFor(() => expect(useUnlock.getState().loadingProduct).toBe(true))
      // Price from previous load stays visible while refreshing, and Restore doesn't clobber the in-flight price.
      expect(useUnlock.getState().price).toBe('$6.99')
      await useUnlock.getState().restore()
      price({ displayPrice: '€6.99', familyShareable: true })
      await checking
      expect(useUnlock.getState()).toMatchObject({ status: 'locked', loadingProduct: false, price: '€6.99', busy: null })
    } finally {
      delayedPrice.mockRestore()
    }
  })

  it('persists devPreviewFree across cold restarts only on Dev/Web builds', async () => {
    // Non-dev build ignores devPreviewFree.
    fake.owned = true
    await useUnlock.getState().check()
    useUnlock.getState().setDevPreviewFree(true)
    expect(useUnlock.getState().devPreviewFree).toBe(false)

    // Dev build persists it through kv().
    vi.resetModules()
    vi.doMock('@/platform', () => ({
      bootPlatform: () => {},
      skipPaywall: true,
      canPreviewFreeTier: true,
      store: { owned: async () => true, product: async () => ({ displayPrice: '$6.99', familyShareable: false }), buy: async () => 'bought', restore: async () => true, redeemCode: async () => true, subscribe: () => () => {} },
    }))
    const { kv: devKv } = await import('@/core/storage')
    devKv().setItem(NAMESPACE + STORAGE_KEYS.devPreviewFree, 'true')
    const devMod = await import('./unlock')
    await devMod.useUnlock.getState().check()
    expect(devMod.useUnlock.getState().devPreviewFree).toBe(true)
    expect(devMod.isAppUnlocked()).toBe(false)
    expect(await devMod.useUnlock.getState().buy()).toBe('bought')
    expect(devMod.useUnlock.getState().devPreviewFree).toBe(false)
    expect(devKv().getItem(NAMESPACE + STORAGE_KEYS.devPreviewFree)).toBe('false')
  })
})
