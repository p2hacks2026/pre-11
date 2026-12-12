import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import MiniMemo, { MemoPicture, POSTED_NOTE } from './MiniMemo.tsx'
import {
  MEMO_ERASER_WIDTH,
  PAPER,
  afterPostFailed,
  afterPosted,
  firstMemoTool,
  forgetDrawn,
  isLastDrawn,
  markDrawn,
  memoColors,
  newerSketch,
  penOf,
  postFailedMessage,
  undoLine,
  viewPoints,
  viewWidth,
  withMemoColor,
  withPostedSketches,
} from './mini-memo.ts'
import { noDrawing } from './review-lines.ts'

// 決まり「ミニメモ」: カードの「かく」で出る、みんなで描き足せる絵。

const line = (color: string) => ({ color, width: 3, points: [[0, 0], [100, 100]] as [number, number][] })

describe('ミニメモの道具', () => {
  it('ペンの色は5つ（黒、白、青、赤、黄）', () => {
    expect(memoColors.map((choice) => choice.name)).toEqual(['黒', '白', '青', '赤', '黄'])
  })

  it('消しゴムは、紙の色の太い線。ペンは、選んだ色の細い線', () => {
    expect(penOf({ kind: 'eraser' })).toEqual({ color: PAPER, width: MEMO_ERASER_WIDTH })
    expect(penOf({ kind: 'pen', color: '#1e88e5' })).toEqual({ color: '#1e88e5', width: 3 })
    expect(MEMO_ERASER_WIDTH).toBeGreaterThan(penOf(firstMemoTool).width * 4)
  })

  it('色を選ぶと、消しゴムからペンに戻る。5つの中に無い色は、受け付けない', () => {
    expect(withMemoColor({ kind: 'eraser' }, '#e53935')).toEqual({ kind: 'pen', color: '#e53935' })
    expect(withMemoColor(firstMemoTool, '#00ff00')).toBe(firstMemoTool)
  })

  it('点は、ミニメモの左上からの割合なので、横4・縦3の四角の中で、同じ割合の所に出る。太さも、四角の幅に対する割合', () => {
    expect(viewPoints(line('#000000'))).toBe('0,0 100,75')
    expect(viewWidth(MEMO_ERASER_WIDTH)).toBe(6)
  })
})

describe('出すミニメモの絵', () => {
  const [a, b] = [line('#212121'), line('#e53935')]

  it('「のせる」で返ってきた絵は、場を読み直すまでの間も出る', () => {
    expect(newerSketch([a], [a, b])).toEqual([a, b])
    expect(newerSketch(undefined, [a])).toEqual([a])
  })

  it('読み直した場に、ほかの人の線が足されていたら、そちらを出す（線は減らないので、多い方が新しい）', () => {
    expect(newerSketch([a, b, a], [a, b])).toHaveLength(3)
    expect(newerSketch([a], undefined)).toEqual([a])
    expect(newerSketch(undefined, undefined)).toEqual([])
  })
})

describe('読んだ気づきに、のせた絵を重ねる', () => {
  const [a, b] = [line('#212121'), line('#e53935')]

  it('のせた気づきだけ、絵が新しくなる（ほかの気づきと、気づきのほかの中身は、そのまま）', () => {
    const notices = [{ number: 1, word: '一', sketch: [a] }, { number: 2, word: '二', sketch: [] }]
    expect(withPostedSketches(notices, { 1: [a, b] })).toEqual([{ number: 1, word: '一', sketch: [a, b] }, { number: 2, word: '二', sketch: [] }])
    expect(withPostedSketches(notices, {})[1]).toBe(notices[1])
  })
})

describe('「のせる」の後', () => {
  it('のせた線だけを、描いた線から除く（送っている間に描いた線は、残す）', () => {
    const [a, b] = [line('#212121'), line('#e53935')]
    expect(afterPosted({ lines: [a, b], stroke: null }, [a])).toEqual({ lines: [b], stroke: null })
  })

  it('200本を超えた時は「これ以上は、描けません」と出て、その「のせる」の線は消える。ほかの失敗では、線を残す', () => {
    const a = line('#212121')
    expect(postFailedMessage('memo_full')).toBe('これ以上は、描けません')
    expect(afterPostFailed({ lines: [a], stroke: null }, [a], 'memo_full').lines).toEqual([])
    expect(afterPostFailed({ lines: [a], stroke: null }, [a], 'failed').lines).toEqual([a])
    expect(postFailedMessage('failed')).toBe('描いた線を、のせられませんでした')
    expect(postFailedMessage('solved')).toBe('この気づきは、もう解決しています')
    expect(afterPostFailed({ lines: [a], stroke: null }, [a], 'solved').lines).toEqual([])
  })
})

describe('「もどす」', () => {
  const [a, b] = [line('#212121'), line('#e53935')]

  it('のせる前の線を、最後の1本ずつ消す。線が無い時は、何も変えない', () => {
    const one = undoLine({ lines: [a, b], stroke: null }, [])
    expect(one.lines).toEqual([a])
    expect(undoLine(one, []).lines).toEqual([])
    expect(undoLine(noDrawing, [])).toBe(noDrawing)
  })

  it('送っている途中の線は、消さない（送っている間に描いた線は、戻せる）', () => {
    const drawing = { lines: [a, b], stroke: null }
    expect(undoLine(drawing, [a]).lines).toEqual([a])
    expect(undoLine(drawing, [a, b])).toBe(drawing)
  })

  it('ミニメモが2つ以上開いている時は、最後に描いた方。閉じると、その前に描いた方', () => {
    markDrawn('一')
    markDrawn('二')
    expect([isLastDrawn('一'), isLastDrawn('二')]).toEqual([false, true])
    markDrawn('一')
    expect(isLastDrawn('一')).toBe(true)
    forgetDrawn('一')
    expect(isLastDrawn('二')).toBe(true)
    forgetDrawn('二')
    expect(isLastDrawn('二')).toBe(false)
  })
})

describe('ミニメモの見た目（MiniMemo）', () => {
  it('今の絵と、色5つ、消しゴム、「もどす」「のせる」「とじる」が出る。のせた線を消すボタンは無い', () => {
    const html = renderToString(<MiniMemo number={3} sketch={[line('#1e88e5')]} onPost={async () => {}} onClose={() => {}} />)
    expect(html.split('data-part="memo-color"').length - 1).toBe(5)
    expect(html).toMatch(/data-part="memo-eraser"[^>]*><svg aria-hidden="true"[^>]*>.*<\/svg>消しゴム<\/button>/)
    for (const label of ['もどす', 'やり直す', '投げ縄', '画像挿入', '好きな色', '細い', '太い', 'のせる', 'とじる']) expect(html).toContain(label)
    // 描く前は、「もどす」は押せない（のせた線は、戻せない）
    expect(html).toMatch(/data-part="memo-undo" disabled=""/)
    expect(html.split('data-part="memo-line"').length - 1).toBe(1)
    expect(html).not.toMatch(/消す|元に戻す|1つ戻す|クリア/)
    expect(noDrawing.lines).toEqual([])
  })

  it('絵だけを出す時（返信をひらく・詳細）は、横4・縦3の四角に、線の全部を出す', () => {
    const html = renderToString(<MemoPicture lines={[line('#212121'), line(PAPER)]} label="気づき 1 のミニメモの絵" />)
    expect(html).toContain('viewBox="0 0 100 75"')
    expect(html.split('data-part="memo-line"').length - 1).toBe(2)
  })

  it('「のせました」は、のせる前は出ない（のせた後だけ。次に描き始めるか、数秒で消える）', () => {
    const html = renderToString(<MiniMemo number={3} sketch={[]} onPost={async () => {}} onClose={() => {}} />)
    expect(html).not.toContain(POSTED_NOTE)
    expect(html).toMatch(/<p\b[^>]*role="alert"[^>]*data-part="memo-message"[^>]*><\/p>/)
    expect(html).toMatch(/<p\b[^>]*role="status"[^>]*data-part="memo-posted"[^>]*><\/p>/)
  })
})
