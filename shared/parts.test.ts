import { describe, expect, it } from 'vitest'
import type { Layout, Part } from './layout.ts'
import { enclosingPart } from './parts.ts'

// 決まり「AI に渡す」の、部品を囲む押せる部品

const part = (tag: string, x: number, y: number, w: number, h: number, text = ''): Part => ({ tag, text, x, y, w, h })
const of = (parts: Part[], inner: Part) => enclosingPart({ width: 375, height: 800, parts } satisfies Layout, inner)

const icon = part('svg', 120, 112, 24, 24)
const button = part('button', 100, 100, 160, 48, '気づきを追加')

describe('部品を囲む、押せる部品', () => {
  it('ボタンの中の絵と文字は、そのボタン', () => {
    const label = part('span', 150, 112, 90, 24, '気づきを追加')
    expect(of([button, icon, label], icon)).toBe(button)
    expect(of([button, icon, label], label)).toBe(button)
  })

  it('いくつも囲む時は、いちばん小さい物。押せない部品は数えない', () => {
    const link = part('a', 0, 0, 375, 400, 'カード全体の行')
    const row = part('div', 110, 105, 60, 40, '行')
    expect(of([link, button, row, icon], icon)).toBe(button)
    expect(of([link, row, icon], icon)).toBe(link)
  })

  it('結び付いた部品そのものが押せる時と、囲む物が無い時は null', () => {
    const link = part('a', 0, 0, 375, 400, '外のリンク')
    expect(of([link, button], button)).toBeNull()
    const heading = part('h1', 24, 20, 200, 40, '見出し')
    expect(of([heading, button, icon], heading)).toBeNull()
    // はみ出している物は、囲んでいない（1px までは、丸めとして許す）
    expect(of([button, part('img', 250, 100, 40, 40)], part('img', 250, 100, 40, 40))).toBeNull()
    expect(of([button, part('img', 99.2, 100, 40, 40)], part('img', 99.2, 100, 40, 40))).toBe(button)
  })

  it('先に出て四角が含んでも、中の文字を含まない物（上に重なった、別の知らせなど）は、囲む物にしない', () => {
    const card = part('a', 0, 100, 375, 200, '商品の名前 120円')
    const toast = part('div', 20, 150, 200, 40, '保存しました')
    expect(of([card, toast], toast)).toBeNull()
    // 親の文字は、子の要素をはさんでも、順に含む
    const whole = part('button', 0, 100, 375, 200, 'あと 3 件を見る')
    const own = part('div', 20, 150, 200, 40, 'あと 件を見る')
    expect(of([whole, own], own)).toBe(whole)
    // 入力の欄の上に重ねた絵（虫眼鏡など）は、その欄。画像の代わりの文は、ボタンの文字に入らなくてよい
    const field = part('input', 0, 0, 300, 40, '検索')
    const glass = part('svg', 8, 8, 24, 24)
    expect(of([field, glass], glass)).toBe(field)
    const close = part('button', 0, 0, 48, 48)
    const cross = part('img', 12, 12, 24, 24, '閉じる')
    expect(of([close, cross], cross)).toBe(close)
  })

  it('地図で後に出る物（上に重ねただけの、親でないボタン）は、囲む物にしない', () => {
    const cover = part('button', 0, 0, 375, 400, '重ねたボタン')
    expect(of([icon, cover], icon)).toBeNull()
  })
})
