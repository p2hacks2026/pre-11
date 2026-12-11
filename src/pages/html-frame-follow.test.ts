// 画面いっぱいの入れ物が送られる HTML でも、電球が付いてくる（決まり「電球と画面の位置」）。枠に足すスクリプトを、作り物の画面で動かす。
import { describe, expect, it } from 'vitest'
import { FRAME_MESSAGE, htmlParts } from './html-frame.ts'

type Report = { height?: number; scroll?: number; parts?: { y: number }[] }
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
    fire,
    tick: () => timers.forEach((timer) => timer()),
    order: (scrollTo: number) => fire('message', { source: parent, data: { kind: FRAME_MESSAGE, scrollTo } }),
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
