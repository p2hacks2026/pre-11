import { describe, expect, it } from 'vitest'
import { guideShowMs, showsGuide } from './detail-guide.ts'

describe('決まり「案内役」（showsGuide）', () => {
  it('消えていた明かりが点いた時は、案内役を出す', () => {
    expect(showsGuide(false, true)).toBe(true)
  })

  it('明かりを消した時は、出さない', () => {
    expect(showsGuide(true, false)).toBe(false)
  })

  it('明かりが変わらなかった時も、出さない', () => {
    expect(showsGuide(false, false)).toBe(false)
    expect(showsGuide(true, true)).toBe(false)
  })

  it('出ている時間は、3秒', () => {
    expect(guideShowMs).toBe(3000)
  })
})
