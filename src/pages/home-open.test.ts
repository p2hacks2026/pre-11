import { describe, expect, it } from 'vitest'
import { afterFind, beforeOpen } from './home-open.ts'

describe('「途中の場を開く」を押した時（決まり「途中の場を開く」）', () => {
  it('合言葉の形（英数字8文字）の時は、そろえた形で探す', () => {
    expect(beforeOpen('ab12cd34')).toEqual({ do: 'find', password: 'ab12cd34' })
    expect(beforeOpen('  AB12CD34 ')).toEqual({ do: 'find', password: 'ab12cd34' })
  })

  it('空や、合言葉の形でない物は、探さずに「その合言葉の場は、ありません」と出す', () => {
    for (const input of ['', '   ', 'abc', 'ab12cd345', 'あいうえおかきく']) {
      expect(beforeOpen(input), input).toEqual({ do: 'show', message: 'その合言葉の場は、ありません' })
    }
  })

  it('場が見つかった時は、その場のレビューの場へ。無い時は、進まずに「その合言葉の場は、ありません」と出す', () => {
    expect(afterFind('abc123')).toEqual({ do: 'go', to: '/review/abc123' })
    expect(afterFind(null)).toEqual({ do: 'show', message: 'その合言葉の場は、ありません' })
  })
})
