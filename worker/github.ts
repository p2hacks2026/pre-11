import { listBranches, listFiles, listFolder, readBlob, readFile } from './github-files.ts'
import { listRepos } from './github-repos.ts'
import { refuse } from './requests.ts'

// 決まり「GitHub でログイン」。GitHub App の、利用者として許可する流れ（Web の流れ）で作る。
// 1. GET /api/github/login: 行きと帰りで照らし合わせる値（state）をクッキーに置いて、GitHub の許可の画面へ移す
// 2. GET /api/github/callback: GitHub から戻る所。state が合い、許可された時だけ、トークンを受け取って D1 に置く
//    許可されなかった時も、合わなかった時も、GitHub から選ぶ画面（/github）に戻す
// 3. GET /api/github/session: ログインしているかを返す（クッキーは、画面の JavaScript から読めないため）
// 4. GET /api/github/repos: この道具を入れたリポジトリの一覧（決まり「リポジトリを選ぶ」。worker/github-repos.ts）
// 5. GET /api/github/branches・files・file: ブランチ、ファイル、ファイルの中身（決まり「ファイルを選ぶ」。worker/github-files.ts）
//    folder・blob は、Kotlin のプロジェクトのフォルダの中のファイルの一覧と中身
// 鍵は GITHUB_CLIENT_ID と GITHUB_CLIENT_SECRET。手元は .dev.vars、置き場所は wrangler secret put で入れる。

type GithubEnv = Env & { GITHUB_CLIENT_ID?: string; GITHUB_CLIENT_SECRET?: string }

type Keys = { clientId: string; clientSecret: string }

const STATE_COOKIE = 'github_state'
const LOGIN_COOKIE = 'github_login'
const STATE_PATH = '/api/github'
const LOGIN_PATH = '/api'
// GitHub の画面で許可するまでに使える時間
const STATE_MAX_AGE = 10 * 60
// GitHub がトークンの期限を返さない時の期限（GitHub App のトークンの既定と同じ、8時間）
const DEFAULT_LOGIN_MAX_AGE = 8 * 60 * 60
const PAGE = '/github'

/** /api/github/ の受け口。rest は、/api/github/ より後ろ */
export function routeGithub(rest: string[], request: Request, env: Env): Promise<Response> | Response {
  if (rest.length !== 1 || request.method !== 'GET') return refuse(404, 'not_found')
  if (rest[0] === 'login') return startLogin(request, env)
  if (rest[0] === 'callback') return finishLogin(request, env)
  if (rest[0] === 'session') return loginState(request, env)
  if (rest[0] === 'repos') return listRepos(request, env)
  if (rest[0] === 'branches') return listBranches(request, env)
  if (rest[0] === 'files') return listFiles(request, env)
  if (rest[0] === 'file') return readFile(request, env)
  if (rest[0] === 'folder') return listFolder(request, env)
  if (rest[0] === 'blob') return readBlob(request, env)
  return refuse(404, 'not_found')
}

function keysOf(env: GithubEnv): Keys | null {
  const clientId = env.GITHUB_CLIENT_ID?.trim()
  const clientSecret = env.GITHUB_CLIENT_SECRET?.trim()
  return clientId && clientSecret ? { clientId, clientSecret } : null
}

/** 推測しにくい値（16進で64文字） */
function randomToken(): string {
  return [...crypto.getRandomValues(new Uint8Array(32))].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function callbackUrl(request: Request): string {
  return new URL('/api/github/callback', request.url).toString()
}

/** 画面の JavaScript から読めず、ほかのサイトからの書き込みの時には送られないクッキー */
function cookie(request: Request, name: string, value: string, path: string, maxAge: number): string {
  // 手元（http://localhost）でも動くように、Secure は https の時だけ付ける
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : ''
  return `${name}=${value}; Path=${path}; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure}`
}

function readCookie(request: Request, name: string): string | null {
  for (const part of (request.headers.get('Cookie') ?? '').split(';')) {
    const [key, ...value] = part.trim().split('=')
    if (key === name) return value.join('=') || null
  }
  return null
}

function redirect(location: string, cookies: string[]): Response {
  const headers = new Headers({ Location: location, 'Cache-Control': 'no-store' })
  for (const one of cookies) headers.append('Set-Cookie', one)
  return new Response(null, { status: 302, headers })
}

/** GET /api/github/login。鍵が無い時は、503 と github_not_configured */
function startLogin(request: Request, env: GithubEnv): Response {
  const keys = keysOf(env)
  if (!keys) return refuse(503, 'github_not_configured')
  const state = randomToken()
  const url = new URL('https://github.com/login/oauth/authorize')
  url.searchParams.set('client_id', keys.clientId)
  url.searchParams.set('redirect_uri', callbackUrl(request))
  url.searchParams.set('state', state)
  return redirect(url.toString(), [cookie(request, STATE_COOKIE, state, STATE_PATH, STATE_MAX_AGE)])
}

/** GET /api/github/callback。どの場合も、GitHub から選ぶ画面に戻す */
async function finishLogin(request: Request, env: GithubEnv): Promise<Response> {
  const params = new URL(request.url).searchParams
  const code = params.get('code')
  const state = params.get('state')
  const expected = readCookie(request, STATE_COOKIE)
  // state は1度だけ使う
  const cookies = [cookie(request, STATE_COOKIE, '', STATE_PATH, 0)]
  const keys = keysOf(env)
  // 許可しなかった時は、GitHub が code を付けずに戻す（error=access_denied）
  if (!keys || !code || !state || !expected || state !== expected) return redirect(PAGE, cookies)

  const token = await exchangeCode(code, keys, callbackUrl(request))
  if (!token) return redirect(PAGE, cookies)

  const id = randomToken()
  const now = new Date()
  const expiresAt = new Date(now.getTime() + token.maxAge * 1000).toISOString()
  await env.DB.batch([
    // 期限が過ぎた印は、ここで消す
    env.DB.prepare('DELETE FROM github_logins WHERE expires_at <= ?').bind(now.toISOString()),
    env.DB.prepare('INSERT INTO github_logins (id, access_token, expires_at, created_at) VALUES (?, ?, ?, ?)').bind(
      id,
      token.accessToken,
      expiresAt,
      now.toISOString(),
    ),
  ])
  cookies.push(cookie(request, LOGIN_COOKIE, id, LOGIN_PATH, token.maxAge))
  return redirect(PAGE, cookies)
}

/** GitHub から受け取った code を、トークンに換える。換えられなかった時は null */
async function exchangeCode(code: string, keys: Keys, redirectUri: string): Promise<{ accessToken: string; maxAge: number } | null> {
  try {
    const response = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: keys.clientId, client_secret: keys.clientSecret, code, redirect_uri: redirectUri }),
    })
    if (!response.ok) return null
    // 換えられなかった時も、GitHub は 200 で { error } を返す
    const body = (await response.json()) as { access_token?: unknown; expires_in?: unknown }
    if (typeof body.access_token !== 'string' || body.access_token === '') return null
    const expiresIn = body.expires_in
    const maxAge = typeof expiresIn === 'number' && Number.isInteger(expiresIn) && expiresIn > 0 ? Math.min(expiresIn, DEFAULT_LOGIN_MAX_AGE) : DEFAULT_LOGIN_MAX_AGE
    return { accessToken: body.access_token, maxAge }
  } catch (error) {
    console.error(error)
    return null
  }
}

/** ログインしている人の GitHub のトークン。ログインしていない時と、期限が過ぎた時は null */
export async function githubToken(request: Request, env: Env): Promise<string | null> {
  const id = readCookie(request, LOGIN_COOKIE)
  if (!id) return null
  const row = await env.DB.prepare('SELECT access_token FROM github_logins WHERE id = ? AND expires_at > ?')
    .bind(id, new Date().toISOString())
    .first<{ access_token: string }>()
  return row?.access_token ?? null
}

/** GET /api/github/session。configured は、鍵が設定されているか。loggedIn は、ログインしているか */
async function loginState(request: Request, env: GithubEnv): Promise<Response> {
  const configured = keysOf(env) !== null
  const loggedIn = configured && (await githubToken(request, env)) !== null
  return Response.json({ configured, loggedIn }, { headers: { 'Cache-Control': 'no-store' } })
}
