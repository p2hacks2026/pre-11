// 画面いっぱいの入れ物が送られる HTML でも、電球が付いてくる（決まり「電球と画面の位置」）。枠に足すスクリプトを、作り物の画面で動かす。
import { describe, expect, it } from 'vitest'
import { FRAME_MESSAGE, htmlParts, isPressed } from './html-frame.ts'

type Report = { height?: number; scroll?: number; measured?: boolean; parts?: { y: number }[] }
type Box = {
  nodeType: 1
  isConnected: boolean
  scrollTop: number
  scrollHeight: number
  clientHeight: number
  overflowY: string
  overflowX: string
  rect: { top: number; bottom: number; left: number; right: number }
  getBoundingClientRect: () => Box['rect']
  checkVisibility?: () => boolean
}

const box = (over: Partial<Box> = {}): Box => {
  const made: Box = {
    nodeType: 1,
    isConnected: true,
    scrollTop: 0,
    scrollHeight: 1060,
    clientHeight: 800,
    overflowY: 'auto',
    overflowX: 'hidden',
    rect: { top: 0, bottom: 800, left: 0, right: 1280 },
    getBoundingClientRect: () => made.rect,
    ...over,
  }
  return made
}

type Options = { documentHeight?: number; html?: string; body?: Partial<Box>; scrollingElement?: 'body'; withSurvey?: boolean }

/** 高さ 800・幅 1280 の枠で、中の入れ物が boxes の HTML を開く */
function open(boxes: unknown[], options: Options = {}) {
  const code = String(htmlParts(new Uint8Array(0), options.withSurvey)[1]).replace(/^[\s\S]*<script>/, '').replace(/<\/script>$/, '')
  const sent: Report[] = []
  const listeners: Record<string, ((event: unknown) => void)[]> = {}
  const timers: (() => void)[] = []
  const parent = { postMessage: (message: Report) => sent.push(message) }
  const body = box({ overflowY: 'visible', overflowX: 'visible', scrollHeight: 800, ...options.body })
  const documentElement = { scrollHeight: options.documentHeight ?? 800, overflowY: options.html ?? 'visible', overflowX: options.html ?? 'visible', getBoundingClientRect: () => ({ width: 1280 }) }
  const document = {
    readyState: 'complete',
    documentElement,
    body: Object.assign(body, { getElementsByTagName: () => boxes }),
    scrollingElement: options.scrollingElement === 'body' ? body : documentElement,
  }
  const addEventListener = (type: string, listener: (event: unknown) => void) => (listeners[type] ??= []).push(listener)
  new Function('document', 'addEventListener', 'parent', 'scrollX', 'scrollY', 'scrollTo', 'innerWidth', 'innerHeight', 'getComputedStyle', 'setTimeout', 'setInterval', code)(
    document,
    addEventListener,
    parent,
    0,
    0,
    () => {},
    1280,
    800,
    (element: unknown) => element,
    (f: () => void) => f(),
    (f: () => void) => timers.push(f),
  )
  const fire = (type: string, event: unknown) => (listeners[type] ?? []).forEach((listener) => listener(event))
  return {
    sent,
    body,
    documentElement,
    fire,
    tick: () => timers.forEach((timer) => timer()),
    order: (scrollTo: number) => fire('message', { source: parent, data: { kind: FRAME_MESSAGE, scrollTo } }),
    measure: (source: unknown = parent) => fire('message', { source, data: { kind: FRAME_MESSAGE, measure: true } }),
  }
}

describe('画面いっぱいの入れ物が送られる HTML', () => {
  it('中身の高さに、入れ物の送れる分が入る（文書も送れる時は、足し合わせる）', () => {
    expect(open([box()]).sent[0]).toMatchObject({ height: 1060, scroll: 0 })
    expect(open([box()], { documentHeight: 900 }).sent[0]).toMatchObject({ height: 1160 })
  })

  it('入れ物を送ると、送った位置が外へ知らされる', () => {
    const main = box()
    const page = open([main])
    main.scrollTop = 200
    page.fire('scroll', { target: main })
    expect(page.sent.at(-1)).toMatchObject({ scroll: 200 })
  })

  it('外から言われた位置まで入れ物を送り、実際の位置を返す', () => {
    const main = box()
    const page = open([main])
    page.order(260)
    expect(main.scrollTop).toBe(260)
    expect(page.sent.at(-1)).toMatchObject({ scroll: 260 })
  })

  it('送れる物が無くて送れなかった時は、0 を返す（電球の層だけがずれないように）', () => {
    const page = open([])
    page.order(260)
    expect(page.sent.at(-1)).toMatchObject({ scroll: 0 })
  })

  it('全面を覆わない入れ物（上や下に帯がある・左に欄がある・小さい欄）と、見えない物は、追いかけない', () => {
    const others = [
      box({ rect: { top: 56, bottom: 800, left: 0, right: 1280 } }),
      box({ rect: { top: 0, bottom: 744, left: 0, right: 1280 } }),
      box({ rect: { top: 0, bottom: 800, left: 240, right: 1280 } }),
      box({ rect: { top: 0, bottom: 800, left: -1280, right: 0 } }),
      box({ checkVisibility: () => false }),
      box({ scrollHeight: 800 }),
      box({ overflowY: 'hidden' }),
    ]
    const page = open(others)
    expect(page.sent[0]).toMatchObject({ height: 800 })
    for (const element of others) {
      element.scrollTop = 100
      page.fire('scroll', { target: element })
    }
    expect(page.sent).toHaveLength(1)
  })

  it('body が自分で送る時（html が visible でない）は追いかけ、画面そのものの送りになる body は数えない', () => {
    const own = { overflowY: 'auto', overflowX: 'hidden', scrollHeight: 1337 }
    expect(open([], { html: 'hidden', body: own }).sent[0]).toMatchObject({ height: 1337 })
    expect(open([], { documentHeight: 1337, body: own }).sent[0]).toMatchObject({ height: 1337 })
    // DOCTYPE の無い HTML では、body が文書そのもの。2回数えない
    const quirks = open([], { html: 'hidden', body: own, scrollingElement: 'body' })
    quirks.body.scrollTop = 300
    quirks.fire('scroll', { target: quirks.body })
    expect(quirks.sent.at(-1)).toMatchObject({ scroll: 0 })
  })

  it('入れ物が取り外された・隠れた時は、送りの出来事が無くても、位置を知らせ直す', () => {
    for (const gone of [(main: Box) => (main.isConnected = false), (main: Box) => (main.clientHeight = 0)]) {
      const main = box()
      const page = open([main])
      main.scrollTop = 200
      page.fire('scroll', { target: main })
      gone(main)
      page.tick()
      expect(page.sent.at(-1)).toMatchObject({ scroll: 0 })
    }
  })

  it('部品の地図の縦の位置は、入れ物を送った分を足す', () => {
    const part = { tagName: 'BUTTON', textContent: 'ok', firstChild: null, getBoundingClientRect: () => ({ left: 10, top: 20, width: 30, height: 40 }) }
    const main = box({ scrollTop: 100 })
    const page = open([Object.assign(main, { tagName: 'MAIN', firstChild: null, contains: (e: unknown) => e === part }), part], { withSurvey: true })
    expect(page.sent[0].parts?.find((one) => one.y === 120)).toBeTruthy()
  })
})

describe('画面の中を押した知らせ（決まり「触った後」）', () => {
  const at = (x: number, y: number, over: object = {}) => ({ isTrusted: true, isPrimary: true, button: 0, pointerId: 1, clientX: x, clientY: y, ...over })
  const presses = (page: ReturnType<typeof open>) => page.sent.filter((report) => isPressed({ ...report, kind: FRAME_MESSAGE })).length

  it('ほとんど動かさずに押して離すと、知らせる', () => {
    const page = open([])
    page.fire('pointerdown', at(100, 100))
    page.fire('pointerup', at(104, 97))
    expect(presses(page)).toBe(1)
  })

  it('指で動かして送った時（途中で大きく動く・ブラウザが送りに使う）は、知らせない', () => {
    const page = open([])
    page.fire('pointerdown', at(100, 100))
    page.fire('pointermove', at(100, 160))
    page.fire('pointerup', at(100, 100))
    page.fire('pointerdown', at(100, 100))
    page.fire('pointercancel', at(100, 100))
    page.fire('pointerup', at(100, 100))
    page.fire('pointerdown', at(100, 100))
    page.fire('pointerup', at(100, 140))
    expect(presses(page)).toBe(0)
  })

  it('右のボタン、スクロールバーの上、スクリプトが作った出来事は、知らせない', () => {
    const page = open([])
    page.fire('pointerdown', at(100, 100, { button: 2 }))
    page.fire('pointerup', at(100, 100, { button: 2 }))
    page.fire('pointerdown', at(100, 100, { target: { nodeType: 1, clientWidth: 285, clientHeight: 400 }, offsetX: 290, offsetY: 20 }))
    page.fire('pointerup', at(100, 100))
    page.fire('pointerdown', at(100, 100, { isTrusted: false }))
    page.fire('pointerup', at(100, 100, { isTrusted: false }))
    page.fire('input', { isTrusted: false })
    page.fire('click', { isTrusted: false, detail: 0, button: 0 })
    expect(presses(page)).toBe(0)
  })

  it('欄にキーで書いた時と、キーでボタンを押した時は、知らせる（知らせるのは1回だけ）', () => {
    const page = open([])
    page.fire('input', { isTrusted: true })
    expect(presses(page)).toBe(1)
    page.fire('click', { isTrusted: true, detail: 0, button: 0 })
    page.fire('input', { isTrusted: true })
    expect(presses(page)).toBe(1)
    page.measure()
    page.fire('input', { isTrusted: true })
    expect(presses(page)).toBe(2)
    const keys = open([])
    keys.fire('click', { isTrusted: true, detail: 0, button: 0 })
    expect(presses(keys)).toBe(1)
  })

  it('指とペンは、押し離しで少しぶれても、押したと数える。マウスは、大きめのぶれまで', () => {
    const touch = open([])
    touch.fire('pointerdown', at(100, 100, { pointerType: 'touch' }))
    touch.fire('pointermove', at(112, 108, { pointerType: 'touch' }))
    touch.fire('pointerup', at(112, 108, { pointerType: 'touch' }))
    expect(presses(touch)).toBe(1)
    const mouse = open([])
    mouse.fire('pointerdown', at(100, 100, { pointerType: 'mouse' }))
    mouse.fire('pointermove', at(112, 108, { pointerType: 'mouse' }))
    mouse.fire('pointerup', at(112, 108, { pointerType: 'mouse' }))
    expect(presses(mouse)).toBe(0)
  })

  it('2本目の指、中ボタン、押している間に別のポインタが来た時は、知らせない。ホイールだけでは、何も送らない', () => {
    const page = open([])
    page.fire('pointerdown', at(100, 100, { isPrimary: false, pointerId: 2 }))
    page.fire('pointerup', at(100, 100, { isPrimary: false, pointerId: 2 }))
    page.fire('pointerdown', at(100, 100, { button: 1 }))
    page.fire('pointerup', at(100, 100, { button: 1 }))
    page.fire('pointerdown', at(100, 100))
    page.fire('pointerup', at(100, 100, { pointerId: 9 }))
    page.fire('wheel', { isTrusted: true, deltaY: 300 })
    expect(presses(page)).toBe(0)
  })

  it('html や body の空き地を押した時は、スクロールバーと見なさない', () => {
    const page = open([])
    page.fire('pointerdown', at(100, 100, { target: Object.assign(page.documentElement, { nodeType: 1, clientWidth: 1280, clientHeight: 800 }), offsetX: 100, offsetY: 900 }))
    page.fire('pointerup', at(100, 100))
    expect(presses(page)).toBe(1)
  })
})

describe('部品の地図を測る知らせ（決まり「部品の枠と透ける電球」）', () => {
  const part = { tagName: 'BUTTON', textContent: 'ok', firstChild: null, getBoundingClientRect: () => ({ left: 10, top: 20, width: 30, height: 40 }) }

  it('開き終えた時は測らず、外から言われた時だけ、部品の地図を知らせる', () => {
    const page = open([part])
    expect(page.sent[0].parts).toBeUndefined()
    page.measure()
    expect(page.sent.at(-1)).toMatchObject({ measured: true, height: 800, parts: [{ tag: 'button', text: 'ok', x: 10, y: 20, w: 30, h: 40 }] })
  })

  it('親でない所からの言い付けには、答えない', () => {
    const page = open([part])
    const before = page.sent.length
    page.measure({ postMessage: () => {} })
    expect(page.sent.length).toBe(before)
  })
})
