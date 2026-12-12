import { create } from 'zustand'

/**
 * The bedtime sheet's ways to bed: getting ready (bed), a nap, picking a sound
 * (pick, from Sounds), or only the breath before sleep (a game's moon at night).
 */
export type BedtimeMode = 'bed' | 'pick' | 'nap' | 'sleep'

/** What the person tapped to open the Inverna Premium sheet. */
export type PaywallReason =
  | 'game'
  | 'sound'
  | 'custom-sound'
  | 'manual-light'
  | 'timer'
  | 'give-or-take'
  | 'pin'
  | 'alarm'
  | 'settings'
  | 'launch'
  | 'general'

export interface PaywallContext {
  reason: PaywallReason
  /** Specific item name when tapped (e.g. "Weave" or "Hearth & drift"). */
  label?: string
  /** Opens as a half-height teaser sheet that drags/taps up into the full Inverna Premium sheet. */
  peek?: boolean
  /** Offered right after they enjoyed something: `label` names that game or sound. */
  after?: 'game' | 'sound'
}

interface NavState {
  mixOpen: boolean
  /** The bedtime sheet, and which way to bed it's for (getting ready, a nap, or picking a sound); null when closed. */
  bedtime: BedtimeMode | null
  /** A bedtime sheet is at its one breath: nothing else asks them to sleep meanwhile. */
  breathing: boolean
  setBreathing: (breathing: boolean) => void
  /** The bedtime-reminder offer is up. */
  reminderOffer: boolean
  /** The "what should I call you?" offer is up. */
  nameOffer: boolean
  /** Play's offer to set the night light is up. */
  calibrateOffer: boolean
  /** Contextual Inverna Premium sheet (null when closed). */
  paywall: PaywallContext | null
  /** The night light's dials are up (Settings → Calibrate, or Play's offer). */
  calibrating: boolean
  setCalibrating: (open: boolean) => void
  setMixOpen: (open: boolean) => void
  setBedtime: (mode: BedtimeMode | null) => void
  setReminderOffer: (open: boolean) => void
  setNameOffer: (open: boolean) => void
  setCalibrateOffer: (open: boolean) => void
  openPaywall: (reason: PaywallReason, label?: string, opts?: { peek?: boolean; after?: 'game' | 'sound' }) => void
  closePaywall: () => void
}

export const useNav = create<NavState>()((set) => ({
  mixOpen: false,
  bedtime: null,
  breathing: false,
  reminderOffer: false,
  nameOffer: false,
  calibrateOffer: false,
  paywall: null,
  calibrating: false,
  setCalibrating: (calibrating) => set({ calibrating }),
  setMixOpen: (mixOpen) => set({ mixOpen }),
  setBedtime: (bedtime) => set({ bedtime }),
  setBreathing: (breathing) => set({ breathing }),
  setReminderOffer: (reminderOffer) => set({ reminderOffer }),
  setNameOffer: (nameOffer) => set({ nameOffer }),
  setCalibrateOffer: (calibrateOffer) => set({ calibrateOffer }),
  openPaywall: (reason, label, opts) =>
    set({
      paywall: {
        reason,
        ...(label ? { label } : null),
        ...(opts?.peek ? { peek: true } : null),
        ...(opts?.after ? { after: opts.after } : null),
      },
    }),
  closePaywall: () => set({ paywall: null }),
}))
