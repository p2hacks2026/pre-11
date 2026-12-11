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
    const link = part('a', 0, 0, 375, 400, 'カード全体')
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

  it('地図で後に出る物（上に重ねただけの、親でないボタン）は、囲む物にしない', () => {
    const cover = part('button', 0, 0, 375, 400, '重ねたボタン')
    expect(of([icon, cover], icon)).toBeNull()
  })
})
