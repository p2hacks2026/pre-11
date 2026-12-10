import { describe, expect, it, vi } from 'vitest'
import { MAX_FILE_BYTES } from '../shared/files.ts'
import { handle } from './index.ts'
import { newPassword, newPlaceId } from './places.ts'
import { fakeEnv } from './testing/fakes.ts'

const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])

function createRequest(options: { body?: Uint8Array | null; headers?: Record<string, string> } = {}) {
  const body = options.body === undefined ? png : options.body
  return new Request('https://example.test/api/places', {
    method: 'POST',
    body,
    headers: {
      'Content-Type': 'image/png',
      'Content-Length': String(body?.byteLength ?? 0),
      'X-File-Name': encodeURIComponent('画面 1.png'),
      'X-Name': encodeURIComponent('見る人'),
      ...options.headers,
    },
  })
}
const get = (path: string) => new Request(`https://example.test${path}`)

describe('場を作る（POST /api/places）', () => {
  it('画像を送ると、場と、1つ目の版ができて、ファイルが置かれる', async () => {
    const { env, DB, FILES } = fakeEnv()
    const response = await handle(createRequest(), env)
    expect(response.status).toBe(201)
    const { placeId } = (await response.json()) as { placeId: string }
    expect(placeId).toMatch(/^[a-z0-9]{16}$/)

    expect(DB.rows('SELECT id, created_by FROM places')).toEqual([{ id: placeId, created_by: '見る人' }])
    expect(DB.rows('SELECT place_id, number, kind, content_type, file_name, size, created_by FROM versions')).toEqual([
      { place_id: placeId, number: 1, kind: 'image', content_type: 'image/png', file_name: '画面 1.png', size: png.byteLength, created_by: '見る人' },
    ])
    expect([...FILES.files.keys()]).toEqual([`places/${placeId}/versions/1`])
    expect(FILES.files.get(`places/${placeId}/versions/1`)?.bytes).toEqual(png)
  })

  it('ファイルが無い時は、場も版もできない', async () => {
    const { env, DB, FILES } = fakeEnv()
    const response = await handle(createRequest({ body: null }), env)
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'no_file' })
    expect(DB.rows('SELECT * FROM places')).toEqual([])
    expect(FILES.files.size).toBe(0)
  })

  it('上限より大きいファイルは、断って、場も版もできない', async () => {
    const { env, DB, FILES } = fakeEnv()
    const response = await handle(createRequest({ headers: { 'Content-Length': String(MAX_FILE_BYTES + 1) } }), env)
    expect(response.status).toBe(413)
    expect(await response.json()).toEqual({ error: 'too_large' })
    expect(DB.rows('SELECT * FROM places')).toEqual([])
    expect(FILES.files.size).toBe(0)
  })

  it('上限ちょうどの大きさは、断らない', async () => {
    const { env } = fakeEnv()
    const response = await handle(createRequest({ headers: { 'Content-Length': String(MAX_FILE_BYTES) } }), env)
    expect(response.status).toBe(201)
  })

  it('PNG と JPEG のほかは、断る', async () => {
    const { env, DB } = fakeEnv()
    const response = await handle(createRequest({ headers: { 'Content-Type': 'image/gif' } }), env)
    expect(response.status).toBe(415)
    expect(await response.json()).toEqual({ error: 'unsupported_type' })
    expect(DB.rows('SELECT * FROM places')).toEqual([])
    expect((await handle(createRequest({ body: jpeg, headers: { 'Content-Type': 'image/jpeg' } }), env)).status).toBe(201)
  })

  it('中身が、名乗った種類の画像でない時は、断って、場も版もファイルも残さない', async () => {
    const { env, DB, FILES } = fakeEnv()
    const notImage = new TextEncoder().encode('<html>画像ではない</html>')
    for (const body of [notImage, jpeg]) {
      const response = await handle(createRequest({ body }), env)
      expect(response.status).toBe(415)
      expect(await response.json()).toEqual({ error: 'unsupported_type' })
    }
    expect(DB.rows('SELECT * FROM places')).toEqual([])
    expect(FILES.files.size).toBe(0)
  })

  it('名前が無い時は、断る', async () => {
    const { env } = fakeEnv()
    const response = await handle(createRequest({ headers: { 'X-Name': '' } }), env)
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'no_name' })
  })

  it('ファイルの名前が無い時は、断って、場も版もファイルも残さない', async () => {
    const { env, DB, FILES } = fakeEnv()
    const response = await handle(createRequest({ headers: { 'X-File-Name': '' } }), env)
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'no_file' })
    expect(DB.rows('SELECT * FROM places')).toEqual([])
    expect(FILES.files.size).toBe(0)
  })

  it('大きさが 0 の時と、数字でない時は、断って、場も版もファイルも残さない', async () => {
    const { env, DB, FILES } = fakeEnv()
    for (const length of ['0', '-1', '1.5', 'abc']) {
      const response = await handle(createRequest({ headers: { 'Content-Length': length } }), env)
      expect(response.status, length).toBe(400)
      expect(await response.json(), length).toEqual({ error: 'no_file' })
    }
    expect(DB.rows('SELECT * FROM places')).toEqual([])
    expect(FILES.files.size).toBe(0)
  })

  it('種類の書き方が、大文字でも、後ろに「; ...」が付いていても、同じ種類として受け取る', async () => {
    const { env, DB } = fakeEnv()
    for (const type of ['IMAGE/PNG', 'image/png; charset=binary', ' Image/Png ;x=1']) {
      expect((await handle(createRequest({ headers: { 'Content-Type': type } }), env)).status, type).toBe(201)
    }
    expect(DB.rows('SELECT DISTINCT content_type FROM versions')).toEqual([{ content_type: 'image/png' }])
  })

  it('ファイルの名前は、255 文字までを覚える', async () => {
    const { env, DB } = fakeEnv()
    const long = `${'あ'.repeat(300)}.png`
    expect((await handle(createRequest({ headers: { 'X-File-Name': encodeURIComponent(long) } }), env)).status).toBe(201)
    expect(DB.rows('SELECT file_name FROM versions')).toEqual([{ file_name: 'あ'.repeat(255) }])
  })

  it('名前は、20文字まで。21文字の名前は、断って、場も版もファイルも残さない', async () => {
    const { env, DB, FILES } = fakeEnv()
    const response = await handle(createRequest({ headers: { 'X-Name': encodeURIComponent('あ'.repeat(21)) } }), env)
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'name_too_long' })
    expect(DB.rows('SELECT * FROM places')).toEqual([])
    expect(FILES.files.size).toBe(0)

    for (const name of ['あ'.repeat(20), '😀'.repeat(20)]) {
      expect((await handle(createRequest({ headers: { 'X-Name': encodeURIComponent(name) } }), env)).status, name).toBe(201)
    }
    expect(DB.rows('SELECT created_by FROM places ORDER BY created_by')).toEqual([{ created_by: 'あ'.repeat(20) }, { created_by: '😀'.repeat(20) }])
  })

  it('表に書けなかった時は、置いたファイルを片付けて、決めた形（500 と failed）で返す', async () => {
    const { env, DB, FILES } = fakeEnv()
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    DB.batch = async () => {
      throw new Error('表に書けない')
    }
    const response = await handle(createRequest(), env)
    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ error: 'failed' })
    expect(FILES.files.size).toBe(0)
    expect(DB.rows('SELECT * FROM places')).toEqual([])
    // 何が起きたかは、Worker の記録に残す
    expect(logged).toHaveBeenCalledTimes(1)
    logged.mockRestore()
  })

  it('場の番号は、毎回ちがう、英数字16文字', () => {
    const ids = new Set(Array.from({ length: 200 }, newPlaceId))
    expect(ids.size).toBe(200)
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]{16}$/)
  })
})

describe('場を読む（GET /api/places/:placeId）', () => {
  it('作った場の、版の一覧が返る。もう一度読んでも、同じ物が返る', async () => {
    const { env } = fakeEnv()
    const { placeId } = (await (await handle(createRequest(), env)).json()) as { placeId: string }

    const first = await handle(get(`/api/places/${placeId}`), env)
    expect(first.status).toBe(200)
    const place = (await first.json()) as { id: string; createdAt: string; createdBy: string; versions: unknown[] }
    expect(place.id).toBe(placeId)
    expect(place.createdBy).toBe('見る人')
    expect(new Date(place.createdAt).toISOString()).toBe(place.createdAt)
    expect(place.versions).toMatchObject([
      { number: 1, kind: 'image', fileName: '画面 1.png', fileUrl: `/api/places/${placeId}/versions/1/file`, createdBy: '見る人' },
    ])
    expect(await (await handle(get(`/api/places/${placeId}`), env)).json()).toEqual(place)
  })

  it('表を読めなかった時も、決めた形（500 と failed）で返す', async () => {
    const { env, DB } = fakeEnv()
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    DB.prepare = () => {
      throw new Error('表を読めない')
    }
    for (const path of ['/api/places/abc123', '/api/places/abc123/versions/1/file']) {
      const response = await handle(get(path), env)
      expect(response.status, path).toBe(500)
      expect(await response.json(), path).toEqual({ error: 'failed' })
    }
    logged.mockRestore()
  })

  it('無い場は、404', async () => {
    const { env } = fakeEnv()
    const response = await handle(get('/api/places/zzzzzzzzzzzzzzzz'), env)
    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: 'not_found' })
  })
})

describe('版のファイル（GET /api/places/:placeId/versions/:number/file）', () => {
  it('置いた画像が、そのまま返る', async () => {
    const { env } = fakeEnv()
    const { placeId } = (await (await handle(createRequest(), env)).json()) as { placeId: string }
    const response = await handle(get(`/api/places/${placeId}/versions/1/file`), env)
    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Type')).toBe('image/png')
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff')
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(png)
  })

  it('JPEG を置いた時は、JPEG として返る', async () => {
    const { env } = fakeEnv()
    const created = await handle(createRequest({ body: jpeg, headers: { 'Content-Type': 'image/jpeg' } }), env)
    const { placeId } = (await created.json()) as { placeId: string }
    const response = await handle(get(`/api/places/${placeId}/versions/1/file`), env)
    expect(response.headers.get('Content-Type')).toBe('image/jpeg')
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(jpeg)
  })

  it('画像は、開いた人の端末だけが覚える（途中の中継ぎには、覚えさせない）', async () => {
    const { env } = fakeEnv()
    const { placeId } = (await (await handle(createRequest(), env)).json()) as { placeId: string }
    const response = await handle(get(`/api/places/${placeId}/versions/1/file`), env)
    const cache = (response.headers.get('Cache-Control') ?? '').split(',').map((word) => word.trim())
    expect(cache).toContain('private')
    expect(cache).not.toContain('public')
  })

  it('無い版と、番号でない物は、404', async () => {
    const { env } = fakeEnv()
    const { placeId } = (await (await handle(createRequest(), env)).json()) as { placeId: string }
    for (const path of [`/api/places/${placeId}/versions/2/file`, `/api/places/${placeId}/versions/abc/file`, `/api/places/${placeId}/versions/1`, '/api/places/nope/versions/1/file']) {
      expect((await handle(get(path), env)).status, path).toBe(404)
    }
  })

  it('後ろに余分な物が付いた URL は、404', async () => {
    const { env } = fakeEnv()
    const { placeId } = (await (await handle(createRequest(), env)).json()) as { placeId: string }
    expect((await handle(get(`/api/places/${placeId}/versions/1/file/extra`), env)).status).toBe(404)
  })
})

describe('決めていない行き先', () => {
  it('/api/ の、知らない URL と、知らないやり方は、404', async () => {
    const { env } = fakeEnv()
    expect((await handle(get('/api/missing'), env)).status).toBe(404)
    expect((await handle(get('/api/places'), env)).status).toBe(404)
  })

  it('ある場と、ある版でも、読む（GET）のほかのやり方は、404。場は、そのまま残る', async () => {
    const { env } = fakeEnv()
    const { placeId } = (await (await handle(createRequest(), env)).json()) as { placeId: string }
    for (const path of [`/api/places/${placeId}`, `/api/places/${placeId}/versions/1/file`]) {
      for (const method of ['DELETE', 'PUT', 'POST']) {
        const response = await handle(new Request(`https://example.test${path}`, { method }), env)
        expect(response.status, `${method} ${path}`).toBe(404)
      }
    }
    expect((await handle(get(`/api/places/${placeId}`), env)).status).toBe(200)
  })
})

describe('場の URL と合言葉（決まり「場の URL と合言葉」）', () => {
  it('場を作ると、合言葉（英数字8文字）が決まり、場を読むと返る。読み直しても同じ', async () => {
    const { env } = fakeEnv()
    const { placeId } = (await (await handle(createRequest(), env)).json()) as { placeId: string }
    const place = (await (await handle(get(`/api/places/${placeId}`), env)).json()) as { password: string }
    expect(place.password).toMatch(/^[a-z0-9]{8}$/)
    const again = (await (await handle(get(`/api/places/${placeId}`), env)).json()) as { password: string }
    expect(again.password).toBe(place.password)
  })

  it('場を2つ作ると、場の番号も合言葉も違い、1つ目の場を読んでも、2つ目の場の版と気づきは出ない', async () => {
    const { env } = fakeEnv()
    const first = ((await (await handle(createRequest(), env)).json()) as { placeId: string }).placeId
    const second = ((await (await handle(createRequest({ headers: { 'X-File-Name': encodeURIComponent('二つ目.png') } }), env)).json()) as { placeId: string }).placeId
    expect(second).not.toBe(first)
    const line = { color: '#e53935', width: 2, points: [[10, 20], [30, 40]] }
    const body = JSON.stringify({ lines: [line], word: '二つ目の気づき' })
    await handle(
      new Request(`https://example.test/api/places/${second}/notices`, {
        method: 'POST',
        body,
        headers: { 'Content-Type': 'application/json', 'Content-Length': String(new TextEncoder().encode(body).byteLength), 'X-Name': encodeURIComponent('見る人') },
      }),
      env,
    )
    const a = (await (await handle(get(`/api/places/${first}`), env)).json()) as { password: string; versions: { fileName: string }[]; notices: unknown[] }
    const b = (await (await handle(get(`/api/places/${second}`), env)).json()) as { password: string; versions: { fileName: string }[]; notices: unknown[] }
    expect(a.password).not.toBe(b.password)
    expect(a.versions.map((version) => version.fileName)).toEqual(['画面 1.png'])
    expect(a.notices).toEqual([])
    expect(b.versions.map((version) => version.fileName)).toEqual(['二つ目.png'])
    expect(b.notices).toHaveLength(1)
  })

  it('合言葉は、毎回ちがう、英数字8文字', () => {
    const passwords = new Set(Array.from({ length: 200 }, newPassword))
    expect(passwords.size).toBe(200)
    for (const password of passwords) expect(password).toMatch(/^[a-z0-9]{8}$/)
  })
})

describe('合言葉で場を開く（POST /api/places/open、決まり「途中の場を開く」）', () => {
  const open = (body: string) =>
    new Request('https://example.test/api/places/open', {
      method: 'POST',
      body,
      headers: { 'Content-Type': 'application/json', 'Content-Length': String(new TextEncoder().encode(body).byteLength) },
    })

  it('その合言葉の場の番号が返る。前後の空白と、英字の大文字は、気にしない', async () => {
    const { env } = fakeEnv()
    const { placeId } = (await (await handle(createRequest(), env)).json()) as { placeId: string }
    await handle(createRequest(), env)
    const { password } = (await (await handle(get(`/api/places/${placeId}`), env)).json()) as { password: string }
    for (const sent of [password, ` ${password.toUpperCase()} `]) {
      const response = await handle(open(JSON.stringify({ password: sent })), env)
      expect(response.status).toBe(200)
      expect(await response.json()).toEqual({ placeId })
    }
  })

  it('どの場の物でもない合言葉と、合言葉の形でない物は、404 と not_found（場の番号は返らない）', async () => {
    const { env } = fakeEnv()
    await handle(createRequest(), env)
    for (const sent of ['zzzzzzzz', '', 'abc', 'あいうえおかきく', "' OR 1=1"]) {
      const response = await handle(open(JSON.stringify({ password: sent })), env)
      expect(response.status, sent).toBe(404)
      expect(await response.json()).toEqual({ error: 'not_found' })
    }
  })

  it('本文が JSON の { password } でない時は、400 と bad_password。GET では開かない', async () => {
    const { env } = fakeEnv()
    for (const body of ['not json', '{}', '{"password":1}', 'null']) {
      const response = await handle(open(body), env)
      expect(response.status, body).toBe(400)
      expect(await response.json()).toEqual({ error: 'bad_password' })
    }
    expect((await handle(get('/api/places/open'), env)).status).toBe(404)
  })
})
