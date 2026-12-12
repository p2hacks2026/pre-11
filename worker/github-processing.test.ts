import { afterEach, describe, expect, it, vi } from 'vitest'
import { handle } from './index.ts'
import { fakeEnv, solving } from './testing/fakes.ts'

// 決まり「ファイルを選ぶ」「最新を取り込む」「版の出どころ」の、Processing のスケッチのフォルダの所の Worker の側。GitHub とのやり取りは、fetch のまね。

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
  dir('sketch'),
  blob('sketch/sketch.pde'),
  blob('sketch/Ball.pde'),
  blob('sketch/data/cat.png', 100),
  blob('sketch/data/font.ttf'),
  blob('sketch/notes.txt'),
  blob('sketch/sub/Other.pde'),
  blob('sketch/Link.pde', 10, '120000'),
  blob('app/build.gradle.kts'),
  blob('app/src/Main.kt'),
  blob('app/src/Thing.pde'),
]

function fakeGithub(tree: unknown[] = entries, contents: Record<string, unknown> = {}) {
  const calls: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    const parsed = new URL(url)
    parsed.searchParams.delete('per_page')
    const key = `${parsed.pathname}${parsed.search}`
    calls.push(key)
    if (key === '/repos/me/cats/commits?sha=main') return Response.json([{ commit: { tree: { sha: treeSha } } }])
    if (key === `/repos/me/cats/git/trees/${treeSha}?recursive=1`) return Response.json({ tree, truncated: false })
    if (Object.hasOwn(contents, key)) return Response.json(contents[key])
    return Response.json({ message: 'Not Found' }, { status: 404 })
  })
  return calls
}

afterEach(() => vi.unstubAllGlobals())

const get = (env: Env, path: string, cookie = 'github_login=login') =>
  handle(new Request(`https://example.test${path}`, { headers: cookie ? { Cookie: cookie } : {} }), env)

describe('一覧（GET /api/github/files）', () => {
  it('スケッチのフォルダは / 付きで出て、processing にも入る。.pde は1つずつは出ない。Kotlin のフォルダの中の .pde は、スケッチにしない（AT-1）', async () => {
    const { env } = await loggedIn()
    fakeGithub()
    const response = await get(env, '/api/github/files?repo=me/cats&branch=main')
    expect(await response.json()).toEqual({
      files: ['app/', 'sketch/', 'sketch/data/cat.png', 'sketch/sub/'],
      webApps: [],
      processing: ['sketch/', 'sketch/sub/'],
      truncated: false,
    })
  })
})

describe('フォルダの中（GET /api/github/folder?kind=processing）', () => {
  const folder = (env: Env, path: string, kind = '&kind=processing') => get(env, `/api/github/folder?repo=me/cats&branch=main&path=${encodeURIComponent(path)}${kind}`)

  it('直下の .pde と、data の下の画像だけを、フォルダからの場所で返す（リンクと、ほかの物は返さない）', async () => {
    const { env } = await loggedIn()
    fakeGithub()
    const response = await folder(env, 'sketch/')
    expect(response.status).toBe(200)
    expect(((await response.json()) as { files: { path: string }[] }).files.map((file) => file.path)).toEqual(['sketch.pde', 'Ball.pde', 'data/cat.png'])
  })

  it('kind を付けない時は、今までどおり Kotlin の読み方。決めた語でない kind は 400', async () => {
    const { env } = await loggedIn()
    fakeGithub()
    const files = (await (await folder(env, 'sketch/', '')).json()) as { files: { path: string }[] }
    expect(files.files.map((file) => file.path)).toEqual(['data/cat.png'])
    expect((await folder(env, 'sketch/', '&kind=kotlin')).status).toBe(400)
  })

  it('無いフォルダは 404。ログインしていない時は 401', async () => {
    const { env } = await loggedIn()
    fakeGithub()
    expect((await folder(env, 'gone/')).status).toBe(404)
    expect((await get(env, `/api/github/folder?repo=me/cats&branch=main&path=sketch%2F&kind=processing`, '')).status).toBe(401)
  })
})

const contents = { '/repos/me/cats/contents/sketch?ref=main': [{ type: 'file' }], '/repos/me/cats/contents?ref=main': [{ type: 'file' }] }

function upload(env: Env, url: string, text: string, path: string, headers: Record<string, string> = {}) {
  const body = new TextEncoder().encode(text)
  return handle(
    new Request(`https://example.test${url}`, {
      method: 'POST',
      body,
      headers: {
        'Content-Type': 'text/html',
        'Content-Length': String(body.byteLength),
        'X-File-Name': 'sketch',
        'X-Name': 'a',
        'X-Html-Width': 'pc',
        'X-Github-Repo': encodeURIComponent('me/cats'),
        'X-Github-Branch': 'main',
        'X-Github-Path': encodeURIComponent(path),
        'X-Github-Processing': '1',
        Cookie: 'github_login=login',
        ...headers,
      },
    }),
    env,
  )
}

describe('Processing の版（POST /api/places と versions）', () => {
  it('フォルダを出どころにして場ができ、版に場所が残る。出る幅は、選んだ物（AT-2）', async () => {
    const { env, DB } = await loggedIn()
    fakeGithub(entries, contents)
    const response = await upload(env, '/api/places', '<!doctype html>前', 'sketch/')
    expect(response.status, await response.clone().text()).toBe(201)
    const { placeId } = (await response.json()) as { placeId: string }
    const place = (await (await get(env, `/api/places/${placeId}`)).json()) as { versions: { fileName: string; github: unknown }[] }
    expect(place.versions[0]).toMatchObject({ fileName: 'sketch', github: { repo: 'me/cats', branch: 'main', path: 'sketch/' } })
    expect(DB.rows('SELECT github_sha FROM versions')).toEqual([{ github_sha: expect.stringMatching(/^[0-9a-f]{40}$/) }])
  })

  it('まとめ直した物が前と同じ時は、版は増えず unchanged。違う時は、版が増える（AT-3）', async () => {
    const { env, DB } = await loggedIn()
    fakeGithub(entries, contents)
    const placeId = ((await (await upload(env, '/api/places', '<!doctype html>前', 'sketch/')).json()) as { placeId: string }).placeId
    const headers = solving(env, placeId)
    const same = await upload(env, `/api/places/${placeId}/versions`, '<!doctype html>前', 'sketch/', headers)
    expect(same.status).toBe(409)
    expect(await same.json()).toEqual({ error: 'unchanged' })
    const next = await upload(env, `/api/places/${placeId}/versions`, '<!doctype html>後', 'sketch/', headers)
    expect(next.status, await next.clone().text()).toBe(201)
    expect(DB.rows('SELECT number FROM versions')).toEqual([{ number: 1 }, { number: 2 }])
  })

  it('フォルダでない場所は、bad_source。無いフォルダは 404', async () => {
    const { env } = await loggedIn()
    fakeGithub(entries, contents)
    const file = await upload(env, '/api/places', 'x', 'sketch/sketch.pde')
    expect(file.status).toBe(400)
    expect(await file.json()).toEqual({ error: 'bad_source' })
    expect((await upload(env, '/api/places', 'x', 'gone/')).status).toBe(404)
  })

  it('ログインしていなくても、公開のリポジトリなら通る道を使う（Gradle のファイルは要らない）。公開でない時は 401', async () => {
    const { env } = await loggedIn()
    const refs = (text: string) => {
      const line = `${'c'.repeat(40)} refs/heads/main\n`
      return `${`${(line.length + 4).toString(16).padStart(4, '0')}${line}`}0000${text}`
    }
    vi.stubGlobal('fetch', async (url: string) => (url.startsWith('https://github.com/me/cats.git/info/refs') ? new Response(refs('')) : new Response('404', { status: 404 })))
    const open = await upload(env, '/api/places', '<!doctype html>前', 'sketch/', { Cookie: '' })
    expect(open.status, await open.clone().text()).toBe(201)
    vi.stubGlobal('fetch', async () => new Response('404', { status: 404 }))
    expect((await upload(env, '/api/places', '<!doctype html>前', 'sketch/', { Cookie: '' })).status).toBe(401)
  })
})
