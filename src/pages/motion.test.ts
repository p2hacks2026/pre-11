import { afterEach, describe, expect, it, vi } from 'vitest'
import { reducedMotion } from './motion.ts'

describe('動きを減らす設定（決まり「案内役」）', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('端末が reduce と答える時だけ、真', () => {
    vi.stubGlobal('window', { matchMedia: (query: string) => ({ matches: query === '(prefers-reduced-motion: reduce)' }) })
    expect(reducedMotion()).toBe(true)
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) })
    expect(reducedMotion()).toBe(false)
  })

  it('window が無い・matchMedia が無い時は、動かす側（偽）', () => {
    expect(reducedMotion()).toBe(false)
    vi.stubGlobal('window', {})
    expect(reducedMotion()).toBe(false)
  })
})
