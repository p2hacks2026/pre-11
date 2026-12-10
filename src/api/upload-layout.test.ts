import { afterEach, describe, expect, it, vi } from 'vitest'
import { type Layout, MAX_LAYOUT_BYTES } from '../../shared/layout.ts'
import { addVersion, createPlace } from './places.ts'

// 決まり「気づきが付いてくる」: HTML を送る時、端末で測った部品の地図を、本文の頭に付ける。
// 測る所（measureHtml）は、ブラウザの枠が要るので、まねに差し替える

const measured: { layout: Layout | null } = { layout: null }
vi.mock('./measure-html.ts', () => ({ measureHtml: async () => measured.layout }))

type Call = { url: string; init: RequestInit | undefined }
function fakeFetch(response: () => Response) {
  const calls: Call[] = []
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    calls.push({ url, init })
    return response()
  })
  return calls
}
afterEach(() => vi.unstubAllGlobals())

const html = new File(['<!doctype html><button>送る</button>'], '画面.html', { type: 'text/html' })
const layout: Layout = { width: 375, height: 812, parts: [{ tag: 'button', text: '送る', x: 8, y: 8, w: 50, h: 20 }] }

describe('HTML を送る時の、部品の地図', () => {
  it('測れた時は、本文が「地図、続けてファイル」になり、地図の長さを X-Layout-Length で知らせる', async () => {
    measured.layout = layout
    const calls = fakeFetch(() => Response.json({ placeId: 'abc123' }, { status: 201 }))
    await createPlace(html, '作る人')
    const headers = new Headers(calls[0].init?.headers)
    const head = new TextEncoder().encode(JSON.stringify(layout))
    expect(headers.get('X-Layout-Length')).toBe(String(head.byteLength))
    const body = new Uint8Array(await (calls[0].init!.body as Blob).arrayBuffer())
    expect(body).toEqual(new Uint8Array([...head, ...new Uint8Array(await html.arrayBuffer())]))
  })

  it('測れなかった時と、地図が上限より大きい時は、ファイルだけを送る（地図の無い版になる）', async () => {
    const big: Layout = { width: 375, height: 812, parts: Array.from({ length: 3000 }, (_, index) => ({ tag: 'p', text: 'あ'.repeat(200), x: 0, y: index, w: 10, h: 1 })) }
    expect(new TextEncoder().encode(JSON.stringify(big)).byteLength).toBeGreaterThan(MAX_LAYOUT_BYTES)
    for (const one of [null, big]) {
      measured.layout = one
      const calls = fakeFetch(() => Response.json({ number: 2 }, { status: 201 }))
      await addVersion('abc123', html, '直す人', 'phone', { numbers: [1], base: 1 })
      expect(new Headers(calls[0].init?.headers).get('X-Layout-Length')).toBeNull()
      expect(calls[0].init?.body).toBe(html)
    }
  })
})
