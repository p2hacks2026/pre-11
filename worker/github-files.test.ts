import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { blobShaOfStream } from './github-files.ts'
import { handle } from './index.ts'
import { fakeEnv } from './testing/fakes.ts'

// 決まり「ファイルを選ぶ」の、Worker の側。GitHub とのやり取りは、fetch のまね。

const html = new TextEncoder().encode('<!doctype html><p>GitHub の画面</p>')

async function loggedIn() {
  const fake = fakeEnv()
  await fake.DB.prepare('INSERT INTO github_logins (id, access_token, expires_at, created_at) VALUES (?, ?, ?, ?)')
    .bind('login', 'test-token', '2099-01-01T00:00:00.000Z', '2026-12-10T00:00:00.000Z')
    .run()
  return { ...fake, env: { ...fake.env, GITHUB_CLIENT_ID: 'id', GITHUB_CLIENT_SECRET: 'secret' } as Env }
}

const get = (env: Env, path: string, cookie = 'github_login=login') =>
  handle(new Request(`https://example.test${path}`, { headers: cookie ? { Cookie: cookie } : {} }), env)

type Route = { status?: number; json?: unknown; body?: BodyInit; headers?: Record<string, string>; raw?: Route }

/** GitHub の API をまねる。routes は、パスと ? の後ろ（page などを除く）ごとの答え */
function fakeGithub(routes: Record<string, Route>) {
  const calls: { url: string; accept: string | null; authorization: string | null }[] = []
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const headers = new Headers(init?.headers)
    calls.push({ url, accept: headers.get('Accept'), authorization: headers.get('Authorization') })
    const parsed = new URL(url)
    parsed.searchParams.delete('per_page')
    parsed.searchParams.delete('page')
    const key = `${parsed.pathname}${parsed.search}`
    const found = routes[key] ?? routes[parsed.pathname]
    // 中身そのもの（raw）を頼まれた時は、raw の答え
    const route = found?.raw && headers.get('Accept') === 'application/vnd.github.raw+json' ? found.raw : found
    if (!route) return Response.json({ message: 'Not Found' }, { status: 404 })
    if (route.json !== undefined) return Response.json(route.json, { status: route.status ?? 200 })
    return new Response(route.body ?? null, { status: route.status ?? 200, headers: route.headers })
  })
  return calls
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('ブランチ（GET /api/github/branches）', () => {
  it('既定のブランチと、ブランチの一覧を返す', async () => {
    const { env } = await loggedIn()
    const calls = fakeGithub({
      '/repos/me/app': { json: { default_branch: 'main' } },
      '/repos/me/app/branches': { json: [{ name: 'dev' }, { name: 'feature/top' }, { name: 'main' }] },
    })
    const response = await get(env, '/api/github/branches?repo=me/app')
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ defaultBranch: 'main', branches: ['dev', 'feature/top', 'main'] })
    expect(calls.every((call) => call.authorization === 'Bearer test-token')).toBe(true)
  })

  it('リポジトリの名前が決めた形でない時は、GitHub に問い合わせず、400 と bad_repo', async () => {
    const { env } = await loggedIn()
    const calls = fakeGithub({})
    for (const repo of ['', 'me', 'me/app/x', '../x', 'me/..', 'me/a%2Fb', 'me/a?b', '-me/app']) {
      const response = await get(env, `/api/github/branches?repo=${encodeURIComponent(repo)}`)
      expect(response.status, repo).toBe(400)
      expect(await response.json()).toEqual({ error: 'bad_repo' })
    }
    expect(calls).toHaveLength(0)
  })

  it('ログインしていない時は 401、見られないリポジトリ（GitHub が 404）は 404', async () => {
    const { env } = await loggedIn()
    fakeGithub({})
    expect((await get(env, '/api/github/branches?repo=me/app', '')).status).toBe(401)
    const response = await get(env, '/api/github/branches?repo=other/secret')
    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: 'not_found' })
  })
})

describe('ファイル（GET /api/github/files）', () => {
  const tree = {
    truncated: false,
    tree: [
      { path: 'index.html', type: 'blob' },
      { path: 'docs', type: 'tree' },
      { path: 'docs/manual.pdf', type: 'blob' },
      { path: 'img/Top.PNG', type: 'blob' },
      { path: 'img/photo.jpeg', type: 'blob' },
      { path: 'img/photo.jpg', type: 'blob' },
      { path: 'src/app.ts', type: 'blob' },
      { path: 'page.htm', type: 'blob' },
      { path: 'link.html', type: 'commit' },
    ],
  }
  const sha = 'a'.repeat(40)

  it('そのブランチの中の、PNG、JPEG、HTML のファイルだけを、名前の順で返す（AT-4）', async () => {
    const { env } = await loggedIn()
    const calls = fakeGithub({
      '/repos/me/app/commits?sha=feature%2Ftop': { json: [{ commit: { tree: { sha } } }] },
      [`/repos/me/app/git/trees/${sha}?recursive=1`]: { json: tree },
    })
    const response = await get(env, `/api/github/files?repo=me/app&branch=${encodeURIComponent('feature/top')}`)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ files: ['img/photo.jpeg', 'img/photo.jpg', 'img/Top.PNG', 'index.html', 'page.htm'], webApps: [], processing: [], truncated: false })
    // ブランチの名前は、? の後ろに入れる
    expect(calls[0].url).toBe('https://api.github.com/repos/me/app/commits?sha=feature%2Ftop&per_page=1')
  })

  it('ブランチの名前が決めた形でない時は、400 と bad_branch', async () => {
    const { env } = await loggedIn()
    const calls = fakeGithub({})
    for (const branch of ['', 'a..b', '/main', 'main/', 'a b', 'a~1', 'a\\b', 'a@{1}']) {
      const response = await get(env, `/api/github/files?repo=me/app&branch=${encodeURIComponent(branch)}`)
      expect(response.status, branch).toBe(400)
      expect(await response.json()).toEqual({ error: 'bad_branch' })
    }
    expect(calls).toHaveLength(0)
  })

  it('無いブランチは、404 と not_found', async () => {
    const { env } = await loggedIn()
    fakeGithub({ '/repos/me/app/commits?sha=gone': { json: [] } })
    expect((await get(env, '/api/github/files?repo=me/app&branch=gone')).status).toBe(404)
  })
})

describe('ファイルの中身（GET /api/github/file）', () => {
  it('ログインした人のトークンで、中身そのものを読み、このサイトの上で動かない形で返す', async () => {
    const { env } = await loggedIn()
    const calls = fakeGithub({
      '/repos/me/app/contents/pages/%E7%94%BB%E9%9D%A2%20top.html?ref=feature%2Ftop': {
        json: { type: 'file', size: html.byteLength, sha: 'a'.repeat(40) },
        raw: { body: html },
      },
    })
    const response = await get(env, `/api/github/file?repo=me/app&branch=${encodeURIComponent('feature/top')}&path=${encodeURIComponent('pages/画面 top.html')}`)
    expect(response.status).toBe(200)
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(html)
    expect(response.headers.get('Content-Type')).toBe('application/octet-stream')
    expect(response.headers.get('Content-Security-Policy')).toBe('sandbox')
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(calls.map((call) => call.accept)).toEqual(['application/vnd.github+json', 'application/vnd.github.raw+json'])
  })

  it('ファイルの場所が決めた形でない時と、取り込めない種類の時は、400 と bad_path', async () => {
    const { env } = await loggedIn()
    const calls = fakeGithub({})
    for (const path of ['', '../secret.html', 'a/../b.html', '/a.html', 'a//b.html', 'manual.pdf', 'a.html/', 'a\nb.html']) {
      const response = await get(env, `/api/github/file?repo=me/app&branch=main&path=${encodeURIComponent(path)}`)
      expect(response.status, JSON.stringify(path)).toBe(400)
      expect(await response.json()).toEqual({ error: 'bad_path' })
    }
    expect(calls).toHaveLength(0)
  })

  it('上限より大きい時は 413 と too_large（中身は読まない）。無い時は 404。ログインしていない時は 401', async () => {
    const { env } = await loggedIn()
    const calls = fakeGithub({ '/repos/me/app/contents/big.png?ref=main': { json: { type: 'file', size: 80 * 1024 * 1024, sha: 'a'.repeat(40) }, raw: { body: 'x' } } })
    expect((await get(env, '/api/github/file?repo=me/app&branch=main&path=big.png')).status).toBe(413)
    expect(calls.map((call) => call.accept)).toEqual(['application/vnd.github+json'])
    expect((await get(env, '/api/github/file?repo=me/app&branch=main&path=gone.png')).status).toBe(404)
    expect((await get(env, '/api/github/file?repo=me/app&branch=main&path=big.png', '')).status).toBe(401)
  })

  it('場所が、ファイルの名前のフォルダやリンクの時は、中身を読まず、404', async () => {
    const { env } = await loggedIn()
    const calls = fakeGithub({
      '/repos/me/app/contents/dir.html?ref=main': { json: [{ type: 'file', name: 'a.png' }] },
      '/repos/me/app/contents/link.html?ref=main': { json: { type: 'symlink', size: 5, sha: 'a'.repeat(40) } },
    })
    expect((await get(env, '/api/github/file?repo=me/app&branch=main&path=dir.html')).status).toBe(404)
    expect((await get(env, '/api/github/file?repo=me/app&branch=main&path=link.html')).status).toBe(404)
    expect(calls).toHaveLength(2)
  })

  it('確かめた大きさより、中身が多く流れてきた時は、途中で打ち切る', async () => {
    const { env } = await loggedIn()
    fakeGithub({ '/repos/me/app/contents/a.png?ref=main': { json: { type: 'file', size: 3, sha: 'a'.repeat(40) }, raw: { body: 'abcdef' } } })
    const response = await get(env, '/api/github/file?repo=me/app&branch=main&path=a.png')
    await expect(response.arrayBuffer()).rejects.toThrow()
  })

  it('GitHub が思っていない失敗（500）を返した時は、500 と failed', async () => {
    const { env } = await loggedIn()
    fakeGithub({ '/repos/me/app/contents/a.png?ref=main': { status: 500, json: { message: 'oops' } } })
    const response = await get(env, '/api/github/file?repo=me/app&branch=main&path=a.png')
    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ error: 'failed' })
  })
})

describe('GitHub から取り込んだファイルで、場を作る（POST /api/places と出どころ）', () => {
  let blobSha = ''
  beforeAll(async () => {
    blobSha = await blobShaOfStream(new Response(html).body as ReadableStream<Uint8Array>, html.byteLength, 40)
  })
  function createFromGithub(env: Env, headers: Record<string, string> = {}, cookie = 'github_login=login') {
    return handle(
      new Request('https://example.test/api/places', {
        method: 'POST',
        body: html,
        headers: {
          'Content-Type': 'text/html',
          'Content-Length': String(html.byteLength),
          'X-File-Name': encodeURIComponent('index.html'),
          'X-Name': encodeURIComponent('作る人'),
          'X-Html-Width': 'phone',
          'X-Github-Repo': encodeURIComponent('me/secret-app'),
          'X-Github-Branch': encodeURIComponent('feature/top'),
          'X-Github-Path': encodeURIComponent('pages/index.html'),
          ...(cookie ? { Cookie: cookie } : {}),
          ...headers,
        },
      }),
      env,
    )
  }
  const contents = '/repos/me/secret-app/contents/pages/index.html?ref=feature%2Ftop'

  it('ログインした人が GitHub で見られて、大きさが合う時は、場ができ、版に出どころと中身の印が残る（AT-1・AT-2）', async () => {
    const { env, DB, FILES } = await loggedIn()
    fakeGithub({ [contents]: { json: { type: 'file', size: html.byteLength, sha: blobSha } } })
    const response = await createFromGithub(env)
    expect(response.status).toBe(201)
    const { placeId } = (await response.json()) as { placeId: string }
    expect(DB.rows('SELECT number, kind, file_name, github_repo, github_branch, github_path, github_sha FROM versions')).toEqual([
      { number: 1, kind: 'html', file_name: 'index.html', github_repo: 'me/secret-app', github_branch: 'feature/top', github_path: 'pages/index.html', github_sha: blobSha },
    ])
    expect(FILES.files.get(`places/${placeId}/versions/1`)?.bytes).toEqual(html)

    // GitHub でログインしていない人も、場の URL を知っていれば、見られる（AT-3）
    vi.unstubAllGlobals()
    const place = await handle(new Request(`https://example.test/api/places/${placeId}`), env)
    expect(place.status).toBe(200)
    const file = await handle(new Request(`https://example.test/api/places/${placeId}/versions/1/file`), env)
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(html)
  })

  it('GitHub でログインしていない時は、場を作らず、401 と not_logged_in', async () => {
    const { env, DB } = await loggedIn()
    fakeGithub({ [contents]: { json: { type: 'file', size: html.byteLength, sha: blobSha } } })
    const response = await createFromGithub(env, {}, '')
    expect(response.status).toBe(401)
    expect(DB.rows('SELECT id FROM places')).toEqual([])
  })

  /** 公開のリポジトリ me/secret-app の、ログイン無しで読める入口のまね */
  function publicRoutes(body: BodyInit = html): Record<string, Route> {
    const commit = 'd'.repeat(40)
    const line = `${commit} refs/heads/feature/top\n`
    return {
      '/me/secret-app.git/info/refs': { body: `${(line.length + 4).toString(16).padStart(4, '0')}${line}0000` },
      [`/me/secret-app/${commit}/pages/index.html`]: { body },
    }
  }

  it('ログインしていなくても、公開のリポジトリの中身と同じ時は、場ができ、出どころが残る', async () => {
    const { env, DB } = await loggedIn()
    const calls = fakeGithub(publicRoutes())
    expect((await createFromGithub(env, {}, '')).status).toBe(201)
    expect(DB.rows('SELECT github_repo, github_path, github_sha FROM versions')).toEqual([{ github_repo: 'me/secret-app', github_path: 'pages/index.html', github_sha: blobSha }])
    // 回数の少ない API は使わず、トークンも送らない
    expect(calls.map((call) => new URL(call.url).host)).toEqual(['github.com', 'raw.githubusercontent.com'])
    expect(calls.every((call) => call.authorization === null)).toBe(true)
  })

  it('ログインしていない人が、公開の中身と違う物を送った時は、場を作らない', async () => {
    const { env, DB } = await loggedIn()
    fakeGithub(publicRoutes(html.map((byte, index) => (index === 0 ? byte + 1 : byte))))
    const response = await createFromGithub(env, {}, '')
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: 'github_changed' })
    expect(DB.rows('SELECT id FROM places')).toEqual([])
  })

  it('ログインしていても、トークンで読めない公開のリポジトリ（道具を入れていない）は、公開の物として確かめる', async () => {
    const { env } = await loggedIn()
    fakeGithub(publicRoutes())
    expect((await createFromGithub(env)).status).toBe(201)
  })

  it('GitHub が読ませない時は、429 と rate_limited', async () => {
    const { env } = await loggedIn()
    fakeGithub({ '/me/secret-app.git/info/refs': { status: 429 } })
    const response = await createFromGithub(env, {}, '')
    expect(response.status).toBe(429)
    expect(await response.json()).toEqual({ error: 'rate_limited' })
  })

  it('トークンで読めず、公開の確かめも断られた時: 404 の人は github_busy、トークンが使えない人は rate_limited', async () => {
    const { env } = await loggedIn()
    for (const [status, word] of [[404, 'github_busy'], [401, 'rate_limited']] as const) {
      fakeGithub({ [contents]: { status, json: {} }, '/me/secret-app.git/info/refs': { status: 429 } })
      const response = await createFromGithub(env)
      expect(response.status).toBe(429)
      expect(await response.json()).toEqual({ error: word })
    }
  })

  it('トークンが使えなくなった時も、公開の物なら場ができる。公開でない時は、401 と not_logged_in', async () => {
    const { env } = await loggedIn()
    fakeGithub({ [contents]: { status: 401, json: {} }, ...publicRoutes() })
    expect((await createFromGithub(env)).status).toBe(201)
    fakeGithub({ [contents]: { status: 401, json: {} } })
    const response = await createFromGithub(env)
    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({ error: 'not_logged_in' })
  })

  it('公開でないフォルダと .kt は、ログインしていなければ、401 と not_logged_in', async () => {
    const { env, DB } = await loggedIn()
    fakeGithub({})
    for (const path of ['app/', 'Main.kt']) expect((await createFromGithub(env, { 'X-Github-Path': encodeURIComponent(path) }, '')).status).toBe(401)
    expect(DB.rows('SELECT id FROM places')).toEqual([])
  })

  it('「最新を取り込む」で、場の出どころと違う物は、GitHub を読みに行かずに bad_source', async () => {
    const { env } = await loggedIn()
    fakeGithub(publicRoutes())
    const { placeId } = (await (await createFromGithub(env, {}, '')).json()) as { placeId: string }
    const calls = fakeGithub({})
    const response = await handle(
      new Request(`https://example.test/api/places/${placeId}/versions`, {
        method: 'POST',
        body: html,
        headers: {
          'Content-Type': 'text/html',
          'Content-Length': String(html.byteLength),
          'X-File-Name': 'index.html',
          'X-Name': 'a',
          'X-Html-Width': 'phone',
          'X-Solve': '1',
          'X-Base-Version': '1',
          'X-Github-Repo': encodeURIComponent('other/app'),
          'X-Github-Branch': 'main',
          'X-Github-Path': 'index.html',
        },
      }),
      env,
    )
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'bad_source' })
    expect(calls).toEqual([])
  })

  it('見られないリポジトリ（GitHub が 404）と、ファイルでない物は、場を作らず、404', async () => {
    const { env, DB } = await loggedIn()
    fakeGithub({ '/repos/me/secret-app/contents/pages/index.html': { json: [{ type: 'file' }] } })
    expect((await createFromGithub(env, { 'X-Github-Repo': 'other/app' })).status).toBe(404)
    expect((await createFromGithub(env)).status).toBe(404)
    expect(DB.rows('SELECT id FROM places')).toEqual([])
  })

  it('GitHub の側の大きさと、送られたファイルの大きさが違う時（読んだ後に変わった）は、409 と github_changed', async () => {
    const { env, DB } = await loggedIn()
    fakeGithub({ [contents]: { json: { type: 'file', size: html.byteLength + 1, sha: blobSha } } })
    const response = await createFromGithub(env)
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: 'github_changed' })
    expect(DB.rows('SELECT id FROM places')).toEqual([])
  })

  it('大きさは同じでも、中身が GitHub の側と違う時は、場を作らず、置いた物も残さず、409 と github_changed', async () => {
    const { env, DB, FILES } = await loggedIn()
    fakeGithub({ [contents]: { json: { type: 'file', size: html.byteLength, sha: 'c'.repeat(40) } } })
    const response = await createFromGithub(env)
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: 'github_changed' })
    expect(DB.rows('SELECT id FROM places')).toEqual([])
    expect(FILES.files.size).toBe(0)
  })

  it('git の印は、git hash-object と同じ', async () => {
    // printf 'hello\n' | git hash-object --stdin
    const hello = new TextEncoder().encode('hello\n')
    expect(await blobShaOfStream(new Response(hello).body as ReadableStream<Uint8Array>, hello.byteLength, 40)).toBe('ce013625030ba8dba906f756967f9e9ca394464a')
  })

  it('出どころの形が違う時と、種類が合わない時は、GitHub に問い合わせず、400 と bad_source', async () => {
    const { env } = await loggedIn()
    const calls = fakeGithub({})
    const cases: Record<string, string>[] = [
      { 'X-Github-Repo': encodeURIComponent('../x') },
      { 'X-Github-Branch': '' },
      { 'X-Github-Path': encodeURIComponent('../index.html') },
      { 'X-Github-Path': encodeURIComponent('pages/top.png') },
    ]
    for (const headers of cases) {
      const response = await createFromGithub(env, headers)
      expect(response.status, JSON.stringify(headers)).toBe(400)
      expect(await response.json()).toEqual({ error: 'bad_source' })
    }
    expect(calls).toHaveLength(0)
  })

  it('出どころを添えない時（端末のファイル）は、今までどおり。出どころは残らない', async () => {
    const { env, DB } = await loggedIn()
    const calls = fakeGithub({})
    const response = await createFromGithub(env, { 'X-Github-Repo': '', 'X-Github-Branch': '', 'X-Github-Path': '' })
    // 空でも添えた時は、出どころとして確かめる
    expect(response.status).toBe(400)
    const plain = await handle(
      new Request('https://example.test/api/places', {
        method: 'POST',
        body: html,
        headers: { 'Content-Type': 'text/html', 'Content-Length': String(html.byteLength), 'X-File-Name': 'a.html', 'X-Name': 'a', 'X-Html-Width': 'pc' },
      }),
      env,
    )
    expect(plain.status).toBe(201)
    expect(DB.rows('SELECT github_repo, github_sha FROM versions')).toEqual([{ github_repo: null, github_sha: null }])
    expect(calls).toHaveLength(0)
    // 場を読んでも、端末のファイルの版に、出どころは付かない（決まり「版の出どころ」AT-2）
    const { placeId } = (await plain.json()) as { placeId: string }
    const place = (await (await handle(new Request(`https://example.test/api/places/${placeId}`), env)).json()) as { versions: Record<string, unknown>[] }
    expect(place.versions[0]).not.toHaveProperty('github')
  })
})

describe('版の出どころ（GET /api/places/:placeId）', () => {
  it('GitHub から取り込んだ版には、リポジトリの名前、ブランチ、ファイルの場所が付き、取り込んだ時刻は createdAt（AT-1）。中身の印は返さない', async () => {
    const { env } = await loggedIn()
    const sha = await blobShaOfStream(new Response(html).body as ReadableStream<Uint8Array>, html.byteLength, 40)
    fakeGithub({ '/repos/me/app/contents/pages/index.html?ref=feature%2Ftop': { json: { type: 'file', size: html.byteLength, sha } } })
    const created = await handle(
      new Request('https://example.test/api/places', {
        method: 'POST',
        body: html,
        headers: {
          'Content-Type': 'text/html',
          'Content-Length': String(html.byteLength),
          'X-File-Name': 'index.html',
          'X-Name': 'a',
          'X-Html-Width': 'pc',
          'X-Github-Repo': encodeURIComponent('me/app'),
          'X-Github-Branch': encodeURIComponent('feature/top'),
          'X-Github-Path': encodeURIComponent('pages/index.html'),
          Cookie: 'github_login=login',
        },
      }),
      env,
    )
    expect(created.status).toBe(201)
    const { placeId } = (await created.json()) as { placeId: string }
    vi.unstubAllGlobals()
    const place = (await (await handle(new Request(`https://example.test/api/places/${placeId}`), env)).json()) as {
      versions: { github?: unknown; createdAt: string }[]
    }
    expect(place.versions[0].github).toEqual({ repo: 'me/app', branch: 'feature/top', path: 'pages/index.html' })
    expect(new Date(place.versions[0].createdAt).toISOString()).toBe(place.versions[0].createdAt)
    expect(JSON.stringify(place)).not.toContain(sha)
  })
})
