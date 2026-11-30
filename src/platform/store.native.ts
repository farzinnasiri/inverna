import {
  ErrorCode,
  fetchProducts,
  finishTransaction,
  getAvailablePurchases,
  initConnection,
  isUserCancelledError,
  purchaseErrorListener,
  purchaseUpdatedListener,
  requestPurchase,
  restorePurchases,
  type Purchase,
} from 'expo-iap'
import type { BuyResult, Store, StoreProduct } from './store.types'

/**
 * The one-time Full Unlock purchase, through StoreKit 2 (expo-iap).
 * Ownership is always asked of StoreKit on the device, never read from
 * Inverna's own saved data, so editing storage can't unlock anything.
 * StoreKit keeps signed transactions on the phone, so a bought copy opens
 * offline too, and revocations (refunds / Family Sharing removal) are respected.
 */
const ANSWER_MS = 8000
function withinTime<T>(job: Promise<T>, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout>
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), ANSWER_MS)
  })
  return Promise.race([job, timeout]).finally(() => clearTimeout(timer))
}

function isRevoked(p: Purchase): boolean {
  const ios = p as { revocationDateIOS?: number | null; revocationReasonIOS?: string | null }
  return ios.revocationDateIOS != null || ios.revocationReasonIOS != null
}

export function createStore(productId: string): Store {
  let connected: Promise<boolean> | null = null
  const connect = () => {
    connected ??= withinTime(initConnection(), false)
      .then((ok) => {
        if (!ok) connected = null
        return ok
      })
      .catch(() => {
        connected = null
        return false
      })
    return connected
  }

  const finishing = new Set<string>()
  const finished = new Set<string>()
  function finishOnce(purchase: Purchase) {
    const key = purchase.transactionId ?? purchase.id
    if (finishing.has(key) || finished.has(key)) return
    finishing.add(key)
    void finishTransaction({ purchase, isConsumable: false })
      .then(() => finished.add(key))
      .catch(() => {}) // Retry on redelivery.
      .finally(() => finishing.delete(key))
  }

  const owns = (list: readonly Purchase[]) =>
    list.some((p) => p.productId === productId && p.purchaseState === 'purchased' && !isRevoked(p))

  return {
    async owned() {
      if (!(await connect())) return null
      try {
        const list = await withinTime(getAvailablePurchases({ onlyIncludeActiveItemsIOS: true }), null)
        return list === null ? null : owns(list)
      } catch {
        return null
      }
    },

    async product(): Promise<StoreProduct | null> {
      if (!(await connect())) return null
      try {
        const products = await withinTime(fetchProducts({ skus: [productId], type: 'in-app' }), null)
        const item = products?.find((p) => p.id === productId)
        if (!item?.displayPrice) return null
        const ios = item as { isFamilyShareableIOS?: boolean }
        return {
          displayPrice: item.displayPrice,
          familyShareable: Boolean(ios.isFamilyShareableIOS),
        }
      } catch {
        return null
      }
    },

    async buy(): Promise<BuyResult> {
      if (!(await connect())) return 'failed'
      const verify = async (): Promise<BuyResult> => (await this.owned()) === true ? 'bought' : 'failed'
      const classifyError = async (error: unknown): Promise<BuyResult> => {
        if (isUserCancelledError(error)) return 'cancelled'
        const code = error && typeof error === 'object' && 'code' in error ? error.code : null
        if (code === ErrorCode.DeferredPayment || code === ErrorCode.Pending) return 'pending'
        return code === ErrorCode.AlreadyOwned ? verify() : 'failed'
      }

      let settle!: (result: BuyResult) => void
      const outcome = new Promise<BuyResult>((resolve) => {
        settle = resolve
      })
      let fallback: ReturnType<typeof setTimeout> | undefined
      let closed = false
      const updated = purchaseUpdatedListener((purchase) => {
        if (closed || purchase.productId !== productId || isRevoked(purchase)) return
        if (purchase.purchaseState === 'pending') settle('pending')
        if (purchase.purchaseState === 'purchased') {
          void verify().then((result) => {
            if (result === 'bought') settle(result)
          })
        }
      })
      const failed = purchaseErrorListener((error) => {
        if (!closed && (!error.productId || error.productId === productId)) void classifyError(error).then(settle)
      })
      const dispatch = async () => {
        try {
          const result = await requestPurchase({
            request: { apple: { sku: productId }, google: { skus: [productId] } },
            type: 'in-app',
          })
          if (closed) return
          const purchases = Array.isArray(result) ? result : result ? [result] : []
          // Some bridges return a purchase in addition to emitting an event.
          if (purchases.some((p) => p.productId === productId && p.purchaseState === 'pending')) {
            settle('pending')
            return
          }
          // Leave the StoreKit sheet untimed. After dispatch, allow its event and
          // entitlement to arrive before treating a missing result as a failure.
          fallback = setTimeout(() => void verify().then(settle), ANSWER_MS)
          if (purchases.some((p) => p.productId === productId && p.purchaseState === 'purchased' && !isRevoked(p))) {
            const verified = await verify()
            if (verified === 'bought') settle(verified)
          }
        } catch (error) {
          if (!closed) settle(await classifyError(error))
        }
      }
      void dispatch()
      try {
        return await outcome
      } finally {
        closed = true
        clearTimeout(fallback)
        updated.remove()
        failed.remove()
      }
    },

    async restore() {
      if (!(await connect())) return null
      try {
        await restorePurchases()
      } catch {
        return null
      }
      return this.owned()
    },

    subscribe(onChange) {
      let active = true
      const sub = purchaseUpdatedListener((purchase) => {
        if (!active || purchase.productId !== productId) return
        void onChange().then((delivered) => {
          if (active && delivered && purchase.purchaseState === 'purchased' && !isRevoked(purchase)) {
            finishOnce(purchase)
          }
        })
      }, { dedupeTransactionIOS: false })
      return () => {
        active = false
        sub.remove()
      }
    },
  }
}
