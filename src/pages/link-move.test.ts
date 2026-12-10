import { describe, expect, it } from 'vitest'
import indexHtml from '../../index.html?raw'
import { FRAME_MESSAGE, FRAME_MOVE_BASE_PATH, htmlParts, isPong, isTouched, pingOrder } from './html-frame.ts'
import { lastName, messages, moveTarget, readMoveReport, samePageHash } from './link-move.ts'

// 決まり「リンクで移る」: HTML が別のファイルへ移ろうとした時に、どのタブに替えるか。

const origin = 'https://review.example'
const tabs = [
  { placeId: 'aaaaaaaaaaaaaaaa', fileName: 'a.html' },
  { placeId: 'bbbbbbbbbbbbbbbb', fileName: 'b.html' },
  { placeId: 'cccccccccccccccc', fileName: '画面 top.html' },
  // 同じ名前のタブが、後にもう1つある
  { placeId: 'dddddddddddddddd', fileName: 'b.html' },
]
// url は、枠の中と同じに、足した <base> を元にして解決する
const link = (raw: string, url = new URL(raw, `${origin}${FRAME_MOVE_BASE_PATH}`).href) => ({ url, raw })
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

  it('スクリプトで「/」で始まる行き先へ移った時（このサイトの画面が開いた時）も、最後の名前で決める', () => {
    expect(moveTarget(moved(`${origin}/b.html`), tabs, from, origin)).toEqual({ do: 'switch', placeId: 'bbbbbbbbbbbbbbbb' })
    expect(moveTarget(moved(`${origin}/pages/c.html?x=1`), tabs, from, origin)).toEqual({ do: 'show', message: messages.missing('c.html') })
    // /index.html は、置き場所が「/」に直す
    expect(moveTarget(moved(`${origin}/`), tabs, from, origin)).toEqual({ do: 'show', message: messages.missing('index.html') })
  })

  it('スクリプトで別のサイトへ移った時（知らせが無く、URL が空）は、「外のサイトへは、移りません」', () => {
    for (const url of ['https://example.com/api/frame-move/b.html', 'not a url', '']) {
      expect(moveTarget(moved(url), tabs, from, origin), url).toEqual({ do: 'show', message: messages.outside })
    }
  })

  it('HTML が a.href を読んで、解決した URL を書き直したリンクは、相対の行き先として扱う', () => {
    const url = `${origin}${FRAME_MOVE_BASE_PATH}b.html`
    expect(moveTarget(link(url, url), tabs, from, origin)).toEqual({ do: 'switch', placeId: 'bbbbbbbbbbbbbbbb' })
  })

  it('? だけのリンクと、空のリンクは、同じ画面なので、何もしない', () => {
    for (const raw of ['?tab=2', '', '  ']) {
      expect(moveTarget(link(raw), tabs, from, origin), raw).toEqual({ do: 'stay' })
    }
  })

  it('名前の無い行き先（フォルダ）は、書いてあった行き先を、文に出す', () => {
    expect(moveTarget(link('pages/'), tabs, from, origin)).toEqual({ do: 'show', message: messages.missing('pages/') })
  })

  it('濁点が分かれた形の名前（macOS のファイル名）も、同じ名前として比べる', () => {
    const nfd = [{ placeId: 'eeeeeeeeeeeeeeee', fileName: 'ページ.html'.normalize('NFD') }]
    expect(moveTarget(link('ページ.html'), nfd, from, origin)).toEqual({ do: 'switch', placeId: 'eeeeeeeeeeeeeeee' })
  })

  it('スクリプトが同じ画面の中へ移った時（# や ? だけ）は、# から後ろを返し、ほかの時は null', () => {
    const base = `${origin}${FRAME_MOVE_BASE_PATH}`
    expect(samePageHash(moved(`${base}#menu`), origin)).toBe('#menu')
    expect(samePageHash(moved(`${base}?x=1`), origin)).toBe('')
    expect(samePageHash(moved(`${base}b.html#menu`), origin)).toBeNull()
    expect(samePageHash(link('#menu'), origin)).toBeNull()
    expect(samePageHash(moved('https://example.com/'), origin)).toBeNull()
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

  /** 足したスクリプトを、にせの枠の中で動かして、押した時と、外からの知らせを確かめる */
  function run(name = '') {
    const code = /<script>([\s\S]*)<\/script>/.exec(script)?.[1] ?? ''
    const sent: unknown[] = []
    const gone: string[] = []
    const pushed: unknown[] = []
    const scrolled: string[] = []
    const bases: string[] = []
    const listeners = new Map<string, ((event: unknown) => void)[]>()
    const emit = (type: string, event: unknown) => listeners.get(type)?.forEach((listener) => listener(event))
    const parent = { postMessage: (message: unknown) => sent.push(message) }
    const base = { href: '' }
    const document = {
      readyState: 'loading',
      baseURI: `${origin}${FRAME_MOVE_BASE_PATH}`,
      querySelector: () => null,
      getElementById: (id: string) => (id === 'menu' ? { scrollIntoView: () => scrolled.push(id) } : null),
      getElementsByName: () => [],
      createElement: () => base,
      head: { prepend: () => bases.push(base.href) },
    }
    const location = { href: `blob:${origin}/1234` }
    const history = {
      state: null,
      pushState: (_state: unknown, _title: string, url?: string) => pushed.push(url),
      replaceState: (_state: unknown, _title: string, url: string) => {
        location.href = url
        gone.push(url)
      },
    }
    const window = { name, open: (url: string): unknown => url }
    const events: string[] = []
    class FakeEvent {
      type: string
      constructor(type: string) {
        this.type = type
      }
    }
    new Function('document', 'location', 'history', 'window', 'parent', 'addEventListener', 'dispatchEvent', 'PopStateEvent', 'HashChangeEvent', 'scrollTo', code)(
      document, location, history, window, parent, (type: string, listener: (event: unknown) => void) => listeners.set(type, [...(listeners.get(type) ?? []), listener]),
      (event: FakeEvent) => events.push(event.type), FakeEvent, FakeEvent, () => {},
    )
    const press = (target: unknown, defaultPrevented = false) => {
      let stopped = false
      emit('click', { button: 0, defaultPrevented, target, preventDefault: () => (stopped = true) })
      return stopped
    }
    // 押した時の知らせのうち、「触った」の知らせを除いた物
    const moves = () => sent.filter((message) => !isTouched(message))
    return { sent, moves, emit, gone, scrolled, events, pushed, base, bases, history, window, press, parent, receive: (data: unknown, source: unknown = parent) => emit('message', { data, source }) }
  }
  const anchor = (href: string) => {
    const a = { getAttribute: () => href }
    return { closest: (selector: string) => (selector.startsWith('a[') ? a : null) }
  }
  const submit = (attributes: Record<string, string>, valid = true) => {
    const form = { getAttribute: (key: string) => attributes[key] ?? null, noValidate: false, checkValidity: () => valid }
    const button = { tagName: 'BUTTON', type: 'submit', form, formNoValidate: false, getAttribute: () => null }
    return { closest: (selector: string) => (selector.startsWith('button') ? button : null) }
  }

  it('<base> は、利用者が画面を最初に触った時に1回だけ足し、触ったことを外へ知らせる（開いただけでは足さない）', () => {
    const frame = run()
    expect(frame.bases).toEqual([])
    expect(frame.sent).toEqual([])
    frame.emit('pointerdown', {})
    frame.emit('keydown', {})
    expect(frame.bases).toEqual([`${origin}${FRAME_MOVE_BASE_PATH}`])
    expect(frame.sent).toEqual([{ kind: FRAME_MESSAGE, touched: true }])
    expect(isTouched(frame.sent[0])).toBe(true)
    expect(isTouched({ kind: FRAME_MESSAGE, scroll: 0 })).toBe(false)
  })

  it('リンクを押すと、移らせずに、行き先を外へ知らせる。HTML が自分で止めた時と、javascript: は、何もしない', () => {
    const frame = run()
    expect(frame.press(anchor('b.html'))).toBe(true)
    expect(frame.moves()).toEqual([{ kind: FRAME_MESSAGE, move: `${origin}${FRAME_MOVE_BASE_PATH}b.html`, raw: 'b.html' }])
    expect(frame.press(anchor('c.html'), true)).toBe(false)
    expect(frame.press(anchor('javascript:go()'))).toBe(false)
    expect(frame.moves()).toHaveLength(1)
  })

  it('行き先のあるフォームの送るボタンは、行き先を知らせる。行き先の無いフォーム・閉じるだけのフォーム・入れ忘れがある時は、何もしない', () => {
    const frame = run()
    expect(frame.press(submit({ action: 'b.html' }))).toBe(true)
    expect(frame.moves()).toEqual([{ kind: FRAME_MESSAGE, move: `${origin}${FRAME_MOVE_BASE_PATH}b.html`, raw: 'b.html' }])
    expect(frame.press(submit({}))).toBe(false)
    expect(frame.press(submit({ action: 'b.html', method: 'dialog' }))).toBe(false)
    expect(frame.press(submit({ action: 'b.html' }, false))).toBe(false)
    expect(frame.moves()).toHaveLength(1)
  })

  it('window.open も、開かせずに、行き先を知らせる', () => {
    const frame = run()
    expect(frame.window.open('b.html')).toBeNull()
    expect(frame.sent).toEqual([{ kind: FRAME_MESSAGE, move: `${origin}${FRAME_MOVE_BASE_PATH}b.html`, raw: 'b.html' }])
  })

  it('同じ画面の中へ飛ぶリンク（# で始まる物）は、外へ知らせず、HTML の中で飛ぶ', () => {
    const frame = run()
    expect(frame.press(anchor(' #menu'))).toBe(true)
    expect(frame.gone).toEqual([`blob:${origin}/1234#menu`])
    expect(frame.scrolled).toEqual(['menu'])
    expect(frame.events).toEqual(['popstate', 'hashchange'])
    expect(frame.moves()).toEqual([])
  })

  it('history.pushState の # も、枠の中の場所に直す（足した <base> の下にすると、失敗するため）', () => {
    const frame = run()
    frame.history.pushState(null, '', '#tab')
    expect(frame.pushed).toEqual([`blob:${origin}/1234#tab`])
  })

  it('読み直した枠の名前に # があれば、そこまで飛び直す', () => {
    expect(run('pre-11:hash:#menu').gone).toEqual([`blob:${origin}/1234#menu`])
    expect(run('other').gone).toEqual([])
  })

  it('外から声をかけられたら、返事をする（別のサイトへ移ったかを、外が確かめる）', () => {
    const frame = run()
    frame.receive(pingOrder(), {})
    expect(frame.sent).toEqual([])
    frame.receive(pingOrder())
    expect(frame.sent).toEqual([{ kind: FRAME_MESSAGE, pong: true }])
    expect(isPong(frame.sent[0])).toBe(true)
    expect(isPong({ kind: FRAME_MESSAGE, scroll: 0 })).toBe(false)
  })

  it('「/」で始まる行き先で開く画面（index.html）も、閉じた枠の中なら、行き先を知らせる', () => {
    expect(indexHtml).toContain(`window.origin === 'null' && parent !== window`)
    expect(indexHtml).toContain(`kind: '${FRAME_MESSAGE}', moved: location.href`)
  })

  it('HTML が自分の <base> を持たない時だけ、相対の行き先が /api/frame-move/ の下になる <base> を足す', () => {
    expect(script).toContain("document.querySelector('base[href]')")
    expect(script).toContain(FRAME_MOVE_BASE_PATH)
    expect(FRAME_MOVE_BASE_PATH).toBe('/api/frame-move/_/_/_/_/_/_/_/_/')
  })
})
