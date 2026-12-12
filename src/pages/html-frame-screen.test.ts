// 決まり「移った先の画面」の、ふつうの HTML の版: URL の # の後ろが、/ で始まる形（#/cart）に変わった時を、枠の外へ知らせ、
// 枠の名前の path の画面から開く。足すスクリプトを、作り物のブラウザ（場所・履歴・出来事）の上で動かす。
import { describe, expect, it } from 'vitest'
import { FRAME_HASH_NAME, FRAME_MESSAGE, FRAME_SCREEN_NAME } from '../../shared/frame.ts'
import shimSource from '../../templates/screens/single-html.mjs?raw'
import player from '../kotlin/runtime/player.js?raw'
import { frameName, htmlParts, readScreenReport } from './html-frame.ts'

const encode = (text: string) => new TextEncoder().encode(text)
const BLOB = 'blob:null/0000'

type Listener = (event: unknown) => void

/** HTML を、枠の名前 name で開いた作り物のブラウザ。足したスクリプトを、HTML の中の順に動かす（途中で、ページのスクリプトに当たる物 inline も動かせる） */
function open(html: string, options: { name?: string; hash?: string; withSurvey?: boolean } = {}) {
  const sent: Record<string, unknown>[] = []
  const listeners: Record<string, Listener[]> = {}
  const location = {
    href: `${BLOB}${options.hash ?? ''}`,
    get hash() {
      const index = this.href.indexOf('#')
      return index < 0 || index === this.href.length - 1 ? '' : this.href.slice(index)
    },
    set hash(value: string) {
      this.href = `${this.href.split('#')[0]}${value.startsWith('#') ? value : `#${value}`}`
      this.fire('hashchange')
    },
    fire(type: string) {
      ;(listeners[type] ?? []).forEach((listener) => listener({ type }))
    },
  }
  const history = {
    state: null,
    replaceState: (_state: unknown, _title: string, url: string) => void (location.href = url),
    pushState: (_state: unknown, _title: string, url: string) => void (location.href = url),
  }
  class FakeEvent {
    type: string
    constructor(type: string) {
      this.type = type
    }
  }
  const document = {
    readyState: 'complete',
    documentElement: { scrollHeight: 800, getBoundingClientRect: () => ({ width: 1280 }) },
    body: { scrollHeight: 800, getElementsByTagName: () => [] },
    getElementById: () => null,
    getElementsByName: () => [],
    querySelector: () => null,
  }
  const parent = { postMessage: (message: Record<string, unknown>) => sent.push(message) }
  const addEventListener = (type: string, listener: Listener) => (listeners[type] ??= []).push(listener)
  const dispatchEvent = (event: unknown) => (listeners[(event as FakeEvent).type] ?? []).forEach((listener) => listener(event))
  const window = { name: options.name ?? '' }
  const run = (code: string) =>
    new Function('document', 'addEventListener', 'dispatchEvent', 'parent', 'location', 'history', 'window', 'PopStateEvent', 'HashChangeEvent', 'scrollX', 'scrollY', 'scrollTo', 'innerWidth', 'innerHeight', 'getComputedStyle', 'setTimeout', 'setInterval', code)(
      document,
      addEventListener,
      dispatchEvent,
      parent,
      location,
      history,
      window,
      FakeEvent,
      FakeEvent,
      0,
      0,
      () => {},
      1280,
      800,
      (element: unknown) => element,
      (f: () => void) => f(),
      () => 0,
    )
  const parts = htmlParts(encode(html), options.withSurvey)
  const scripts = parts.filter((part): part is string => typeof part === 'string').map((part) => /<script>([\s\S]*)<\/script>/.exec(part)?.[1] ?? '')
  const early = parts.length === 4
  return {
    parts,
    early,
    sent,
    listeners,
    location,
    history,
    /** 足したスクリプトを動かす。onEarly は、頭に足した物の後で、終わりに足した物の前（＝ページのスクリプトが動く所）に呼ぶ */
    start(onEarly?: () => void) {
      if (early) run(scripts[0])
      onEarly?.()
      run(scripts[early ? 1 : 0])
      return this
    },
    /** 画面の移りの知らせ（枠の外が読む形）の path だけ */
    screens: () => sent.map((message) => readScreenReport(message)).filter((path) => path !== null),
    /** a[href] を押す */
    click(href: string) {
      const anchor = { getAttribute: () => href }
      const event = { type: 'click', defaultPrevented: false, button: 0, isTrusted: true, detail: 1, target: { closest: (selector: string) => (selector.startsWith('a[href]') ? anchor : null) }, preventDefault() {} }
      ;(listeners.click ?? []).forEach((listener) => listener(event))
    },
    setHash: (value: string) => void (location.hash = value),
  }
}

const PAGE = '<!doctype html><html><head><title>t</title></head><body><a href="#/cart">c</a><a href="#top">t</a></body></html>'

describe('画面の移りを、枠の外へ知らせる', () => {
  it('#/cart のリンクを押すと、{ kind, screen: "/cart" } が届く', () => {
    const page = open(PAGE).start()
    page.click('#/cart')
    expect(page.sent).toContainEqual({ kind: FRAME_MESSAGE, screen: '/cart' })
    expect(page.screens()).toEqual(['/cart'])
    expect(page.location.hash).toBe('#/cart')
  })

  it('hashchange の出来事が起きた時は、届く（作り物の場所での確かめ。実機の blob: の枠では、location.hash = … は何も起きない。リンクと pushState / replaceState は、実機でも起きる）', () => {
    const page = open(PAGE).start()
    page.setHash('#/cart')
    page.setHash('#/home')
    expect(page.screens()).toEqual(['/cart', '/home'])
  })

  it('history.pushState / replaceState で # の後ろを変えた時も、届く', () => {
    const page = open(PAGE).start()
    page.history.pushState(null, '', '#/cart')
    page.history.replaceState(null, '', '#/home')
    expect(page.screens()).toEqual(['/cart', '/home'])
  })

  it('path は、# の後ろの ? と # から前。#/ は /', () => {
    const page = open(PAGE).start()
    page.setHash('#/cart?id=1')
    page.setHash('#/cart#section')
    page.setHash('#/')
    expect(page.screens()).toEqual(['/cart', '/'])
  })

  it('同じ path のままの時は、知らせない（? だけが変わった時、最初の画面の / のまま # が付いた時）', () => {
    const page = open(PAGE).start()
    page.setHash('#top')
    page.setHash('#/cart')
    page.setHash('#/cart?id=2')
    page.setHash('#/cart?id=3')
    expect(page.screens()).toEqual(['/cart'])
  })

  it('#top のように、/ で始まらない物は、知らせない（飛ぶだけ）。どうしの移りも、知らせない', () => {
    const page = open(PAGE).start()
    page.click('#top')
    page.setHash('#end')
    expect(page.screens()).toEqual([])
    expect(page.location.hash).toBe('#end')
  })

  it('/ で始まる形から、#top や # 無しに戻った時は、/ を知らせる', () => {
    const page = open(PAGE).start()
    page.setHash('#/cart')
    page.setHash('#top')
    page.setHash('#/cart')
    page.setHash('')
    expect(page.screens()).toEqual(['/cart', '/', '/cart', '/'])
  })

  it('形が isScreenPath に合わない path は、知らせない（空白、//、/../、長すぎる物）', () => {
    const page = open(PAGE).start()
    for (const hash of ['#/a b', '#/a%20b', '#//x', '#/a/../b', '#/a/./b', `#/${'a'.repeat(512)}`, '#/a\\b']) page.setHash(hash)
    expect(page.screens()).toEqual([])
    // 通る形に戻れば、知らせる
    page.setHash('#/ok')
    expect(page.screens()).toEqual(['/ok'])
  })

  it('知らせは、枠の外の読み取り（readScreenReport）を通る形', () => {
    const page = open(PAGE).start()
    page.setHash('#/cart')
    const [report] = page.sent.filter((message) => 'screen' in message)
    expect(readScreenReport(report)).toBe('/cart')
  })

  it('部品の地図を測る枠（withSurvey）でも、同じ', () => {
    const page = open(PAGE, { withSurvey: true }).start()
    page.click('#/cart')
    expect(page.screens()).toEqual(['/cart'])
  })
})

describe('枠の名前の path の画面から開く', () => {
  const name = frameName('/cart', '')

  it('<head> の頭に足したスクリプトが、ページのスクリプトより先に、# の後ろを /cart にする。知らせない', () => {
    const seen: string[] = []
    const page = open(PAGE, { name })
    page.start(() => seen.push(page.location.hash))
    expect(page.early).toBe(true)
    // ページのスクリプトが動く所（終わりに足した物の前）で、もう #/cart
    expect(seen).toEqual(['#/cart'])
    expect(page.screens()).toEqual([])
    // その後、別の画面へ移れば、知らせる
    page.setHash('#/home')
    expect(page.screens()).toEqual(['/home'])
  })

  it('足したスクリプトは、<head> を開く印の直後に入る。HTML の中身は写さない', () => {
    const bytes = encode(PAGE)
    const parts = htmlParts(bytes)
    expect(parts).toHaveLength(4)
    const [before, early, after] = parts as [Uint8Array, string, Uint8Array, string]
    expect(new TextDecoder().decode(before)).toBe('<!doctype html><html><head>')
    expect(early).toMatch(/^<script>.*<\/script>$/)
    expect(new TextDecoder().decode(after)).toBe(PAGE.slice('<!doctype html><html><head>'.length))
    expect(before.buffer).toBe(bytes.buffer)
    expect(after.buffer).toBe(bytes.buffer)
  })

  it('<head> が無い時は <html> の後ろ。どちらも無い時は、頭に足さず、終わりに足した物が、# の後ろを直す', () => {
    const html = open('<html lang="ja"><body>x</body></html>', { name })
    expect(html.early).toBe(true)
    const bare = open('<p>こんにちは</p>', { name })
    expect(bare.early).toBe(false)
    bare.start()
    expect(bare.location.hash).toBe('#/cart')
    expect(bare.screens()).toEqual([])
  })

  it('文字コードの書き込み（<meta charset>）が頭の 1024 バイトの中にある時は、その後ろに足す（書き込みが 1024 バイトの外へ出ない）', () => {
    const meta = '<meta http-equiv="Content-Type" content="text/html; charset=Shift_JIS">'
    const html = `<!doctype html><!-- ${'x'.repeat(700)} --><html><head>${meta}<title>t</title></head><body></body></html>`
    const parts = htmlParts(encode(html)) as [Uint8Array, string, Uint8Array, string]
    expect(parts).toHaveLength(4)
    expect(new TextDecoder().decode(parts[0]).endsWith(`<head>${meta}`)).toBe(true)
    expect(parts[0].length).toBeLessThan(1024)
    // 書き込みが無い HTML は、<head> の直後
    expect(new TextDecoder().decode((htmlParts(encode(PAGE)) as [Uint8Array])[0])).toBe('<!doctype html><html><head>')
  })

  it('コメントの中の <head> は、タグと見ない', () => {
    const parts = htmlParts(encode('<!-- <head> --><html><head><title>t</title></head></html>')) as [Uint8Array, string, Uint8Array, string]
    expect(new TextDecoder().decode(parts[0])).toBe('<!-- <head> --><html><head>')
  })

  it('<header> や <heading> は、<head> と見ない', () => {
    expect(open('<body><header>x</header></body>').early).toBe(false)
  })

  it('# の後ろが、もう同じ時は、直さない。/ の最初の画面は、何もしない', () => {
    const page = open(PAGE, { name, hash: '#/cart' }).start()
    expect(page.location.hash).toBe('#/cart')
    const top = open(PAGE).start()
    expect(top.location.hash).toBe('')
  })

  it('形の違う path の名前では、開かない', () => {
    for (const bad of ['//x', '/a b', '/a/../b']) {
      const page = open(PAGE, { name: `${FRAME_SCREEN_NAME}${bad}` }).start()
      expect(page.location.hash).toBe('')
    }
  })

  it('名前に、同じ画面の中の飛び先（pre-11:hash:）も並ぶ時は、飛び先まで飛ぶ', () => {
    const page = open(PAGE, { name: frameName('/cart', '#section') }).start()
    expect(page.location.hash).toBe('#section')
    // 飛んで、/ で始まらない形になったので、/ を知らせる（枠が読み直された直後は、外は、触っていない物として数えない）
    expect(page.screens()).toEqual(['/'])
  })

  it('# の後ろが / で始まる飛び先の時は、その画面の知らせは、飛んだ時に届く', () => {
    const page = open(PAGE, { name: `${FRAME_HASH_NAME}#/cart` }).start()
    expect(page.location.hash).toBe('#/cart')
    expect(page.screens()).toEqual(['/cart'])
  })
})

describe('Web のアプリの版と Kotlin の版には、足さない', () => {
  const name = frameName('/cart', '')
  const marked = {
    'Web のアプリの版（frameShim の印）': `<!doctype html><html><head><script>const named = /^${FRAME_SCREEN_NAME}(\\/[^\\n]*)/</script></head><body></body></html>`,
    'Kotlin の版（runtime の印）': '<!doctype html><html><head><script>parent.postMessage({ kind: "pre-11:kotlin" }, "*")</script></head><body></body></html>',
  }

  for (const [label, html] of Object.entries(marked)) {
    it(`${label}: <head> の頭には足さず、# の後ろを変えず、# の移りも知らせない`, () => {
      const page = open(html, { name })
      expect(page.early).toBe(false)
      expect(page.parts).toHaveLength(2)
      page.start()
      expect(page.location.hash).toBe('')
      expect(page.listeners.hashchange).toBeUndefined()
      page.click('#/cart')
      page.setHash('#/home')
      expect(page.screens()).toEqual([])
    })

    it(`${label}: ほかの足した物（同じ画面の中の飛び先）は、今までどおり`, () => {
      const page = open(html, { name: frameName(null, '#section') }).start()
      expect(page.location.hash).toBe('#section')
    })
  }

  it('本物の frameShim と Kotlin の runtime が持つ印の文字で、見分けがつく（印の文字が変わったら、ここで落ちる）', () => {
    for (const real of [shimSource, player]) {
      const parts = htmlParts(encode(`<!doctype html><html><head><script>${real}</script></head><body></body></html>`))
      expect(parts).toHaveLength(2)
    }
  })

  it('UTF-16 の HTML には、何も足さない', () => {
    const utf16 = new Uint8Array([0xff, 0xfe, 0x3c, 0x00])
    expect(htmlParts(utf16)).toEqual([utf16])
  })

  it('足す物は、英数字と記号だけ。var を使わない', () => {
    for (const parts of [htmlParts(encode(PAGE)), htmlParts(encode(PAGE), true), htmlParts(encode(marked['Kotlin の版（runtime の印）']))]) {
      for (const part of parts) {
        if (typeof part !== 'string') continue
        expect([...part].every((char) => char.charCodeAt(0) < 0x80)).toBe(true)
        expect(part).not.toMatch(/\bvar\b/)
      }
    }
  })

  it('Shift_JIS など、ASCII のつづきの HTML でも、<head> の後ろに足す', () => {
    const sjis = new Uint8Array([...encode('<html><head>'), 0x83, 0x65, ...encode('</head><body></body></html>')])
    const parts = htmlParts(sjis)
    expect(parts).toHaveLength(4)
    expect(parts[0]).toEqual(sjis.subarray(0, '<html><head>'.length))
  })
})
