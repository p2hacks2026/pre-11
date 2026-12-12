import { describe, expect, it } from 'vitest'
import { shownBangs } from './bang-count.ts'

describe('画面に出す「たしかに」の数（shownBangs）', () => {
  it('置いたばかり（/api/ の数 1）は 0。押した人が増えるごとに 1 ずつ増える', () => {
    expect(shownBangs(1)).toBe(0)
    expect(shownBangs(2)).toBe(1)
    expect(shownBangs(3)).toBe(2)
  })

  it('0 より小さくしない（数が無い時も、0）', () => {
    expect(shownBangs(0)).toBe(0)
    expect(shownBangs(-1)).toBe(0)
    expect(shownBangs(undefined)).toBe(0)
  })
})
