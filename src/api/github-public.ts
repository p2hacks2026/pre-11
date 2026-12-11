import { encodePath, isBranchName } from '../../shared/github.ts'
import { GithubError } from './github.ts'

// 公開のリポジトリを、端末（ブラウザ）から GitHub に直に読む所（決まり「URL で開く」）。
// ログインしないで読める回数は、読む元の IP ごとに数えられるので、Worker からではなく、その人の端末から読む。
// GitHub に送るのは、リポジトリ、ブランチ、ファイルの場所だけ。場の番号や名前は入れず、どのページから来たか（Referer）も送らない。
//
// 断る理由の語: closed（リポジトリが無いか、公開でない）、not_found（ブランチやファイルが無い）、rate_limited（読める回数を超えた）、failed

const API = 'https://api.github.com'
// 1回で読む数（GitHub の上限）と、読む回数の上限（ログインしない時の回数は少ないので、500 まで）
const PER_PAGE = 100
const MAX_PAGES = 5
const SHA = /^[0-9a-f]{40,64}$/

/** 外へ出す問い合わせの形。余分な頭（ヘッダー）を足すと、先に確かめの問い合わせが要り、raw はそれを断るので、足さない */
const OPTIONS: RequestInit = { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' }

function repoUrl(repo: string): string {
  const [owner, name] = repo.split('/')
  return `${API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`
}

async function read(url: string, signal?: AbortSignal): Promise<Response> {
  const response = await fetch(url, { ...OPTIONS, signal })
  if (response.ok) return response
  // 回数を超えた時は 429 か、残りが 0 の 403
  const limited = response.status === 429 || (response.status === 403 && (response.headers.get('x-ratelimit-remaining') === '0' || response.headers.has('retry-after')))
  if (limited) throw new GithubError('rate_limited')
  // 空のリポジトリは 409、無いブランチは 404 か 422
  if (response.status === 404 || response.status === 409 || response.status === 422) throw new GithubError('not_found')
  throw new GithubError('failed')
}

async function readRepo(repo: string, signal?: AbortSignal): Promise<{ default_branch?: unknown; private?: unknown }> {
  try {
    const info = (await (await read(repoUrl(repo), signal)).json()) as { default_branch?: unknown; private?: unknown }
    if (info.private === true) throw new GithubError('closed')
    return info
  } catch (error) {
    if (error instanceof GithubError && error.reason === 'not_found') throw new GithubError('closed')
    throw error
  }
}

/** ブランチと、既定のブランチ。リポジトリが無いか、公開でない時は closed */
export async function publicBranches(repo: string, signal?: AbortSignal): Promise<{ defaultBranch: string | null; branches: string[] }> {
  const info = await readRepo(repo, signal)
  const branches: string[] = []
  for (let page = 1; page <= MAX_PAGES; page++) {
    const items = (await (await read(`${repoUrl(repo)}/branches?per_page=${PER_PAGE}&page=${page}`, signal)).json()) as { name?: unknown }[]
    for (const item of items) if (typeof item.name === 'string' && isBranchName(item.name)) branches.push(item.name)
    if (items.length < PER_PAGE) break
  }
  const defaultBranch = typeof info.default_branch === 'string' ? info.default_branch : (branches[0] ?? null)
  return { defaultBranch, branches }
}

/** ブランチの、今のコミットと、中身の一覧の印。ブランチが無い時は not_found、リポジトリが見えない時は closed */
export async function publicHead(repo: string, branch: string, signal?: AbortSignal): Promise<{ commit: string; tree: string }> {
  let response: Response
  try {
    // ブランチの名前は、URL の場所ではなく、? の後ろに入れる（/ を含む名前でも、別の所を指さないように）
    response = await read(`${repoUrl(repo)}/commits?sha=${encodeURIComponent(branch)}&per_page=1`, signal)
  } catch (error) {
    // 無いのがブランチか、リポジトリかを見分ける（見えないリポジトリは、ここで closed になる）
    if (error instanceof GithubError && error.reason === 'not_found') await readRepo(repo, signal)
    throw error
  }
  const [head] = (await response.json()) as { sha?: unknown; commit?: { tree?: { sha?: unknown } } }[]
  const commit = head?.sha
  const tree = head?.commit?.tree?.sha
  if (typeof commit !== 'string' || typeof tree !== 'string' || !SHA.test(commit) || !SHA.test(tree)) throw new GithubError('not_found')
  return { commit, tree }
}

export type PublicEntry = { path: string; type: string; mode: string; sha: string; size: number }

/** ブランチの、今の中身の全部。commit は、中身を読む時に使う（ブランチの名前で読むと、少し前の中身が返ることがあるため） */
export async function publicTree(repo: string, branch: string, signal?: AbortSignal): Promise<{ commit: string; entries: PublicEntry[]; truncated: boolean }> {
  const head = await publicHead(repo, branch, signal)
  const body = (await (await read(`${repoUrl(repo)}/git/trees/${head.tree}?recursive=1`, signal)).json()) as { tree?: unknown; truncated?: unknown }
  const entries = (Array.isArray(body.tree) ? (body.tree as Record<string, unknown>[]) : []).flatMap((item) =>
    typeof item.path === 'string'
      ? [{ path: item.path, type: String(item.type), mode: String(item.mode ?? ''), sha: String(item.sha ?? ''), size: typeof item.size === 'number' ? item.size : 0 }]
      : [],
  )
  return { commit: head.commit, entries, truncated: body.truncated === true }
}

/** コミットの時の、ファイルの中身。limit バイトより大きい時は too_large、無い時は not_found */
export async function publicRaw(repo: string, commit: string, path: string, limit: number, signal?: AbortSignal): Promise<Blob> {
  const [owner, name] = repo.split('/')
  // . や .. は、URL の整理で、別の所を指す
  if (!SHA.test(commit) || path.split('/').some((part) => part === '.' || part === '..')) throw new GithubError('not_found')
  const response = await read(`https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/${commit}/${encodePath(path)}`, signal)
  // 長さが書かれていない返事もあるので、流しながら数えて、超えた所で止める
  let seen = 0
  const count = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      seen += chunk.byteLength
      if (seen > limit) controller.error(new GithubError('too_large'))
      else controller.enqueue(chunk)
    },
  })
  return response.body ? new Response(response.body.pipeThrough(count)).blob() : new Blob()
}
