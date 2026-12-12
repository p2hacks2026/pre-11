/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { STAR_COUNT, shootingStars } from './shooting-stars.ts'

// 見た目の CSS を、文字として読む
const css = readFileSync(new URL('./shooting-stars.css', import.meta.url), 'utf8')

describe('流れ星', () => {
  const stars = shootingStars()

  it('決まった数が、いつも同じ並びで出る', () => {
    expect(stars).toHaveLength(STAR_COUNT)
    expect(shootingStars()).toEqual(stars)
  })

  it('速さ（約 4〜15 秒）・長さ・濃さが、1つずつ違う', () => {
    for (const star of stars) {
      expect(star.seconds).toBeGreaterThanOrEqual(4)
      expect(star.seconds).toBeLessThanOrEqual(15)
      expect(star.opacity).toBeGreaterThan(0.4)
      expect(star.opacity).toBeLessThanOrEqual(0.9)
    }
    for (const key of ['seconds', 'length', 'opacity'] as const) expect(new Set(stars.map((star) => star[key])).size).toBe(stars.length)
  })

  it('動きを減らす設定では止まる。点滅する動き（steps）は使わない', () => {
    expect(css).toMatch(/prefers-reduced-motion: reduce\)[\s\S]*animation: none/)
    expect(css).not.toContain('steps(')
    expect(css).toContain('pointer-events: none')
  })
})
