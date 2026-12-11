// 画面いっぱいの入れ物が送られる HTML でも、電球が付いてくる（決まり「電球と画面の位置」）。枠に足すスクリプトを、作り物の画面で動かす。
import { describe, expect, it } from 'vitest'
import { FRAME_MESSAGE, htmlParts } from './html-frame.ts'

type Report = { height?: number; scroll?: number }
type Box = { nodeType: 1; isConnected: boolean; scrollTop: number; scrollHeight: number; clientHeight: number; clientWidth: number; overflowY: string }

const box = (over: Partial<Box> = {}): Box => ({ nodeType: 1, isConnected: true, scrollTop: 0, scrollHeight: 1060, clientHeight: 800, clientWidth: 1280, overflowY: 'auto', ...over })

/** 高さ 800・幅 1280 の枠で、中の入れ物が boxes の HTML を開く */
function open(boxes: Box[]) {
  const code = String(htmlParts(new Uint8Array(0))[1]).replace(/^[\s\S]*<script>/, '').replace(/<\/script>$/, '')
  const sent: Report[] = []
  const listeners: Record<string, ((event: unknown) => void)[]> = {}
  const parent = { postMessage: (message: Report) => sent.push(message) }
  const document = {
    readyState: 'complete',
    documentElement: { scrollHeight: 800, getBoundingClientRect: () => ({ width: 1280 }) },
    body: { scrollHeight: 800, clientHeight: 800, clientWidth: 1280, overflowY: 'visible', getElementsByTagName: () => boxes },
  }
  const addEventListener = (type: string, listener: (event: unknown) => void) => (listeners[type] ??= []).push(listener)
  new Function('document', 'addEventListener', 'parent', 'scrollY', 'scrollTo', 'innerWidth', 'innerHeight', 'getComputedStyle', 'setTimeout', code)(
    document,
    addEventListener,
    parent,
    0,
    () => {},
    1280,
    800,
    (element: Box) => element,
    (f: () => void) => f(),
  )
  const fire = (type: string, event: unknown) => (listeners[type] ?? []).forEach((listener) => listener(event))
  return { sent, fire, order: (scrollTo: number) => fire('message', { source: parent, data: { kind: FRAME_MESSAGE, scrollTo } }) }
}

describe('中の入れ物が送られる HTML', () => {
  it('中身の高さに、入れ物の送れる分が入る', () => {
    expect(open([box()]).sent[0]).toMatchObject({ height: 1060, scroll: 0 })
  })

  it('入れ物を送ると、送った位置が外へ知らされる', () => {
    const main = box()
    const page = open([main])
    main.scrollTop = 200
    page.fire('scroll', { target: main })
    expect(page.sent.at(-1)).toMatchObject({ scroll: 200 })
  })

  it('外から言われた位置まで、入れ物を送る', () => {
    const main = box()
    open([main]).order(260)
    expect(main.scrollTop).toBe(260)
  })

  it('小さい入れ物（一覧の欄）と、横に送る入れ物は、追いかけない', () => {
    const list = box({ clientWidth: 360 })
    const low = box({ clientHeight: 300 })
    const across = box({ scrollHeight: 800 })
    const page = open([list, low, across])
    expect(page.sent[0]).toMatchObject({ height: 800 })
    for (const element of [list, low, across]) {
      element.scrollTop = 100
      page.fire('scroll', { target: element })
    }
    expect(page.sent).toHaveLength(1)
  })

  it('取り外された入れ物の分は、数えない', () => {
    const main = box()
    const page = open([main])
    main.scrollTop = 200
    main.isConnected = false
    page.fire('scroll', { target: { nodeType: 9 } })
    expect(page.sent.at(-1)).toMatchObject({ scroll: 0 })
  })
})
