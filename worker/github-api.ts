// GitHub の API を、ログインした人のトークンで読む所（この道具が GitHub にするのは、読む事だけ）。
// トークンは、ここで GitHub に渡すだけ。画面にも、ログにも出さない。

/** GitHub がトークンを受け付けなかった時（取り消された時、期限が過ぎた時など） */
export class GithubUnauthorized extends Error {}

/** GitHub に無い時と、ログインした人が見られない時（GitHub は、どちらも 404 を返す） */
export class GithubNotFound extends Error {}

/** 短い間に読みすぎて、GitHub が読ませない時（回数の上限） */
export class GithubBusy extends Error {}

/** 上限の時、GitHub は 429 か、403 に「残り 0」か「待つ秒数」を付けて返す */
function isBusy(response: Response): boolean {
  if (response.status === 429) return true
  return response.status === 403 && (response.headers.get('x-ratelimit-remaining') === '0' || response.headers.has('retry-after'))
}

// 1回で読む数（GitHub の上限）と、読む回数の上限（100 × 10 で、1000 まで）
export const PER_PAGE = 100
export const MAX_PAGES = 10

function headers(token: string, accept = 'application/vnd.github+json'): Record<string, string> {
  return {
    Accept: accept,
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
    // GitHub は、User-Agent の無い問い合わせを断る
    'User-Agent': 'pre-11',
  }
}

/** path は、https://api.github.com より後ろ（外から来た値は、呼ぶ側で形を確かめ、encodeURIComponent してから入れる） */
async function call(path: string, token: string, accept?: string): Promise<Response> {
  const response = await fetch(`https://api.github.com${path}`, { headers: headers(token, accept) })
  if (response.status === 401) throw new GithubUnauthorized()
  if (response.status === 404) throw new GithubNotFound()
  if (isBusy(response)) throw new GithubBusy()
  // ログに出すのは、どこを読んだかと、答えの番号だけ（トークンは出さない）
  if (!response.ok) throw new Error(`github ${path.split('?')[0]} ${response.status}`)
  return response
}

export async function readGithub(path: string, token: string): Promise<unknown> {
  return (await call(path, token)).json()
}

/** ファイルの中身そのもの（大きいファイルも読める形）を読む */
export async function readGithubRaw(path: string, token: string): Promise<Response> {
  return call(path, token, 'application/vnd.github.raw+json')
}

/**
 * page を進めながら全部読む（上限まで）。list は、答えの中の配列の名前（答えそのものが配列の時は null）。
 * path に ? が付いていても、付いていなくてもよい
 */
export async function readAllPages(path: string, list: string | null, token: string): Promise<unknown[]> {
  const all: unknown[] = []
  const join = path.includes('?') ? '&' : '?'
  for (let page = 1; page <= MAX_PAGES; page++) {
    const body = await readGithub(`${path}${join}per_page=${PER_PAGE}&page=${page}`, token)
    const value = list === null ? body : (body as Record<string, unknown>)[list]
    const items = Array.isArray(value) ? (value as unknown[]) : []
    all.push(...items)
    if (items.length < PER_PAGE) break
  }
  return all
}
