import { renderToString } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { BUBBLE_MS, CITY_CARRY_MS, CITY_HOLD_MS, PLACE_CARRY_MS, SPARKLE_MS } from './motion.ts'
import SolveCheer, { starStyles } from './SolveCheer.tsx'

// 決まり「案内役」「夜の街」: ゆっくり運ぶ長さと、解決した時のお祝い

describe('運ぶ動きと、お祝いの長さ', () => {
  it('置く時は 1 秒以上、夜の街へは 2 秒以上、着いた後は 0.5 秒ほど留まる', () => {
    expect(PLACE_CARRY_MS).toBeGreaterThanOrEqual(1000)
    expect(CITY_CARRY_MS).toBeGreaterThanOrEqual(2000)
    expect(CITY_HOLD_MS).toBe(500)
  })

  it('きらきらは 2 秒、吹き出しは 3 秒（きらきらの方が先に消える）', () => {
    expect(SPARKLE_MS).toBe(2000)
    expect(BUBBLE_MS).toBe(3000)
  })
})

describe('お祝いの吹き出し', () => {
  it('くらめちゃんの顔と、「おめでとう！ 明かりが灯ったよ」が、読み上げにも伝わる形（role="status"）で出る', () => {
    const html = renderToString(<SolveCheer numbers={[1, 2]} onEnd={() => {}} />)
    expect(html).toMatch(/data-part="cheer-bubble"[^>]*role="status"|role="status"[^>]*data-part="cheer-bubble"/)
    expect(html).toContain('おめでとう！ 明かりが灯ったよ')
    expect(html).toContain('<img')
  })

  it('動きを減らす設定の時も、吹き出しは出る（きらきらは、窓を測ってから出す物で、設定の時は測らない。画面で確かめた）', () => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) })
    try {
      const html = renderToString(<SolveCheer numbers={[1]} onEnd={() => {}} />)
      expect(html).toContain('data-part="cheer-bubble"')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('窓1つの周りの星は 6〜8 個で、向きがばらける', () => {
    for (const number of [1, 2, 3, 10]) {
      const stars = starStyles(number)
      expect(stars.length).toBeGreaterThanOrEqual(6)
      expect(stars.length).toBeLessThanOrEqual(8)
      expect(new Set(stars.map((star) => `${(star as Record<string, string>)['--dx']},${(star as Record<string, string>)['--dy']}`)).size).toBe(stars.length)
    }
  })
})
