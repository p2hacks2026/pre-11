import { describe, expect, it } from 'vitest'
import { type DrawEvent, type Drawing, draw, noDrawing } from './review-lines.ts'
import { afterPlaced } from './review-notices.ts'
import { undoLast } from './review-undo.ts'

const pen = { color: '#e53935', width: 2 }
// 押して、なぞって、離す（線を1本描く）
const drawLine = (state: Drawing, from: [number, number], to: [number, number]): Drawing =>
  (
    [
      { type: 'down', pointerId: 1, point: from, pen, canDraw: true, mainButton: true, onMark: false },
      { type: 'move', pointerId: 1, point: to },
      { type: 'up', pointerId: 1, point: to },
    ] satisfies DrawEvent[]
  ).reduce(draw, state)

describe('決まり「描き直し」（undoLast）', () => {
  it('線を2本描いて「1つ戻す」を押すと、後に描いた1本だけが消える', () => {
    const two = drawLine(drawLine(noDrawing, [10, 10], [20, 20]), [30, 30], [40, 40])
    const undone = undoLast(two)
    expect(undone.lines).toEqual([two.lines[0]])
  })

  it('続けて押すと、1本ずつ消える。線が無い時は、何も変わらない', () => {
    const two = drawLine(drawLine(noDrawing, [10, 10], [20, 20]), [30, 30], [40, 40])
    const none = undoLast(undoLast(two))
    expect(none.lines).toEqual([])
    expect(undoLast(none)).toBe(none)
  })

  it('気づきを置いた後に押しても、置いた気づきの線は消えない（置いた線は、置く前の線から除かれている）', () => {
    const drawn = drawLine(noDrawing, [10, 10], [20, 20])
    const placedLines = drawn.lines
    const afterPlace = afterPlaced(drawn, placedLines)
    expect(afterPlace.lines).toEqual([])
    expect(undoLast(afterPlace)).toBe(afterPlace)
    // 置いた気づきの線は、手を付けずに残る
    expect(placedLines).toHaveLength(1)
  })

  it('なぞっている途中の線は、そのまま', () => {
    const drawn = drawLine(noDrawing, [10, 10], [20, 20])
    const drawing = draw(drawn, { type: 'down', pointerId: 2, point: [50, 50], pen, canDraw: true, mainButton: true, onMark: false })
    const undone = undoLast(drawing)
    expect(undone.lines).toEqual([])
    expect(undone.stroke).toBe(drawing.stroke)
  })
})
