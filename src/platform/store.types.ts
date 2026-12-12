export type BuyResult = 'bought' | 'cancelled' | 'pending' | 'failed'

export interface StoreProduct {
  /** Localized price, as the App Store shows it (e.g. "$6.99"). */
  displayPrice: string
  /** True when Apple Family Sharing is enabled for this non-consumable in App Store Connect. */
  familyShareable: boolean
}

/**
 * Why there's no price: StoreKit couldn't be asked (offline, slow, an error),
 * or it answered without this product (App Store Connect: the product id, the
 * Paid Applications Agreement, its territories). `detail` is for Inverna Beta's
 * paywall, so a tester can see which it was; it never leaves the phone.
 */
export interface StoreMiss {
  why: 'unreachable' | 'missing'
  detail: string
}

/** The one-time Inverna Premium purchase. `null` means StoreKit couldn't be asked. */
export interface Store {
  owned(): Promise<boolean | null>
  /**
   * True only when StoreKit says the purchase was taken back (a refund, or the end of Family Sharing),
   * so a "not owned" can be told apart from a list that's briefly empty.
   */
  revoked(): Promise<boolean>
  product(): Promise<StoreProduct | StoreMiss>
  buy(): Promise<BuyResult>
  /** Whether it's owned after syncing with the App Store; 'cancelled' when they closed Apple's sign-in. */
  restore(): Promise<boolean | null | 'cancelled'>
  /**
   * Apple's own sheet for an offer code (a free or cheaper Inverna Premium), then whether it's owned:
   * true, false (closed without one; a redemption that lands later still unlocks through `subscribe`),
   * or null when the sheet couldn't open.
   */
  redeemCode(): Promise<boolean | null>
  /** Listen for out-of-band StoreKit transaction updates (Ask to Buy approvals, interrupted purchases). Return true once verified access is delivered. */
  subscribe(onChange: () => Promise<boolean>): () => void
}
