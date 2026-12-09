import { describe, expect, it } from 'vitest'
import { type DrawEvent, type Drawing, type Line, type Point, addPoint, canDrawOn, draw, isLine, noDrawing, pointsAttr, toPoint } from './review-lines.ts'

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

// なぞった時に、線がどうなるか（決まり「線の描き方」）。
// 画面の部品（ReviewPage.tsx）は、起きた事を draw に渡すだけ。判断は、ここで確かめる。
describe('なぞった時の線（決まり「線の描き方」）', () => {
  const pen = { color: '#1e88e5', width: 5 }
  const down = (over: Partial<Extract<DrawEvent, { type: 'down' }>> = {}): DrawEvent => ({
    type: 'down',
    pointerId: 1,
    point: [10, 10],
    pen,
    canDraw: true,
    mainButton: true,
    onMark: false,
    ...over,
  })
  const move = (point: Point, pointerId = 1): DrawEvent => ({ type: 'move', pointerId, point })
  const up = (point: Point, pointerId = 1): DrawEvent => ({ type: 'up', pointerId, point })
  const leave = (point: Point, pointerId = 1): DrawEvent => ({ type: 'leave', pointerId, point })
  const cancel = (pointerId = 1): DrawEvent => ({ type: 'cancel', pointerId })
  const run = (events: DrawEvent[], from: Drawing = noDrawing) => events.reduce(draw, from)

  it('押して、なぞって、離すと、線が1本残る。色と太さは、押した時のペンの物', () => {
    const state = run([down(), move([20, 20]), move([30, 25]), up([30, 25])])
    expect(state).toEqual({ lines: [{ color: '#1e88e5', width: 5, points: [[10, 10], [20, 20], [30, 25]] }], stroke: null })
  })

  it('離した所までが、線になる', () => {
    const state = run([down(), move([20, 20]), up([40, 40])])
    expect(state.lines[0].points).toEqual([[10, 10], [20, 20], [40, 40]])
  })

  it('なぞらずに、押して離しただけの物は、線にしない', () => {
    expect(run([down(), up([10, 10])])).toEqual({ lines: [], stroke: null })
  })

  it('なぞっている間は、途中の線として持ち、描き終えた線には入れない', () => {
    const state = run([down(), move([20, 20])])
    expect(state.lines).toEqual([])
    expect(state.stroke?.line.points).toEqual([[10, 10], [20, 20]])
  })

  it('2本の指で広げ始めた時など、途中でやめさせられた線は、残さない。前に描いた線は、残る', () => {
    const first = run([down(), move([20, 20]), up([20, 20])])
    const state = run([down({ pointerId: 2, point: [50, 50] }), move([60, 60], 2), cancel(2)], first)
    expect(state.stroke).toBeNull()
    expect(state.lines).toEqual(first.lines)
  })

  it('「!」の印の上で押した時は、描き始めない', () => {
    expect(draw(noDrawing, down({ onMark: true }))).toBe(noDrawing)
  })

  it('描けない時（場を読んでいる間、画像が出る前）は、描き始めない', () => {
    expect(draw(noDrawing, down({ canDraw: false }))).toBe(noDrawing)
  })

  it('マウスの左のボタンのほかでは、描き始めない', () => {
    expect(draw(noDrawing, down({ mainButton: false }))).toBe(noDrawing)
  })

  it('1本ずつ描く。なぞっている間の、2本目の指は、線に関わらない', () => {
    const one = run([down(), move([20, 20])])
    for (const event of [down({ pointerId: 2, point: [80, 80] }), move([90, 90], 2), up([90, 90], 2), leave([90, 90], 2), cancel(2)]) {
      expect(draw(one, event), event.type).toBe(one)
    }
    expect(run([up([30, 30])], one).lines[0].points).toEqual([[10, 10], [20, 20], [30, 30]])
  })

  it('画面の外へ出ても、続きを受け取れている間は、線が続く', () => {
    const state = run([down(), move([20, 20]), leave([100, 20]), move([100, 60]), up([100, 60])])
    expect(state.lines[0].points).toEqual([[10, 10], [20, 20], [100, 60]])
  })

  it('続きを受け取れない時は、画面の外へ出た所で、線を終える', () => {
    const state = run([down(), { type: 'captureFailed', pointerId: 1 }, move([20, 20]), leave([100, 20])])
    expect(state).toEqual({ lines: [{ ...pen, points: [[10, 10], [20, 20], [100, 20]] }], stroke: null })
  })

  it('2本目の線は、前の線の後ろに足す。前の線は、作り直さない', () => {
    const first = run([down(), move([20, 20]), up([20, 20])])
    const second = run([down({ point: [50, 50], pen: { color: '#212121', width: 10 } }), move([60, 60]), up([60, 60])], first)
    expect(second.lines).toHaveLength(2)
    expect(second.lines[0]).toBe(first.lines[0])
    expect(second.lines[1]).toEqual({ color: '#212121', width: 10, points: [[50, 50], [60, 60]] })
  })

  it('同じ所でなぞった時と、何も描いていない時の動きは、状態を変えない', () => {
    const one = run([down()])
    expect(draw(one, move([10, 10]))).toBe(one)
    for (const event of [move([20, 20]), up([20, 20]), leave([20, 20]), cancel()]) {
      expect(draw(noDrawing, event), event.type).toBe(noDrawing)
    }
  })
})

describe('描けるか（決まり「線の描き方」）', () => {
  const url = '/api/places/abc123/versions/1/file'

  it('場を読んでいる間は、描けない', () => {
    expect(canDrawOn(true, undefined, '')).toBe(false)
    expect(canDrawOn(true, url, url)).toBe(false)
  })

  it('版の画像が出るまでは、描けない。出たら、描ける', () => {
    expect(canDrawOn(false, url, '')).toBe(false)
    expect(canDrawOn(false, url, '/api/places/other/versions/1/file')).toBe(false)
    expect(canDrawOn(false, url, url)).toBe(true)
  })

  it('画像の無い場（見本）は、描ける', () => {
    expect(canDrawOn(false, undefined, '')).toBe(true)
  })
})
