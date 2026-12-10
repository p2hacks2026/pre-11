import { describe, expect, it, vi } from 'vitest'
import { MAX_FILE_BYTES } from '../shared/files.ts'
import { handle } from './index.ts'
import { fakeEnv, solving } from './testing/fakes.ts'

// 決まり「版」の、Worker の側。POST /api/places/:placeId/versions（版が増えるのは、解決の時だけ。解決は solve.test.ts）

const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])
const png2 = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 9, 9])
const html = new TextEncoder().encode('<!doctype html><p>直した画面</p>')

function upload(path: string, body: Uint8Array, headers: Record<string, string> = {}) {
  return new Request(`https://example.test${path}`, {
    method: 'POST',
    body,
    headers: {
      'Content-Type': 'image/png',
      'Content-Length': String(body.byteLength),
      'X-File-Name': encodeURIComponent('画面.png'),
      'X-Name': encodeURIComponent('直す人'),
      ...headers,
    },
  })
}
const get = (path: string) => new Request(`https://example.test${path}`)

async function newPlace() {
  const made = fakeEnv()
  const { placeId } = (await (await handle(upload('/api/places', png), made.env)).json()) as { placeId: string }
  return { ...made, placeId, versions: `/api/places/${placeId}/versions` }
}

describe('版を足す（POST /api/places/:placeId/versions）', () => {
  it('画像を送ると、次の番号の版ができて、場を読むと、古い順に並んで返る', async () => {
    const { env, placeId, versions } = await newPlace()
    const response = await handle(upload(versions, png2, { 'X-File-Name': encodeURIComponent('直した.png'), ...solving(env, placeId) }), env)
    expect(response.status).toBe(201)
    expect(await response.json()).toEqual({ number: 2 })

    const place = (await (await handle(get(`/api/places/${placeId}`), env)).json()) as { versions: unknown[] }
    expect(place.versions).toMatchObject([
      { number: 1, kind: 'image', fileName: '画面.png' },
      { number: 2, kind: 'image', fileName: '直した.png', createdBy: '直す人', fileUrl: `/api/places/${placeId}/versions/2/file` },
    ])
    const file = await handle(get(`/api/places/${placeId}/versions/2/file`), env)
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(png2)
  })

  it('版の番号は、足した順に、1 から。3つにすると、1、2、3', async () => {
    const { env, placeId, versions } = await newPlace()
    await handle(upload(versions, png2, solving(env, placeId)), env)
    await handle(upload(versions, png2, solving(env, placeId)), env)
    const place = (await (await handle(get(`/api/places/${placeId}`), env)).json()) as { versions: { number: number }[] }
    expect(place.versions.map((version) => version.number)).toEqual([1, 2, 3])
  })

  it('同じ画面を見て同時に足すと、先の1つだけが版になり、後の方は 409 と stale_version。ファイルも残さない', async () => {
    const { env, DB, FILES, versions, placeId } = await newPlace()
    const results = await Promise.all([handle(upload(versions, png2, solving(env, placeId)), env), handle(upload(versions, png, solving(env, placeId)), env)])
    expect(results.map((result) => result.status).sort()).toEqual([201, 409])
    const rows = DB.rows('SELECT number, file_key FROM versions ORDER BY number') as { number: number; file_key: string }[]
    expect(rows.map((row) => row.number)).toEqual([1, 2])
    expect(FILES.files.size).toBe(2)
  })

  it('HTML も、出る幅と一緒に、新しい版になる', async () => {
    const { env, placeId, versions } = await newPlace()
    const response = await handle(upload(versions, html, { 'Content-Type': 'text/html', 'X-File-Name': 'a.html', 'X-Html-Width': 'pc', ...solving(env, placeId) }), env)
    expect(response.status).toBe(201)
    const place = (await (await handle(get(`/api/places/${placeId}`), env)).json()) as { versions: unknown[] }
    expect(place.versions).toMatchObject([{ number: 1, kind: 'image' }, { number: 2, kind: 'html', htmlWidth: 'pc' }])
  })

  it('足した後に置いた気づきは、いちばん新しい版に置かれる', async () => {
    const { env, versions, placeId } = await newPlace()
    await handle(upload(versions, png2, solving(env, placeId)), env)
    const body = JSON.stringify({ lines: [{ color: '#e53935', width: 2, points: [[1, 1], [2, 2]] }], word: '' })
    const notice = await handle(
      new Request(`https://example.test/api/places/${placeId}/notices`, {
        method: 'POST',
        body,
        headers: { 'Content-Type': 'application/json', 'Content-Length': String(new TextEncoder().encode(body).byteLength), 'X-Name': 'a' },
      }),
      env,
    )
    expect(await notice.json()).toMatchObject({ versionNumber: 2 })
  })

  it('描いた版を添えて置くと、その版がまだいちばん新しい時だけ置ける。その間に版が足されていたら、断る（stale_version）', async () => {
    const { env, DB, placeId } = await newPlace()
    const put = (versionNumber: unknown) => {
      const body = JSON.stringify({ lines: [{ color: '#e53935', width: 2, points: [[1, 1], [2, 2]] }], word: '', versionNumber })
      return handle(
        new Request(`https://example.test/api/places/${placeId}/notices`, {
          method: 'POST',
          body,
          headers: { 'Content-Type': 'application/json', 'Content-Length': String(new TextEncoder().encode(body).byteLength), 'X-Name': 'a' },
        }),
        env,
      )
    }
    expect((await put(1)).status).toBe(201)
    await handle(upload(`/api/places/${placeId}/versions`, png2, solving(env, placeId)), env)
    const stale = await put(1)
    expect(stale.status).toBe(409)
    expect(await stale.json()).toEqual({ error: 'stale_version' })
    expect((await put(2)).status).toBe(201)
    expect((await put(0)).status).toBe(400)
    expect((await put('2')).status).toBe(400)
    // 番号 2 は、版を足すために入れた「解決にする気づき」
    expect(DB.rows('SELECT number, version_number FROM notices ORDER BY number')).toEqual([
      { number: 1, version_number: 1 },
      { number: 2, version_number: 1 },
      { number: 3, version_number: 2 },
    ])
  })

  it('画像の確かめの途中で失敗した時も、置いたファイルを片付ける', async () => {
    const { env, FILES, versions, placeId } = await newPlace()
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const get = FILES.get
    FILES.get = async () => {
      throw new Error('読めない')
    }
    const response = await handle(upload(versions, png2, solving(env, placeId)), env)
    FILES.get = get
    logged.mockRestore()
    expect(response.status).toBe(500)
    expect(FILES.files.size).toBe(1)
  })

  it('上限より大きいファイルは、断って（too_large）、版はできない', async () => {
    const { env, DB, FILES, versions } = await newPlace()
    const response = await handle(upload(versions, png2, { 'Content-Length': String(MAX_FILE_BYTES + 1) }), env)
    expect(response.status).toBe(413)
    expect(await response.json()).toEqual({ error: 'too_large' })
    expect(DB.rows('SELECT number FROM versions')).toEqual([{ number: 1 }])
    expect(FILES.files.size).toBe(1)
  })

  it('中身が画像でない時と、画像でも HTML でもない時は、断って、版もファイルも残さない', async () => {
    const { env, DB, FILES, versions, placeId } = await newPlace()
    const solve = solving(env, placeId)
    for (const request of [upload(versions, html, solve), upload(versions, png2, { 'Content-Type': 'application/pdf', ...solve })]) {
      const response = await handle(request, env)
      expect(response.status).toBe(415)
      expect(await response.json()).toEqual({ error: 'unsupported_type' })
    }
    expect(DB.rows('SELECT number FROM versions')).toEqual([{ number: 1 }])
    expect(FILES.files.size).toBe(1)
  })

  it('名前が無い時は、断る', async () => {
    const { env, versions } = await newPlace()
    const response = await handle(upload(versions, png2, { 'X-Name': '' }), env)
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'no_name' })
  })

  it('無い場には足せない（404）。ファイルも残さない', async () => {
    const { env, FILES } = fakeEnv()
    const response = await handle(upload('/api/places/zzzzzzzzzzzzzzzz/versions', png2), env)
    expect(response.status).toBe(404)
    expect(FILES.files.size).toBe(0)
  })

  it('読む（GET）のほかのやり方は、404', async () => {
    const { env, versions } = await newPlace()
    expect((await handle(new Request(`https://example.test${versions}`, { method: 'GET' }), env)).status).toBe(404)
    expect((await handle(new Request(`https://example.test${versions}`, { method: 'PUT' }), env)).status).toBe(404)
  })
})
