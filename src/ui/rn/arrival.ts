import { create } from 'zustand'
import { useSettings } from '@/ui/state/settings'

/**
 * Shared onboarding-to-Play handoff timings (single source of truth across
 * `Onboarding.tsx`, `NightArc.tsx`, and `app/(tabs)/index.tsx`).
 */
export const HANDOFF_START_MS = 820
export const HANDOFF_EXHALE_DELAY_MS = 260
export const HANDOFF_EXHALE_MS = HANDOFF_START_MS + HANDOFF_EXHALE_DELAY_MS

/** Shared top-bar step-dot geometry (single source of truth across `Onboarding.tsx` and `OnboardingBridges.tsx`). */
export const STEP_DOT = {
  width: 6,
  pillWidth: 18,
  height: 5,
  gap: 6,
  ink: 'rgba(255,255,255,0.26)',
  topPad: 6,
  barHeight: 44,
} as const

/**
 * Coordinates Onboarding as a live layer over Play so the last words of
 * onboarding ("See you tonight") sit in the exact position of Play's hero
 * and never move while Play builds itself around them.
 *
 * Phases:
 * - `active`: Onboarding covers Play; Play is laid out silently underneath.
 * - `handoff`: Onboarding dissolves away while "See you tonight" stays fixed
 *   and Play reveals its scene, ribbon, tiles one by one, and Unplug bar.
 * - `idle`: Onboarding is unmounted; Play is in normal steady state.
 */
export type OverlayPhase = 'idle' | 'active' | 'handoff'

interface OnboardingOverlayState {
  phase: OverlayPhase
  /** Exact window Y of Play's big hero line, measured by PlayHero underneath. */
  heroY: number | null
  /** Exact font size of Play's phrase hero line (28 on compact, 32 on regular). */
  heroFontSize: number
  /** While true, PlayHero displays "See you tonight" so the handoff never jumps at any hour. */
  holdHeroPhrase: boolean
  /** Incremented each time a handoff begins, so Play's reveal animations fire once per arrival. */
  handoffId: number
  setHeroSlot: (y: number, fontSize: number) => void
  beginOnboarding: () => void
  beginHandoff: (holdPhrase: boolean) => void
  /**
   * Onboarding is done and unmounts. `releasePhraseAfterMs`: "See you tonight"
   * gives way to Play's own hero that much later. The store keeps that timer,
   * not Onboarding: Onboarding's timers go with it when it unmounts, and the
   * phrase then stayed for good.
   */
  finishHandoff: (releasePhraseAfterMs?: number) => void
}

let releaseTimer: ReturnType<typeof setTimeout> | null = null
function clearReleaseTimer() {
  if (releaseTimer !== null) {
    clearTimeout(releaseTimer)
    releaseTimer = null
  }
}

export const useOnboardingOverlay = create<OnboardingOverlayState>()((set) => ({
  phase: useSettings.getState().onboarded ? 'idle' : 'active',
  heroY: null,
  heroFontSize: 32,
  holdHeroPhrase: false,
  handoffId: 0,
  setHeroSlot: (heroY, heroFontSize) =>
    set((s) => (s.heroY !== null && Math.abs(s.heroY - heroY) < 0.5 && s.heroFontSize === heroFontSize ? s : { heroY, heroFontSize })),
  beginOnboarding: () => {
    clearReleaseTimer()
    set({ phase: 'active', holdHeroPhrase: false })
  },
  beginHandoff: (holdHeroPhrase) => {
    clearReleaseTimer()
    set((s) => ({
      phase: 'handoff',
      holdHeroPhrase,
      handoffId: s.handoffId + 1,
    }))
  },
  finishHandoff: (releasePhraseAfterMs) => {
    clearReleaseTimer()
    set({ phase: 'idle' })
    if (releasePhraseAfterMs !== undefined) {
      releaseTimer = setTimeout(() => {
        releaseTimer = null
        set({ holdHeroPhrase: false })
      }, releasePhraseAfterMs)
    }
  },
}))
