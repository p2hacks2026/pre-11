import { describe, expect, it } from 'vitest'
import { handle } from './index.ts'
import { fakeEnv } from './testing/fakes.ts'

// 決まり「HTML の置き方」の、Worker の側。

// ほかのファイル（style.css と app.js）を読む HTML。読めなくても、断らずにそのまま置く
const html = new TextEncoder().encode('<!doctype html><link rel="stylesheet" href="style.css"><script src="app.js"></script><p>こんにちは</p>')

function createHtml(headers: Record<string, string> = {}) {
  return new Request('https://example.test/api/places', {
    method: 'POST',
    body: html,
    headers: {
      'Content-Type': 'text/html',
      'Content-Length': String(html.byteLength),
      'X-File-Name': encodeURIComponent('画面.html'),
      'X-Name': encodeURIComponent('作る人'),
      'X-Html-Width': 'pc',
      ...headers,
    },
  })
}
const get = (path: string) => new Request(`https://example.test${path}`)

describe('HTML の版を置く（決まり「HTML の置き方」）', () => {
  it('HTML のファイル1つを送ると、場と、HTML の版ができる。出る幅を覚える', async () => {
    const { env, DB, FILES } = fakeEnv()
    const response = await handle(createHtml(), env)
    expect(response.status).toBe(201)
    const { placeId } = (await response.json()) as { placeId: string }
    expect(DB.rows('SELECT number, kind, content_type, file_name, html_width FROM versions')).toEqual([
      { number: 1, kind: 'html', content_type: 'text/html', file_name: '画面.html', html_width: 'pc' },
    ])
    expect(FILES.files.get(`places/${placeId}/versions/1`)?.bytes).toEqual(html)
  })

  it('ほかのファイルを読む HTML も、断らずに置く', async () => {
    const { env } = fakeEnv()
    expect((await handle(createHtml({ 'X-Html-Width': 'phone' }), env)).status).toBe(201)
  })

  it('出る幅が無い時と、決めた語でない時は、断って、場も版もファイルも残さない', async () => {
    for (const width of ['', 'tablet', 'PC']) {
      const { env, DB, FILES } = fakeEnv()
      const response = await handle(createHtml({ 'X-Html-Width': width }), env)
      expect(response.status, width).toBe(400)
      expect(await response.json(), width).toEqual({ error: 'no_html_width' })
      expect(DB.rows('SELECT id FROM places'), width).toEqual([])
      expect(FILES.files.size, width).toBe(0)
    }
  })

  it('画像の版には、出る幅を覚えない（送られても使わない）', async () => {
    const { env, DB } = fakeEnv()
    const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1])
    const request = new Request('https://example.test/api/places', {
      method: 'POST',
      body: png,
      headers: {
        'Content-Type': 'image/png',
        'Content-Length': String(png.byteLength),
        'X-File-Name': encodeURIComponent('画面.png'),
        'X-Name': encodeURIComponent('作る人'),
        'X-Html-Width': 'pc',
      },
    })
    expect((await handle(request, env)).status).toBe(201)
    expect(DB.rows('SELECT kind, html_width FROM versions')).toEqual([{ kind: 'image', html_width: null }])
  })

  it('場を読むと、HTML の版には、種類と出る幅が付いて返る', async () => {
    const { env } = fakeEnv()
    const { placeId } = (await (await handle(createHtml(), env)).json()) as { placeId: string }
    const place = (await (await handle(get(`/api/places/${placeId}`), env)).json()) as { versions: unknown[] }
    expect(place.versions).toMatchObject([{ number: 1, kind: 'html', htmlWidth: 'pc', fileName: '画面.html' }])
  })

  it('HTML のファイルは、UTF-8 の HTML として、閉じた所（sandbox）で動く形で返る', async () => {
    const { env } = fakeEnv()
    const { placeId } = (await (await handle(createHtml(), env)).json()) as { placeId: string }
    const response = await handle(get(`/api/places/${placeId}/versions/1/file`), env)
    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Type')).toBe('text/html; charset=utf-8')
    // allow-same-origin が無いので、HTML の中から、このサイトの名前で動けない
    expect(response.headers.get('Content-Security-Policy')).toBe('sandbox allow-scripts')
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(html)
  })

  it('文字コードを書いてある HTML は、UTF-8 と決めつけずに返す（書き込みに従わせる）', async () => {
    const { env } = fakeEnv()
    const sjis = new TextEncoder().encode('<html><head><meta charset="Shift_JIS"></head><body>a</body></html>')
    const request = new Request('https://example.test/api/places', {
      method: 'POST',
      body: sjis,
      headers: { 'Content-Type': 'text/html', 'Content-Length': String(sjis.byteLength), 'X-File-Name': 'a.html', 'X-Name': 'a', 'X-Html-Width': 'phone' },
    })
    const { placeId } = (await (await handle(request, env)).json()) as { placeId: string }
    const response = await handle(get(`/api/places/${placeId}/versions/1/file`), env)
    expect(response.headers.get('Content-Type')).toBe('text/html')
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(sjis)
  })

  it('画像のファイルには、sandbox を付けない', async () => {
    const { env } = fakeEnv()
    const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1])
    const request = new Request('https://example.test/api/places', {
      method: 'POST',
      body: png,
      headers: { 'Content-Type': 'image/png', 'Content-Length': String(png.byteLength), 'X-File-Name': 'a.png', 'X-Name': 'a' },
    })
    const { placeId } = (await (await handle(request, env)).json()) as { placeId: string }
    const response = await handle(get(`/api/places/${placeId}/versions/1/file`), env)
    expect(response.headers.get('Content-Security-Policy')).toBeNull()
  })
})
