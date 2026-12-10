import { describe, expect, it } from 'vitest'
import { HEIGHT_MESSAGE, MAX_HTML_HEIGHT, contentHeightOf, withHeightReport } from './html-height.ts'

// 決まり「描くと触る」「線と画面の位置」: 縦に長い HTML は、中身の高さいっぱいの枠にして、面ごと送る。

describe('高さを知らせるスクリプトを足す', () => {
  const bytes = (text: string) => new TextEncoder().encode(text)

  it('HTML の中身はそのまま、終わりに、高さを知らせるスクリプトが付く', () => {
    const html = bytes('<!doctype html><p>こんにちは</p>')
    const joined = withHeightReport(html)
    expect(joined.subarray(0, html.byteLength)).toEqual(html)
    const added = new TextDecoder().decode(joined.subarray(html.byteLength))
    expect(added).toMatch(/^<script>.*<\/script>$/)
    expect(added).toContain(HEIGHT_MESSAGE)
  })

  it('足すスクリプトは英数字と記号だけ（Shift_JIS などの HTML に足しても崩れない）', () => {
    const added = withHeightReport(new Uint8Array()).every((byte) => byte < 0x80)
    expect(added).toBe(true)
  })

  it('UTF-16 の HTML には、足さない', () => {
    const utf16 = new Uint8Array([0xff, 0xfe, 0x3c, 0x00])
    expect(withHeightReport(utf16)).toBe(utf16)
  })
})

describe('届いた知らせから、枠の高さを決める', () => {
  it('中身の高さを、そのまま枠の高さにする（端数は切り上げる）', () => {
    expect(contentHeightOf({ kind: HEIGHT_MESSAGE, height: 2400.2 }, 812)).toBe(2401)
  })

  it('画面1つ分より低い HTML は、画面1つ分の高さにする', () => {
    expect(contentHeightOf({ kind: HEIGHT_MESSAGE, height: 300 }, 812)).toBe(812)
  })

  it('上限より高い HTML は、上限で止める', () => {
    expect(contentHeightOf({ kind: HEIGHT_MESSAGE, height: 999999 }, 812)).toBe(MAX_HTML_HEIGHT)
  })

  it('高さの知らせでない物は、使わない', () => {
    for (const data of [null, 'x', 3, { kind: 'other', height: 2000 }, { kind: HEIGHT_MESSAGE, height: '2000' }, { kind: HEIGHT_MESSAGE, height: Number.NaN }]) {
      expect(contentHeightOf(data, 812)).toBeNull()
    }
  })
})
