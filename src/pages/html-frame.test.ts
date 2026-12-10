import { describe, expect, it } from 'vitest'
import { FRAME_MESSAGE, MAX_HTML_HEIGHT, htmlParts, readFrameReport, scrollOrder } from './html-frame.ts'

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
    const script = String(htmlParts(bytes('a'))[1])
    expect([...script].every((char) => char.charCodeAt(0) < 0x80)).toBe(true)
    expect(script).not.toMatch(/\bvar\b/)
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
