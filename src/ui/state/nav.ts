import { create } from 'zustand'

/** What the person tapped to open the Inverna Premium sheet. */
export type PaywallReason =
  | 'game'
  | 'sound'
  | 'custom-sound'
  | 'manual-light'
  | 'timer'
  | 'give-or-take'
  | 'pin'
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
  /** The check-in is open (only ever from "Help me pick a sound"). */
  checkIn: boolean
  /** The bedtime-reminder offer is up. */
  reminderOffer: boolean
  /** The "what should I call you?" offer is up. */
  nameOffer: boolean
  /** Contextual Inverna Premium sheet (null when closed). */
  paywall: PaywallContext | null
  /** Settings → Recalibrate: the night light's dial is up. */
  calibrating: boolean
  setCalibrating: (open: boolean) => void
  setMixOpen: (open: boolean) => void
  setCheckIn: (open: boolean) => void
  setReminderOffer: (open: boolean) => void
  setNameOffer: (open: boolean) => void
  openPaywall: (reason: PaywallReason, label?: string, opts?: { peek?: boolean; after?: 'game' | 'sound' }) => void
  closePaywall: () => void
}

export const useNav = create<NavState>()((set) => ({
  mixOpen: false,
  checkIn: false,
  reminderOffer: false,
  nameOffer: false,
  paywall: null,
  calibrating: false,
  setCalibrating: (calibrating) => set({ calibrating }),
  setMixOpen: (mixOpen) => set({ mixOpen }),
  setCheckIn: (checkIn) => set({ checkIn }),
  setReminderOffer: (reminderOffer) => set({ reminderOffer }),
  setNameOffer: (nameOffer) => set({ nameOffer }),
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
