import { describe, expect, it } from 'vitest'
import { FRAME_MESSAGE, FRAME_MOVE_BASE_PATH, htmlParts } from './html-frame.ts'
import { lastName, messages, moveTarget, readMoveReport } from './link-move.ts'

// 決まり「リンクで移る」: HTML が別のファイルへ移ろうとした時に、どのタブに替えるか。

const origin = 'https://review.example'
const tabs = [
  { placeId: 'aaaaaaaaaaaaaaaa', fileName: 'a.html' },
  { placeId: 'bbbbbbbbbbbbbbbb', fileName: 'b.html' },
  { placeId: 'cccccccccccccccc', fileName: '画面 top.html' },
  // 同じ名前のタブが、後にもう1つある
  { placeId: 'dddddddddddddddd', fileName: 'b.html' },
]
const link = (raw: string, url = `${origin}${FRAME_MOVE_BASE_PATH}${raw}`) => ({ url, raw })
const moved = (url: string) => ({ url, raw: null })
const from = 'aaaaaaaaaaaaaaaa'

describe('移る先のタブを決める', () => {
  it('a.html の中の、b.html へのリンクを押すと、b.html のタブに替わる', () => {
    expect(moveTarget(link('b.html'), tabs, from, origin)).toEqual({ do: 'switch', placeId: 'bbbbbbbbbbbbbbbb' })
  })

  it('取り込んでいない c.html へのリンクは、替わらず、「この画面は、まだ取り込まれていません（c.html）」', () => {
    expect(moveTarget(link('c.html'), tabs, from, origin)).toEqual({ do: 'show', message: 'この画面は、まだ取り込まれていません（c.html）' })
  })

  it('pages/b.html?id=1 へのリンクは、フォルダと ? から後ろを除いて、b.html のタブに替わる', () => {
    for (const raw of ['pages/b.html?id=1', './pages/b.html#top', '../b.html', '/app/b.html?x=1#y', ' b.html ']) {
      expect(moveTarget(link(raw), tabs, from, origin), raw).toEqual({ do: 'switch', placeId: 'bbbbbbbbbbbbbbbb' })
    }
  })

  it('別のサイトへのリンクは、替わらず、「外のサイトへは、移りません」', () => {
    for (const raw of ['https://example.com/b.html', 'http://example.com/', '//example.com/b.html', 'mailto:someone@example.com', `${origin}/b.html`]) {
      expect(moveTarget(link(raw, raw), tabs, from, origin), raw).toEqual({ do: 'show', message: messages.outside })
    }
    expect(messages.outside).toBe('外のサイトへは、移りません')
  })

  it('同じ名前のタブが2つある時は、作った順で、先の方のタブに替わる', () => {
    expect(moveTarget(link('b.html'), tabs, 'cccccccccccccccc', origin)).toEqual({ do: 'switch', placeId: 'bbbbbbbbbbbbbbbb' })
  })

  it('名前の中の %20 などは、元の文字に戻して比べる', () => {
    expect(moveTarget(link('pages/%E7%94%BB%E9%9D%A2%20top.html'), tabs, from, origin)).toEqual({ do: 'switch', placeId: 'cccccccccccccccc' })
    expect(lastName('a/%E0%A4%A.html')).toBe('%E0%A4%A.html')
  })

  it('今見ているタブと同じ名前の時は、何もしない', () => {
    expect(moveTarget(link('a.html'), tabs, from, origin)).toEqual({ do: 'stay' })
  })

  it('スクリプトが行き先を変えた時（/api/frame-move/ の下へ移った時）も、同じに決める', () => {
    expect(moveTarget(moved(`${origin}${FRAME_MOVE_BASE_PATH}b.html`), tabs, from, origin)).toEqual({ do: 'switch', placeId: 'bbbbbbbbbbbbbbbb' })
    expect(moveTarget(moved(`${origin}${FRAME_MOVE_BASE_PATH}pages/b.html?id=1#x`), tabs, from, origin)).toEqual({ do: 'switch', placeId: 'bbbbbbbbbbbbbbbb' })
    expect(moveTarget(moved(`${origin}${FRAME_MOVE_BASE_PATH}c.html`), tabs, from, origin)).toEqual({ do: 'show', message: messages.missing('c.html') })
  })

  it('スクリプトで、このサイトの /api/frame-move/ の外へ移った時は、別のサイトとして扱う', () => {
    for (const url of ['https://example.com/api/frame-move/b.html', `${origin}/review/x`, 'not a url']) {
      expect(moveTarget(moved(url), tabs, from, origin), url).toEqual({ do: 'show', message: messages.outside })
    }
  })
})

describe('枠から届いた、移ろうとした知らせを読む', () => {
  it('リンクの知らせと、移った先の知らせを読む', () => {
    expect(readMoveReport({ kind: FRAME_MESSAGE, move: 'https://x/b.html', raw: 'b.html' })).toEqual({ url: 'https://x/b.html', raw: 'b.html' })
    expect(readMoveReport({ kind: FRAME_MESSAGE, moved: 'https://x/api/frame-move/b.html' })).toEqual({ url: 'https://x/api/frame-move/b.html', raw: null })
  })

  it('決めた形でない物と、ほかの知らせ（高さ・送った位置）は、読まない', () => {
    for (const data of [
      null,
      'b.html',
      { move: 'b.html', raw: 'b.html' },
      { kind: 'other', move: 'b.html', raw: 'b.html' },
      { kind: FRAME_MESSAGE, move: 1, raw: 'b.html' },
      { kind: FRAME_MESSAGE, move: 'b.html' },
      { kind: FRAME_MESSAGE, height: 100, scroll: 0 },
      { kind: FRAME_MESSAGE, moved: 'x'.repeat(5000) },
    ]) {
      expect(readMoveReport(data)).toBeNull()
    }
  })
})

describe('枠の中に足す、移ろうとしたのを拾うスクリプト', () => {
  const script = String(htmlParts(new TextEncoder().encode('<a href="b.html">b</a>'))[1])

  it('リンクを押した時・フォームを送った時・window.open を拾い、HTML が自分で止めた時は何もしない', () => {
    expect(script).toContain("addEventListener('click'")
    expect(script).toContain("addEventListener('submit'")
    expect(script).toContain('window.open=')
    expect(script).toContain('e.defaultPrevented')
  })

  it('同じ画面の中へ飛ぶリンク（# で始まる物）は、外へ知らせず、HTML の中で飛ぶ', () => {
    expect(script).toContain('jump(raw.trim().slice(1))')
    expect(script).toContain('scrollIntoView()')
    // 頭の空白を読み飛ばす書き方が、足したスクリプトの中に残っている
    expect(script).toContain('/^\\s*#/')
  })

  it('HTML が自分の <base> を持たない時だけ、相対の行き先が /api/frame-move/ の下になる <base> を足す', () => {
    expect(script).toContain("document.querySelector('base[href]')")
    expect(script).toContain(FRAME_MOVE_BASE_PATH)
    expect(FRAME_MOVE_BASE_PATH).toBe('/api/frame-move/_/_/_/_/_/_/_/_/')
  })
})
