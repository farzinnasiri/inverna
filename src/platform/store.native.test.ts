import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createStore } from './store.native'

const sdk = vi.hoisted(() => ({
  ErrorCode: { DeferredPayment: 'deferred-payment', Pending: 'pending', AlreadyOwned: 'already-owned' },
  initConnection: vi.fn(),
  fetchProducts: vi.fn(),
  openRedeemOfferCode: vi.fn(),
  requestPurchase: vi.fn(),
  getAvailablePurchases: vi.fn(),
  restorePurchases: vi.fn(),
  finishTransaction: vi.fn(),
  purchaseUpdatedListener: vi.fn(),
  purchaseErrorListener: vi.fn(),
  isUserCancelledError: (e: { code: string }) => e.code === 'user-cancelled',
}))
vi.mock('expo-iap', () => sdk)

const sku = 'com.oooflabs.inverna.unlock'
const purchase = { productId: sku, purchaseState: 'purchased', transactionId: '123' }

beforeEach(() => {
  vi.resetAllMocks()
  sdk.initConnection.mockResolvedValue(true)
  sdk.getAvailablePurchases.mockResolvedValue([])
  sdk.finishTransaction.mockResolvedValue(undefined)
  sdk.purchaseUpdatedListener.mockReturnValue({ remove: vi.fn() })
  sdk.purchaseErrorListener.mockReturnValue({ remove: vi.fn() })
})

it('reports Ask to Buy as pending when the iOS bridge rejects with deferred-payment', async () => {
  sdk.requestPurchase.mockRejectedValue({ code: 'deferred-payment' })
  expect(await createStore(sku).buy()).toBe('pending')
})

it('requires active ownership even when the request returns an already owned error', async () => {
  sdk.requestPurchase.mockRejectedValue({ code: 'already-owned' })
  const store = createStore(sku)
  expect(await store.buy()).toBe('failed')
  sdk.getAvailablePurchases.mockResolvedValue([purchase])
  expect(await store.buy()).toBe('bought')
  expect(sdk.getAvailablePurchases).toHaveBeenCalledWith({ onlyIncludeActiveItemsIOS: true })
})

it('reports failed sync separately from a successful restore with no purchases', async () => {
  sdk.restorePurchases.mockRejectedValueOnce(new Error('offline'))
  const store = createStore(sku)
  expect(await store.restore()).toBeNull()
  expect(await store.restore()).toBe(false)
})

it('says cancelled, not unreachable, when Apple sign-in is closed during restore', async () => {
  sdk.restorePurchases.mockRejectedValueOnce({ code: 'user-cancelled' })
  const store = createStore(sku)
  expect(await store.restore()).toBe('cancelled')
})

it('finishes once when both the purchase request and replayed updates deliver the same transaction', async () => {
  const store = createStore(sku)
  store.subscribe(async () => true)
  const emit = sdk.purchaseUpdatedListener.mock.calls[0]![0]
  sdk.requestPurchase.mockImplementation(async () => {
    emit(purchase)
    emit(purchase)
    return purchase
  })
  sdk.getAvailablePurchases.mockResolvedValue([purchase])
  expect(await store.buy()).toBe('bought')
  emit(purchase)
  expect(sdk.finishTransaction).toHaveBeenCalledTimes(1)
})

it('retries initialization after a stalled connection and clears completed read timers', async () => {
  vi.useFakeTimers()
  try {
    sdk.initConnection.mockImplementationOnce(() => new Promise(() => {}))
    const store = createStore(sku)
    const first = store.owned()
    await vi.runAllTimersAsync()
    expect(await first).toBeNull()
    expect(await store.owned()).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
  } finally {
    vi.useRealTimers()
  }
})

it('leaves a transaction unfinished when verified delivery has to be retried', async () => {
  const store = createStore(sku)
  const delivery = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true)
  store.subscribe(delivery)
  const emit = sdk.purchaseUpdatedListener.mock.calls[0]![0]
  emit(purchase)
  await Promise.resolve()
  expect(sdk.finishTransaction).not.toHaveBeenCalled()
  emit(purchase)
  await Promise.resolve()
  expect(sdk.finishTransaction).toHaveBeenCalledTimes(1)
})

it('waits for delayed purchase delivery when dispatch returns no purchase', async () => {
  vi.useFakeTimers()
  try {
    sdk.requestPurchase.mockResolvedValue(null)
    const result = createStore(sku).buy()
    const completed = vi.fn()
    void result.then(completed)
    await vi.advanceTimersByTimeAsync(1000)
    expect(completed).not.toHaveBeenCalled()
    const emit = sdk.purchaseUpdatedListener.mock.calls[0]![0]
    sdk.getAvailablePurchases.mockResolvedValue([purchase])
    emit(purchase)
    expect(await result).toBe('bought')
    expect(vi.getTimerCount()).toBe(0)
  } finally {
    vi.useRealTimers()
  }
})

it('uses the purchase error event when an empty dispatch is followed by cancellation', async () => {
  sdk.requestPurchase.mockResolvedValue(null)
  const result = createStore(sku).buy()
  await vi.waitFor(() => expect(sdk.requestPurchase).toHaveBeenCalled())
  sdk.purchaseErrorListener.mock.calls[0]![0]({ code: 'user-cancelled', productId: sku })
  expect(await result).toBe('cancelled')
})

it('keeps waiting while the payment sheet is still up after the first ownership check', async () => {
  vi.useFakeTimers()
  try {
    sdk.requestPurchase.mockResolvedValue(null)
    const result = createStore(sku).buy()
    const completed = vi.fn()
    void result.then(completed)
    // Still on Face ID or the password: nothing owned yet at the first check.
    await vi.advanceTimersByTimeAsync(20_000)
    expect(completed).not.toHaveBeenCalled()
    sdk.getAvailablePurchases.mockResolvedValue([purchase])
    sdk.purchaseUpdatedListener.mock.calls[0]![0](purchase)
    expect(await result).toBe('bought')
    expect(vi.getTimerCount()).toBe(0)
  } finally {
    vi.useRealTimers()
  }
})

it('gives up after the long wait when Apple never answers', async () => {
  vi.useFakeTimers()
  try {
    sdk.requestPurchase.mockResolvedValue(null)
    const result = createStore(sku).buy()
    await vi.advanceTimersByTimeAsync(120_000)
    expect(await result).toBe('failed')
    expect(vi.getTimerCount()).toBe(0)
  } finally {
    vi.useRealTimers()
  }
})

// A beta paywall once said only "Unable to load pricing", whether the App Store
// had no such product (App Store Connect's side) or couldn't be reached (the phone's).
describe('why there is no price', () => {
  it('says the App Store has no such product when StoreKit leaves the id out', async () => {
    sdk.fetchProducts.mockResolvedValue([])
    expect(await createStore(sku).product()).toMatchObject({ why: 'missing', detail: expect.stringContaining(sku) })
  })

  it('says StoreKit could not be asked when the query fails, with its code', async () => {
    sdk.fetchProducts.mockRejectedValue({ code: 'query-product', message: 'Failed to query products' })
    expect(await createStore(sku).product()).toEqual({ why: 'unreachable', detail: 'query-product: Failed to query products' })
  })

  it('gives the price when the product comes back', async () => {
    sdk.fetchProducts.mockResolvedValue([{ id: sku, displayPrice: '$6.99', isFamilyShareableIOS: true }])
    expect(await createStore(sku).product()).toEqual({ displayPrice: '$6.99', familyShareable: true })
  })
})

describe('an offer code', () => {
  // A redeemed code that isn't finished is redelivered at every launch; one finished before it's owned could be lost.
  it('unlocks and finishes the transaction once the code is owned', async () => {
    sdk.openRedeemOfferCode.mockResolvedValue(purchase)
    sdk.getAvailablePurchases.mockResolvedValue([purchase])
    expect(await createStore(sku).redeemCode()).toBe(true)
    await vi.waitFor(() => expect(sdk.finishTransaction).toHaveBeenCalledWith({ purchase, isConsumable: false }))
  })

  it('leaves a returned transaction unfinished when StoreKit does not list it as owned', async () => {
    sdk.openRedeemOfferCode.mockResolvedValue(purchase)
    expect(await createStore(sku).redeemCode()).toBe(false)
    expect(sdk.finishTransaction).not.toHaveBeenCalled()
  })

  // Before iOS 27 the sheet returns nothing and the redemption comes as a transaction update.
  it('reads ownership after a sheet that returns no transaction', async () => {
    sdk.openRedeemOfferCode.mockResolvedValue(null)
    sdk.getAvailablePurchases.mockResolvedValue([purchase])
    expect(await createStore(sku).redeemCode()).toBe(true)
  })

  it('tells a sheet that could not open apart from one closed without a code', async () => {
    sdk.openRedeemOfferCode.mockRejectedValueOnce({ code: 'purchase-error' })
    const store = createStore(sku)
    expect(await store.redeemCode()).toBeNull()
    sdk.openRedeemOfferCode.mockRejectedValueOnce({ code: 'user-cancelled' })
    expect(await store.redeemCode()).toBe(false)
  })
})
