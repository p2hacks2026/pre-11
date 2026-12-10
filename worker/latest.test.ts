import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Layout } from '../shared/layout.ts'
import { blobShaOfStream } from './github-files.ts'
import { handle } from './index.ts'
import { fakeEnv, solving } from './testing/fakes.ts'

// 決まり「最新を取り込む」の、Worker の側。GitHub と Discord とのやり取りは、fetch のまね。
// 最新を取り込む時は、「直した画面を足す」と同じ受け口（POST /api/places/:placeId/versions）に、出どころを添えて送る。

const before = new TextEncoder().encode('<!doctype html><button>送る</button>')
const after = new TextEncoder().encode('<!doctype html><p>直した</p><button>送る</button>')
const button = (y: number) => ({ tag: 'button', text: '送る', x: 100, y, w: 80, h: 40 })
const layoutWith = (y: number): Layout => ({ width: 375, height: 1000, parts: [button(y)] })
const circleAt = (top: number) => [
  {
    color: '#e53935',
    width: 2,
    points: [
      [(95 / 375) * 100, ((top - 5) / 1000) * 100],
      [(185 / 375) * 100, ((top - 5) / 1000) * 100],
      [(185 / 375) * 100, ((top + 45) / 1000) * 100],
      [(95 / 375) * 100, ((top + 45) / 1000) * 100],
    ],
  },
]
const webhook = 'https://discord.com/api/webhooks/123/abc'
const source = { repo: 'me/secret-app', branch: 'main', path: 'pages/index.html' }
const contents = '/repos/me/secret-app/contents/pages/index.html?ref=main'

const shaOf = (bytes: Uint8Array) => blobShaOfStream(new Response(bytes).body as ReadableStream<Uint8Array>, bytes.byteLength, 40)
let beforeSha = ''
let afterSha = ''
beforeAll(async () => {
  beforeSha = await shaOf(before)
  afterSha = await shaOf(after)
})

async function loggedIn() {
  const fake = fakeEnv()
  await fake.DB.prepare('INSERT INTO github_logins (id, access_token, expires_at, created_at) VALUES (?, ?, ?, ?)')
    .bind('login', 'test-token', '2099-01-01T00:00:00.000Z', '2026-12-10T00:00:00.000Z')
    .run()
  return { ...fake, env: { ...fake.env, GITHUB_CLIENT_ID: 'id', GITHUB_CLIENT_SECRET: 'secret' } as Env }
}

/** GitHub の様子（ファイルの大きさと印）をまね、Discord に送られた知らせを集める */
function fakeOutside(file: { size: number; sha: string } | null) {
  const discord: string[] = []
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === webhook) {
      discord.push((JSON.parse(String(init?.body)) as { content: string }).content)
      return new Response(null, { status: 204 })
    }
    const parsed = new URL(url)
    if (file && `${parsed.pathname}${parsed.search}` === contents) return Response.json({ type: 'file', ...file })
    return Response.json({ message: 'Not Found' }, { status: 404 })
  })
  return discord
}

/** 画面のファイルを、部品の地図を付けて送る */
function upload(path: string, file: Uint8Array, layout: Layout, options: { github?: typeof source | null; cookie?: string; headers?: Record<string, string> } = {}) {
  const head = new TextEncoder().encode(JSON.stringify(layout))
  const body = new Uint8Array([...head, ...file])
  const github = options.github === undefined ? source : options.github
  return new Request(`https://example.test${path}`, {
    method: 'POST',
    body,
    headers: {
      'Content-Type': 'text/html',
      'Content-Length': String(body.byteLength),
      'X-File-Name': 'index.html',
      'X-Name': encodeURIComponent('直す人'),
      'X-Html-Width': 'phone',
      'X-Layout-Length': String(head.byteLength),
      ...(github
        ? { 'X-Github-Repo': encodeURIComponent(github.repo), 'X-Github-Branch': encodeURIComponent(github.branch), 'X-Github-Path': encodeURIComponent(github.path) }
        : {}),
      ...(options.cookie === '' ? {} : { Cookie: options.cookie ?? 'github_login=login' }),
      ...options.headers,
    },
  })
}

/** GitHub から取り込んで場を作り、版1 に気づきを1つ置く */
async function githubPlace(env: Env) {
  fakeOutside({ size: before.byteLength, sha: beforeSha })
  const created = await handle(upload('/api/places', before, layoutWith(100), { headers: { 'X-Discord-Webhook': encodeURIComponent(webhook) } }), env)
  expect(created.status, await created.clone().text()).toBe(201)
  const { placeId } = (await created.json()) as { placeId: string }
  const text = JSON.stringify({ lines: circleAt(100), word: 'ここ', versionNumber: 1 })
  const placed = await handle(
    new Request(`https://example.test/api/places/${placeId}/notices`, {
      method: 'POST',
      body: text,
      headers: { 'Content-Type': 'application/json', 'Content-Length': String(new TextEncoder().encode(text).byteLength), 'X-Name': encodeURIComponent('見る人') },
    }),
    env,
  )
  expect(placed.status, await placed.clone().text()).toBe(201)
  vi.unstubAllGlobals()
  return placeId
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('最新を取り込む（POST /api/places/:placeId/versions に出どころを添える）', () => {
  it('GitHub の側で直した中身が、新しい版になる。出どころと印が残り、履歴に「最新を取り込んだ」、Discord に知らせ、気づきが付いてくる（AT-1・AT-3・AT-7・AT-8）', async () => {
    const { env, DB } = await loggedIn()
    const placeId = await githubPlace(env)
    const discord = fakeOutside({ size: after.byteLength, sha: afterSha })
    const response = await handle(upload(`/api/places/${placeId}/versions`, after, layoutWith(300), { headers: solving(env, placeId) }), env)
    expect(response.status).toBe(201)
    expect(await response.json()).toEqual({ number: 2 })
    expect(DB.rows('SELECT number, github_repo, github_branch, github_path, github_sha FROM versions ORDER BY number')).toEqual([
      { number: 1, github_repo: 'me/secret-app', github_branch: 'main', github_path: 'pages/index.html', github_sha: beforeSha },
      { number: 2, github_repo: 'me/secret-app', github_branch: 'main', github_path: 'pages/index.html', github_sha: afterSha },
    ])
    expect(DB.rows("SELECT kind, version_number, created_by FROM history WHERE kind = 'latest_imported'")).toEqual([
      { kind: 'latest_imported', version_number: 2, created_by: '直す人' },
    ])
    expect(discord).toEqual([
      `直す人 さんが、最新を取り込みました（版 2）\nhttps://example.test/review/${placeId}`,
      `直す人 さんが、気づき 2 を解決しました\nhttps://example.test/review/${placeId}`,
    ])

    vi.unstubAllGlobals()
    const place = (await (await handle(new Request(`https://example.test/api/places/${placeId}`), env)).json()) as {
      versions: { number: number; github?: unknown }[]
      notices: { appearances: { versionNumber: number }[] }[]
    }
    expect(place.versions.map((version) => version.github)).toEqual([source, source])
    // 解決していない気づきは、動いた部品について、新しい版にも出る
    expect(place.notices[0].appearances.map((appearance) => appearance.versionNumber)).toEqual([1, 2])
  })

  it('GitHub の側の中身が、前に取り込んだ時と同じ時は、版を増やさず、409 と unchanged（AT-2）', async () => {
    const { env, DB, FILES } = await loggedIn()
    const placeId = await githubPlace(env)
    const stored = FILES.files.size
    const discord = fakeOutside({ size: before.byteLength, sha: beforeSha })
    const response = await handle(upload(`/api/places/${placeId}/versions`, before, layoutWith(100), { headers: solving(env, placeId) }), env)
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: 'unchanged' })
    expect(DB.rows('SELECT number FROM versions')).toEqual([{ number: 1 }])
    expect(DB.rows("SELECT kind FROM history WHERE kind = 'latest_imported'")).toEqual([])
    expect(FILES.files.size).toBe(stored)
    expect(discord).toEqual([])
  })

  it('GitHub でログインしていない時は、取り込まず、401 と not_logged_in（AT-5）', async () => {
    const { env, DB } = await loggedIn()
    const placeId = await githubPlace(env)
    fakeOutside({ size: after.byteLength, sha: afterSha })
    const response = await handle(upload(`/api/places/${placeId}/versions`, after, layoutWith(300), { cookie: '', headers: solving(env, placeId) }), env)
    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({ error: 'not_logged_in' })
    expect(DB.rows('SELECT number FROM versions')).toEqual([{ number: 1 }])
  })

  it('ファイルが無くなっていた時（見られなくなった時も）は、版を増やさず、404 と not_found（AT-6）', async () => {
    const { env, DB } = await loggedIn()
    const placeId = await githubPlace(env)
    fakeOutside(null)
    const response = await handle(upload(`/api/places/${placeId}/versions`, after, layoutWith(300), { headers: solving(env, placeId) }), env)
    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: 'not_found' })
    expect(DB.rows('SELECT number FROM versions')).toEqual([{ number: 1 }])
  })

  it('いちばん新しい「GitHub から取り込んだ版」と別の所からは、版を足せず、400 と bad_source', async () => {
    const { env, DB } = await loggedIn()
    const placeId = await githubPlace(env)
    const other = [
      { ...source, path: 'pages/other.html' },
      { ...source, branch: 'dev' },
      { ...source, repo: 'me/other-app' },
    ]
    for (const github of other) {
      vi.stubGlobal('fetch', async () => Response.json({ type: 'file', size: after.byteLength, sha: afterSha }))
      const response = await handle(upload(`/api/places/${placeId}/versions`, after, layoutWith(300), { github, headers: solving(env, placeId) }), env)
      expect(response.status, JSON.stringify(github)).toBe(400)
      expect(await response.json()).toEqual({ error: 'bad_source' })
    }
    expect(DB.rows('SELECT number FROM versions')).toEqual([{ number: 1 }])
  })

  it('端末のファイルだけで作った場には、GitHub から版を足せず、400 と bad_source', async () => {
    const { env, DB } = await loggedIn()
    const created = await handle(upload('/api/places', before, layoutWith(100), { github: null }), env)
    const { placeId } = (await created.json()) as { placeId: string }
    fakeOutside({ size: after.byteLength, sha: afterSha })
    const response = await handle(upload(`/api/places/${placeId}/versions`, after, layoutWith(300), { headers: solving(env, placeId) }), env)
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'bad_source' })
    expect(DB.rows('SELECT number FROM versions')).toEqual([{ number: 1 }])
  })

  it('送られた中身が、GitHub の側の中身と違う時は、版を増やさず、置いた物も残さず、409 と github_changed', async () => {
    const { env, DB, FILES } = await loggedIn()
    const placeId = await githubPlace(env)
    const stored = FILES.files.size
    // GitHub の側は after。送ったのは、同じ大きさの別の中身
    fakeOutside({ size: after.byteLength, sha: afterSha })
    const fake = new Uint8Array(after.byteLength).fill(97)
    const response = await handle(upload(`/api/places/${placeId}/versions`, fake, layoutWith(300), { headers: solving(env, placeId) }), env)
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: 'github_changed' })
    expect(DB.rows('SELECT number FROM versions')).toEqual([{ number: 1 }])
    expect(FILES.files.size).toBe(stored)
  })

  it('出どころを添えない「ファイルから選ぶ」は、出どころは残らず、履歴は「直した画面を足した」', async () => {
    const { env, DB } = await loggedIn()
    const placeId = await githubPlace(env)
    fakeOutside(null)
    const response = await handle(upload(`/api/places/${placeId}/versions`, after, layoutWith(300), { github: null, headers: solving(env, placeId) }), env)
    expect(response.status).toBe(201)
    expect(DB.rows('SELECT number, github_repo FROM versions ORDER BY number')).toEqual([
      { number: 1, github_repo: 'me/secret-app' },
      { number: 2, github_repo: null },
    ])
    expect(DB.rows("SELECT kind FROM history WHERE version_number = 2")).toEqual([{ kind: 'version_added' }])
  })
})
