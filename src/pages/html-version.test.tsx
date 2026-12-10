import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { type Place, createPlace } from '../api/places.ts'
import App from '../App.tsx'
import { refuseReason } from './new-place.ts'
import { ReviewView } from './ReviewPage.tsx'

// 決まり「HTML の置き方」の、画面の側。

afterEach(() => vi.unstubAllGlobals())

describe('新しく始めるで、HTML を選ぶ', () => {
  const html = renderToString(
    <StaticRouter location="/new">
      <App />
    </StaticRouter>,
  )

  it('HTML のファイル1つは、受け取る', () => {
    expect(refuseReason({ size: 10, type: 'text/html' })).toBeNull()
  })

  it('「HTML を選ぶ」で、HTML のファイルを選べる', () => {
    const input = /<input\b[^>]*data-part="html-file"[^>]*>/.exec(html)?.[0] ?? ''
    expect(input).toContain('type="file"')
    expect(input).toContain('.html')
  })

  it('出る幅は、最初は「スマホの幅」が選ばれている', () => {
    const radio = (value: string) => html.match(new RegExp(`<input\\b[^>]*value="${value}"[^>]*>`))?.[0] ?? ''
    expect(radio('phone')).toContain('checked=""')
    expect(radio('pc')).not.toContain('checked')
  })
})

describe('HTML の場を作る（createPlace）', () => {
  function fakeFetch() {
    const calls: RequestInit[] = []
    vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
      calls.push(init ?? {})
      return Response.json({ placeId: 'abc123' }, { status: 201 })
    })
    return calls
  }

  it('HTML の時は、選んだ幅を X-Html-Width で送る', async () => {
    const calls = fakeFetch()
    const file = new File(['<p>a</p>'], '画面.html', { type: 'text/html' })
    await createPlace(file, '作る人', undefined, 'pc')
    expect(new Headers(calls[0].headers).get('X-Html-Width')).toBe('pc')
    expect(new Headers(calls[0].headers).get('Content-Type')).toBe('text/html')
  })

  it('画像の時は、幅を送らない', async () => {
    const calls = fakeFetch()
    const file = new File([new Uint8Array([1])], '画面.png', { type: 'image/png' })
    await createPlace(file, '作る人', undefined, 'pc')
    expect(new Headers(calls[0].headers).get('X-Html-Width')).toBeNull()
  })
})

describe('レビューの場に、HTML の版を出す', () => {
  const place = (htmlWidth: 'phone' | 'pc'): Place => ({
    id: 'abc123',
    createdAt: '2026-12-10T00:00:00.000Z',
    createdBy: '作る人',
    versions: [
      { number: 1, kind: 'html', htmlWidth, fileName: '画面.html', fileUrl: '/api/places/abc123/versions/1/file', createdAt: '2026-12-10T00:00:00.000Z', createdBy: '作る人' },
    ],
    notices: [],
  })
  const view = (htmlWidth: 'phone' | 'pc') =>
    renderToString(
      <StaticRouter location="/review/abc123">
        <ReviewView placeId="abc123" place={place(htmlWidth)} loading={false} />
      </StaticRouter>,
    )

  it('HTML のまま、閉じた枠（sandbox）の中に出す。画像としては出さない', () => {
    const shown = view('pc')
    const frame = /<iframe\b[^>]*>/.exec(shown)?.[0] ?? ''
    expect(frame).toContain('data-part="version-html"')
    expect(frame).toContain('src="/api/places/abc123/versions/1/file"')
    // allow-same-origin を付けない（HTML の中から、このサイトの名前で動けない）
    expect(frame).toContain('sandbox="allow-scripts"')
    expect(frame).not.toContain('allow-same-origin')
    expect(shown).not.toContain('data-part="version-image"')
  })

  it('選んだ幅の大きさのまま描く（PC の幅は 1280、スマホの幅は 375）', () => {
    expect(/<iframe\b[^>]*>/.exec(view('pc'))?.[0]).toContain('width="1280"')
    expect(/<iframe\b[^>]*>/.exec(view('phone'))?.[0]).toContain('width="375"')
  })

  it('選んだ幅より大きくは伸ばさない', () => {
    expect(view('phone')).toMatch(/data-part="version-screen"[^>]*style="max-width:375px"|style="max-width:375px"[^>]*data-part="version-screen"/)
  })
})
