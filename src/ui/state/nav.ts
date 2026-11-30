import { create } from 'zustand'

/** What the person tapped to open the Full Unlock sheet. */
export type PaywallReason = 'game' | 'sound' | 'custom-sound' | 'manual-light' | 'timer' | 'give-or-take' | 'settings' | 'general'

export interface PaywallContext {
  reason: PaywallReason
  /** Specific item name when tapped (e.g. "Weave" or "Hearth & drift"). */
  label?: string
}

interface NavState {
  mixOpen: boolean
  /** The check-in is open (only ever from "Help me pick a sound"). */
  checkIn: boolean
  /** The bedtime-reminder offer is up. */
  reminderOffer: boolean
  /** The "what should I call you?" offer is up. */
  nameOffer: boolean
  /** Contextual Full Unlock sheet (null when closed). */
  paywall: PaywallContext | null
  setMixOpen: (open: boolean) => void
  setCheckIn: (open: boolean) => void
  setReminderOffer: (open: boolean) => void
  setNameOffer: (open: boolean) => void
  openPaywall: (reason: PaywallReason, label?: string) => void
  closePaywall: () => void
}

export const useNav = create<NavState>()((set) => ({
  mixOpen: false,
  checkIn: false,
  reminderOffer: false,
  nameOffer: false,
  paywall: null,
  setMixOpen: (mixOpen) => set({ mixOpen }),
  setCheckIn: (checkIn) => set({ checkIn }),
  setReminderOffer: (reminderOffer) => set({ reminderOffer }),
  setNameOffer: (nameOffer) => set({ nameOffer }),
  openPaywall: (reason, label) => set({ paywall: label ? { reason, label } : { reason } }),
  closePaywall: () => set({ paywall: null }),
}))
