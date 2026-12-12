import { describe, expect, it } from 'vitest'
import { switchInCardsPlace } from './use-cards-beside.ts'

// 「ぜんぶ開く」「ぜんぶしまう」の置き場所（決まり「気づきのカード」）
describe('「ぜんぶ開く」「ぜんぶしまう」の置き場所（switchInCardsPlace）', () => {
  it('幅が広く、カードの場所が出ている時は、カードの場所の上の端', () => {
    expect(switchInCardsPlace(true, false, 2)).toBe(true)
  })

  it('カードの場所が出ていない時（開いたカードが無い）は、画面の枠の上', () => {
    expect(switchInCardsPlace(true, true, 2)).toBe(false)
  })

  it('幅が狭い時は、画面の枠の上', () => {
    expect(switchInCardsPlace(false, false, 2)).toBe(false)
  })

  it('解決していない気づきが無い時は、どこにも出ない（枠の上でも、カードの場所でも）', () => {
    expect(switchInCardsPlace(true, false, 0)).toBe(false)
  })
})
