/**
 * The Sounds tab's pages: six sounds to a page, pins first. Pure.
 *
 * Without pins the pages are exactly what they were (the order given already
 * comes page by page). Pins go to the front of the first page, in their own
 * order, and everything else moves along to make room, so a pinned sound of
 * their own sits beside Inverna's instead of alone on a page at the end.
 */

export const SOUND_PAGE_SIZE = 6
/** Fewer than a page, so the first page always shows some of Inverna's sounds too. */
export const SOUND_PIN_LIMIT = 4

/** The pins that count: ones still in the list (a deleted sound's pin is ignored), in order, up to the limit. */
export function livePins(ids: readonly string[], pinned: readonly string[]): string[] {
  const here = new Set(ids)
  return [...new Set(pinned)].filter((id) => here.has(id)).slice(0, SOUND_PIN_LIMIT)
}

export function soundPages<T extends { id: string }>(items: readonly T[], pinned: readonly string[]): T[][] {
  const pins = livePins(
    items.map((it) => it.id),
    pinned,
  )
  const byId = new Map(items.map((it) => [it.id, it]))
  const order = [...pins.map((id) => byId.get(id)!), ...items.filter((it) => !pins.includes(it.id))]
  const pages: T[][] = []
  for (let i = 0; i < order.length; i += SOUND_PAGE_SIZE) pages.push(order.slice(i, i + SOUND_PAGE_SIZE))
  return pages
}
