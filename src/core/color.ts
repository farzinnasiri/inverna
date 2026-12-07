import { clamp01 } from './math'

export interface Oklab {
  L: number
  a: number
  b: number
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').slice(0, 6)
  const n = parseInt(clean, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

export function rgbToHex(r: number, g: number, b: number): string {
  const byte = (v: number) => Math.round(clamp01(v) * 255).toString(16).padStart(2, '0')
  return `#${byte(r)}${byte(g)}${byte(b)}`
}

export function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

/** Alpha-composite `fg` over `bg` at `alpha` (0..1) into a solid hex colour. */
export function over(fg: string, bg: string, alpha: number): string {
  const [fr, fgG, fb] = hexToRgb(fg)
  const [br, bgG, bb] = hexToRgb(bg)
  return rgbToHex((fr * alpha + br * (1 - alpha)) / 255, (fgG * alpha + bgG * (1 - alpha)) / 255, (fb * alpha + bb * (1 - alpha)) / 255)
}

export function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

export function linearToSrgb(c: number): number {
  const x = clamp01(c)
  return x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055
}

export function linearSrgbToOklab(r: number, g: number, b: number): Oklab {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return {
    L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  }
}

export function oklabToLinearSrgb(lab: Oklab): [number, number, number] {
  const l = (lab.L + 0.3963377774 * lab.a + 0.2158037573 * lab.b) ** 3
  const m = (lab.L - 0.1055613458 * lab.a - 0.0638541728 * lab.b) ** 3
  const s = (lab.L - 0.0894841775 * lab.a - 1.291485548 * lab.b) ** 3
  return [
    +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
}

export function hexToOklab(hex: string): Oklab {
  const [r, g, b] = hexToRgb(hex)
  return linearSrgbToOklab(srgbToLinear(r / 255), srgbToLinear(g / 255), srgbToLinear(b / 255))
}

export function oklabToHex(lab: Oklab): string {
  const [r, g, b] = oklabToLinearSrgb(lab)
  return rgbToHex(linearToSrgb(r), linearToSrgb(g), linearToSrgb(b))
}
