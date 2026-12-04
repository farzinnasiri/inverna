import { create } from 'zustand'

/**
 * Onboarding's evening light arc, run through the real night light rather than
 * decoration: starts neutral on the welcome, warms on the first question and
 * deepens page by page to lights out on "Their night", then eases back to the user's real night
 * light over 4 seconds as Play opens. Never saved.
 */
interface LightPreview {
  warmth: number
  dim: number
  set: (warmth: number, dim?: number) => void
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

export const useLightPreview = create<LightPreview>()((set) => ({
  warmth: 0,
  dim: 0,
  set: (warmth, dim = 0) => set({ warmth: clamp01(warmth), dim: clamp01(dim) }),
}))

let activeTimer: ReturnType<typeof setInterval> | null = null

/**
 * Eases the preview to `{ warmth, dim }` (or a plain warmth number) over `ms`.
 * Any previous ease is cancelled first so sequential page steps never fight.
 */
export function easeLightPreview(to: number | { warmth: number; dim: number }, ms: number): () => void {
  if (activeTimer !== null) {
    clearInterval(activeTimer)
    activeTimer = null
  }
  const targetW = clamp01(typeof to === 'number' ? to : to.warmth)
  const targetD = clamp01(typeof to === 'number' ? useLightPreview.getState().dim : to.dim)
  const { warmth: fromW, dim: fromD } = useLightPreview.getState()

  if (ms <= 16) {
    useLightPreview.getState().set(targetW, targetD)
    return () => {}
  }

  const started = Date.now()
  const id = setInterval(() => {
    const t = Math.min(1, (Date.now() - started) / ms)
    const eased = t * t * (3 - 2 * t)
    useLightPreview.getState().set(fromW + (targetW - fromW) * eased, fromD + (targetD - fromD) * eased)
    if (t >= 1) {
      clearInterval(id)
      if (activeTimer === id) activeTimer = null
    }
  }, 50)
  activeTimer = id

  return () => {
    clearInterval(id)
    if (activeTimer === id) activeTimer = null
  }
}
