import { describe, expect, it } from 'vitest'
import type { Line } from './review-lines.ts'
import { afterDraw, afterPlacedPending, noPending, scrollToShow, sketchSide, undoPending, type Pending } from './review-sketch.ts'

// 決まり「ミニスペース」
const line = (x: number): Line => ({ color: '#e53935', width: 2, points: [[x, 20], [x + 4, 30]] })
const finish = (pending: Pending, where: 'screen' | 'sketch', added: Line): Pending =>
  afterDraw(pending, where, { lines: [...pending[where].lines, added], stroke: null })

describe('ミニスペース', () => {
  it('画面の上に線が無い時は、出ない。1本描くと、その線の位置で出る側が決まる（AT-1・AT-2）', () => {
    expect(sketchSide(noPending.screen)).toBeNull()
    expect(sketchSide(finish(noPending, 'screen', line(85)).screen)).toBe('right')
    expect(sketchSide(finish(noPending, 'screen', line(45)).screen)).toBe('left')
    expect(sketchSide(finish(noPending, 'screen', line(3)).screen)).toBe('left')
  })

  it('1本目をなぞっている間は、まだ出ない', () => {
    expect(sketchSide({ lines: [], stroke: { pointerId: 1, captured: true, line: line(85) } })).toBeNull()
  })

  it('後から別の所に描いても、出る側は変わらない（置くまで同じ）', () => {
    const pending = finish(finish(noPending, 'screen', line(85)), 'screen', line(5))
    expect(sketchSide(pending.screen)).toBe('right')
  })

  it('「1つ戻す」は、画面の線とミニスペースの絵のうち、最後に描いた1本を消す', () => {
    const a = line(10)
    const s = line(50)
    const b = line(20)
    let pending = finish(finish(finish(noPending, 'screen', a), 'sketch', s), 'screen', b)
    pending = undoPending(pending)
    expect(pending.screen.lines).toEqual([a])
    expect(pending.sketch.lines).toEqual([s])
    pending = undoPending(pending)
    expect(pending.screen.lines).toEqual([a])
    expect(pending.sketch.lines).toEqual([])
  })

  it('画面の線が全部消えると、ミニスペースの絵も消える（AT-6）', () => {
    const a = line(10)
    const s = line(50)
    // 画面の線 → 絵 → 絵 の順に描き、絵を残したまま、画面の線だけ消す事は無い（順に消す）。画面の線を最後に消した時、絵は無い
    let pending = finish(finish(noPending, 'screen', a), 'sketch', s)
    pending = undoPending(undoPending(pending))
    expect(pending).toMatchObject({ screen: { lines: [] }, sketch: { lines: [] }, order: [] })
    expect(sketchSide(pending.screen)).toBeNull()
  })

  it('何も描いていない時の「1つ戻す」は、何も変えない', () => {
    expect(undoPending(noPending)).toBe(noPending)
  })

  it('置けた時は、送った線と絵だけを除く。送っている間に描いた物は残る', () => {
    const a = line(10)
    const s = line(50)
    const later = line(30)
    const pending = finish(finish(finish(noPending, 'screen', a), 'sketch', s), 'screen', later)
    const after = afterPlacedPending(pending, { lines: [a], sketch: [s], word: '' })
    expect(after.screen.lines).toEqual([later])
    expect(after.sketch.lines).toEqual([])
    expect(after.order).toEqual([later])
  })

  it('全部送った時は、何も残らない（ミニスペースも消える）', () => {
    const a = line(10)
    const s = line(50)
    const pending = finish(finish(noPending, 'screen', a), 'sketch', s)
    const after = afterPlacedPending(pending, { lines: [a], sketch: [s], word: '' })
    expect(after).toMatchObject({ screen: { lines: [] }, sketch: { lines: [] }, order: [] })
  })

  it('なぞっている途中は、描いた順に足さない', () => {
    const pending = afterDraw(noPending, 'sketch', { lines: [], stroke: { pointerId: 1, captured: true, line: line(10) } })
    expect(pending.order).toEqual([])
  })
})

describe('ミニスペースを見せるために、面を送る量（scrollToShow）', () => {
  const view = { left: 0, right: 375 }
  it('もう見えている時は、送らない（PC の幅）', () => {
    expect(scrollToShow({ left: 0, right: 1280 }, { left: 900, right: 1236 })).toBe(0)
    expect(scrollToShow(view, { left: 0, right: 375 })).toBe(0)
  })

  it('左の外にある時は、左へ送り、余白を付けて見せる', () => {
    expect(scrollToShow(view, { left: -172, right: 0 })).toBe(-180)
  })

  it('右の外にはみ出している時は、右へ送る', () => {
    expect(scrollToShow(view, { left: 359, right: 515 })).toBe(148)
  })

  it('見えている範囲より広い時は、左の端を合わせる', () => {
    expect(scrollToShow(view, { left: 200, right: 700 })).toBe(192)
  })
})
