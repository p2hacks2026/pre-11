import { afterEach, describe, expect, it, vi } from 'vitest'
import { handle } from './index.ts'
import { fakeEnv, solving } from './testing/fakes.ts'

// 決まり「ファイルを選ぶ」「最新を取り込む」の、Kotlin の所の Worker の側。GitHub とのやり取りは、fetch のまね。

async function loggedIn() {
  const fake = fakeEnv()
  await fake.DB.prepare('INSERT INTO github_logins (id, access_token, expires_at, created_at) VALUES (?, ?, ?, ?)')
    .bind('login', 'test-token', '2099-01-01T00:00:00.000Z', '2026-12-10T00:00:00.000Z')
    .run()
  return { ...fake, env: { ...fake.env, GITHUB_CLIENT_ID: 'id', GITHUB_CLIENT_SECRET: 'secret' } as Env }
}

const treeSha = 'a'.repeat(40)
const blob = (path: string, size = 10, mode = '100644') => ({ path, type: 'blob', mode, size, sha: 'b'.repeat(40) })
const dir = (path: string) => ({ path, type: 'tree', mode: '040000', sha: 'd'.repeat(40) })
const entries = [
  blob('README.md'),
  blob('one/Hello.kt'),
  dir('app'),
  blob('app/build.gradle.kts'),
  blob('app/src/main/java/com/ex/MainActivity.kt'),
  blob('app/src/main/res/drawable/cat.png', 100),
  blob('app/src/main/res/values/strings.xml'),
  blob('app/src/test/java/T.kt'),
  blob('app/Link.kt', 10, '120000'),
]

/** GitHub をまねる。contents は、パスと ? の後ろごとの答え */
function fakeGithub(tree: unknown[] = entries, contents: Record<string, unknown> = {}, truncated = false) {
  const calls: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    const parsed = new URL(url)
    parsed.searchParams.delete('per_page')
    const key = `${parsed.pathname}${parsed.search}`
    calls.push(key)
    if (key === '/repos/me/cats/commits?sha=main') return Response.json([{ commit: { tree: { sha: treeSha } } }])
    if (key === `/repos/me/cats/git/trees/${treeSha}?recursive=1`) return Response.json({ tree, truncated })
    if (key === `/repos/me/cats/git/blobs/${'b'.repeat(40)}`) return new Response('fun App() {}')
    if (Object.hasOwn(contents, key)) return Response.json(contents[key])
    return Response.json({ message: 'Not Found' }, { status: 404 })
  })
  return calls
}

afterEach(() => vi.unstubAllGlobals())

const get = (env: Env, path: string, cookie = 'github_login=login') =>
  handle(new Request(`https://example.test${path}`, { headers: cookie ? { Cookie: cookie } : {} }), env)

describe('一覧（GET /api/github/files）', () => {
  it('Kotlin のプロジェクトのフォルダは、終わりに / が付いて出る。中の .kt は出ない（AT-1・AT-6）。外の .kt は出る', async () => {
    const { env } = await loggedIn()
    fakeGithub()
    const response = await get(env, '/api/github/files?repo=me/cats&branch=main')
    expect(await response.json()).toEqual({ files: ['app/', 'app/src/main/res/drawable/cat.png', 'one/Hello.kt'], webApps: [], processing: [], truncated: false })
  })
})

describe('フォルダの中（GET /api/github/folder と blob）', () => {
  it('まとめるのに読むファイルだけを、フォルダからの場所で返す。test の中と、リンクは返さない', async () => {
    const { env } = await loggedIn()
    fakeGithub()
    const response = await get(env, `/api/github/folder?repo=me/cats&branch=main&path=${encodeURIComponent('app/')}`)
    expect(response.status).toBe(200)
    expect(((await response.json()) as { files: { path: string }[] }).files.map((file) => file.path)).toEqual([
      'src/main/java/com/ex/MainActivity.kt',
      'src/main/res/drawable/cat.png',
      'src/main/res/values/strings.xml',
    ])
  })

  it('無いフォルダは 404。大きすぎる時と、GitHub が全部を返さない時は 413。ログインしていない時は 401。形が違う時は 400', async () => {
    const { env } = await loggedIn()
    const folder = (path: string, cookie?: string) => get(env, `/api/github/folder?repo=me/cats&branch=main&path=${encodeURIComponent(path)}`, cookie)
    fakeGithub()
    expect((await folder('gone/')).status).toBe(404)
    expect((await folder('app/', '')).status).toBe(401)
    for (const path of ['', 'app', '../', 'app/../']) expect((await folder(path)).status, path).toBe(400)
    fakeGithub([dir('app'), blob('app/big.png', 80 * 1024 * 1024)])
    expect((await folder('app/')).status).toBe(413)
    fakeGithub(Array.from({ length: 501 }, (_, i) => blob(`A${i}.kt`)))
    expect((await folder('/')).status).toBe(413)
    fakeGithub(entries, {}, true)
    expect((await folder('app/')).status).toBe(413)
  })

  it('中身は、このサイトの上で動かない形で返す。sha の形でない物は読みに行かない', async () => {
    const { env } = await loggedIn()
    const calls = fakeGithub()
    const response = await get(env, `/api/github/blob?repo=me/cats&sha=${'b'.repeat(40)}`)
    expect(await response.text()).toBe('fun App() {}')
    expect(response.headers.get('Content-Security-Policy')).toBe('sandbox')
    expect(response.headers.get('Content-Type')).toBe('application/octet-stream')
    expect((await get(env, '/api/github/blob?repo=me/cats&sha=main')).status).toBe(400)
    expect(calls).toHaveLength(1)
  })

  it('.kt のファイル1つは、/api/github/file で読める', async () => {
    const { env } = await loggedIn()
    fakeGithub(entries, { '/repos/me/cats/contents/one/Hello.kt?ref=main': { type: 'file', size: 100, sha: 'b'.repeat(40) } })
    expect((await get(env, '/api/github/file?repo=me/cats&branch=main&path=one/Hello.kt')).status).toBe(200)
    expect((await get(env, `/api/github/file?repo=me/cats&branch=main&path=${encodeURIComponent('app/')}`)).status).toBe(400)
  })
})

const contents = { '/repos/me/cats/contents/app?ref=main': [{ type: 'file' }], '/repos/me/cats/contents?ref=main': [{ type: 'file' }] }

/** まとめた HTML を送る（path は、出どころの場所） */
function upload(env: Env, url: string, text: string, path: string, headers: Record<string, string> = {}) {
  const body = new TextEncoder().encode(text)
  return handle(
    new Request(`https://example.test${url}`, {
      method: 'POST',
      body,
      headers: {
        'Content-Type': 'text/html',
        'Content-Length': String(body.byteLength),
        'X-File-Name': 'app',
        'X-Name': 'a',
        'X-Html-Width': 'phone',
        'X-Github-Repo': encodeURIComponent('me/cats'),
        'X-Github-Branch': 'main',
        'X-Github-Path': encodeURIComponent(path),
        Cookie: 'github_login=login',
        ...headers,
      },
    }),
    env,
  )
}

async function kotlinPlace(env: Env, path = 'app/') {
  const response = await upload(env, '/api/places', '<!doctype html>前', path)
  expect(response.status, await response.clone().text()).toBe(201)
  return ((await response.json()) as { placeId: string }).placeId
}

describe('Kotlin の版（POST /api/places と versions）', () => {
  it('フォルダ（いちばん上も）を出どころにして場ができ、版に場所が残る。印は、送った中身の物', async () => {
    const { env, DB } = await loggedIn()
    fakeGithub(entries, contents)
    const placeId = await kotlinPlace(env, '/')
    const place = (await (await get(env, `/api/places/${placeId}`)).json()) as { versions: { fileName: string; github: unknown }[] }
    expect(place.versions[0]).toMatchObject({ fileName: 'app', github: { repo: 'me/cats', branch: 'main', path: '/' } })
    // printf '<!doctype html>前' | git hash-object --stdin
    expect(DB.rows('SELECT github_sha FROM versions')).toEqual([{ github_sha: expect.stringMatching(/^[0-9a-f]{40}$/) }])
  })

  it('無いフォルダと、HTML でない物は、場を作らない', async () => {
    const { env, DB, FILES } = await loggedIn()
    fakeGithub(entries, contents)
    expect((await upload(env, '/api/places', 'x', 'gone/')).status).toBe(404)
    const image = await upload(env, '/api/places', 'x', 'app/', { 'Content-Type': 'image/png' })
    expect(await image.json()).toEqual({ error: 'bad_source' })
    expect(DB.rows('SELECT id FROM places')).toEqual([])
    expect(FILES.files.size).toBe(0)
  })

  it('まとめ直した物が前と同じ時は、版は増えず unchanged（AT-5）。違う時は、版が増える（AT-4）', async () => {
    const { env, DB, FILES } = await loggedIn()
    fakeGithub(entries, contents)
    const placeId = await kotlinPlace(env)
    const headers = solving(env, placeId)
    const same = await upload(env, `/api/places/${placeId}/versions`, '<!doctype html>前', 'app/', headers)
    expect(same.status).toBe(409)
    expect(await same.json()).toEqual({ error: 'unchanged' })
    expect(DB.rows('SELECT number FROM versions')).toEqual([{ number: 1 }])
    expect(FILES.files.size).toBe(1)
    const next = await upload(env, `/api/places/${placeId}/versions`, '<!doctype html>後', 'app/', headers)
    expect(next.status, await next.clone().text()).toBe(201)
    expect(DB.rows("SELECT kind FROM history WHERE kind = 'latest_imported'")).toHaveLength(1)
  })

  it('ほかの場所からは、版を足せない。フォルダが無くなっていた時は 404', async () => {
    const { env } = await loggedIn()
    fakeGithub(entries, contents)
    const placeId = await kotlinPlace(env)
    const headers = solving(env, placeId)
    expect((await upload(env, `/api/places/${placeId}/versions`, '後', '/', headers)).status).toBe(400)
    fakeGithub(entries, {})
    expect((await upload(env, `/api/places/${placeId}/versions`, '後', 'app/', headers)).status).toBe(404)
  })
})

describe('.kt 1つの版と、GitHub の側の断り', () => {
  const single = { '/repos/me/cats/contents/one/Hello.kt?ref=main': { type: 'file', size: 100, sha: 'b'.repeat(40) } }

  it('.kt のファイル1つでも、場を作り、版を足せる', async () => {
    const { env, DB } = await loggedIn()
    fakeGithub(entries, single)
    const placeId = await kotlinPlace(env, 'one/Hello.kt')
    const next = await upload(env, `/api/places/${placeId}/versions`, '<!doctype html>後', 'one/Hello.kt', solving(env, placeId))
    expect(next.status, await next.clone().text()).toBe(201)
    expect(DB.rows('SELECT github_path FROM versions')).toEqual([{ github_path: 'one/Hello.kt' }, { github_path: 'one/Hello.kt' }])
  })

  it('フォルダのつもりの場所が、ファイルになっていた時は、404', async () => {
    const { env } = await loggedIn()
    fakeGithub(entries, { '/repos/me/cats/contents/app?ref=main': { type: 'file', size: 1, sha: 'b'.repeat(40) } })
    expect((await upload(env, '/api/places', 'x', 'app/')).status).toBe(404)
  })

  it('画像は、まとめた後の大きさ（約 8/3 倍）で数える', async () => {
    const { env } = await loggedIn()
    fakeGithub([dir('app'), blob('app/A.kt'), blob('app/big.png', 30 * 1024 * 1024)])
    expect((await get(env, `/api/github/folder?repo=me/cats&branch=main&path=${encodeURIComponent('app/')}`)).status).toBe(413)
  })

  it('GitHub の回数の上限は、429 と github_busy。ほかの 403 は、failed のまま', async () => {
    const { env } = await loggedIn()
    const answer = (headers: Record<string, string>) => vi.stubGlobal('fetch', async () => new Response('{}', { status: 403, headers }))
    const blobUrl = `/api/github/blob?repo=me/cats&sha=${'b'.repeat(40)}`
    for (const headers of [{ 'x-ratelimit-remaining': '0' }, { 'retry-after': '60' }] as Record<string, string>[]) {
      answer(headers)
      const response = await get(env, blobUrl)
      expect(response.status).toBe(429)
      expect(await response.json()).toEqual({ error: 'github_busy' })
    }
    answer({ 'x-ratelimit-remaining': '4999' })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect((await get(env, blobUrl)).status).toBe(500)
    vi.restoreAllMocks()
  })
})

describe('上限の見分け方', () => {
  const answer = (message: string) => vi.stubGlobal('fetch', async () => Response.json({ message }, { status: 403, headers: { 'x-ratelimit-remaining': '4999' } }))

  it('待つ秒数の無い上限は、返事の文で見分ける。許可が無い時の 403 は、上限にしない', async () => {
    const { env } = await loggedIn()
    const url = `/api/github/blob?repo=me/cats&sha=${'b'.repeat(40)}`
    answer('You have exceeded a secondary rate limit. Please wait a few minutes.')
    expect((await get(env, url)).status).toBe(429)
    answer('Resource not accessible by integration')
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect((await get(env, url)).status).toBe(500)
    vi.restoreAllMocks()
  })

  it('リポジトリの一覧も、上限は 429 と github_busy', async () => {
    const { env } = await loggedIn()
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 429 }))
    const response = await get(env, '/api/github/repos')
    expect(response.status).toBe(429)
    expect(await response.json()).toEqual({ error: 'github_busy' })
  })
})
