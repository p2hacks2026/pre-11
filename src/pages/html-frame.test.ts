import { describe, expect, it } from 'vitest'
import { MAX_PARTS, MAX_PART_TEXT } from '../../shared/layout.ts'
import { FRAME_MESSAGE, MAX_HTML_HEIGHT, htmlParts, isMeasured, measureOrder, readFrameReport, readLayoutReport, scrollOrder } from './html-frame.ts'

// 決まり「描くと触る」「線と画面の位置」: 縦に長い HTML は枠の中で送り、線と印を中身と一緒に動かす。

describe('HTML に、やり取りのスクリプトを足す', () => {
  const bytes = (text: string) => new TextEncoder().encode(text)

  it('HTML の中身は写さずにそのまま、後ろに、やり取りのスクリプトが付く', () => {
    const html = bytes('<!doctype html><p>こんにちは</p>')
    const [first, script] = htmlParts(html)
    expect(first).toBe(html)
    expect(script).toMatch(/<script>.*<\/script>$/)
    expect(script).toContain(FRAME_MESSAGE)
    // スクロールバーが幅を取る端末でも、折り返しの位置が変わらないように、HTML の中のスクロールバーを隠す
    expect(script).toContain('scrollbar-width:none')
  })

  it('足すスクリプトは英数字と記号だけ（Shift_JIS などの HTML に足しても崩れない）。var を使わない', () => {
    for (const withSurvey of [false, true]) {
      const script = String(htmlParts(bytes('a'), withSurvey)[1])
      expect([...script].every((char) => char.charCodeAt(0) < 0x80)).toBe(true)
      expect(script).not.toMatch(/\bvar\b/)
    }
  })

  it('開き終えた時に部品の地図を測るのは、測る枠（withSurvey）だけ。版を出す枠は、外から言われた時だけ測る', () => {
    expect(String(htmlParts(bytes('a'))[1])).not.toContain('m.parts=survey()')
    expect(String(htmlParts(bytes('a'), true)[1])).toContain('m.parts=survey()')
    expect(String(htmlParts(bytes('a'))[1])).toContain('m.measure===true')
  })

  it('UTF-16 の HTML には、足さない', () => {
    const utf16 = new Uint8Array([0xff, 0xfe, 0x3c, 0x00])
    expect(htmlParts(utf16)).toEqual([utf16])
  })
})

describe('枠から届いた知らせを読む', () => {
  it('開き終えた時の知らせは、中身の高さ（端数は切り上げ）と、送った位置', () => {
    expect(readFrameReport({ kind: FRAME_MESSAGE, height: 2400.2, scroll: 0 }, 812)).toEqual({ height: 2401, scroll: 0 })
  })

  it('送った時の知らせは、送った位置だけ', () => {
    expect(readFrameReport({ kind: FRAME_MESSAGE, scroll: 640 }, 812)).toEqual({ scroll: 640 })
  })

  it('画面1つ分より低い HTML は、画面1つ分の高さにする。上限より高い HTML は、上限で止める', () => {
    expect(readFrameReport({ kind: FRAME_MESSAGE, height: 300, scroll: 0 }, 812)?.height).toBe(812)
    expect(readFrameReport({ kind: FRAME_MESSAGE, height: 999999, scroll: 0 }, 812)?.height).toBe(MAX_HTML_HEIGHT)
  })

  it('送った位置は、0 より小さくしない（引っ張りすぎて戻る時など）', () => {
    expect(readFrameReport({ kind: FRAME_MESSAGE, scroll: -30 }, 812)).toEqual({ scroll: 0 })
  })

  it('決めた形でない物は、使わない', () => {
    for (const data of [
      null,
      'x',
      { kind: 'other', scroll: 0 },
      { kind: FRAME_MESSAGE },
      { kind: FRAME_MESSAGE, scroll: '0' },
      { kind: FRAME_MESSAGE, scroll: 0, height: '2000' },
      { kind: FRAME_MESSAGE, scroll: Number.NaN },
    ]) {
      expect(readFrameReport(data, 812)).toBeNull()
    }
  })

  it('枠に送る位置を言う知らせ', () => {
    expect(scrollOrder(640)).toEqual({ kind: FRAME_MESSAGE, scrollTo: 640 })
  })
})

// 決まり「気づきが付いてくる」: 足したスクリプトが、開き終えた時に、部品の地図を測って知らせる
describe('部品の測量（足したスクリプトを、まねの文書の上で動かす）', () => {
  type FakeNode = { nodeType: number; nodeValue?: string; nextSibling?: FakeNode | null }
  type FakeElement = FakeNode & {
    tagName: string
    firstChild: FakeNode | null
    ownerSVGElement: object | null
    textContent: string
    value?: string
    getAttribute: (name: string) => string | null
    getBoundingClientRect: () => { left: number; top: number; width: number; height: number }
    checkVisibility?: () => boolean
  }
  /** まねの要素。own は、直に持つ文字。inner は、子の要素の文字（textContent にだけ入る） */
  function element(tag: string, rect: [number, number, number, number], options: { own?: string; inner?: string; attrs?: Record<string, string>; value?: string; inSvg?: boolean; hidden?: boolean } = {}): FakeElement {
    const nodes: FakeNode[] = []
    if (options.own !== undefined) nodes.push({ nodeType: 3, nodeValue: options.own })
    if (options.inner !== undefined) nodes.push({ nodeType: 1 })
    nodes.forEach((node, index) => (node.nextSibling = nodes[index + 1] ?? null))
    const [left, top, width, height] = rect
    return {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      firstChild: nodes[0] ?? null,
      ownerSVGElement: options.inSvg ? {} : null,
      textContent: `${options.own ?? ''}${options.inner ?? ''}`,
      value: options.value,
      getAttribute: (name) => options.attrs?.[name] ?? null,
      getBoundingClientRect: () => ({ left, top, width, height }),
      ...(options.hidden ? { checkVisibility: () => false } : {}),
    }
  }

  function run(elements: FakeElement[], scroll: [number, number] = [0, 0], width = 375, withSurvey = true): unknown {
    const script = String(htmlParts(new TextEncoder().encode('a'), withSurvey)[1])
    const code = /<script>([\s\S]*)<\/script>/.exec(script)?.[1] ?? ''
    const sent: unknown[] = []
    const document = { readyState: 'complete', documentElement: { scrollHeight: 1500, getBoundingClientRect: () => ({ width }) }, body: { scrollHeight: 1200, getElementsByTagName: () => elements } }
    const parent = { postMessage: (message: unknown) => sent.push(message) }
    // 待つ（setTimeout）は、すぐに動かす
    new Function('document', 'addEventListener', 'parent', 'scrollX', 'scrollY', 'scrollTo', 'innerWidth', 'setTimeout', code)(document, () => {}, parent, scroll[0], scroll[1], () => {}, width, (f: () => void) => f())
    return sent[0]
  }

  it('開き終えた時の知らせに、高さと、部品（種類・中の文字・中身の左上からの四角）が入る', () => {
    const report = run([element('button', [10, 20, 80, 30.123], { own: '  送る \n' }), element('p', [0, 100, 300, 40], { own: '説明の文' })], [0, 50])
    expect(report).toEqual({
      kind: FRAME_MESSAGE,
      height: 1500,
      scroll: 50,
      parts: [
        { tag: 'button', text: '送る', x: 10, y: 70, w: 80, h: 30.12 },
        { tag: 'p', text: '説明の文', x: 0, y: 150, w: 300, h: 40 },
      ],
    })
  })

  it('文字を直に持たない入れ物、見えない物、スクリプト、SVG の中の線は、部品にしない', () => {
    const report = run([
      element('div', [0, 0, 375, 800], { inner: '中の文字' }),
      element('span', [0, 0, 0, 0], { own: '隠れた文字' }),
      element('script', [0, 0, 10, 10], { own: 'let a = 1' }),
      element('path', [0, 0, 10, 10], { own: 'x', inSvg: true }),
      element('p', [0, 0, 100, 20], { own: '   ' }),
      // 見えない要素（visibility: hidden）は、四角があっても、部品にしない
      element('span', [10, 10, 30, 20], { own: '隠した印', hidden: true }),
    ]) as { parts: unknown[] }
    expect(report.parts).toEqual([])
  })

  it('ボタン・リンク・画像・入力は、文字を直に持たなくても部品。文字は、中の文字、代わりの文字（alt）、入力の値', () => {
    const report = run([
      element('a', [0, 0, 100, 20], { inner: 'もっと見る' }),
      element('img', [0, 30, 50, 50], { attrs: { alt: 'ロゴ' } }),
      element('input', [0, 90, 200, 30], { value: '', attrs: { placeholder: 'メール' } }),
      element('svg', [0, 130, 24, 24]),
    ]) as { parts: { tag: string; text: string }[] }
    expect(report.parts.map(({ tag, text }) => [tag, text])).toEqual([
      ['a', 'もっと見る'],
      ['img', 'ロゴ'],
      ['input', 'メール'],
      ['svg', ''],
    ])
  })

  it('枠の幅がまだ決まっていない時は、待つ。決まらないままの時は、部品を付けずに知らせる（地図の無い版になる）', () => {
    const report = run([element('button', [10, 20, 80, 30], { own: '送る' })], [0, 0], 0) as Record<string, unknown>
    expect(report.height).toBe(1500)
    expect('parts' in report).toBe(false)
  })

  it('版を出す枠のスクリプトは、高さと送った位置だけを知らせる', () => {
    expect(run([element('button', [10, 20, 80, 30], { own: '送る' })], [0, 0], 375, false)).toEqual({ kind: FRAME_MESSAGE, height: 1500, scroll: 0 })
  })

  it('部品の数と、中の文字の長さは、上限で切る', () => {
    const many = Array.from({ length: MAX_PARTS + 5 }, (_, index) => element('p', [0, index, 10, 1], { own: 'あ'.repeat(MAX_PART_TEXT + 10) }))
    const report = run(many) as { parts: { text: string }[] }
    expect(report.parts).toHaveLength(MAX_PARTS)
    expect([...report.parts[0].text]).toHaveLength(MAX_PART_TEXT)
  })
})

describe('開き終えた時の知らせから、部品の地図を読む（readLayoutReport）', () => {
  const report = { kind: FRAME_MESSAGE, height: 1500.2, scroll: 0, parts: [{ tag: 'button', text: '送る', x: 1, y: 2, w: 3, h: 4 }] }

  it('幅は出る幅、高さは線の割合の元になる高さ（readFrameReport と同じ直し方）', () => {
    expect(readLayoutReport(report, 375, 812)).toEqual({ width: 375, height: 1501, parts: report.parts })
    expect(readLayoutReport({ ...report, height: 100 }, 375, 812)?.height).toBe(812)
  })

  it('送った時の知らせ（高さが無い）と、決めた形でない部品は、使わない', () => {
    expect(readLayoutReport({ kind: FRAME_MESSAGE, scroll: 10 }, 375, 812)).toBeNull()
    expect(readLayoutReport({ ...report, parts: [{ tag: 'button', text: '送る', x: 'a', y: 2, w: 3, h: 4 }] }, 375, 812)).toBeNull()
    expect(readLayoutReport({ ...report, parts: 'x' }, 375, 812)).toBeNull()
    expect(readLayoutReport({ ...report, kind: 'other' }, 375, 812)).toBeNull()
  })
})

describe('部品の地図を測る知らせ（決まり「部品の枠と透ける電球」）', () => {
  it('言い付けは measure、返事は measured の印が付く', () => {
    expect(measureOrder()).toEqual({ kind: FRAME_MESSAGE, measure: true })
    expect(isMeasured({ kind: FRAME_MESSAGE, measured: true, scroll: 0, parts: [] })).toBe(true)
    expect(isMeasured({ kind: FRAME_MESSAGE, scroll: 0 })).toBe(false)
    expect(isMeasured({ kind: 'other', measured: true })).toBe(false)
    expect(isMeasured(null)).toBe(false)
  })
})
