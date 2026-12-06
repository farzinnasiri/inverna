import { beforeEach, describe, expect, it, vi } from 'vitest'

const fake = vi.hoisted(() => ({
  owned: true as boolean | null,
  buyResult: 'bought' as 'bought' | 'cancelled' | 'pending' | 'failed',
  familyShareable: true,
}))

vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }))
vi.mock('@/platform', () => ({
  skipPaywall: false,
  canPreviewFreeTier: false,
  store: {
    owned: async () => fake.owned,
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
    price: null,
    familyShareable: false,
    devPreviewFree: false,
    busy: null,
    welcome: null,
  }),
)

describe('the purchase', () => {
  it('opens Inverna Premium when StoreKit says it is bought', async () => {
    fake.owned = true
    await useUnlock.getState().check()
    expect(useUnlock.getState().status).toBe('unlocked')
    expect(isAppUnlocked()).toBe(true)
  })

  it('stays in free tier, with StoreKit price and Family Sharing flag, when not owned', async () => {
    fake.owned = false
    fake.familyShareable = true
    await useUnlock.getState().check()
    expect(useUnlock.getState()).toMatchObject({
      status: 'locked',
      price: '$6.99',
      familyShareable: true,
      unreachable: false,
    })
    expect(isAppUnlocked()).toBe(false)
  })

  it('never takes Inverna Premium away mid-session, even if StoreKit briefly says it is not bought', async () => {
    fake.owned = true
    await useUnlock.getState().check()
    expect(isAppUnlocked()).toBe(true)

    // An empty entitlements list on a foreground check, or a refund arriving at 2 am.
    fake.owned = false
    await useUnlock.getState().check()
    expect(useUnlock.getState()).toMatchObject({ status: 'unlocked', unreachable: false })
    fake.owned = false
    expect(await useUnlock.getState().restore()).toBe(false)
    expect(isAppUnlocked()).toBe(true)
  })

  it('re-locks at the next launch after a refund or the end of Family Sharing', async () => {
    fake.owned = false
    // A new run of the app starts at "checking".
    useUnlock.setState({ status: 'checking' })
    await useUnlock.getState().check()
    expect(useUnlock.getState().status).toBe('locked')
    expect(isAppUnlocked()).toBe(false)
  })

  it('keeps an already-unlocked buyer unlocked when StoreKit is transiently unreachable offline', async () => {
    fake.owned = true
    await useUnlock.getState().check()
    expect(isAppUnlocked()).toBe(true)

    fake.owned = null
    await useUnlock.getState().check()
    expect(useUnlock.getState().status).toBe('unlocked')
    expect(useUnlock.getState().unreachable).toBe(true)
  })

  it("stays in free tier when StoreKit can't be asked on cold launch, and notes it", async () => {
    fake.owned = null
    await useUnlock.getState().check()
    expect(useUnlock.getState()).toMatchObject({ status: 'locked', unreachable: true })
  })

  it('a cancelled or pending purchase leaves it in free tier', async () => {
    fake.owned = false
    await useUnlock.getState().check()
    fake.buyResult = 'cancelled'
    await useUnlock.getState().buy()
    fake.buyResult = 'pending'
    await useUnlock.getState().buy()
    expect(useUnlock.getState().status).toBe('locked')
  })

  it('ignores devPreviewFree in non-dev builds', async () => {
    fake.owned = true
    await useUnlock.getState().check()
    useUnlock.getState().setDevPreviewFree(true)
    expect(useUnlock.getState().devPreviewFree).toBe(false)
    expect(isAppUnlocked()).toBe(true)
  })

  // Nothing about the purchase is written to storage, so editing storage can't unlock it.
  it('keeps nothing on disk', () => {
    expect('persist' in useUnlock).toBe(false)
  })
})

it('discards an older owner snapshot after a later check confirms revocation', async () => {
  const { store } = await import('@/platform')
  let reply!: (owned: boolean) => void
  const delayed = vi.spyOn(store, 'owned').mockImplementationOnce(() => new Promise((resolve) => { reply = resolve }))
  try {
    const old = useUnlock.getState().check()
    fake.owned = false
    await useUnlock.getState().check()
    reply(true)
    await old
    expect(isAppUnlocked()).toBe(false)
  } finally {
    delayed.mockRestore()
  }
})

// A Restore tapped while the price loads used to discard the price, leaving Buy disabled forever.
it('still shows the price when Restore finishes while the price is loading', async () => {
  const { store } = await import('@/platform')
  let price!: (p: { displayPrice: string; familyShareable: boolean }) => void
  const delayed = vi.spyOn(store, 'product').mockImplementationOnce(() => new Promise((resolve) => { price = resolve }))
  try {
    fake.owned = false
    const checking = useUnlock.getState().check()
    await vi.waitFor(() => expect(useUnlock.getState().loadingProduct).toBe(true))
    await useUnlock.getState().restore()
    price({ displayPrice: '€6.99', familyShareable: true })
    await checking
    expect(useUnlock.getState()).toMatchObject({ status: 'locked', loadingProduct: false, price: '€6.99', busy: null })
  } finally {
    delayed.mockRestore()
  }
})

// A redeemed offer code must open Premium right away, not at the next launch or foreground.
it('unlocks as soon as a redeemed code is owned, and stays locked when the sheet closes without one', async () => {
  fake.owned = false
  await useUnlock.getState().check()
  expect(await useUnlock.getState().redeem()).toBe(false)
  expect(useUnlock.getState()).toMatchObject({ status: 'locked', busy: null })
  fake.owned = true
  expect(await useUnlock.getState().redeem()).toBe(true)
  expect(useUnlock.getState()).toMatchObject({ status: 'unlocked', busy: null })
})

// Clearing the price while asking again swapped Buy for a spinner and hid a
// line, so the paywall jumped every time it opened or the app came back from
// Apple's purchase sheet.
it('keeps the price on show while it asks StoreKit again', async () => {
  const { store } = await import('@/platform')
  fake.owned = false
  await useUnlock.getState().check()
  let price!: (p: { displayPrice: string; familyShareable: boolean }) => void
  const delayed = vi.spyOn(store, 'product').mockImplementationOnce(() => new Promise((resolve) => { price = resolve }))
  try {
    const checking = useUnlock.getState().check()
    await vi.waitFor(() => expect(useUnlock.getState().loadingProduct).toBe(true))
    expect(useUnlock.getState()).toMatchObject({ price: '$6.99', familyShareable: true })
    price({ displayPrice: '$6.99', familyShareable: true })
    await checking
  } finally {
    delayed.mockRestore()
  }
})

// Without it the paywall closed the moment Apple said yes, and nothing in Inverna said thank you.
it('welcomes a purchase made from the paywall, but not an unlock found on a routine check', async () => {
  fake.owned = false
  await useUnlock.getState().check()
  fake.buyResult = 'bought'
  expect(await useUnlock.getState().buy()).toBe('bought')
  expect(useUnlock.getState()).toMatchObject({ status: 'unlocked', welcome: 'bought' })
  useUnlock.getState().clearWelcome()

  useUnlock.setState({ status: 'checking', welcome: null })
  fake.owned = true
  await useUnlock.getState().check()
  expect(useUnlock.getState()).toMatchObject({ status: 'unlocked', welcome: null })
})
