import { create } from 'zustand'
import { isBoolean } from '@/core/decode'
import { loadSaved, STORAGE_KEYS, writeJSON } from '@/core/storage'
import { bootPlatform, canPreviewFreeTier, skipPaywall, store } from '@/platform'
import type { BuyResult } from '@/platform/store.types'

bootPlatform()

export type UnlockStatus = 'checking' | 'locked' | 'unlocked'

interface UnlockState {
  /**
   * Whether Inverna Premium is bought. Never persisted to Inverna storage: asked
   * of StoreKit at every launch and foreground resume, so editing local storage
   * can never unlock paid features.
   *
   * Once this run of the app has seen it bought, a "not bought" alone never
   * takes it away: StoreKit can briefly answer with an empty list, and a wrong
   * lock at 2 am would stop a paying customer's sound. It locks only when
   * StoreKit also says the purchase was taken back (`store.revoked`: a refund,
   * or the end of Family Sharing), or at the next launch.
   */
  status: UnlockStatus
  /** StoreKit couldn't be reached the last time it was asked. */
  unreachable: boolean
  /**
   * StoreKit couldn't say whether it's bought (offline, or no answer in
   * time). Features stay locked, but Inverna never offers Premium by itself
   * then: it may be someone who already paid. Cleared by the next answer.
   */
  ownershipUnknown: boolean
  /** Why the last price didn't load, in StoreKit's terms; Inverna Beta shows it under the paywall's note. */
  storeDetail: string | null
  /** True while fetching localized product metadata (price, Family Sharing) from StoreKit. */
  loadingProduct: boolean
  price: string | null
  /** Mirrors StoreKit's `Product.isFamilyShareable` so we only show the badge when Apple enables it. */
  familyShareable: boolean
  /** Dev / Web only: temporarily simulates the locked free tier so locks and paywall can be tested without paying. */
  devPreviewFree: boolean
  /** Guards against double-tapping Buy or Restore while a StoreKit sheet is in flight. */
  busy: 'buy' | 'restore' | 'redeem' | null
  /**
   * Premium just arrived from the paywall (bought, a code, or restored): the
   * paywall stays open and turns into its welcome until they close it.
   * Set in the same update as the unlock, so the sheet never sees one without the other.
   */
  welcome: 'bought' | 'restored' | null
  clearWelcome: () => void
  check: () => Promise<void>
  buy: () => Promise<BuyResult>
  restore: () => Promise<boolean | null | 'cancelled'>
  /** Apple's offer-code sheet; true once Inverna Premium is owned. */
  redeem: () => Promise<boolean | null>
  setDevPreviewFree: (preview: boolean) => void
}

/** Dev & Web only: the "Preview free tier" switch, kept across launches so Dev after Erase all data stays a free user. */
const PREVIEW_FREE_KEY = STORAGE_KEYS.devPreviewFree

function initialPreviewFree(): boolean {
  if (!canPreviewFreeTier) return false
  if (loadSaved(PREVIEW_FREE_KEY, false, isBoolean)) return true
  if (typeof window === 'undefined') return false
  try {
    return new URLSearchParams(window.location.search).get('free') === '1'
  } catch {
    return false
  }
}

function previewFree(preview: boolean): Pick<UnlockState, 'devPreviewFree'> {
  writeJSON(PREVIEW_FREE_KEY, preview)
  return { devPreviewFree: preview }
}

// Only the latest ownership read may publish its snapshot. A completed purchase
// or restore also invalidates reads that started before it settled.
let ownershipRevision = 0
// The price has its own counter: a Restore must not throw away a price that is
// still loading, or the paywall would wait forever with Buy disabled.
let productRevision = 0

export const useUnlock = create<UnlockState>()((set, get) => {
  // Keeps the price on show while asking again: clearing it swapped Buy's
  // label for a spinner and hid the Family Sharing line, so the paywall
  // jumped down and up every time it opened or the app came back from
  // Apple's purchase sheet. Apple's own sheet shows the price that's charged.
  async function loadProduct(ownershipUnknown: boolean) {
    const revision = ++productRevision
    set({ loadingProduct: true })
    const answer = await store.product()
    if (revision !== productRevision) return
    const product = 'displayPrice' in answer ? answer : null
    set({
      loadingProduct: false,
      price: product?.displayPrice ?? null,
      familyShareable: product?.familyShareable ?? false,
      unreachable: ownershipUnknown || !product,
      storeDetail: 'detail' in answer ? answer.detail : null,
    })
  }

  return {
    status: skipPaywall ? 'unlocked' : 'checking',
    unreachable: false,
    ownershipUnknown: false,
    storeDetail: null,
    loadingProduct: false,
    price: skipPaywall ? '$6.99' : null,
    familyShareable: false,
    devPreviewFree: initialPreviewFree(),
    busy: null,
    welcome: null,
    clearWelcome: () => set({ welcome: null }),

    check: async () => {
      // Read again at launch: this store can be created before the key-value store is in place.
      if (canPreviewFreeTier && !get().devPreviewFree && loadSaved(PREVIEW_FREE_KEY, false, isBoolean)) set({ devPreviewFree: true })
      if (skipPaywall) return
      const revision = ++ownershipRevision
      const owned = await store.owned()
      if (revision !== ownershipRevision) return
      const takenBack = owned === false && get().status === 'unlocked' && (await store.revoked())
      if (revision !== ownershipRevision) return
      if (owned === true) {
        set({ status: 'unlocked', unreachable: false, ownershipUnknown: false })
      } else if (owned === false) {
        // Mid-session, only a purchase that was taken back locks (see `status`).
        set((s) => ({ status: s.status === 'unlocked' && !takenBack ? 'unlocked' : 'locked', unreachable: false, ownershipUnknown: false }))
      } else {
        set((s) => ({ status: s.status === 'unlocked' ? 'unlocked' : 'locked', unreachable: true, ownershipUnknown: true }))
      }
      if (!owned && get().status === 'locked') await loadProduct(owned === null)
      else set({ loadingProduct: false })
    },

    buy: async () => {
      if (get().busy) return 'cancelled'
      if (canPreviewFreeTier && get().devPreviewFree) {
        set({ ...previewFree(false), status: 'unlocked', unreachable: false, ownershipUnknown: false, welcome: 'bought' })
        return 'bought'
      }
      set({ busy: 'buy' })
      try {
        const res = await store.buy()
        if (res === 'bought') {
          ownershipRevision++
          set({ status: 'unlocked', unreachable: false, ownershipUnknown: false, welcome: 'bought' })
        }
        return res
      } finally {
        set({ busy: null })
      }
    },

    restore: async () => {
      if (get().busy) return null
      if (canPreviewFreeTier && get().devPreviewFree) {
        set({ ...previewFree(false), status: 'unlocked', unreachable: false, ownershipUnknown: false, welcome: 'restored' })
        return true
      }
      set({ busy: 'restore' })
      const before = get().status
      try {
        const owned = await store.restore()
        if (owned === 'cancelled') return owned
        if (owned !== null) ownershipRevision++
        if (owned === true) {
          set((s) => ({ status: 'unlocked', unreachable: false, ownershipUnknown: false, welcome: before === 'unlocked' ? s.welcome : 'restored' }))
        } else if (owned === false) {
          set((s) => ({ status: s.status === 'unlocked' ? 'unlocked' : 'locked', unreachable: false }))
        } else {
          set((s) => ({ status: s.status === 'unlocked' ? 'unlocked' : 'locked', unreachable: true }))
        }
        if (get().status === 'locked' && !get().price && !get().loadingProduct) void loadProduct(owned === null)
        return owned
      } finally {
        set({ busy: null })
      }
    },

    redeem: async () => {
      if (get().busy) return null
      // Dev and web can't reach the App Store: the preview stands in for a code that worked.
      if (canPreviewFreeTier && get().devPreviewFree) {
        set({ ...previewFree(false), status: 'unlocked', unreachable: false, ownershipUnknown: false, welcome: 'bought' })
        return true
      }
      set({ busy: 'redeem' })
      const before = get().status
      try {
        const owned = await store.redeemCode()
        // The code's own update can unlock while Apple's sheet is still closing: that's this code working too.
        if (owned !== true && (before === 'unlocked' || get().status !== 'unlocked')) return owned
        ownershipRevision++
        set((s) => ({ status: 'unlocked', unreachable: false, ownershipUnknown: false, welcome: before === 'unlocked' ? s.welcome : 'bought' }))
        return true
      } finally {
        set({ busy: null })
      }
    },

    setDevPreviewFree: (preview) => {
      if (!canPreviewFreeTier) return
      set(previewFree(preview))
    },
  }
})

/** True when Inverna Premium is active (always respects Dev/Web free-tier preview when enabled). */
export function isAppUnlocked(s: Pick<UnlockState, 'status' | 'devPreviewFree'> = useUnlock.getState()): boolean {
  if (canPreviewFreeTier && s.devPreviewFree) return false
  return s.status === 'unlocked'
}

export function useIsUnlocked(): boolean {
  return useUnlock(isAppUnlocked)
}
