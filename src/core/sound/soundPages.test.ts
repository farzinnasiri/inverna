import { describe, expect, it } from 'vitest'
import { livePins, SOUND_PIN_LIMIT, soundPages } from './soundPages'

const items = (n: number, prefix = 'p') => Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i}` }))
const ids = (pages: { id: string }[][]) => pages.map((pg) => pg.map((it) => it.id))

describe('sound pages', () => {
  it('without pins, six to a page in the order given', () => {
    const all = [...items(12), ...items(1, 'mine')]
    expect(ids(soundPages(all, []))).toEqual([
      ['p0', 'p1', 'p2', 'p3', 'p4', 'p5'],
      ['p6', 'p7', 'p8', 'p9', 'p10', 'p11'],
      ['mine0'],
    ])
  })

  // The onboarding sound: first on the first page, with Inverna's sounds beside it, not alone on a third page.
  it('puts a pin first and moves the rest along', () => {
    const all = [...items(12), ...items(1, 'mine')]
    const pages = ids(soundPages(all, ['mine0']))
    expect(pages[0]).toEqual(['mine0', 'p0', 'p1', 'p2', 'p3', 'p4'])
    expect(pages).toHaveLength(3)
    expect(pages.flat()).toHaveLength(13)
  })

  it('ignores pins that are gone, repeated, or past the limit', () => {
    const all = items(12)
    expect(livePins(all.map((it) => it.id), ['gone', 'p3', 'p3', 'p1'])).toEqual(['p3', 'p1'])
    const many = all.map((it) => it.id).reverse()
    expect(livePins(all.map((it) => it.id), many)).toHaveLength(SOUND_PIN_LIMIT)
    expect(SOUND_PIN_LIMIT).toBeLessThan(6)
  })
})
