/**
 * One look for every game: light on ink.
 *
 * A board sits on black. A piece is a stone of colour you can see into: a
 * see-through tint of its colour with a thin line of the same colour round
 * its edge. No gradients, no shine, no bevels, no marks in the middle; depth
 * comes from brightness alone. Light is what happens: a piece in your hand is
 * a little brighter, and a clear, a merge or a hit lights up for a moment and
 * goes out. Colours come from the night-warmed tokens (`useTokenColors`), so
 * every game warms with the night light.
 *
 * Widths here are screen points. A game drawing in its own viewBox divides by
 * its scale (`inUnits`), so lines are the same thickness in every game.
 */
import { hexToRgb } from '@/design/tokens'

/** Line weights, in points. */
export const LINE = {
  /** Grid lines, court markings, empty slots, ghosts. */
  structure: 0.75,
  /** The edge of a piece. */
  form: 1.25,
  /** Something lighting up. */
  energy: 1.75,
} as const

/** How strongly structure lines show. */
export const STRUCTURE_OPACITY = 0.22

/**
 * A stone at rest, in your hand, or lighting up. Tints are strong enough to
 * match colours at a glance (Settle, Cascade), and never opaque.
 */
export type StoneState = 'rest' | 'active' | 'lit'

export interface StoneLook {
  fill: string
  fillOpacity: number
  stroke: string
  strokeOpacity: number
}

const TINT: Record<StoneState, number> = { rest: 0.42, active: 0.58, lit: 0.66 }
const EDGE: Record<StoneState, number> = { rest: 0.78, active: 1, lit: 1 }

/** How to draw a stone of `color`. Lit stones take `light` (the warm ink) for their edge. */
export function stoneLook(color: string, state: StoneState = 'rest', light?: string): StoneLook {
  return {
    fill: color,
    fillOpacity: TINT[state],
    stroke: state === 'lit' && light ? light : color,
    strokeOpacity: EDGE[state],
  }
}

/** A stone for a plain view (no SVG): its tint and edge as colours with alpha. */
export function stoneView(look: StoneLook): { backgroundColor: string; borderColor: string } {
  return { backgroundColor: withAlpha(look.fill, look.fillOpacity), borderColor: withAlpha(look.stroke, look.strokeOpacity) }
}

function withAlpha(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex).map((v) => Math.round(v * 255))
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

/** Points to a viewBox's units, for a board drawn at `scale` points per unit. */
export function inUnits(points: number, scale: number): number {
  return scale > 0 ? points / scale : points
}
