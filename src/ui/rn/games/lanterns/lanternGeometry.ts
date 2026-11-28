/**
 * How a Lanterns piece is drawn, as plain data (no Skia, so the web build can
 * work it out before Skia loads). Paths are in a 64-unit tile centred on
 * (0, 0), in the piece's own (unturned) frame.
 *
 * Light flows: it enters a piece through one pipe and runs out through the
 * others. So each piece is an `in` path (from the port the light enters by)
 * and `out` paths (from the centre to every other port); a bend is one arc
 * from port to port.
 */
import { portsOf } from '@/core/games/lanterns/engine'

const P = [
  [0, -32],
  [32, 0],
  [0, 32],
  [-32, 0],
] as const

export interface PiecePaths {
  /** Drawn first as the light arrives. */
  in: string
  /** Drawn from the centre once the light reaches it. */
  out: string[]
  /** A lantern at the centre: the end of a pipe. */
  lantern: boolean
}

function bend(a: number, b: number): string {
  const [x1, y1] = P[a]!
  const [x2, y2] = P[b]!
  if ((a + 2) % 4 === b) return `M ${x1} ${y1} L ${x2} ${y2}`
  const sweep = (a + 1) % 4 === b ? 0 : 1
  return `M ${x1} ${y1} A 32 32 0 0 ${sweep} ${x2} ${y2}`
}

const arm = (d: number, inward: boolean) =>
  inward ? `M ${P[d]![0]} ${P[d]![1]} L 0 0` : `M 0 0 L ${P[d]![0]} ${P[d]![1]}`

/** `enter`: the local port light comes in by (any port when dark: it only orders the drawing). */
export function piecePaths(base: number, enter: number): PiecePaths {
  const ports = portsOf(base)
  const from = ports.includes(enter) ? enter : ports[0]!
  if (ports.length === 1) return { in: arm(from, true), out: [], lantern: true }
  if (ports.length === 2) return { in: bend(from, ports.find((d) => d !== from)!), out: [], lantern: false }
  return { in: arm(from, true), out: ports.filter((d) => d !== from).map((d) => arm(d, false)), lantern: false }
}
