import { describe, expect, it } from 'vitest'
import { type Line, addPoint, isLine, pointsAttr, toPoint } from './review-lines.ts'

const box = { left: 100, top: 50, width: 400, height: 200 }
const line = (points: Line['points']): Line => ({ color: '#e53935', width: 2, points })

describe('線の点（決まり「線の描き方」）', () => {
  it('指の位置を、版の画面の左上からの割合（%）に直す', () => {
    expect(toPoint(100, 50, box)).toEqual([0, 0])
    expect(toPoint(300, 150, box)).toEqual([50, 50])
    expect(toPoint(500, 250, box)).toEqual([100, 100])
  })

  it('画面の大きさが変わっても、同じ所は、同じ割合になる（広げた時も、別の端末でも）', () => {
    const twice = { left: -200, top: -100, width: 800, height: 400 }
    expect(toPoint(200, 100, box)).toEqual([25, 25])
    expect(toPoint(0, 0, twice)).toEqual([25, 25])
  })

  it('画面の外へ出た時は、端に寄せる', () => {
    expect(toPoint(0, 0, box)).toEqual([0, 0])
    expect(toPoint(9999, 9999, box)).toEqual([100, 100])
  })

  it('割合は、小数2けたまで', () => {
    expect(toPoint(101, 51, { left: 0, top: 0, width: 300, height: 300 })).toEqual([33.67, 17])
  })

  it('大きさが無い画面では、左上にする（0 で割らない）', () => {
    expect(toPoint(10, 10, { left: 0, top: 0, width: 0, height: 0 })).toEqual([0, 0])
  })
})

describe('線', () => {
  it('点を足すと、新しい線になる。元の線は変わらない', () => {
    const before = line([[1, 1]])
    const after = addPoint(before, [2, 3])
    expect(after.points).toEqual([[1, 1], [2, 3]])
    expect(before.points).toEqual([[1, 1]])
    expect(after.color).toBe('#e53935')
    expect(after.width).toBe(2)
  })

  it('直前と同じ点は、足さない', () => {
    const before = line([[1, 1]])
    expect(addPoint(before, [1, 1])).toBe(before)
  })

  it('押しただけ（点が1つ）は、線にしない。なぞった物（点が2つ以上）は、線', () => {
    expect(isLine(line([]))).toBe(false)
    expect(isLine(line([[1, 1]]))).toBe(false)
    expect(isLine(line([[1, 1], [2, 2]]))).toBe(true)
  })

  it('SVG に入れる形にする', () => {
    expect(pointsAttr([[1, 2], [3.5, 4.25]])).toBe('1,2 3.5,4.25')
    expect(pointsAttr([])).toBe('')
  })
})
