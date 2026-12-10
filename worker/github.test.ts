import { afterEach, describe, expect, it, vi } from 'vitest'
import { handle } from './index.ts'
import { fakeEnv } from './testing/fakes.ts'

const origin = 'https://example.test'
const keys = { GITHUB_CLIENT_ID: 'test-client-id', GITHUB_CLIENT_SECRET: 'test-client-secret' }

function envWith(extra: Record<string, string> = keys) {
  const fake = fakeEnv()
  return { ...fake, env: { ...fake.env, ...extra } as Env }
}

const get = (env: Env, path: string, cookie?: string) =>
  handle(new Request(`${origin}${path}`, { headers: cookie ? { Cookie: cookie } : {} }), env)

/** Set-Cookie の中から、name の値と、付いている決まりを読む */
function setCookie(response: Response, name: string): { value: string; attributes: string } | null {
  for (const one of response.headers.getSetCookie()) {
    const [pair, ...attributes] = one.split(';').map((part) => part.trim())
    const [key, ...value] = pair.split('=')
    if (key === name) return { value: value.join('='), attributes: attributes.join('; ') }
  }
  return null
}

/** GitHub へのトークンの問い合わせを、まねる */
function fakeGithub(body: unknown, status = 200) {
  const calls: { url: string; body: Record<string, string> }[] = []
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init?.body)) as Record<string, string> })
    return Response.json(body, { status })
  })
  return calls
}

afterEach(() => {
  vi.unstubAllGlobals()
})

/** ログインを始めて、GitHub へ移る URL の state と、state のクッキーを返す */
async function startLogin(env: Env) {
  const response = await get(env, '/api/github/login')
  const location = new URL(response.headers.get('Location') ?? '')
  return { response, location, state: location.searchParams.get('state') ?? '', cookie: setCookie(response, 'github_state') }
}

describe('GitHub でログインを始める（GET /api/github/login）', () => {
  it('GitHub の許可の画面へ移す。戻り先と、照らし合わせる値（state）が付く', async () => {
    const { env } = envWith()
    const { response, location, state, cookie } = await startLogin(env)
    expect(response.status).toBe(302)
    expect(`${location.origin}${location.pathname}`).toBe('https://github.com/login/oauth/authorize')
    expect(location.searchParams.get('client_id')).toBe('test-client-id')
    expect(location.searchParams.get('redirect_uri')).toBe(`${origin}/api/github/callback`)
    expect(state).toMatch(/^[0-9a-f]{64}$/)
    // 秘密の鍵は、URL に出さない
    expect(location.toString()).not.toContain('test-client-secret')
    // state は、画面の JavaScript から読めないクッキーで持つ
    expect(cookie?.value).toBe(state)
    expect(cookie?.attributes).toContain('HttpOnly')
    expect(cookie?.attributes).toContain('Secure')
    expect(cookie?.attributes).toContain('SameSite=Lax')
  })

  it('始めるたびに、state が変わる', async () => {
    const { env } = envWith()
    expect((await startLogin(env)).state).not.toBe((await startLogin(env)).state)
  })

  it('鍵が設定されていない時は、移さずに 503 と github_not_configured を返す', async () => {
    const cases: Record<string, string>[] = [{}, { GITHUB_CLIENT_ID: 'test-client-id' }, { GITHUB_CLIENT_ID: ' ', GITHUB_CLIENT_SECRET: ' ' }]
    for (const extra of cases) {
      const { env } = envWith(extra)
      const response = await get(env, '/api/github/login')
      expect(response.status).toBe(503)
      expect(await response.json()).toEqual({ error: 'github_not_configured' })
    }
  })
})

describe('GitHub から戻る（GET /api/github/callback）', () => {
  it('許可されると、トークンを D1 に置き、ログインした印のクッキーを付けて、GitHub から選ぶ画面に戻す', async () => {
    const { env, DB } = envWith()
    const calls = fakeGithub({ access_token: 'test-token', expires_in: 28800, token_type: 'bearer' })
    const { state } = await startLogin(env)
    const response = await get(env, `/api/github/callback?code=test-code&state=${state}`, `github_state=${state}`)

    expect(response.status).toBe(302)
    expect(response.headers.get('Location')).toBe('/github')
    expect(calls).toEqual([
      {
        url: 'https://github.com/login/oauth/access_token',
        body: { client_id: 'test-client-id', client_secret: 'test-client-secret', code: 'test-code', redirect_uri: `${origin}/api/github/callback` },
      },
    ])
    const login = setCookie(response, 'github_login')
    expect(login?.value).toMatch(/^[0-9a-f]{64}$/)
    expect(login?.attributes).toContain('HttpOnly')
    expect(login?.attributes).toContain('Max-Age=28800')
    // トークンそのものは、ブラウザに渡さない
    expect(response.headers.getSetCookie().join('\n')).not.toContain('test-token')
    // state は1度だけ使う（消す）
    expect(setCookie(response, 'github_state')?.attributes).toContain('Max-Age=0')
    expect(DB.rows('SELECT id, access_token FROM github_logins')).toEqual([{ id: login?.value, access_token: 'test-token' }])

    const session = await get(env, '/api/github/session', `github_login=${login?.value}`)
    expect(await session.json()).toEqual({ configured: true, loggedIn: true })
  })

  it('許可せずに戻った時は、ログインせずに、GitHub から選ぶ画面に戻す（AT-3）', async () => {
    const { env, DB } = envWith()
    const calls = fakeGithub({})
    const { state } = await startLogin(env)
    const response = await get(env, `/api/github/callback?error=access_denied&state=${state}`, `github_state=${state}`)
    expect(response.status).toBe(302)
    expect(response.headers.get('Location')).toBe('/github')
    expect(setCookie(response, 'github_login')).toBeNull()
    expect(calls).toHaveLength(0)
    expect(DB.rows('SELECT id FROM github_logins')).toEqual([])
  })

  it('state が合わない時と、state のクッキーが無い時は、GitHub に問い合わせず、ログインしない', async () => {
    const { env, DB } = envWith()
    const calls = fakeGithub({ access_token: 'test-token' })
    const { state } = await startLogin(env)
    for (const [query, cookie] of [
      [`code=test-code&state=${state}`, 'github_state=other'],
      [`code=test-code&state=${state}`, undefined],
      ['code=test-code', `github_state=${state}`],
    ] as const) {
      const response = await get(env, `/api/github/callback?${query}`, cookie)
      expect(response.headers.get('Location')).toBe('/github')
      expect(setCookie(response, 'github_login')).toBeNull()
    }
    expect(calls).toHaveLength(0)
    expect(DB.rows('SELECT id FROM github_logins')).toEqual([])
  })

  it('code をトークンに換えられなかった時（GitHub が { error } を返す・つながらない）は、ログインしない', async () => {
    const { env, DB } = envWith()
    const { state } = await startLogin(env)
    const callback = () => get(env, `/api/github/callback?code=test-code&state=${state}`, `github_state=${state}`)

    fakeGithub({ error: 'bad_verification_code' })
    let response = await callback()
    expect(response.headers.get('Location')).toBe('/github')
    expect(setCookie(response, 'github_login')).toBeNull()

    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', async () => {
      throw new Error('つながらない')
    })
    response = await callback()
    expect(response.status).toBe(302)
    expect(setCookie(response, 'github_login')).toBeNull()
    expect(DB.rows('SELECT id FROM github_logins')).toEqual([])
  })

  it('GitHub が期限を返さない時は、8時間で切れる印にする', async () => {
    const { env } = envWith()
    fakeGithub({ access_token: 'test-token' })
    const { state } = await startLogin(env)
    const response = await get(env, `/api/github/callback?code=test-code&state=${state}`, `github_state=${state}`)
    expect(setCookie(response, 'github_login')?.attributes).toContain('Max-Age=28800')
  })
})

describe('ログインしているか（GET /api/github/session）', () => {
  it('ログインの印が無い時と、知らない印の時は、ログインしていない', async () => {
    const { env } = envWith()
    expect(await (await get(env, '/api/github/session')).json()).toEqual({ configured: true, loggedIn: false })
    expect(await (await get(env, '/api/github/session', 'github_login=unknown')).json()).toEqual({ configured: true, loggedIn: false })
  })

  it('期限が過ぎた印は、ログインしていない', async () => {
    const { env, DB } = envWith()
    await DB.prepare('INSERT INTO github_logins (id, access_token, expires_at, created_at) VALUES (?, ?, ?, ?)')
      .bind('old', 'test-token', '2000-01-01T00:00:00.000Z', '2000-01-01T00:00:00.000Z')
      .run()
    expect(await (await get(env, '/api/github/session', 'github_login=old')).json()).toEqual({ configured: true, loggedIn: false })
  })

  it('鍵が設定されていない時は、configured が false', async () => {
    const { env } = envWith({})
    const response = await get(env, '/api/github/session')
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ configured: false, loggedIn: false })
  })

  it('手元（http）では、クッキーに Secure を付けない', async () => {
    const { env } = envWith()
    const response = await handle(new Request('http://localhost:5176/api/github/login'), env)
    expect(setCookie(response, 'github_state')?.attributes).not.toContain('Secure')
  })

  it('/api/github/ の知らない URL と、GET でない時は、404', async () => {
    const { env } = envWith()
    expect((await get(env, '/api/github/unknown')).status).toBe(404)
    expect((await get(env, '/api/github')).status).toBe(404)
    expect((await handle(new Request(`${origin}/api/github/login`, { method: 'POST' }), env)).status).toBe(404)
  })
})
