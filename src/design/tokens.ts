/**
 * Inverna v3 — "Watchmaker Ink & Brass" design tokens.
 *
 * Pure TypeScript (no DOM imports) so React Native / Expo reuses this file
 * directly. Warmth is a token transform in OKLab, never an overlay:
 * black stays #000000 at every light setting.
 */
import { hexToOklab, hexToRgb as hexToByteRgb, oklabToHex, rgbToHex as rgbToLowerHex } from '@/core/color'
import { clamp01 } from '@/core/math'

export const color = {
  bg: '#000000',
  surface1: '#0C0D10',
  surface2: '#14161A',
  surface3: '#1E2127',
  line: 'rgba(220, 226, 235, 0.08)',
  lineStrong: 'rgba(220, 226, 235, 0.15)',

  ink: '#E2E6EC',
  ink2: '#A8B0BC',
  ink3: '#808896',
  ink4: '#545B68',

  accent: '#C2A15F',
  accentInk: '#12100B',
  accentDim: '#7A673D',
  accentWash: 'rgba(194, 161, 95, 0.14)',
} as const

/**
 * Seven architectural nocturnal tones — Watchmaker Ink & Brass.
 * Rich, crisp, zero concealer-beige / makeup blush, glare-capped for OLED.
 */
export const pieces = {
  clay: '#446582',      // Deep Navy Slate
  ochre: '#BE9A56',     // Antique Brass
  straw: '#4E7C69',     // Pine Verdigris
  sage: '#9A4C53',      // Oxblood
  rosewood: '#67608C',  // Smoky Indigo
  stone: '#767E8A',     // Titanium Pewter
  bone: '#A6AEBA',      // Glare-capped Moon Silver
} as const

export type PieceStone = keyof typeof pieces

/** Maps logical game piece keys onto the 7 Watchmaker tones. */
export const legacyPieceMap = {
  ember: 'clay',
  saffron: 'ochre',
  honey: 'straw',
  moss: 'sage',
  clay: 'rosewood',
  rose: 'stone',
  sand: 'bone',
} as const satisfies Record<string, PieceStone>

/** Warm twins at warmth = 1 (noticeably warmer candlelight palette, zero blue glare). */
const warmInkTargets = {
  ink: '#E6CEA8',
  ink2: '#B09978',
  ink3: '#86745B',
  ink4: '#594D3D',
  accent: '#C99546',
  accentDim: '#805E2D',
} as const

const WARM_AMBER_TARGET = '#BA8D4B'

export const radius = { xs: 6, sm: 10, md: 14, lg: 20, xl: 28, pill: 999 } as const

/* --- Pure-TS OKLab warmth interpolation --------------------------------- */

export function hexToRgb(hex: string): [number, number, number] {
  const [r, g, b] = hexToByteRgb(hex)
  return [r / 255, g / 255, b / 255]
}

export function rgbToHex(r: number, g: number, b: number): string {
  return rgbToLowerHex(r, g, b).toUpperCase()
}

/** Perceptual OKLab lerp between two #RRGGBB colours. */
export function lerpHexOklab(fromHex: string, toHex: string, t: number, lightnessScale = 1): string {
  const u = clamp01(t)
  if (u <= 0 && lightnessScale === 1) return fromHex
  const a = hexToOklab(fromHex)
  const b = hexToOklab(toHex)
  return oklabToHex({
    L: (a.L + (b.L - a.L) * u) * lightnessScale,
    a: a.a + (b.a - a.a) * u,
    b: a.b + (b.b - a.b) * u,
  }).toUpperCase()
}

export interface ResolvedTokens {
  warmth: number
  color: { -readonly [K in keyof typeof color]: string }
  pieces: { -readonly [K in keyof typeof pieces]: string }
}

/**
 * Pure colour resolution for a given warmth (0..1).
 * `bg` and `surface*` never change, so OLED black stays #000000.
 */
export function resolveTokens(warmth = 0): ResolvedTokens {
  const w = clamp01(warmth)
  const resolvedColor: { -readonly [K in keyof typeof color]: string } = {
    ...color,
    ink: lerpHexOklab(color.ink, warmInkTargets.ink, w),
    ink2: lerpHexOklab(color.ink2, warmInkTargets.ink2, w),
    ink3: lerpHexOklab(color.ink3, warmInkTargets.ink3, w),
    ink4: lerpHexOklab(color.ink4, warmInkTargets.ink4, w),
    accent: lerpHexOklab(color.accent, warmInkTargets.accent, w),
    accentDim: lerpHexOklab(color.accentDim, warmInkTargets.accentDim, w),
  }

  const resolvedPieces = {} as { -readonly [K in keyof typeof pieces]: string }
  const lScale = 1 - 0.1 * w
  for (const key of Object.keys(pieces) as PieceStone[]) {
    resolvedPieces[key] = lerpHexOklab(pieces[key], WARM_AMBER_TARGET, 0.22 * w, lScale)
  }

  return { warmth: w, color: resolvedColor, pieces: resolvedPieces }
}

/* --- Reactive token state (used by canvas renderers via useTokenColors) -- */

let currentResolved: ResolvedTokens = resolveTokens(0)
let lastStep = -1
const listeners = new Set<() => void>()

export function getResolvedTokens(): ResolvedTokens {
  return currentResolved
}

export function subscribeTokens(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function applyTokens(opts?: { warmth?: number; force?: boolean }): void {
  const w = clamp01(opts?.warmth ?? 0)
  const step = Math.round(w * 50)
  const force = opts?.force ?? lastStep === -1
  if (!force && step === lastStep) return
  lastStep = step

  currentResolved = resolveTokens(step / 50)
  for (const fn of listeners) fn()
}
