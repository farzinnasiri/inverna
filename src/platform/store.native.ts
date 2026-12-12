import {
  ErrorCode,
  fetchProducts,
  finishTransaction,
  getAvailablePurchases,
  initConnection,
  isUserCancelledError,
  openRedeemOfferCode,
  purchaseErrorListener,
  purchaseUpdatedListener,
  requestPurchase,
  restorePurchases,
  type Purchase,
} from 'expo-iap'
import type { BuyResult, Store, StoreMiss, StoreProduct } from './store.types'

/**
 * The one-time Inverna Premium purchase, through StoreKit 2 (expo-iap).
 * Ownership is always asked of StoreKit on the device, never read from
 * Inverna's own saved data, so editing storage can't unlock anything.
 * StoreKit keeps signed transactions on the phone, so a bought copy opens
 * offline too, and revocations (refunds / Family Sharing removal) are respected.
 */
const ANSWER_MS = 8000
/** Longest a Buy waits for Apple's answer before saying it didn't go through. */
const PURCHASE_WAIT_MS = 120_000
/** Longest Restore waits for Apple's sign-in and sync. */
const RESTORE_WAIT_MS = 120_000
/** Longest Redeem waits for Apple's code sheet, with time to find a code and type it. */
const REDEEM_WAIT_MS = 300_000
function withinTime<T>(job: Promise<T>, fallback: T, ms = ANSWER_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout>
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), ms)
  })
  return Promise.race([job, timeout]).finally(() => clearTimeout(timer))
}

function isRevoked(p: Purchase): boolean {
  const ios = p as { revocationDateIOS?: number | null; revocationReasonIOS?: string | null }
  return ios.revocationDateIOS != null || ios.revocationReasonIOS != null
}

function describeError(error: unknown): string {
  if (error && typeof error === 'object') {
    const { code, message } = error as { code?: unknown; message?: unknown }
    return [code, message].filter((part) => typeof part === 'string' && part).join(': ') || 'StoreKit error'
  }
  return String(error)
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
  // Bought, but not finished yet: StoreKit delivers each one once per launch,
  // so it's kept here until ownership is confirmed, however much later.
  const waiting = new Map<string, Purchase>()
  function keepToFinish(purchase: Purchase) {
    if (purchase.productId !== productId || purchase.purchaseState !== 'purchased' || isRevoked(purchase)) return
    const key = purchase.transactionId ?? purchase.id
    if (!finished.has(key)) waiting.set(key, purchase)
  }
  function finishWaiting() {
    for (const [key, purchase] of waiting) {
      if (finishing.has(key)) continue
      finishing.add(key)
      void finishTransaction({ purchase, isConsumable: false })
        .then(() => {
          finished.add(key)
          waiting.delete(key)
        })
        .catch(() => {}) // Tried again the next time it's seen to be owned.
        .finally(() => finishing.delete(key))
    }
  }

  const owns = (list: readonly Purchase[]) =>
    list.some((p) => p.productId === productId && p.purchaseState === 'purchased' && !isRevoked(p))

  return {
    async owned() {
      if (!(await connect())) return null
      try {
        const list = await withinTime(getAvailablePurchases({ onlyIncludeActiveItemsIOS: true }), null)
        if (list === null) return null
        const owned = owns(list)
        if (owned) finishWaiting()
        return owned
      } catch {
        return null
      }
    },

    // Asked of the whole history: expo-iap never passes a revoked transaction on as an update.
    async revoked() {
      if (!(await connect())) return false
      try {
        const history = await withinTime(getAvailablePurchases({ onlyIncludeActiveItemsIOS: false }), [])
        const ours = history.filter((p) => p.productId === productId)
        return ours.length > 0 && ours.every(isRevoked)
      } catch {
        return false
      }
    },

    async product(): Promise<StoreProduct | StoreMiss> {
      if (!(await connect())) return { why: 'unreachable', detail: 'StoreKit didn’t connect (initConnection failed or took over 8s).' }
      try {
        const products = await withinTime(fetchProducts({ skus: [productId], type: 'in-app' }), null)
        if (products === null) return { why: 'unreachable', detail: 'StoreKit didn’t answer within 8s.' }
        const item = products.find((p) => p.id === productId)
        // StoreKit leaves out ids it doesn't know rather than failing: the App Store has no product for this id here.
        if (!item) return { why: 'missing', detail: `The App Store returned no product for ${productId}.` }
        if (!item.displayPrice) return { why: 'missing', detail: `${productId} came back without a price.` }
        const ios = item as { isFamilyShareableIOS?: boolean }
        return {
          displayPrice: item.displayPrice,
          familyShareable: Boolean(ios.isFamilyShareableIOS),
        }
      } catch (error) {
        return { why: 'unreachable', detail: describeError(error) }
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
      // The whole wait is bounded from the moment Buy is pressed, even if the
      // request itself never comes back (a StoreKit bridge that goes quiet):
      // then ownership is checked one last time and the sheet gets its answer,
      // so Buy, Restore and Redeem never stay busy. A purchase approved later
      // still unlocks through `subscribe`.
      const deadline = setTimeout(() => void verify().then(settle), PURCHASE_WAIT_MS)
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
          // The dispatch can return while Apple's sheet is still up (Face ID, a
          // password, Ask to Buy), and the sheet always ends with a purchase or
          // error event. So a quiet moment is never a failure: check ownership
          // after a while, keep waiting if it isn't there yet, and only give up
          // after a long wait. A purchase that lands even later still unlocks
          // through `subscribe`.
          fallback = setTimeout(() => {
            void verify().then((early) => {
              if (early === 'bought') settle(early)
            })
          }, ANSWER_MS)
          const bought = purchases.find((p) => p.productId === productId && p.purchaseState === 'purchased' && !isRevoked(p))
          if (bought) {
            keepToFinish(bought)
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
        clearTimeout(deadline)
        updated.remove()
        failed.remove()
      }
    },

    async restore() {
      if (!(await connect())) return null
      let synced: boolean
      try {
        synced = await withinTime(restorePurchases().then(() => true), false, RESTORE_WAIT_MS)
      } catch (error) {
        // Closing Apple's sign-in isn't a failure: nothing to say, nothing changes.
        return isUserCancelledError(error) ? 'cancelled' : null
      }
      const owned = await this.owned()
      // Without Apple's answer, "not owned" only means it couldn't be asked.
      return synced || owned ? owned : null
    },

    async redeemCode() {
      if (!(await connect())) return null
      try {
        // StoreKit 2's presentOfferCodeRedeemSheet. Before iOS 27 the redemption arrives only as a
        // transaction update (`subscribe` unlocks and finishes it); from iOS 27 it's also returned here.
        const sheet = openRedeemOfferCode().then((redeemed) => {
          if (redeemed) keepToFinish(redeemed)
        })
        await withinTime(sheet, undefined, REDEEM_WAIT_MS)
      } catch (error) {
        return isUserCancelledError(error) ? false : null
      }
      return this.owned()
    },

    subscribe(onChange) {
      let active = true
      const sub = purchaseUpdatedListener((purchase) => {
        if (!active || purchase.productId !== productId) return
        keepToFinish(purchase)
        void onChange().then((delivered) => {
          if (active && delivered) finishWaiting()
        })
      }, { dedupeTransactionIOS: false })
      return () => {
        active = false
        sub.remove()
      }
    },
  }
}
