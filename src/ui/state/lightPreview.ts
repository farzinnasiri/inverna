import { create } from 'zustand'

/**
 * Onboarding's evening light arc, run through the real night light rather than
 * decoration: owns the screen light (`ownership = 1`) from neutral on the
 * welcome through the warming arc, then eases `ownership` back to 0 over 4
 * seconds as Play opens so the real adaptive/manual light takes over seamlessly
 * with zero jump at any hour of the day or night. Never saved.
 */
interface LightPreview {
  warmth: number
  dim: number
  /** 0 = normal app filter, 1 = preview owns the screen light completely. */
  ownership: number
  set: (warmth: number, dim?: number, ownership?: number) => void
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

export const useLightPreview = create<LightPreview>()((set) => ({
  warmth: 0,
  dim: 0,
  ownership: 0,
  set: (warmth, dim = 0, ownership) =>
    set((s) => ({
      warmth: clamp01(warmth),
      dim: clamp01(dim),
      ownership: ownership === undefined ? s.ownership : clamp01(ownership),
    })),
}))

let activeTimer: ReturnType<typeof setInterval> | null = null

function clearActive() {
  if (activeTimer !== null) {
    clearInterval(activeTimer)
    activeTimer = null
  }
}

/**
 * Eases the preview to `{ warmth, dim, ownership? }` over `ms`.
 * Any previous ease is cancelled first so sequential page steps never fight.
 */
export function easeLightPreview(
  to: number | { warmth: number; dim: number; ownership?: number },
  ms: number,
): () => void {
  clearActive()
  const cur = useLightPreview.getState()
  const targetW = clamp01(typeof to === 'number' ? to : to.warmth)
  const targetD = clamp01(typeof to === 'number' ? cur.dim : to.dim)
  const targetO = clamp01(typeof to === 'number' ? cur.ownership : (to.ownership ?? cur.ownership))
  const { warmth: fromW, dim: fromD, ownership: fromO } = cur

  if (ms <= 16) {
    useLightPreview.getState().set(targetW, targetD, targetO)
    return () => {}
  }

  const started = Date.now()
  const id = setInterval(() => {
    const t = Math.min(1, (Date.now() - started) / ms)
    const eased = t * t * (3 - 2 * t)
    useLightPreview
      .getState()
      .set(fromW + (targetW - fromW) * eased, fromD + (targetD - fromD) * eased, fromO + (targetO - fromO) * eased)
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

/** Hands screen light ownership smoothly back to the user's real night light. */
export function releaseLightPreview(ms: number): () => void {
  const cur = useLightPreview.getState()
  return easeLightPreview({ warmth: cur.warmth, dim: cur.dim, ownership: 0 }, ms)
}

/** Immediate reset when onboarding unmounts without an active handoff. */
export function resetLightPreview(): void {
  clearActive()
  useLightPreview.getState().set(0, 0, 0)
}
