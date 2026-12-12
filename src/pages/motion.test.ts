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

describe('運ぶ絵の弾みと沈み（決まり「案内役」）', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('動きを減らす設定の時と、animate が無い時は、何もしない', async () => {
    const { carryBounce } = await import('./motion.ts')
    const element = { animate: vi.fn(() => ({})) } as unknown as Element
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) })
    expect(carryBounce(element, 700)).toBeNull()
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) })
    expect(carryBounce({} as Element, 700)).toBeNull()
    expect(carryBounce(null, 700)).toBeNull()
  })

  it('外の移動と同じ長さで、transform だけを動かす（幅・高さ・点滅になる物は入れない）', async () => {
    const { carryBounce } = await import('./motion.ts')
    const animate = vi.fn(() => ({}))
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) })
    carryBounce({ animate } as unknown as Element, 2000)
    const calls = animate.mock.calls as unknown as [Record<string, unknown>[], { duration: number }][]
    const [frames, timing] = calls[0]
    expect(timing.duration).toBe(2000)
    expect(frames.every((frame) => Object.keys(frame).every((key) => key === 'offset' || key === 'transform'))).toBe(true)
    // 上へ跳ぶのは 3 回以上、10px ほど。最後は元の大きさに戻る
    const ups = frames.filter((frame) => /translateY\(-(9|10)px\)/.test(String(frame.transform)))
    expect(ups.length).toBeGreaterThanOrEqual(3)
    expect(frames.at(-1)).toMatchObject({ offset: 1, transform: 'scale(1)' })
  })
})
