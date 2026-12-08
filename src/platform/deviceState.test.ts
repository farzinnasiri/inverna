import { describe, expect, it, vi } from 'vitest'

vi.mock('react-native', () => ({ Platform: { OS: 'web' } }))
vi.mock('expo', () => ({ requireOptionalNativeModule: () => null }))

const { easeScene, olderIPhone } = await import('./deviceState')

describe('easing the scene when the phone asks for less', () => {
  it('eases for Low Power Mode, a hot phone, and iPhone X to 11, and nothing else', () => {
    const calm = { lowPower: false, thermal: 'nominal' as const, model: 'iPhone17,3' }
    expect(easeScene(calm)).toBe(false)
    expect(easeScene({ ...calm, thermal: 'fair' })).toBe(false)
    expect(easeScene({ ...calm, lowPower: true })).toBe(true)
    expect(easeScene({ ...calm, thermal: 'serious' })).toBe(true)
    expect(easeScene({ ...calm, thermal: 'critical' })).toBe(true)
    expect(olderIPhone('iPhone10,3')).toBe(true) // X
    expect(olderIPhone('iPhone12,1')).toBe(true) // 11
    expect(olderIPhone('iPhone13,2')).toBe(false) // 12
    expect(olderIPhone('arm64')).toBe(false)
    expect(olderIPhone('')).toBe(false)
  })
})
