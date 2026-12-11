import { afterEach, describe, expect, it, vi } from 'vitest'
import { handle } from './index.ts'
import { fakeEnv } from './testing/fakes.ts'

const keys = { GITHUB_CLIENT_ID: 'test-client-id', GITHUB_CLIENT_SECRET: 'test-client-secret', GITHUB_APP_SLUG: 'test-app' }

/** ログインした印（login）が D1 にある env */
async function loggedIn(extra: Record<string, string> = keys) {
  const fake = fakeEnv()
  await fake.DB.prepare('INSERT INTO github_logins (id, access_token, expires_at, created_at) VALUES (?, ?, ?, ?)')
    .bind('login', 'test-token', '2099-01-01T00:00:00.000Z', '2026-12-10T00:00:00.000Z')
    .run()
  return { ...fake, env: { ...fake.env, ...extra } as Env }
}

const readRepos = (env: Env, cookie = 'github_login=login') =>
  handle(new Request('https://example.test/api/github/repos', { headers: { Cookie: cookie } }), env)

const repo = (id: number, fullName: string, isPrivate = false) => ({ id, full_name: fullName, private: isPrivate, owner: { login: 'x' } })

/** GitHub の API をまねる。routes は、パス（? より前）ごとの答え。page ごとに答えを変える時は、配列 */
function fakeGithub(routes: Record<string, unknown | unknown[]>, status: Record<string, number> = {}) {
  const calls: { url: string; headers: Headers }[] = []
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    calls.push({ url, headers: new Headers(init?.headers) })
    const { pathname, searchParams } = new URL(url)
    if (status[pathname]) return Response.json({ message: 'no' }, { status: status[pathname] })
    const answer = routes[pathname]
    if (answer === undefined) return Response.json({ message: 'Not Found' }, { status: 404 })
    const page = Number(searchParams.get('page') ?? '1')
    return Response.json(Array.isArray(answer) ? (answer[page - 1] ?? answer.at(-1)) : answer)
  })
  return calls
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('リポジトリの一覧（GET /api/github/repos）', () => {
  it('この道具を入れた所ごとのリポジトリを、公開も非公開も、名前の順で返す（AT-1）', async () => {
    const { env } = await loggedIn()
    const calls = fakeGithub({
      '/user/installations': { total_count: 2, installations: [{ id: 11 }, { id: 22 }] },
      '/user/installations/11/repositories': { total_count: 2, repositories: [repo(2, 'me/zeta', true), repo(1, 'me/Alpha')] },
      '/user/installations/22/repositories': { total_count: 1, repositories: [repo(3, 'team/beta')] },
    })
    const response = await readRepos(env)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      repos: [
        { id: 1, fullName: 'me/Alpha', private: false },
        { id: 2, fullName: 'me/zeta', private: true },
        { id: 3, fullName: 'team/beta', private: false },
      ],
      installUrl: 'https://github.com/apps/test-app/installations/new',
    })
    // ログインした人のトークンで読み、トークンは答えに入れない
    expect(calls.every((call) => call.headers.get('Authorization') === 'Bearer test-token')).toBe(true)
    expect(calls.every((call) => call.headers.get('User-Agent'))).toBe(true)
    expect(calls.every((call) => call.url.startsWith('https://api.github.com/'))).toBe(true)
  })

  it('入れた所が1つも無い時は、空の一覧と、入れるための画面の URL を返す（AT-2）', async () => {
    const { env } = await loggedIn()
    fakeGithub({ '/user/installations': { total_count: 0, installations: [] } })
    expect(await (await readRepos(env)).json()).toEqual({ repos: [], installUrl: 'https://github.com/apps/test-app/installations/new' })
  })

  it('道具の名前（GITHUB_APP_SLUG）が設定されていない時は、installUrl が null', async () => {
    const { env } = await loggedIn({ GITHUB_CLIENT_ID: 'test-client-id', GITHUB_CLIENT_SECRET: 'test-client-secret' })
    fakeGithub({ '/user/installations': { total_count: 0, installations: [] } })
    expect(await (await readRepos(env)).json()).toEqual({ repos: [], installUrl: null })
  })

  it('100 を超える時は、次の page も読む。同じリポジトリが2つの所に出ても、1つにする', async () => {
    const { env } = await loggedIn()
    const many = Array.from({ length: 100 }, (_, index) => repo(index + 1, `me/r${String(index + 1).padStart(3, '0')}`))
    const calls = fakeGithub({
      '/user/installations': { installations: [{ id: 11 }, { id: 22 }] },
      '/user/installations/11/repositories': [{ repositories: many }, { repositories: [repo(101, 'me/r101')] }],
      '/user/installations/22/repositories': { repositories: [repo(1, 'me/r001')] },
    })
    const body = (await (await readRepos(env)).json()) as { repos: { id: number }[] }
    expect(body.repos).toHaveLength(101)
    expect(calls.map((call) => new URL(call.url).search)).toContain('?per_page=100&page=2')
  })

  it('ログインしていない時と、知らない印の時は、GitHub に問い合わせず、401 と not_logged_in', async () => {
    const { env } = await loggedIn()
    const calls = fakeGithub({})
    for (const cookie of ['', 'github_login=unknown']) {
      const response = await readRepos(env, cookie)
      expect(response.status).toBe(401)
      expect(await response.json()).toEqual({ error: 'not_logged_in' })
    }
    expect(calls).toHaveLength(0)
  })

  it('GitHub がトークンを受け付けない時（許可を取り消した時など）は、401 と not_logged_in', async () => {
    const { env } = await loggedIn()
    fakeGithub({}, { '/user/installations': 401 })
    const response = await readRepos(env)
    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({ error: 'not_logged_in' })
  })

  it('2つ目の入れた所を読む途中で、GitHub がトークンを受け付けなくなった時も、401 と not_logged_in', async () => {
    const { env } = await loggedIn()
    fakeGithub(
      { '/user/installations': { installations: [{ id: 11 }, { id: 22 }] }, '/user/installations/11/repositories': { repositories: [repo(1, 'me/a')] } },
      { '/user/installations/22/repositories': 401 },
    )
    const response = await readRepos(env)
    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({ error: 'not_logged_in' })
  })

  it('GitHub が読む回数の上限（429）は 429 と github_busy。上限と分からない 403 は、500 と failed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    for (const [status, answer, error] of [[429, 429, 'github_busy'], [403, 500, 'failed']] as const) {
      const { env } = await loggedIn()
      fakeGithub({}, { '/user/installations': status })
      const response = await readRepos(env)
      expect(response.status, String(status)).toBe(answer)
      expect(await response.json()).toEqual({ error })
    }
  })

  it('GitHub がほかの失敗を返した時は、500 と failed', async () => {
    const { env } = await loggedIn()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    fakeGithub({ '/user/installations': { installations: [{ id: 11 }] } }, { '/user/installations/11/repositories': 502 })
    const response = await readRepos(env)
    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ error: 'failed' })
  })

  it('形のおかしい物は、飛ばす', async () => {
    const { env } = await loggedIn()
    fakeGithub({
      '/user/installations': { installations: [{ id: 'x' }, { id: 11 }] },
      '/user/installations/11/repositories': { repositories: [{ id: 'y', full_name: 'me/bad' }, { id: 5 }, repo(6, 'me/ok')] },
    })
    expect(((await (await readRepos(env)).json()) as { repos: unknown[] }).repos).toEqual([{ id: 6, fullName: 'me/ok', private: false }])
  })
})
