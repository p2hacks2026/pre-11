import { describe, expect, it } from 'vitest'
import { type DrawEvent, type Drawing, type Pen, draw, noDrawing } from './review-lines.ts'
import { firstPen, penColors, penWidths, withColor, withWidth } from './review-pen.ts'

// 押して、なぞって、離す（線を1本描く）
const drawLine = (state: Drawing, pen: Pen, from: [number, number], to: [number, number]): Drawing =>
  (
    [
      { type: 'down', pointerId: 1, point: from, pen, canDraw: true, mainButton: true, onMark: false },
      { type: 'move', pointerId: 1, point: to },
      { type: 'up', pointerId: 1, point: to },
    ] satisfies DrawEvent[]
  ).reduce(draw, state)

const red = penColors[0].color
const blue = penColors[4].color

describe('決まり「ペン」', () => {
  it('線の色は6つ、太さは3つから選べる', () => {
    expect(penColors).toHaveLength(6)
    expect(new Set(penColors.map((choice) => choice.color)).size).toBe(6)
    expect(penWidths).toHaveLength(3)
    expect(new Set(penWidths.map((choice) => choice.width)).size).toBe(3)
    expect(firstPen).toEqual({ color: red, width: 2 })
  })

  it('色を変えると、太さはそのままで、色だけが変わる', () => {
    expect(withColor(firstPen, blue)).toEqual({ color: blue, width: 2 })
  })

  it('太さを変えると、色はそのままで、太さだけが変わる', () => {
    expect(withWidth(firstPen, 10)).toEqual({ color: red, width: 10 })
  })

  it('6つと3つに無い色と太さは、受け付けない', () => {
    expect(withColor(firstPen, '#123456')).toBe(firstPen)
    expect(withWidth(firstPen, 7)).toBe(firstPen)
  })

  it('色を変えてから線を描くと、新しい線だけがその色で出て、前の線の色は変わらない', () => {
    const first = drawLine(noDrawing, firstPen, [10, 10], [20, 20])
    const both = drawLine(first, withColor(firstPen, blue), [30, 30], [40, 40])
    expect(both.lines.map((line) => line.color)).toEqual([red, blue])
  })

  it('太さを変えてから線を描くと、新しい線だけがその太さで出る', () => {
    const first = drawLine(noDrawing, firstPen, [10, 10], [20, 20])
    const both = drawLine(first, withWidth(firstPen, 10), [30, 30], [40, 40])
    expect(both.lines.map((line) => line.width)).toEqual([2, 10])
  })

  it('線を描いてから太さを変えても、前に描いた線の太さは、変わらない', () => {
    const pen = { ...firstPen }
    const first = drawLine(noDrawing, pen, [10, 10], [20, 20])
    // ペンを変える（新しいペンを作る）。描いた線は、描いた時のペンの写しを持つ
    const changed = withWidth(pen, 10)
    expect(changed).not.toBe(pen)
    expect(first.lines[0].width).toBe(2)
  })
})
