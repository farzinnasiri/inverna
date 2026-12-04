import { useEffect, useRef, type ComponentRef, type RefObject } from 'react'
import type { View } from 'react-native'
import { create } from 'zustand'
import { hintShown, hintUsed, type HintId } from '@/core/hints'
import { nightKey } from '@/core/night'
import { useSettings } from './settings'

/**
 * The hint on screen (core/hints): which control is lit, and the controls
 * that can be. A control registers itself (`useHintTarget`) so the spotlight
 * knows where it is and what a tap on it does.
 */
interface HintTarget {
  ref: RefObject<ComponentRef<typeof View> | null>
  onPress: () => void
}

interface HintStore {
  active: HintId | null
  targets: Partial<Record<HintId, HintTarget>>
  register: (id: HintId, target: HintTarget) => () => void
  show: (id: HintId) => void
  dismiss: () => void
}

export const useHints = create<HintStore>()((set, get) => ({
  active: null,
  targets: {},
  register: (id, target) => {
    set((s) => ({ targets: { ...s.targets, [id]: target } }))
    return () =>
      set((s) => {
        if (s.targets[id] !== target) return s
        const targets = { ...s.targets }
        delete targets[id]
        return { targets, active: s.active === id ? null : s.active }
      })
  },
  show: (id) => {
    if (get().active !== null || !get().targets[id]) return
    set({ active: id })
  },
  dismiss: () => set({ active: null }),
}))

/** The spotlight found the control on screen and lit it: one of its nights. */
export function recordHintShown(id: HintId): void {
  const { hints, set } = useSettings.getState()
  set({ hints: { ...hints, [id]: hintShown(hints[id], nightKey(new Date())) } })
}

/** They used the control: its hint never comes again (and goes, if it's up). */
export function markHintUsed(id: HintId): void {
  const { hints, set } = useSettings.getState()
  if (!hints[id]?.used) set({ hints: { ...hints, [id]: hintUsed(hints[id]) } })
  if (useHints.getState().active === id) useHints.getState().dismiss()
}

/** Makes a control one a hint can light: where it is, and what tapping it does. */
export function useHintTarget(id: HintId, ref: RefObject<ComponentRef<typeof View> | null>, onPress: () => void, enabled = true): void {
  const press = useRef(onPress)
  press.current = onPress
  useEffect(() => {
    if (!enabled) return
    return useHints.getState().register(id, { ref, onPress: () => press.current() })
  }, [id, ref, enabled])
}
